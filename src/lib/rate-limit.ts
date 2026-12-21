import { NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

interface RateBucket {
  timestamps: number[];
}

const MAX_TRACKED_BUCKETS = 4000;
const emergencyBuckets = new Map<string, RateBucket>();
let warnedMissingRedis = false;

const globalRateLimitState = globalThis as unknown as {
  __fbuRedisCooldownUntil?: number;
  __fbuLastRedisCooldownReason?: "quota" | "error" | null;
  __fbuWarnedDisabledRedis?: boolean;
};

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

const REDIS_TIMEOUT_MS = 200; // Upstash REST hnd1 thường phản hồi <50ms; giảm chờ tối đa 200ms để không làm chậm yêu cầu khi lỗi/hết hạn mức
const REDIS_QUOTA_COOLDOWN_MS = 60 * 60 * 1000; // 60 phút khi hết hạn mức tháng Upstash
const REDIS_TRANSIENT_COOLDOWN_MS = 2 * 60 * 1000; // 2 phút khi lỗi mạng/timeout tạm thời

function isRedisExplicitlyDisabled(): boolean {
  const flag = process.env.RATE_LIMIT_DISABLE_REDIS?.trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes";
}

function getRedisCooldownUntil(): number {
  return globalRateLimitState.__fbuRedisCooldownUntil ?? 0;
}

function getLastRedisCooldownReason(): "quota" | "error" | null {
  return globalRateLimitState.__fbuLastRedisCooldownReason ?? null;
}

/**
 * Giới hạn tốc độ đồng bộ trong bộ nhớ cục bộ từng isolate (không chờ mạng/Redis).
 * Dùng cho tầng chặn flood IP thô trong proxy.ts để mọi API thường không tốn 1 vòng gọi Redis.
 */
export function consumeLocalMemoryRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): { allowed: boolean; retryAfterSeconds: number; backend: "memory" } {
  const mem = consumeEmergencyMemoryFallback(params);
  return { ...mem, backend: "memory" };
}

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
    now >= getRedisCooldownUntil() || getLastRedisCooldownReason() !== kind;
  globalRateLimitState.__fbuRedisCooldownUntil = Math.max(
    getRedisCooldownUntil(),
    now + durationMs
  );
  globalRateLimitState.__fbuLastRedisCooldownReason = kind;
  if (shouldLog) {
    console.warn(
      kind === "quota"
        ? `[RateLimit] Upstash Redis đã hết hạn mức request (${detail}). Tạm chuyển về bộ nhớ cục bộ trong 60 phút để tránh lỗi/chậm.`
        : `[RateLimit] Redis tạm lỗi (${detail}). Tạm chuyển về bộ nhớ cục bộ trong 2 phút.`
    );
  }
}

function getSharedRedisClient(): Redis | null {
  if (isRedisExplicitlyDisabled()) {
    if (!globalRateLimitState.__fbuWarnedDisabledRedis) {
      globalRateLimitState.__fbuWarnedDisabledRedis = true;
      console.warn(
        "[RateLimit] RATE_LIMIT_DISABLE_REDIS đang bật — dùng bộ đếm cục bộ trong máy, không gọi Redis."
      );
    }
    return null;
  }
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
    // Dùng fixedWindow (1 lệnh Redis/lần thay vì 2-3 lệnh ở slidingWindow) để tiết kiệm hạn mức Upstash
    limiter: Ratelimit.fixedWindow(maxRequests, `${windowSec} s`),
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
  if (isRedisExplicitlyDisabled() || Date.now() < getRedisCooldownUntil()) {
    return consumeLocalMemoryRateLimit(params);
  }

  const limiter = getSharedLimiter(params.maxRequests, params.windowMs);
  if (!limiter) {
    return consumeLocalMemoryRateLimit(params);
  }

  try {
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const result = await Promise.race([
      limiter.limit(params.key),
      new Promise<null>((resolve) => {
        timerId = setTimeout(() => resolve(null), REDIS_TIMEOUT_MS);
      }),
    ]);
    if (timerId !== undefined) clearTimeout(timerId);

    if (!result) {
      openRedisCooldown("error", `timeout >${REDIS_TIMEOUT_MS}ms`);
      return consumeLocalMemoryRateLimit(params);
    }

    if (getLastRedisCooldownReason() !== null) {
      globalRateLimitState.__fbuLastRedisCooldownReason = null;
      globalRateLimitState.__fbuRedisCooldownUntil = 0;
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
    return consumeLocalMemoryRateLimit(params);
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
