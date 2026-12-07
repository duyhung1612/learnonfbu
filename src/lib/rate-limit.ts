import { NextResponse } from "next/server";

interface RateBucket {
  timestamps: number[];
}

const MAX_TRACKED_BUCKETS = 4000;
const buckets = new Map<string, RateBucket>();

function pruneExpiredBuckets(now: number, maxWindowMs: number): void {
  if (buckets.size <= MAX_TRACKED_BUCKETS) return;
  for (const [k, bucket] of buckets.entries()) {
    const latest = bucket.timestamps[bucket.timestamps.length - 1] ?? 0;
    if (now - latest > maxWindowMs) {
      buckets.delete(k);
    }
    if (buckets.size <= MAX_TRACKED_BUCKETS / 2) break;
  }
}

/**
 * Bộ giới hạn tốc độ trượt (sliding window) gọn trong bộ nhớ để chặn spam / brute-force
 * từ DevTools Console hoặc script trước khi chạm tới tác vụ nặng (bcrypt, DB, Excel, Upload).
 */
export function consumeBurstRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  pruneExpiredBuckets(now, params.windowMs);

  const existing = buckets.get(params.key) ?? { timestamps: [] };
  const windowStart = now - params.windowMs;
  const freshTimestamps = existing.timestamps.filter((t) => t > windowStart);

  if (freshTimestamps.length >= params.maxRequests) {
    const oldest = freshTimestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + params.windowMs - now) / 1000)
    );
    existing.timestamps = freshTimestamps;
    buckets.set(params.key, existing);
    return { allowed: false, retryAfterSeconds };
  }

  freshTimestamps.push(now);
  existing.timestamps = freshTimestamps;
  buckets.set(params.key, existing);
  return { allowed: true, retryAfterSeconds: 0 };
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
