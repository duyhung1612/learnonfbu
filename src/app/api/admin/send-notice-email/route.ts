import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApi } from "@/lib/auth/api-guard";
import { sendAdminNoticeEmail } from "@/lib/email";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export const runtime = "nodejs";

const sendNoticeEmailSchema = z.object({
  toEmail: z
    .string()
    .trim()
    .email("Địa chỉ email nhận thông báo không hợp lệ.")
    .max(160),
  eventType: z.enum(["ADMIN_NOTICE", "PROMO_TOEIC"]).optional(),
  subject: z.string().trim().min(3).max(200),
  title: z.string().trim().min(3).max(160),
  greeting: z.string().trim().min(2).max(160),
  paragraphs: z.array(z.string().trim().min(1).max(1500)).min(1).max(15),
  extraTitle: z.string().trim().max(160).optional(),
  extraItems: z.array(z.string().trim().min(1).max(300)).max(10).optional(),
  ctaLabel: z.string().trim().max(120).optional(),
  ctaUrl: z.string().trim().url().max(500).optional(),
  footerNote: z.string().trim().max(400).optional(),
  dedupKey: z.string().trim().min(1).max(160).optional(),
  userId: z.string().trim().max(80).nullable().optional(),
});

function hasValidNoticeSecret(request: Request): boolean {
  const configured = process.env.ADMIN_NOTICE_API_SECRET?.trim() || "";
  if (configured.length < 24) return false;
  const provided = request.headers.get("x-admin-notice-secret")?.trim() || "";
  if (!provided) return false;
  const a = Buffer.from(configured, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * API Admin gửi email thông báo chính thức qua cấu hình Gmail/Resend của hệ thống.
 */
export async function POST(request: Request) {
  let actorUserId: string | null = null;
  let actorUsername = "ADMIN_NOTICE_API";

  if (!hasValidNoticeSecret(request)) {
    const guard = await guardApi(["ADMIN"]);
    if (!guard.ok) return guard.response;
    actorUserId = guard.user.id;
    actorUsername = guard.user.username;
  }

  const noticeBurst = await consumeDistributedRateLimit({
    key: "admin_notice_email_global",
    maxRequests: 4,
    windowMs: 60_000,
  });
  if (!noticeBurst.allowed) {
    return burstRateLimitResponse(
      "Đang gửi nhiều email thông báo liên tiếp. Vui lòng đợi ít giây để tránh dồn thư Gmail.",
      noticeBurst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = sendNoticeEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu gửi email không hợp lệ." },
      { status: 400 }
    );
  }

  const result = await sendAdminNoticeEmail(parsed.data);

  recordAccessLogAsync({
    userId: actorUserId,
    username: actorUsername,
    action: "ADMIN_SEND_NOTICE_EMAIL",
    detail: `Gửi thông báo tới ${parsed.data.toEmail} -> ${result.status} (${result.provider || "NONE"})${
      result.messageId ? ` [${result.messageId}]` : ""
    }${result.error ? ` — ${result.error}` : ""}`,
    ...extractClientIpInfo(request),
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ...result,
        error:
          result.error ||
          "Không thể gửi email thông báo. Vui lòng kiểm tra cấu hình GMAIL_USER / GMAIL_APP_PASSWORD.",
      },
      { status: result.isQuotaExceeded ? 429 : 500 }
    );
  }

  return NextResponse.json(result);
}
