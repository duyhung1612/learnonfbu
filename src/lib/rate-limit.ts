import { NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

interface RateBucket {
  timestamps: number[];
}

const MAX_TRACKED_BUCKETS = 4000;
const emergencyBuckets = new Map<string, RateBucket>();
let warnedMissingRedis = false;

function pruneExpiredBuckets(now: number, maxWindowMs: number): void {
  if (emergencyBuckets.size <= MAX_TRACKED_BUCKETS) return;
  for (const [k, bucket] of emergencyBuckets.entries()) {
    const latest = bucket.timestamps[bucket.timestamps.length - 1] ?? 0;
    if (now - latest > maxWindowMs) {
      emergencyBuckets.delete(k);
    }
    if (emergencyBuckets.size <= MAX_TRACKED_BUCKETS / 2) break;
  }
}

/**
 * Fallback khẩn cấp trong bộ nhớ cục bộ chỉ dùng khi chưa cấu hình Vercel KV / Upstash Redis
 * hoặc Redis tạm mất kết nối, nhằm tránh làm gián đoạn giờ thi của sinh viên.
 */
function consumeEmergencyMemoryFallback(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  pruneExpiredBuckets(now, params.windowMs);

  const existing = emergencyBuckets.get(params.key) ?? { timestamps: [] };
  const windowStart = now - params.windowMs;
  const freshTimestamps = existing.timestamps.filter((t) => t > windowStart);

  if (freshTimestamps.length >= params.maxRequests) {
    const oldest = freshTimestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + params.windowMs - now) / 1000)
    );
    existing.timestamps = freshTimestamps;
    emergencyBuckets.set(params.key, existing);
    return { allowed: false, retryAfterSeconds };
  }

  freshTimestamps.push(now);
  existing.timestamps = freshTimestamps;
  emergencyBuckets.set(params.key, existing);
  return { allowed: true, retryAfterSeconds: 0 };
}

let cachedRedis: Redis | null | undefined;
const sharedLimiters = new Map<string, Ratelimit>();
let redisCooldownUntil = 0;
let lastRedisCooldownReason: "quota" | "error" | null = null;

const REDIS_QUOTA_COOLDOWN_MS = 10 * 60 * 1000; // 10 phút khi hết hạn mức tháng Upstash
const REDIS_TRANSIENT_COOLDOWN_MS = 30 * 1000; // 30 giây khi lỗi mạng/timeout tạm thời

function isRedisQuotaError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "string"
      ? err
      : String(err ?? "");
  return /max requests limit exceeded|quota|monthly limit|limit exceeded/i.test(
    msg
  );
}

function summarizeRedisError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
      ? err
      : String(err ?? "unknown error");
  return raw.replace(/\s+/g, " ").trim().slice(0, 220);
}

function openRedisCooldown(kind: "quota" | "error", detail: string): void {
  const now = Date.now();
  const durationMs =
    kind === "quota" ? REDIS_QUOTA_COOLDOWN_MS : REDIS_TRANSIENT_COOLDOWN_MS;
  const shouldLog =
    now >= redisCooldownUntil || lastRedisCooldownReason !== kind;
  redisCooldownUntil = Math.max(redisCooldownUntil, now + durationMs);
  lastRedisCooldownReason = kind;
  if (shouldLog) {
    console.warn(
      kind === "quota"
        ? `[RateLimit] Upstash Redis đã hết hạn mức request (${detail}). Tạm chuyển về bộ nhớ cục bộ trong 10 phút để tránh lỗi/chậm.`
        : `[RateLimit] Redis tạm lỗi (${detail}). Tạm chuyển về bộ nhớ cục bộ trong 30 giây.`
    );
  }
}

function getSharedRedisClient(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;

  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.KV_REST_API_URL?.trim();
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.KV_REST_API_TOKEN?.trim();

  if (!url || !token) {
    if (!warnedMissingRedis && (process.env.VERCEL === "1" || process.env.NODE_ENV === "production")) {
      warnedMissingRedis = true;
      console.warn(
        "[RateLimit] Chưa cấu hình UPSTASH_REDIS_REST_URL/TOKEN hoặc KV_REST_API_URL/TOKEN — rate limit đang dùng fallback bộ nhớ từng instance."
      );
    }
    cachedRedis = null;
    return null;
  }
  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

function getSharedLimiter(maxRequests: number, windowMs: number): Ratelimit | null {
  const redis = getSharedRedisClient();
  if (!redis) return null;

  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  const limiterKey = `${maxRequests}:${windowSec}`;
  const existing = sharedLimiters.get(limiterKey);
  if (existing) return existing;

  const created = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(maxRequests, `${windowSec} s`),
    prefix: "fbu_rl",
  });
  sharedLimiters.set(limiterKey, created);
  return created;
}

/**
 * Giới hạn tốc độ phân tán qua Vercel KV / Upstash Redis (đồng bộ giữa mọi serverless instance trên Vercel).
 * Nếu chưa cấu hình biến môi trường Redis/KV hoặc Redis timeout (>1.2s), tự fallback khẩn cấp về bộ nhớ cục bộ.
 */
export async function consumeDistributedRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): Promise<{ allowed: boolean; retryAfterSeconds: number; backend: "redis" | "memory" }> {
  if (Date.now() < redisCooldownUntil) {
    const mem = consumeEmergencyMemoryFallback(params);
    return { ...mem, backend: "memory" };
  }

  const limiter = getSharedLimiter(params.maxRequests, params.windowMs);
  if (!limiter) {
    const mem = consumeEmergencyMemoryFallback(params);
    return { ...mem, backend: "memory" };
  }

  try {
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const result = await Promise.race([
      limiter.limit(params.key),
      new Promise<null>((resolve) => {
        timerId = setTimeout(() => resolve(null), 1200);
      }),
    ]);
    if (timerId !== undefined) clearTimeout(timerId);

    if (!result) {
      openRedisCooldown("error", "timeout >1200ms");
      const mem = consumeEmergencyMemoryFallback(params);
      return { ...mem, backend: "memory" };
    }

    if (lastRedisCooldownReason !== null) {
      lastRedisCooldownReason = null;
      redisCooldownUntil = 0;
    }

    if (!result.success) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((result.reset - Date.now()) / 1000)
      );
      return { allowed: false, retryAfterSeconds, backend: "redis" };
    }
    return { allowed: true, retryAfterSeconds: 0, backend: "redis" };
  } catch (err) {
    openRedisCooldown(
      isRedisQuotaError(err) ? "quota" : "error",
      summarizeRedisError(err)
    );
    const mem = consumeEmergencyMemoryFallback(params);
    return { ...mem, backend: "memory" };
  }
}

export function burstRateLimitResponse(
  message: string,
  retryAfterSeconds = 60
): NextResponse {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "Cache-Control": "no-store",
      },
    }
  );
}
