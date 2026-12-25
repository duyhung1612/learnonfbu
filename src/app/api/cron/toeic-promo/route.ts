import crypto from "crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { processToeicPromoQueueBatch } from "@/lib/email";
import {
  extractClientIp,
  extractClientIpInfo,
  recordAccessLogAsync,
} from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

function safeSecretCompare(provided: string, expected: string): boolean {
  const hashA = crypto.createHash("sha256").update(provided).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function authorizeCron(
  request: Request
): Promise<{ ok: boolean; actor: string }> {
  const cronSecret = process.env.CRON_SECRET?.trim().replace(/^["']|["']$/g, "");
  const authHeader = (request.headers.get("authorization") || "").trim();
  if (
    cronSecret &&
    authHeader.slice(0, 7).toLowerCase() === "bearer " &&
    safeSecretCompare(authHeader.slice(7).trim(), cronSecret)
  ) {
    return { ok: true, actor: "VERCEL_CRON" };
  }

  const session = await getCurrentUser();
  if (session && session.role === "ADMIN") {
    return { ok: true, actor: session.username || "ADMIN_CRON" };
  }

  return { ok: false, actor: "" };
}

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `cron_toeic_promo:${ip}`,
    maxRequests: 12,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Yêu cầu gửi ngầm TOEIC quá nhanh.",
      burst.retryAfterSeconds
    );
  }

  const auth = await authorizeCron(request);
  if (!auth.ok) {
    return NextResponse.json(
      { error: "Unauthorized cron execution" },
      { status: 401 }
    );
  }

  const result = await processToeicPromoQueueBatch({
    maxItems: 4,
    delayMs: 3000,
  });

  if (
    result.sent > 0 ||
    result.permanentFailed > 0 ||
    result.autoPaused ||
    result.failed > 0 ||
    result.deferredByBudget
  ) {
    recordAccessLogAsync({
      username: auth.actor,
      action: "CRON_TOEIC_PROMO",
      detail: `Gửi ngầm TOEIC: đã gửi ${result.sent}/${result.checked}, bỏ qua ${result.skipped}, lỗi vĩnh viễn ${result.permanentFailed}, lỗi SMTP ${result.failed}, còn chờ ${result.remainingQueued}${
        result.deferredByBudget
          ? ` — Nhường hạn mức: ${result.budgetReason || "giới hạn Gmail"}`
          : ""
      }${
        result.autoPaused
          ? ` — TỰ TẠM DỪNG: ${result.pauseReason || result.lastRawError || "lỗi Gmail"}`
          : ""
      }`,
      ...extractClientIpInfo(request),
    });
  }

  return NextResponse.json(
    { ok: true, ...result },
    { headers: { "Cache-Control": "no-store" } }
  );
}
