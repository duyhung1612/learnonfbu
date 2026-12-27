import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import { getCachedHomePublicData } from "@/lib/home-public-data";
import { extractClientIp } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

function safeSecretCompare(provided: string, expected: string): boolean {
  const hashA = crypto.createHash("sha256").update(provided).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function authorizeCron(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim().replace(/^["']|["']$/g, "");
  const authHeader = (request.headers.get("authorization") || "").trim();
  if (
    cronSecret &&
    authHeader.slice(0, 7).toLowerCase() === "bearer " &&
    safeSecretCompare(authHeader.slice(7).trim(), cronSecret)
  ) {
    return true;
  }

  const session = await getCurrentUser();
  return Boolean(session && session.role === "ADMIN");
}

/**
 * Giữ ấm instance Fluid Compute, pool PgBouncer và cache Trang chủ công khai 5 phút.
 * Chạy định kỳ mỗi 5 phút khung 07:00–23:55 giờ Việt Nam (00:00–16:55 UTC).
 * Không ghi AccessLog để tránh làm phình bảng nhật ký.
 */
export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const burst = consumeLocalMemoryRateLimit({
    key: `cron_warmup:${ip}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Yêu cầu giữ ấm quá nhanh.",
      burst.retryAfterSeconds
    );
  }

  const ok = await authorizeCron(request);
  if (!ok) {
    return NextResponse.json(
      { error: "Unauthorized cron execution" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const startedAt = Date.now();
  try {
    const [, settings, homeData] = await Promise.all([
      prisma.$queryRaw`SELECT 1`,
      getAppSettings(),
      getCachedHomePublicData(),
    ]);
    return NextResponse.json(
      {
        ok: true,
        warmMs: Date.now() - startedAt,
        hasHomeStats: Boolean(homeData?.liveStats),
        hasSettings: Boolean(settings),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[WarmupCron] Lỗi giữ ấm:", err);
    return NextResponse.json(
      { ok: false, error: "Warmup failed", warmMs: Date.now() - startedAt },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
