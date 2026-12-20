import crypto from "crypto";
import nodemailer from "nodemailer";
import type Mail from "nodemailer/lib/mailer";
import { prisma } from "@/lib/db/prisma";
import { DEFAULT_SUPPORT_ZALO_PHONE } from "@/lib/app-settings";
import { consumeDistributedRateLimit } from "@/lib/rate-limit";
import { formatVietnamDateTime } from "@/lib/vn-time";

const DEFAULT_BATCH_DAYS = 20;
const SENDING_LOCK_STALE_MS = 2 * 60 * 1000;
const DEFAULT_BULK_EMAIL_DELAY_MS = 1200;
const DEFAULT_MAX_INLINE_BULK_EMAILS = 20;

export const EMAIL_SENDER_NAME = "Learn on FBU";
export const SPAM_NOTICE_TEXT =
  "Nếu thư này nằm trong Spam/Thư rác, hãy bấm ‘Không phải thư rác’ để lần sau nhận thư đúng hộp thư đến.";

export type EmailDeliveryStatus =
  | "SENT"
  | "SENDING"
  | "SKIPPED"
  | "FAILED"
  | "QUOTA_EXCEEDED";

export function isValidEmailFormat(email: string | null | undefined): boolean {
  if (!email) return false;
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(trimmed);
}

export function normalizeOptionalEmail(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  return isValidEmailFormat(trimmed) ? trimmed : null;
}

export function extractEmailFromContact(
  contact: string | null | undefined
): string | null {
  if (!contact) return null;
  const match = contact.trim().match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (!match) return null;
  return normalizeOptionalEmail(match[0]);
}

export function isGmailQuotaExceededError(
  errorText: string | null | undefined
): boolean {
  if (!errorText) return false;
  return /550[- ]5\.4\.5|daily (?:user )?sending limit|sending limit exceeded|user[- ]rate limit exceeded|quota exceeded|too many emails per second/i.test(
    errorText
  );
}

export function isEmailTransportConfigured(): boolean {
  const gmailUser = normalizeOptionalEmail(process.env.GMAIL_USER?.trim());
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "");
  const resendKey = process.env.RESEND_API_KEY?.trim();
  return Boolean((gmailUser && gmailPass) || resendKey);
}

function getGmailCredentials(): { user: string; pass: string } | null {
  const rawUser = process.env.GMAIL_USER?.trim();
  const user = normalizeOptionalEmail(rawUser);
  const pass = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "");
  if (!user || !pass) return null;
  return { user, pass };
}

function getAppBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : "") ||
    "https://learnonfbu.vercel.app";
  return raw.replace(/\/+$/, "");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHeaderText(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

function buildMessageId(senderAddress: string): string {
  const atIdx = senderAddress.lastIndexOf("@");
  const rawDomain =
    atIdx >= 0 ? senderAddress.slice(atIdx + 1).toLowerCase() : "gmail.com";
  const domain = /^[a-z0-9.-]+\.[a-z]{2,}$/.test(rawDomain)
    ? rawDomain
    : "gmail.com";
  return `<${crypto.randomUUID()}@${domain}>`;
}

async function getSupportContactLine(): Promise<{
  zaloPhone: string;
  senderEmail: string | null;
}> {
  let zaloPhone = DEFAULT_SUPPORT_ZALO_PHONE;
  try {
    const row = await prisma.appSetting.findUnique({
      where: { id: "default" },
      select: { supportZaloPhone: true },
    });
    const digits = row?.supportZaloPhone?.trim();
    if (digits) zaloPhone = digits;
  } catch {
    // Giữ số Zalo mặc định khi không đọc được DB
  }
  const senderEmail = normalizeOptionalEmail(process.env.GMAIL_USER?.trim());
  return { zaloPhone, senderEmail };
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildSupportEmailHtml(params: {
  subject: string;
  greeting: string;
  paragraphs: string[];
  details?: Array<{ label: string; value: string }>;
  linkLabel?: string;
  linkUrl?: string;
  afterParagraphs?: string[];
  supportZaloPhone?: string;
  senderEmail?: string | null;
  footerNote?: string;
}): string {
  const zaloPhone = params.supportZaloPhone || DEFAULT_SUPPORT_ZALO_PHONE;
  const senderLine = params.senderEmail
    ? `Email hỗ trợ: ${params.senderEmail}`
    : "";

  const renderParagraphs = (list: string[]) =>
    list
      .map(
        (p) =>
          `<p style="margin:0 0 12px;color:#1f2937;font-size:14px;line-height:1.65;">${escapeHtml(
            p
          )}</p>`
      )
      .join("");

  const detailsHtml =
    params.details && params.details.length > 0
      ? `<div style="margin:14px 0 16px;padding:12px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;">
          <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;color:#0f172a;">
            ${params.details
              .map(
                (item) =>
                  `<tr>
                    <td style="padding:4px 10px 4px 0;color:#475569;white-space:nowrap;vertical-align:top;">${escapeHtml(
                      item.label
                    )}:</td>
                    <td style="padding:4px 0;color:#0f172a;font-weight:600;word-break:break-word;">${escapeHtml(
                      item.value
                    )}</td>
                  </tr>`
              )
              .join("")}
          </table>
        </div>`
      : "";

  const linkHtml = params.linkUrl
    ? `<p style="margin:14px 0 16px;color:#1f2937;font-size:14px;line-height:1.65;">
        ${escapeHtml(params.linkLabel || "Đường dẫn truy cập")}:<br />
        <a href="${escapeHtml(
          params.linkUrl
        )}" style="color:#1d4ed8;text-decoration:underline;word-break:break-all;">${escapeHtml(
        params.linkUrl
      )}</a>
      </p>`
    : "";

  const supportParts = [
    `Nếu cần hỗ trợ, bạn vui lòng liên hệ Zalo: ${zaloPhone}.`,
    senderLine,
  ].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(sanitizeHeaderText(params.subject))}</title>
</head>
<body style="margin:0;padding:16px;background:#ffffff;font-family:Arial,'Segoe UI',Roboto,Helvetica,sans-serif;color:#1f2937;">
  <div style="max-width:580px;margin:0 auto;border:1px solid #e2e8f0;border-radius:8px;padding:20px 22px;background:#ffffff;">
    <p style="margin:0 0 14px;font-size:14px;color:#1e3a8a;font-weight:700;border-bottom:1px solid #e2e8f0;padding-bottom:10px;">
      Learn on FBU
    </p>
    <p style="margin:0 0 12px;color:#0f172a;font-size:14px;line-height:1.65;">${escapeHtml(
      params.greeting
    )}</p>
    ${renderParagraphs(params.paragraphs)}
    ${detailsHtml}
    ${linkHtml}
    ${params.afterParagraphs ? renderParagraphs(params.afterParagraphs) : ""}
    <p style="margin:16px 0 0;color:#1f2937;font-size:14px;line-height:1.65;">
      Trân trọng,<br />
      Nhóm hỗ trợ Learn on FBU
    </p>
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:18px 0 12px;" />
    <p style="margin:0 0 6px;color:#475569;font-size:12px;line-height:1.55;">
      ${escapeHtml(supportParts.join(" "))}
    </p>
    ${
      params.footerNote
        ? `<p style="margin:0 0 6px;color:#475569;font-size:12px;line-height:1.55;">${escapeHtml(
            params.footerNote
          )}</p>`
        : ""
    }
    <p style="margin:0;color:#475569;font-size:12px;line-height:1.55;">
      ${escapeHtml(SPAM_NOTICE_TEXT)}
    </p>
  </div>
</body>
</html>`;
}

export function buildSupportEmailText(params: {
  greeting: string;
  paragraphs: string[];
  details?: Array<{ label: string; value: string }>;
  linkLabel?: string;
  linkUrl?: string;
  afterParagraphs?: string[];
  supportZaloPhone?: string;
  senderEmail?: string | null;
  footerNote?: string;
}): string {
  const zaloPhone = params.supportZaloPhone || DEFAULT_SUPPORT_ZALO_PHONE;
  const lines: string[] = [params.greeting, "", ...params.paragraphs];

  if (params.details && params.details.length > 0) {
    lines.push("");
    for (const item of params.details) {
      lines.push(`- ${item.label}: ${item.value}`);
    }
  }

  if (params.linkUrl) {
    lines.push("");
    lines.push(`${params.linkLabel || "Đường dẫn truy cập"}: ${params.linkUrl}`);
  }

  if (params.afterParagraphs && params.afterParagraphs.length > 0) {
    lines.push("");
    lines.push(...params.afterParagraphs);
  }

  lines.push("");
  lines.push("Trân trọng,");
  lines.push("Nhóm hỗ trợ Learn on FBU");
  lines.push(`Zalo hỗ trợ: ${zaloPhone}`);
  if (params.senderEmail) {
    lines.push(`Email hỗ trợ: ${params.senderEmail}`);
  }
  if (params.footerNote) {
    lines.push(params.footerNote);
  }
  lines.push(SPAM_NOTICE_TEXT);

  return lines.join("\n");
}

function buildSupportEmailPair(params: {
  subject: string;
  greeting: string;
  paragraphs: string[];
  details?: Array<{ label: string; value: string }>;
  linkLabel?: string;
  linkUrl?: string;
  afterParagraphs?: string[];
  supportZaloPhone: string;
  senderEmail: string | null;
  footerNote?: string;
}): { subject: string; html: string; text: string } {
  const cleanSubject = sanitizeHeaderText(params.subject);
  return {
    subject: cleanSubject,
    html: buildSupportEmailHtml({ ...params, subject: cleanSubject }),
    text: buildSupportEmailText(params),
  };
}

export function buildGmailMessageOptions(params: {
  fromAddress: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Mail.Options & { messageId: string } {
  const messageId = buildMessageId(params.fromAddress);
  return {
    from: { name: EMAIL_SENDER_NAME, address: params.fromAddress },
    replyTo: params.fromAddress,
    to: params.to,
    subject: sanitizeHeaderText(params.subject),
    text: params.text,
    html: params.html,
    messageId,
    date: new Date(),
    textEncoding: "quoted-printable",
    headers: {
      "Auto-Submitted": "auto-generated",
      "X-Auto-Response-Suppress": "OOF, AutoReply",
      "Content-Language": "vi",
    },
  };
}

function createGmailTransporter(options?: { pooled?: boolean }) {
  const creds = getGmailCredentials();
  if (!creds) return null;
  const pooled = Boolean(options?.pooled);
  return {
    user: creds.user,
    transporter: nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: creds.user,
        pass: creds.pass,
      },
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      ...(pooled
        ? {
            pool: true,
            maxConnections: 1,
            maxMessages: 50,
            rateDelta: 1500,
            rateLimit: 1,
          }
        : {}),
    }),
  };
}

interface RawDeliveryResult {
  ok: boolean;
  status: Exclude<EmailDeliveryStatus, "SENDING">;
  provider?: "GMAIL" | "RESEND" | "NONE";
  isQuotaExceeded: boolean;
  error?: string;
  gmailError?: string;
  resendError?: string;
  messageId?: string;
}

async function deliverRawEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<RawDeliveryResult> {
  const gmail = createGmailTransporter({ pooled: false });
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (gmail) {
    try {
      const mailOptions = buildGmailMessageOptions({
        fromAddress: gmail.user,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      const info = await gmail.transporter.sendMail(mailOptions);
      return {
        ok: true,
        status: "SENT",
        provider: "GMAIL",
        isQuotaExceeded: false,
        messageId: info.messageId || mailOptions.messageId,
      };
    } catch (err) {
      const gmailError =
        err instanceof Error ? err.message : "Gmail SMTP send failed";
      const quotaExceeded = isGmailQuotaExceededError(gmailError);
      // Không tự chuyển sang nhà cung cấp Resend chưa được duyệt khi Gmail đang được cấu hình.
      return {
        ok: false,
        status: quotaExceeded ? "QUOTA_EXCEEDED" : "FAILED",
        provider: "GMAIL",
        isQuotaExceeded: quotaExceeded,
        error: gmailError,
        gmailError,
      };
    } finally {
      gmail.transporter.close();
    }
  }

  if (resendKey) {
    try {
      const fromAddress =
        process.env.RESEND_FROM_EMAIL?.trim() ||
        "Learn on FBU <onboarding@resend.dev>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [params.to],
          subject: sanitizeHeaderText(params.subject),
          html: params.html,
          text: params.text,
          headers: {
            "Auto-Submitted": "auto-generated",
          },
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        const resendError = `Resend HTTP ${res.status}: ${bodyText.slice(0, 180)}`;
        const quotaExceeded =
          res.status === 429 || isGmailQuotaExceededError(resendError);
        return {
          ok: false,
          status: quotaExceeded ? "QUOTA_EXCEEDED" : "FAILED",
          provider: "RESEND",
          isQuotaExceeded: quotaExceeded,
          error: resendError,
          resendError,
        };
      }
      return {
        ok: true,
        status: "SENT",
        provider: "RESEND",
        isQuotaExceeded: false,
      };
    } catch (err) {
      const resendError =
        err instanceof Error ? err.message : "Resend fetch failed";
      return {
        ok: false,
        status: "FAILED",
        provider: "RESEND",
        isQuotaExceeded: false,
        error: resendError,
        resendError,
      };
    }
  }

  return {
    ok: false,
    status: "SKIPPED",
    provider: "NONE",
    isQuotaExceeded: false,
    error: "Chưa cấu hình GMAIL_USER/GMAIL_APP_PASSWORD trên máy chủ.",
  };
}

/**
 * Xếp hàng chống dồn gửi: giới hạn số thư tự động gửi ra trên toàn hệ thống trong 1 phút.
 */
export async function checkGlobalEmailBurstPacing(params?: {
  maxPerMinute?: number;
}): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const maxRequests = Math.max(1, params?.maxPerMinute ?? 12);
  const res = await consumeDistributedRateLimit({
    key: "email_global_min_pacing",
    maxRequests,
    windowMs: 60_000,
  });
  return {
    allowed: res.allowed,
    retryAfterSeconds: res.retryAfterSeconds,
  };
}

/**
 * Giới hạn tần suất gửi lại mật khẩu / thông tin đăng nhập theo từng tài khoản và từng Gmail
 * để tránh spam hộp thư sinh viên và tránh bị Gmail khóa tạm thời.
 */
export async function checkCredentialEmailRateLimit(params: {
  username: string;
  email?: string | null;
  flow: "FORGOT_PASSWORD" | "RESEND_CREDENTIALS" | "ADMIN_RESET";
}): Promise<{
  allowed: boolean;
  retryAfterSeconds: number;
  reason?: string;
}> {
  const cleanUser = params.username.trim().toUpperCase();
  const cleanEmail = normalizeOptionalEmail(params.email);
  const flowKey = params.flow.toLowerCase();

  const checks: Array<{
    key: string;
    maxRequests: number;
    windowMs: number;
    reason: string;
  }> = [
    {
      key: `cred_mail_cd_u:${flowKey}:${cleanUser}`,
      maxRequests: 1,
      windowMs: 120_000,
      reason:
        "Vừa có yêu cầu gửi email cho tài khoản này. Vui lòng đợi 2 phút trước khi gửi lại.",
    },
    {
      key: `cred_mail_hr_u:${flowKey}:${cleanUser}`,
      maxRequests: 3,
      windowMs: 3_600_000,
      reason:
        "Tài khoản này đã đạt giới hạn 3 lần gửi email trong 1 giờ. Vui lòng thử lại sau.",
    },
  ];

  if (cleanEmail) {
    checks.push(
      {
        key: `cred_mail_cd_e:${flowKey}:${cleanEmail}`,
        maxRequests: 1,
        windowMs: 120_000,
        reason:
          "Vừa có yêu cầu gửi email tới địa chỉ Gmail này. Vui lòng đợi 2 phút trước khi gửi lại.",
      },
      {
        key: `cred_mail_hr_e:${flowKey}:${cleanEmail}`,
        maxRequests: 3,
        windowMs: 3_600_000,
        reason:
          "Địa chỉ Gmail này đã đạt giới hạn 3 lần gửi email trong 1 giờ. Vui lòng thử lại sau.",
      }
    );
  }

  for (const check of checks) {
    const res = await consumeDistributedRateLimit({
      key: check.key,
      maxRequests: check.maxRequests,
      windowMs: check.windowMs,
    });
    if (!res.allowed) {
      return {
        allowed: false,
        retryAfterSeconds: res.retryAfterSeconds,
        reason: check.reason,
      };
    }
  }

  // Lớp bảo vệ bổ sung theo DB (hoạt động cả khi không cấu hình Redis trên serverless)
  const twoMinutesAgo = new Date(Date.now() - 120_000);
  const oneHourAgo = new Date(Date.now() - 3_600_000);
  const oneDayAgo = new Date(Date.now() - 24 * 3_600_000);

  if (cleanEmail) {
    const eventTypes =
      params.flow === "RESEND_CREDENTIALS"
        ? ["GOOGLE_FORM_RESEND_CREDENTIALS", "GOOGLE_FORM_RECOVERY_402"]
        : ["PASSWORD_RESET_TEMP"];

    try {
      const [recent2m, recent1h, recent24h] = await Promise.all([
        prisma.emailNotificationLog.count({
          where: {
            toEmail: cleanEmail,
            eventType: { in: eventTypes },
            status: { in: ["SENT", "SENDING"] },
            createdAt: { gte: twoMinutesAgo },
          },
        }),
        prisma.emailNotificationLog.count({
          where: {
            toEmail: cleanEmail,
            eventType: { in: eventTypes },
            status: { in: ["SENT", "SENDING"] },
            createdAt: { gte: oneHourAgo },
          },
        }),
        prisma.emailNotificationLog.count({
          where: {
            toEmail: cleanEmail,
            eventType: { in: eventTypes },
            status: { in: ["SENT", "SENDING"] },
            createdAt: { gte: oneDayAgo },
          },
        }),
      ]);

      if (recent2m >= 1) {
        return {
          allowed: false,
          retryAfterSeconds: 120,
          reason:
            "Vừa có email mật khẩu gửi tới Gmail này. Vui lòng đợi 2 phút rồi thử lại.",
        };
      }
      if (recent1h >= 3) {
        return {
          allowed: false,
          retryAfterSeconds: 900,
          reason:
            "Gmail này đã nhận tối đa 3 email mật khẩu trong 1 giờ. Vui lòng thử lại sau.",
        };
      }
      if (recent24h >= 5) {
        return {
          allowed: false,
          retryAfterSeconds: 3600,
          reason:
            "Gmail này đã đạt giới hạn 5 email mật khẩu trong 24 giờ. Vui lòng liên hệ Zalo hỗ trợ.",
        };
      }
    } catch {
      // Không chặn luồng khi lỗi đọc DB tạm thời; distributed rate limit vẫn áp dụng phía trên
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Giành quyền gửi nguyên tử theo dedupKey trên Postgres:
 * - Chặn gửi trùng khi bấm gửi lại liên tục hoặc nhiều serverless instance chạy song song.
 * - Cho phép thử lại nếu lần trước bị FAILED, QUOTA_EXCEEDED, SKIPPED hoặc khóa SENDING bị treo > 2 phút.
 */
async function claimEmailDedupSlot(params: {
  dedupKey: string;
  eventType: string;
  userId?: string | null;
  toEmail: string;
  subject: string;
}): Promise<"CLAIMED" | "ALREADY_SENT" | "IN_PROGRESS"> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - SENDING_LOCK_STALE_MS);

  try {
    await prisma.emailNotificationLog.create({
      data: {
        dedupKey: params.dedupKey,
        eventType: params.eventType,
        userId: params.userId || null,
        toEmail: params.toEmail,
        subject: sanitizeHeaderText(params.subject),
        status: "SENDING",
        errorDetail: null,
        createdAt: now,
      },
    });
    return "CLAIMED";
  } catch {
    // Bản ghi dedupKey đã tồn tại -> kiểm tra trạng thái để tránh gửi trùng
  }

  const existing = await prisma.emailNotificationLog
    .findUnique({
      where: { dedupKey: params.dedupKey },
      select: { status: true, createdAt: true },
    })
    .catch(() => null);

  if (!existing) {
    return "CLAIMED";
  }
  if (existing.status === "SENT") {
    return "ALREADY_SENT";
  }
  if (existing.status === "SENDING" && existing.createdAt > staleBefore) {
    return "IN_PROGRESS";
  }

  const reclaimed = await prisma.emailNotificationLog
    .updateMany({
      where: {
        dedupKey: params.dedupKey,
        OR: [
          { status: { in: ["FAILED", "QUOTA_EXCEEDED", "SKIPPED"] } },
          { status: "SENDING", createdAt: { lte: staleBefore } },
        ],
      },
      data: {
        eventType: params.eventType,
        userId: params.userId || null,
        toEmail: params.toEmail,
        subject: sanitizeHeaderText(params.subject),
        status: "SENDING",
        errorDetail: null,
        createdAt: now,
      },
    })
    .catch(() => ({ count: 0 }));

  if (reclaimed.count === 1) {
    return "CLAIMED";
  }

  const latest = await prisma.emailNotificationLog
    .findUnique({
      where: { dedupKey: params.dedupKey },
      select: { status: true },
    })
    .catch(() => null);

  return latest?.status === "SENT" ? "ALREADY_SENT" : "IN_PROGRESS";
}

async function finalizeEmailDedupSlot(params: {
  dedupKey: string;
  eventType: string;
  userId?: string | null;
  toEmail: string;
  subject: string;
  status: Exclude<EmailDeliveryStatus, "SENDING">;
  errorDetail?: string | null;
}): Promise<void> {
  const cleanError = params.errorDetail ? params.errorDetail.slice(0, 500) : null;
  await prisma.emailNotificationLog
    .upsert({
      where: { dedupKey: params.dedupKey },
      create: {
        dedupKey: params.dedupKey,
        eventType: params.eventType,
        userId: params.userId || null,
        toEmail: params.toEmail,
        subject: sanitizeHeaderText(params.subject),
        status: params.status,
        errorDetail: cleanError,
      },
      update: {
        toEmail: params.toEmail,
        subject: sanitizeHeaderText(params.subject),
        status: params.status,
        errorDetail: cleanError,
      },
    })
    .catch(() => null);
}

async function hasExistingAccountCredentialEmail(
  userId: string
): Promise<"SENT" | "IN_PROGRESS" | null> {
  const staleBefore = new Date(Date.now() - SENDING_LOCK_STALE_MS);
  const existing = await prisma.emailNotificationLog
    .findFirst({
      where: {
        userId,
        eventType: {
          in: [
            "ADMIN_ACCOUNT_CREATED",
            "GOOGLE_FORM_RESEND_CREDENTIALS",
            "GOOGLE_FORM_RECOVERY_402",
          ],
        },
        OR: [
          { status: "SENT" },
          { status: "SENDING", createdAt: { gt: staleBefore } },
        ],
      },
      select: { status: true },
      orderBy: { createdAt: "desc" },
    })
    .catch(() => null);

  if (!existing) return null;
  return existing.status === "SENT" ? "SENT" : "IN_PROGRESS";
}

export async function dispatchDeduplicatedEmail(params: {
  dedupKey: string;
  eventType:
    | "ACCOUNT_APPROVED"
    | "NEW_EXAM"
    | "ONE_ATTEMPT_LEFT"
    | "EXPIRING_3_DAYS"
    | "ORDER_CREATED"
    | "ORDER_CONFIRMED"
    | "REGISTRATION_PENDING"
    | "PAYMENT_PENDING_APPROVAL"
    | "ENROLLMENT_APPROVED"
    | "APPROVAL_REJECTED";
  userId?: string | null;
  toEmail: string | null | undefined;
  subject: string;
  html: string;
  text: string;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.toEmail);
  if (!cleanEmail) {
    return { delivered: false, status: "NO_EMAIL" };
  }

  const claim = await claimEmailDedupSlot({
    dedupKey: params.dedupKey,
    eventType: params.eventType,
    userId: params.userId,
    toEmail: cleanEmail,
    subject: params.subject,
  });

  if (claim === "ALREADY_SENT") {
    return { delivered: false, status: "DEDUP_SENT" };
  }
  if (claim === "IN_PROGRESS") {
    return { delivered: false, status: "IN_PROGRESS" };
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: params.subject,
    html: params.html,
    text: params.text,
  });

  await finalizeEmailDedupSlot({
    dedupKey: params.dedupKey,
    eventType: params.eventType,
    userId: params.userId,
    toEmail: cleanEmail,
    subject: params.subject,
    status: delivery.status,
    errorDetail: delivery.error,
  });

  return {
    delivered: delivery.ok,
    status: delivery.status,
    isQuotaExceeded: delivery.isQuotaExceeded,
    error: delivery.error,
  };
}

export async function sendAccountApprovedEmail(params: {
  userId: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  classNameOrCode?: string | null;
  orderCode?: string | null;
  expiresAt?: Date | null;
  isAutoIssuedTempPassword?: boolean;
  tempPassword?: string | null;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const studentUrl = `${baseUrl}/student`;
  const todayKey = new Date().toISOString().slice(0, 10);
  const support = await getSupportContactLine();

  const expiryText = params.expiresAt
    ? `Thời hạn học tập của đợt hiện tại đến hết ngày ${params.expiresAt.toLocaleDateString(
        "vi-VN",
        { timeZone: "Asia/Ho_Chi_Minh" }
      )}.`
    : `Tài khoản có hiệu lực trong đợt học hiện tại (khoảng ${DEFAULT_BATCH_DAYS} ngày).`;

  const hasIssuedPass = Boolean(params.tempPassword && params.tempPassword.trim());
  const isTempPass = hasIssuedPass || Boolean(params.isAutoIssuedTempPassword);

  const paragraphs = [
    params.orderCode
      ? `Tài khoản Learn on FBU của bạn theo đơn ${params.orderCode} đã được kích hoạt.`
      : "Tài khoản Learn on FBU của bạn đã được kích hoạt.",
    params.classNameOrCode
      ? `Lớp học phần đã mở: ${params.classNameOrCode}.`
      : "Bạn có thể đăng nhập để làm bài tập và xem tài liệu học phần.",
    expiryText,
  ];

  const details: Array<{ label: string; value: string }> = [
    { label: "Tên đăng nhập", value: params.username },
    ...(hasIssuedPass
      ? [{ label: "Mật khẩu tạm", value: (params.tempPassword || "").trim() }]
      : []),
  ];

  const afterParagraphs = isTempPass
    ? [
        "Hướng dẫn đổi mật khẩu lần đầu: Sau khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ mở màn hình đổi mật khẩu. Bạn đặt mật khẩu mới tối thiểu 8 ký tự (gồm chữ hoa, chữ thường và số) trước khi vào học.",
        "Vui lòng không chia sẻ mật khẩu cho người khác.",
      ]
    : ["Vui lòng không chia sẻ thông tin đăng nhập cho người khác."];

  const built = buildSupportEmailPair({
    subject: hasIssuedPass
      ? "Thông tin tài khoản Learn on FBU của bạn"
      : "Tài khoản Learn on FBU của bạn đã được kích hoạt",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs,
    details,
    linkLabel: hasIssuedPass ? "Link đăng nhập" : "Link vào học",
    linkUrl: hasIssuedPass ? loginUrl : studentUrl,
    afterParagraphs,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: `approved:${params.userId}:${todayKey}`,
    eventType: "ACCOUNT_APPROVED",
    userId: params.userId,
    toEmail: params.email,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

export async function sendNewExamPublishedEmails(
  params: {
    examId: string;
    examTitle: string;
    classIds: string[];
    studentIds: string[];
    maxAttempts: number;
  },
  options?: { delayMs?: number; maxInline?: number }
): Promise<{ attempted: number; sent: number; quotaExceeded: boolean; queued: number }> {
  if (
    !isEmailTransportConfigured() ||
    (params.classIds.length === 0 && params.studentIds.length === 0)
  ) {
    return { attempted: 0, sent: 0, quotaExceeded: false, queued: 0 };
  }

  const now = new Date();
  const recipients = await prisma.user.findMany({
    where: {
      role: "STUDENT",
      status: "ACTIVE",
      isTestAccount: false,
      emailNotificationsEnabled: true,
      email: { not: null },
      OR: [
        ...(params.studentIds.length > 0
          ? [{ id: { in: params.studentIds } }]
          : []),
        ...(params.classIds.length > 0
          ? [
              {
                enrollments: {
                  some: {
                    approvalStatus: "APPROVED" as const,
                    classId: { in: params.classIds },
                    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
                  },
                },
              },
            ]
          : []),
      ],
    },
    select: {
      id: true,
      fullName: true,
      username: true,
      email: true,
    },
    take: 250,
    orderBy: { createdAt: "asc" },
  });

  if (recipients.length === 0) {
    return { attempted: 0, sent: 0, quotaExceeded: false, queued: 0 };
  }

  const eligible = recipients
    .map((r) => ({
      ...r,
      cleanEmail: normalizeOptionalEmail(r.email),
      dedupKey: `new_exam:${params.examId}:${r.id}`,
    }))
    .filter((r): r is typeof r & { cleanEmail: string } => Boolean(r.cleanEmail));

  if (eligible.length === 0) {
    return { attempted: 0, sent: 0, quotaExceeded: false, queued: 0 };
  }

  const staleBefore = new Date(Date.now() - SENDING_LOCK_STALE_MS);
  const existingLogs = await prisma.emailNotificationLog.findMany({
    where: {
      dedupKey: { in: eligible.map((r) => r.dedupKey) },
      OR: [
        { status: "SENT" },
        { status: "SENDING", createdAt: { gt: staleBefore } },
      ],
    },
    select: { dedupKey: true },
  });
  const alreadyHandled = new Set(existingLogs.map((l) => l.dedupKey));
  const pending = eligible.filter((r) => !alreadyHandled.has(r.dedupKey));

  if (pending.length === 0) {
    return { attempted: eligible.length, sent: 0, quotaExceeded: false, queued: 0 };
  }

  const baseUrl = getAppBaseUrl();
  const examUrl = `${baseUrl}/student/exams/${params.examId}`;
  const support = await getSupportContactLine();
  const subject = sanitizeHeaderText(
    `Bài kiểm tra mới trên Learn on FBU: ${params.examTitle}`
  );
  const delayMs = options?.delayMs ?? DEFAULT_BULK_EMAIL_DELAY_MS;
  const maxInline = options?.maxInline ?? DEFAULT_MAX_INLINE_BULK_EMAILS;
  const pooledGmail = createGmailTransporter({ pooled: true });

  let sent = 0;
  let queued = 0;
  let quotaExceeded = false;
  let quotaErrorMessage = "";

  try {
    for (let i = 0; i < pending.length; i++) {
      const r = pending[i];

      if (quotaExceeded) {
        await finalizeEmailDedupSlot({
          dedupKey: r.dedupKey,
          eventType: "NEW_EXAM",
          userId: r.id,
          toEmail: r.cleanEmail,
          subject,
          status: "QUOTA_EXCEEDED",
          errorDetail:
            quotaErrorMessage ||
            "Gmail tạm chạm giới hạn gửi trong ngày, chưa gửi thông báo.",
        });
        queued++;
        continue;
      }

      if (i >= maxInline) {
        await finalizeEmailDedupSlot({
          dedupKey: r.dedupKey,
          eventType: "NEW_EXAM",
          userId: r.id,
          toEmail: r.cleanEmail,
          subject,
          status: "SKIPPED",
          errorDetail:
            "Chờ xếp hàng gửi đều (giới hạn gửi mỗi đợt để tránh dồn thư).",
        });
        queued++;
        continue;
      }

      const claim = await claimEmailDedupSlot({
        dedupKey: r.dedupKey,
        eventType: "NEW_EXAM",
        userId: r.id,
        toEmail: r.cleanEmail,
        subject,
      });
      if (claim !== "CLAIMED") {
        continue;
      }

      const built = buildSupportEmailPair({
        subject,
        greeting: `Chào bạn ${r.fullName},`,
        paragraphs: [
          `Học phần bạn đang theo học vừa có bài kiểm tra mới: "${params.examTitle}".`,
          `Số lượt làm bài mặc định cho đề này là ${params.maxAttempts} lượt.`,
          "Bạn vui lòng đăng nhập Learn on FBU để xem và hoàn thành bài đúng thời gian.",
        ],
        details: [{ label: "Tên đăng nhập", value: r.username }],
        linkLabel: "Đường dẫn bài kiểm tra",
        linkUrl: examUrl,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });

      let delivery: RawDeliveryResult;
      if (pooledGmail) {
        try {
          const mailOptions = buildGmailMessageOptions({
            fromAddress: pooledGmail.user,
            to: r.cleanEmail,
            subject: built.subject,
            text: built.text,
            html: built.html,
          });
          const info = await pooledGmail.transporter.sendMail(mailOptions);
          delivery = {
            ok: true,
            status: "SENT",
            provider: "GMAIL",
            isQuotaExceeded: false,
            messageId: info.messageId || mailOptions.messageId,
          };
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Gmail SMTP send failed";
          const isQuota = isGmailQuotaExceededError(msg);
          delivery = {
            ok: false,
            status: isQuota ? "QUOTA_EXCEEDED" : "FAILED",
            provider: "GMAIL",
            isQuotaExceeded: isQuota,
            error: msg,
            gmailError: msg,
          };
        }
      } else {
        delivery = await deliverRawEmail({
          to: r.cleanEmail,
          subject: built.subject,
          html: built.html,
          text: built.text,
        });
      }

      await finalizeEmailDedupSlot({
        dedupKey: r.dedupKey,
        eventType: "NEW_EXAM",
        userId: r.id,
        toEmail: r.cleanEmail,
        subject: built.subject,
        status: delivery.status,
        errorDetail: delivery.error,
      });

      if (delivery.ok) {
        sent++;
      } else if (delivery.isQuotaExceeded) {
        quotaExceeded = true;
        quotaErrorMessage =
          delivery.error || "Gmail tạm chạm giới hạn gửi trong ngày.";
      }

      if (i < pending.length - 1 && !quotaExceeded && i + 1 < maxInline) {
        await sleep(delayMs);
      }
    }
  } finally {
    pooledGmail?.transporter.close();
  }

  return { attempted: eligible.length, sent, quotaExceeded, queued };
}

export async function sendLowAttemptRemainingEmail(params: {
  attemptId: string;
  studentId: string;
  examId: string;
  examTitle: string;
  remainingAttempts: number;
  dailyLimit?: number;
}): Promise<{ delivered: boolean; status: string }> {
  if (params.remainingAttempts !== 1) {
    return { delivered: false, status: "NOT_ONE_LEFT" };
  }

  const student = await prisma.user.findUnique({
    where: { id: params.studentId },
    select: {
      id: true,
      fullName: true,
      username: true,
      email: true,
      isTestAccount: true,
      emailNotificationsEnabled: true,
    },
  });
  if (!student || student.isTestAccount || !student.email) {
    return { delivered: false, status: "NO_ELIGIBLE_STUDENT" };
  }
  if (!student.emailNotificationsEnabled) {
    return { delivered: false, status: "OPTED_OUT" };
  }

  const baseUrl = getAppBaseUrl();
  const examUrl = `${baseUrl}/student/exams/${params.examId}`;
  const support = await getSupportContactLine();
  const limitLabel = params.dailyLimit
    ? `/${params.dailyLimit} lượt hôm nay`
    : " trong hôm nay";

  const built = buildSupportEmailPair({
    subject: `Nhắc nhở lượt làm bài: ${params.examTitle}`,
    greeting: `Chào bạn ${student.fullName},`,
    paragraphs: [
      `Bạn vừa hoàn thành một lượt làm bài "${params.examTitle}".`,
      `Hiện tại bạn còn 1 lượt làm bài${limitLabel} cho đề này.`,
      "Bạn nên xem lại các câu chưa đúng trước khi dùng lượt cuối hôm nay. Sang 00:00 ngày mai, số lượt làm bài sẽ được làm mới lại (không cộng dồn).",
    ],
    details: [{ label: "Tên đăng nhập", value: student.username }],
    linkLabel: "Xem lại đề và kết quả",
    linkUrl: examUrl,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: `low_attempt:${params.attemptId}`,
    eventType: "ONE_ATTEMPT_LEFT",
    userId: student.id,
    toEmail: student.email,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

export async function sendBatchExpiringSoonEmails(params?: {
  now?: Date;
  delayMs?: number;
  maxInline?: number;
}): Promise<{ checked: number; sent: number; quotaExceeded: boolean }> {
  const now = params?.now ?? new Date();
  const delayMs = params?.delayMs ?? DEFAULT_BULK_EMAIL_DELAY_MS;
  const maxInline = params?.maxInline ?? DEFAULT_MAX_INLINE_BULK_EMAILS;
  const threeDaysLater = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  const expiringEnrollments = await prisma.classEnrollment.findMany({
    where: {
      approvalStatus: "APPROVED",
      expiresAt: {
        gt: now,
        lte: threeDaysLater,
      },
      expiryReminderSentAt: null,
      student: {
        role: "STUDENT",
        status: "ACTIVE",
        isTestAccount: false,
        emailNotificationsEnabled: true,
        email: { not: null },
      },
    },
    select: {
      id: true,
      batchId: true,
      expiresAt: true,
      class: { select: { code: true, name: true } },
      student: {
        select: { id: true, fullName: true, username: true, email: true },
      },
    },
    take: Math.min(maxInline, 50),
    orderBy: { expiresAt: "asc" },
  });

  const baseUrl = getAppBaseUrl();
  const studentUrl = `${baseUrl}/student`;
  const support = await getSupportContactLine();
  let sent = 0;
  let quotaExceeded = false;

  for (let i = 0; i < expiringEnrollments.length; i++) {
    const enr = expiringEnrollments[i];
    if (!enr.expiresAt) continue;

    if (quotaExceeded) {
      break;
    }

    const expiryDateStr = enr.expiresAt.toLocaleDateString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    });
    const hoursLeft = Math.max(
      1,
      Math.round((enr.expiresAt.getTime() - now.getTime()) / (60 * 60 * 1000))
    );
    const daysText =
      hoursLeft >= 24
        ? `${Math.ceil(hoursLeft / 24)} ngày`
        : `${hoursLeft} giờ`;

    const built = buildSupportEmailPair({
      subject: `Thông báo thời hạn học phần ${enr.class.code}`,
      greeting: `Chào bạn ${enr.student.fullName},`,
      paragraphs: [
        `Đợt ôn tập học phần ${enr.class.code} (${enr.class.name}) của bạn sẽ hết hạn vào ngày ${expiryDateStr} (còn khoảng ${daysText}).`,
        "Sau ngày hết hạn, hệ thống sẽ đóng quyền làm bài mới của đợt này nhưng vẫn giữ điểm số và lịch sử bạn đã làm trước khi dọn đợt cũ.",
        "Bạn vui lòng sắp xếp hoàn thành các bài còn lại trước ngày hết hạn.",
      ],
      details: [{ label: "Tên đăng nhập", value: enr.student.username }],
      linkLabel: "Link vào học",
      linkUrl: studentUrl,
      supportZaloPhone: support.zaloPhone,
      senderEmail: support.senderEmail,
    });

    const res = await dispatchDeduplicatedEmail({
      dedupKey: `expiry_3d:${enr.id}:${enr.batchId || enr.expiresAt.toISOString().slice(0, 10)}`,
      eventType: "EXPIRING_3_DAYS",
      userId: enr.student.id,
      toEmail: enr.student.email,
      subject: built.subject,
      html: built.html,
      text: built.text,
    });

    // Chỉ đánh dấu đã nhắc khi thư thật sự được gửi thành công
    if (res.delivered) {
      await prisma.classEnrollment.update({
        where: { id: enr.id },
        data: { expiryReminderSentAt: now },
      });
      sent += 1;
    } else if (res.isQuotaExceeded) {
      quotaExceeded = true;
      break;
    }

    if (i < expiringEnrollments.length - 1) {
      await sleep(delayMs);
    }
  }

  return { checked: expiringEnrollments.length, sent, quotaExceeded };
}

export async function sendOrderCreatedEmail(params: {
  orderId: string;
  orderCode: string;
  orderType: "SINGLE_MODULE" | "BUNDLE_2_MODULES" | "EXTRA_ATTEMPTS";
  email: string | null | undefined;
  recipientName: string;
  classNameOrCode: string;
  amountVnd: number | null;
  bankInfoText?: string | null;
  userId?: string | null;
}): Promise<{ delivered: boolean; status: string; isQuotaExceeded?: boolean }> {
  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const amountText =
    typeof params.amountVnd === "number" && params.amountVnd > 0
      ? `${params.amountVnd.toLocaleString("vi-VN")}đ`
      : "Theo hướng dẫn lớp";
  const packageLabel =
    params.orderType === "EXTRA_ATTEMPTS"
      ? `Thêm lượt làm bài (${params.classNameOrCode})`
      : params.orderType === "BUNDLE_2_MODULES"
      ? `2 học phần (${params.classNameOrCode})`
      : `Học phần ${params.classNameOrCode}`;

  const details: Array<{ label: string; value: string }> = [
    { label: "Mã đơn", value: params.orderCode },
    { label: "Gói đăng ký", value: packageLabel },
    { label: "Số tiền", value: amountText },
    { label: "Nội dung chuyển khoản", value: params.orderCode },
    ...(params.bankInfoText
      ? [{ label: "Thông tin nhận", value: params.bankInfoText }]
      : []),
  ];

  const built = buildSupportEmailPair({
    subject: `Xác nhận tạo đơn ${params.orderCode} trên Learn on FBU`,
    greeting: `Chào bạn ${params.recipientName},`,
    paragraphs: [
      `Hệ thống đã ghi nhận đơn đăng ký ${params.orderCode} của bạn trên Learn on FBU.`,
      "Sau khi hoàn tất chuyển khoản đúng nội dung mã đơn, hệ thống sẽ xác nhận và mở lớp cho bạn. Bạn cũng có thể mở lại đơn trên trang chủ bằng mã đơn này.",
    ],
    details,
    linkLabel: "Trang chủ Learn on FBU",
    linkUrl: baseUrl,
    footerNote:
      "Lưu lại mã đơn và dùng đúng email này nếu cần tra cứu lại đơn trên thiết bị khác.",
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: `order_created:${params.orderId}`,
    eventType: "ORDER_CREATED",
    userId: params.userId ?? null,
    toEmail: params.email,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

export async function sendOrderConfirmedEmail(params: {
  orderId: string;
  orderCode: string;
  orderType: "SINGLE_MODULE" | "BUNDLE_2_MODULES" | "EXTRA_ATTEMPTS";
  userId?: string | null;
  email: string | null | undefined;
  recipientName: string;
  username?: string | null;
  classNameOrCode: string;
  amountVnd?: number | null;
  extraAttemptsGranted?: number;
  expiresAt?: Date | null;
}): Promise<{ delivered: boolean; status: string; isQuotaExceeded?: boolean }> {
  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const isFree = params.amountVnd === 0;
  const expiryText = params.expiresAt
    ? `Hạn đợt học tập hiện tại đến hết ngày ${params.expiresAt.toLocaleDateString(
        "vi-VN",
        { timeZone: "Asia/Ho_Chi_Minh" }
      )}.`
    : `Hiệu lực theo đợt học hiện tại (khoảng ${DEFAULT_BATCH_DAYS} ngày).`;

  const displayRecipientName =
    params.recipientName && params.recipientName !== "Khách chờ thanh toán"
      ? params.recipientName
      : params.username || "bạn";

  const paragraphs =
    params.orderType === "EXTRA_ATTEMPTS"
      ? [
          `Đơn ${params.orderCode} đã được xác nhận. Hệ thống đã cộng thêm ${
            params.extraAttemptsGranted || 3
          } lượt làm bài cho bạn.`,
          expiryText,
        ]
      : params.username
      ? [
          isFree
            ? `Đăng ký ${params.orderCode} đã được xác nhận và mở lớp ${params.classNameOrCode}.`
            : `Đơn ${params.orderCode} đã được xác nhận và mở lớp ${params.classNameOrCode}.`,
          expiryText,
        ]
      : [
          `Đơn ${params.orderCode} cho lớp ${params.classNameOrCode} đã được xác nhận.`,
          "Nếu chưa nhận tài khoản vào lớp, bạn mở lại đơn trên trang chủ bằng mã đơn để tạo hoặc gắn tài khoản học tập.",
          expiryText,
        ];

  const details: Array<{ label: string; value: string }> = [
    { label: "Mã đơn", value: params.orderCode },
    { label: "Học phần", value: params.classNameOrCode },
    ...(params.username
      ? [{ label: "Tên đăng nhập", value: params.username }]
      : []),
  ];

  const built = buildSupportEmailPair({
    subject: isFree
      ? `Xác nhận vào lớp ${params.classNameOrCode} trên Learn on FBU`
      : `Xác nhận đơn ${params.orderCode} trên Learn on FBU`,
    greeting: `Chào bạn ${displayRecipientName},`,
    paragraphs,
    details,
    linkLabel: params.username ? "Link vào học" : "Trang chủ Learn on FBU",
    linkUrl: params.username ? `${baseUrl}/student` : baseUrl,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: `order_confirmed:${params.orderId}`,
    eventType: "ORDER_CONFIRMED",
    userId: params.userId ?? null,
    toEmail: params.email,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

/**
 * Tìm Gmail đã lưu đáng tin cậy của tài khoản: ưu tiên `User.email` trong hồ sơ,
 * nếu trống thì lấy email liên hệ hợp lệ từ đơn mua tài liệu đã xác nhận gắn với tài khoản.
 */
export async function resolveUserSavedGmail(
  userId: string,
  profileEmail?: string | null
): Promise<string | null> {
  const direct = normalizeOptionalEmail(profileEmail);
  if (direct) return direct;

  const orders = await prisma.classMaterialOrder.findMany({
    where: {
      userId,
      status: { not: "CANCELLED" },
      OR: [{ paymentConfirmed: true }, { status: "CONFIRMED" }],
    },
    orderBy: [
      { reviewedAt: "desc" },
      { fulfilledAt: "desc" },
      { createdAt: "desc" },
    ],
    select: { buyerContact: true },
    take: 10,
  });

  for (const ord of orders) {
    const extracted = extractEmailFromContact(ord.buyerContact);
    if (extracted) return extracted;
  }
  return null;
}

/**
 * Gửi email cấp mật khẩu tạm thời (khi sinh viên quên mật khẩu hoặc Admin đặt lại).
 * Không đưa mật khẩu tạm vào subject hay bản ghi EmailNotificationLog.
 */
export async function sendPasswordResetTempEmail(params: {
  userId: string;
  email: string;
  fullName: string;
  username: string;
  tempPassword: string;
  source: "SELF_SERVICE" | "ADMIN_RESET";
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return {
      delivered: false,
      status: "NO_EMAIL",
      isQuotaExceeded: false,
      error: "Địa chỉ email không hợp lệ.",
    };
  }

  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const support = await getSupportContactLine();
  const issuedAtVn = formatVietnamDateTime(new Date());
  const sourceLabel =
    params.source === "ADMIN_RESET"
      ? "Quản trị viên Learn on FBU đã cấp lại mật khẩu tạm mới cho tài khoản của bạn."
      : "Hệ thống đã nhận yêu cầu đặt lại mật khẩu cho tài khoản Learn on FBU của bạn.";

  const built = buildSupportEmailPair({
    subject: "Mật khẩu tạm tài khoản Learn on FBU của bạn",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      sourceLabel,
      `Thời điểm cấp (giờ Việt Nam): ${issuedAtVn}.`,
      "Dưới đây là thông tin đăng nhập tạm thời. Các phiên đăng nhập cũ trên thiết bị khác đã được đăng xuất.",
    ],
    details: [
      { label: "Tên đăng nhập", value: params.username },
      { label: "Mật khẩu tạm", value: params.tempPassword },
    ],
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Hướng dẫn đổi mật khẩu lần đầu: Sau khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ chuyển bạn tới màn hình đổi mật khẩu. Vui lòng đặt mật khẩu mới tối thiểu 8 ký tự (gồm chữ hoa, chữ thường và số).",
      "Nếu bạn không gửi yêu cầu này, vui lòng liên hệ hỗ trợ để được kiểm tra tài khoản.",
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });

  await prisma.emailNotificationLog
    .create({
      data: {
        dedupKey: `pw_reset:${params.source}:${params.userId}:${Date.now()}:${crypto
          .randomUUID()
          .slice(0, 8)}`,
        eventType: "PASSWORD_RESET_TEMP",
        userId: params.userId,
        toEmail: cleanEmail,
        subject: built.subject,
        status: delivery.status,
        errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
      },
    })
    .catch(() => null);

  return {
    delivered: delivery.ok,
    status: delivery.status,
    isQuotaExceeded: delivery.isQuotaExceeded,
    error: delivery.error,
  };
}

/**
 * Gửi email cấp tài khoản tự động cho khách đăng ký học phần.
 * Chống gửi trùng theo (orderCode + userId) và không lưu mật khẩu tạm vào log.
 */
export async function sendGuestAccountIssuedEmail(params: {
  userId: string;
  email: string;
  fullName: string;
  username: string;
  tempPassword: string;
  orderCode: string;
  classNameOrCode: string;
  amountVnd?: number | null;
  expiresAt?: Date | null;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return {
      delivered: false,
      status: "NO_EMAIL",
      isQuotaExceeded: false,
      error: "Địa chỉ email không hợp lệ.",
    };
  }

  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const support = await getSupportContactLine();
  const expiryText = params.expiresAt
    ? `Thời hạn học tập đợt hiện tại đến hết ngày ${params.expiresAt.toLocaleDateString(
        "vi-VN",
        { timeZone: "Asia/Ho_Chi_Minh" }
      )}.`
    : `Hiệu lực theo đợt học hiện tại (khoảng ${DEFAULT_BATCH_DAYS} ngày).`;

  const built = buildSupportEmailPair({
    subject: "Thông tin tài khoản Learn on FBU của bạn",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Hệ thống đã tạo tài khoản học tập Learn on FBU cho bạn từ đăng ký ${params.orderCode} và mở lớp ${params.classNameOrCode}.`,
      expiryText,
    ],
    details: [
      { label: "Tên đăng nhập", value: params.username },
      { label: "Mật khẩu tạm", value: params.tempPassword },
      { label: "Lớp đã mở", value: params.classNameOrCode },
    ],
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Hướng dẫn đổi mật khẩu lần đầu: Sau khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ yêu cầu bạn đổi sang mật khẩu cá nhân mới (tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số) trước khi vào học.",
      "Vui lòng không chia sẻ thông tin đăng nhập cho người khác.",
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const dedupKey = `guest_account_issued:${params.orderCode}:${params.userId}`;
  const claim = await claimEmailDedupSlot({
    dedupKey,
    eventType: "ORDER_CONFIRMED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
  });

  if (claim === "ALREADY_SENT") {
    return { delivered: true, status: "ALREADY_SENT", isQuotaExceeded: false };
  }
  if (claim === "IN_PROGRESS") {
    return { delivered: false, status: "IN_PROGRESS", isQuotaExceeded: false };
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });

  await finalizeEmailDedupSlot({
    dedupKey,
    eventType: "ORDER_CONFIRMED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    status: delivery.status,
    errorDetail: delivery.error,
  });

  return {
    delivered: delivery.ok,
    status: delivery.status,
    isQuotaExceeded: delivery.isQuotaExceeded,
    error: delivery.error,
  };
}

export interface AdminCreatedAccountEmailInput {
  userId: string;
  email: string;
  fullName: string;
  username: string;
  tempPassword: string;
  role: "STUDENT" | "TEACHER" | "ADMIN";
  major?: string | null;
  classLabels?: string[];
}

function buildAdminCreatedAccountEmailContent(
  params: AdminCreatedAccountEmailInput,
  support: { zaloPhone: string; senderEmail: string | null }
): { subject: string; html: string; text: string } {
  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const roleLabel =
    params.role === "TEACHER"
      ? "Giảng viên"
      : params.role === "ADMIN"
      ? "Quản trị viên"
      : "Sinh viên";
  const classesText =
    params.classLabels && params.classLabels.length > 0
      ? params.classLabels.join(", ")
      : null;

  const subject =
    params.role === "STUDENT"
      ? "Thông tin tài khoản Learn on FBU của bạn"
      : `Thông tin tài khoản ${roleLabel} Learn on FBU của bạn`;

  const details: Array<{ label: string; value: string }> = [
    { label: "Tên đăng nhập", value: params.username },
    { label: "Mật khẩu tạm", value: params.tempPassword },
    ...(params.major ? [{ label: "Ngành học", value: params.major }] : []),
    ...(classesText ? [{ label: "Lớp học phần", value: classesText }] : []),
  ];

  return buildSupportEmailPair({
    subject,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      params.role === "STUDENT" && classesText
        ? "Đăng ký thành công! Tài khoản Learn on FBU của bạn đã được tạo, duyệt và xếp vào lớp — bạn có thể đăng nhập vào học ngay."
        : `Tài khoản Learn on FBU (${roleLabel}) của bạn đã được tạo và sẵn sàng sử dụng.`,
      "Dưới đây là thông tin đăng nhập lần đầu của bạn:",
    ],
    details,
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Hướng dẫn đổi mật khẩu lần đầu: Khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ chuyển bạn tới màn hình đổi mật khẩu mới (tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số) để bảo vệ tài khoản.",
      "Vui lòng không chia sẻ mật khẩu cho người khác.",
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });
}

/**
 * Gửi email cấp tài khoản khi tạo tài khoản mới (từ Admin hoặc Google Form).
 * Có khóa chống gửi trùng theo userId và không lưu mật khẩu tạm vào log.
 */
export async function sendAdminCreatedAccountEmail(
  params: AdminCreatedAccountEmailInput
): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded: boolean;
  skippedDuplicate?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return {
      delivered: false,
      status: "NO_EMAIL",
      isQuotaExceeded: false,
    };
  }

  const dedupKey = `admin_user_created:${params.userId}`;
  const support = await getSupportContactLine();
  const { subject, html, text } = buildAdminCreatedAccountEmailContent(
    params,
    support
  );

  const claim = await claimEmailDedupSlot({
    dedupKey,
    eventType: "ADMIN_ACCOUNT_CREATED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject,
  });

  if (claim === "ALREADY_SENT") {
    return {
      delivered: true,
      status: "ALREADY_SENT",
      isQuotaExceeded: false,
      skippedDuplicate: true,
    };
  }
  if (claim === "IN_PROGRESS") {
    return {
      delivered: false,
      status: "IN_PROGRESS",
      isQuotaExceeded: false,
      skippedDuplicate: true,
    };
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject,
    html,
    text,
  });

  await finalizeEmailDedupSlot({
    dedupKey,
    eventType: "ADMIN_ACCOUNT_CREATED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject,
    status: delivery.status,
    errorDetail: delivery.error,
  });

  return {
    delivered: delivery.ok,
    status: delivery.status,
    isQuotaExceeded: delivery.isQuotaExceeded,
    error: delivery.error,
  };
}

/**
 * Gửi email cấp tài khoản hàng loạt khi Admin import từ Excel/CSV.
 * Gửi tuần tự từng thư kèm khoảng nghỉ đều (tránh dồn thư) và dừng ngay nếu Gmail chạm giới hạn ngày.
 */
export async function sendBulkAdminCreatedAccountEmails(
  items: AdminCreatedAccountEmailInput[],
  options?: { delayMs?: number; maxInline?: number }
): Promise<
  Map<
    string,
    {
      delivered: boolean;
      status: string;
      isQuotaExceeded?: boolean;
      error?: string;
    }
  >
> {
  const results = new Map<
    string,
    {
      delivered: boolean;
      status: string;
      isQuotaExceeded?: boolean;
      error?: string;
    }
  >();
  if (items.length === 0) return results;

  const support = await getSupportContactLine();
  const configured = isEmailTransportConfigured();
  if (!configured) {
    for (const item of items) {
      const cleanEmail = normalizeOptionalEmail(item.email);
      if (!cleanEmail) {
        results.set(item.userId, { delivered: false, status: "NO_EMAIL" });
        continue;
      }
      const { subject } = buildAdminCreatedAccountEmailContent(item, support);
      await finalizeEmailDedupSlot({
        dedupKey: `admin_user_created:${item.userId}`,
        eventType: "ADMIN_ACCOUNT_CREATED",
        userId: item.userId,
        toEmail: cleanEmail,
        subject,
        status: "SKIPPED",
        errorDetail: "Chưa cấu hình GMAIL_USER/GMAIL_APP_PASSWORD trên máy chủ.",
      });
      results.set(item.userId, {
        delivered: false,
        status: "SKIPPED",
        error: "Chưa cấu hình GMAIL_USER/GMAIL_APP_PASSWORD trên máy chủ.",
      });
    }
    return results;
  }

  const delayMs = options?.delayMs ?? DEFAULT_BULK_EMAIL_DELAY_MS;
  const maxInline = options?.maxInline ?? DEFAULT_MAX_INLINE_BULK_EMAILS;
  const pooledGmail = createGmailTransporter({ pooled: true });

  let quotaExceeded = false;
  let quotaError = "";
  let sentAttemptIndex = 0;

  try {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const cleanEmail = normalizeOptionalEmail(item.email);
      if (!cleanEmail) {
        results.set(item.userId, { delivered: false, status: "NO_EMAIL" });
        continue;
      }

      const dedupKey = `admin_user_created:${item.userId}`;
      const { subject, html, text } = buildAdminCreatedAccountEmailContent(
        item,
        support
      );

      if (quotaExceeded) {
        const msg =
          quotaError ||
          "Gmail tạm chạm giới hạn gửi trong ngày, cần gửi lại sau.";
        await finalizeEmailDedupSlot({
          dedupKey,
          eventType: "ADMIN_ACCOUNT_CREATED",
          userId: item.userId,
          toEmail: cleanEmail,
          subject,
          status: "QUOTA_EXCEEDED",
          errorDetail: msg,
        });
        results.set(item.userId, {
          delivered: false,
          status: "QUOTA_EXCEEDED",
          isQuotaExceeded: true,
          error: msg,
        });
        continue;
      }

      if (sentAttemptIndex >= maxInline) {
        const msg =
          "Chờ xếp hàng gửi đều (giới hạn mỗi lượt để tránh dồn thư Gmail).";
        await finalizeEmailDedupSlot({
          dedupKey,
          eventType: "ADMIN_ACCOUNT_CREATED",
          userId: item.userId,
          toEmail: cleanEmail,
          subject,
          status: "SKIPPED",
          errorDetail: msg,
        });
        results.set(item.userId, {
          delivered: false,
          status: "SKIPPED",
          error: msg,
        });
        continue;
      }

      const claim = await claimEmailDedupSlot({
        dedupKey,
        eventType: "ADMIN_ACCOUNT_CREATED",
        userId: item.userId,
        toEmail: cleanEmail,
        subject,
      });
      if (claim === "ALREADY_SENT") {
        results.set(item.userId, { delivered: true, status: "ALREADY_SENT" });
        continue;
      }
      if (claim === "IN_PROGRESS") {
        results.set(item.userId, { delivered: false, status: "IN_PROGRESS" });
        continue;
      }

      sentAttemptIndex++;
      let delivery: RawDeliveryResult;
      if (pooledGmail) {
        try {
          const mailOptions = buildGmailMessageOptions({
            fromAddress: pooledGmail.user,
            to: cleanEmail,
            subject,
            text,
            html,
          });
          const info = await pooledGmail.transporter.sendMail(mailOptions);
          delivery = {
            ok: true,
            status: "SENT",
            provider: "GMAIL",
            isQuotaExceeded: false,
            messageId: info.messageId || mailOptions.messageId,
          };
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Gmail SMTP send failed";
          const isQuota = isGmailQuotaExceededError(msg);
          delivery = {
            ok: false,
            status: isQuota ? "QUOTA_EXCEEDED" : "FAILED",
            provider: "GMAIL",
            isQuotaExceeded: isQuota,
            error: msg,
            gmailError: msg,
          };
        }
      } else {
        delivery = await deliverRawEmail({
          to: cleanEmail,
          subject,
          html,
          text,
        });
      }

      await finalizeEmailDedupSlot({
        dedupKey,
        eventType: "ADMIN_ACCOUNT_CREATED",
        userId: item.userId,
        toEmail: cleanEmail,
        subject,
        status: delivery.status,
        errorDetail: delivery.error,
      });

      results.set(item.userId, {
        delivered: delivery.ok,
        status: delivery.status,
        isQuotaExceeded: delivery.isQuotaExceeded,
        error: delivery.error,
      });

      if (delivery.isQuotaExceeded) {
        quotaExceeded = true;
        quotaError =
          delivery.error || "Gmail tạm chạm giới hạn gửi trong ngày.";
      } else if (i < items.length - 1 && sentAttemptIndex < maxInline) {
        await sleep(delayMs);
      }
    }
  } finally {
    pooledGmail?.transporter.close();
  }

  return results;
}

export async function testEmailDelivery(toEmail: string): Promise<{
  ok: boolean;
  status: string;
  provider?: "GMAIL" | "RESEND" | "NONE";
  gmailConfigured: boolean;
  resendConfigured: boolean;
  isQuotaExceeded?: boolean;
  error?: string;
  gmailError?: string;
  resendError?: string;
  messageId?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(toEmail);
  const gmailConfigured = Boolean(getGmailCredentials());
  const resendConfigured = Boolean(process.env.RESEND_API_KEY?.trim());

  if (!cleanEmail) {
    return {
      ok: false,
      status: "INVALID_EMAIL",
      gmailConfigured,
      resendConfigured,
      error: "Địa chỉ email không hợp lệ.",
    };
  }

  const nowStr = formatVietnamDateTime(new Date());
  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();

  const built = buildSupportEmailPair({
    subject: "Thư kiểm tra gửi email Learn on FBU",
    greeting: "Chào Quản trị viên Learn on FBU,",
    paragraphs: [
      "Đây là thư kiểm tra kết nối gửi email từ hệ thống Learn on FBU.",
      `Thời điểm gửi (giờ Việt Nam): ${nowStr}.`,
      "Nếu bạn thấy thư này hiển thị đúng dấu tiếng Việt và có đầy đủ thông tin người gửi, cấu hình gửi email đang hoạt động bình thường.",
    ],
    linkLabel: "Link đăng nhập",
    linkUrl: `${baseUrl}/login`,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });

  await prisma.emailNotificationLog
    .create({
      data: {
        dedupKey: `test_email:${Date.now()}:${crypto
          .randomBytes(3)
          .toString("hex")}`,
        eventType: "SYSTEM_TEST",
        userId: null,
        toEmail: cleanEmail,
        subject: built.subject,
        status: delivery.status,
        errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
      },
    })
    .catch(() => null);

  return {
    ok: delivery.ok,
    status: delivery.status,
    provider: delivery.provider,
    gmailConfigured,
    resendConfigured,
    isQuotaExceeded: delivery.isQuotaExceeded,
    error: delivery.error,
    gmailError: delivery.gmailError,
    resendError: delivery.resendError,
    messageId: delivery.messageId,
  };
}

/**
 * Gửi email thông báo chính thức từ quản trị viên Learn on FBU (hỗ trợ dedupKey chống gửi trùng).
 */
export async function sendAdminNoticeEmail(params: {
  toEmail: string;
  subject: string;
  title: string;
  greeting: string;
  paragraphs: string[];
  extraTitle?: string;
  extraItems?: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
  dedupKey?: string;
  userId?: string | null;
}): Promise<{
  ok: boolean;
  status: string;
  provider?: "GMAIL" | "RESEND" | "NONE";
  messageId?: string;
  isQuotaExceeded?: boolean;
  error?: string;
  skippedDuplicate: boolean;
}> {
  const cleanEmail = normalizeOptionalEmail(params.toEmail);
  if (!cleanEmail) {
    return {
      ok: false,
      status: "INVALID_EMAIL",
      error: "Địa chỉ email không hợp lệ.",
      skippedDuplicate: false,
    };
  }

  const support = await getSupportContactLine();
  const extraItems = (params.extraItems || []).filter(
    (item) => item.trim().length > 0
  );
  const details = extraItems.map((item, idx) => ({
    label: params.extraTitle?.trim()
      ? idx === 0
        ? params.extraTitle.trim()
        : `Mục ${idx + 1}`
      : `Chi tiết ${idx + 1}`,
    value: item.trim(),
  }));

  const built = buildSupportEmailPair({
    subject: params.subject,
    greeting: params.greeting,
    paragraphs: [
      ...(params.title.trim() ? [params.title.trim()] : []),
      ...params.paragraphs,
    ],
    details: details.length > 0 ? details : undefined,
    linkLabel: params.ctaLabel?.trim() || "Đường dẫn truy cập",
    linkUrl: params.ctaUrl?.trim() || undefined,
    footerNote: params.footerNote?.trim() || undefined,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const cleanDedupKey = params.dedupKey?.trim() || undefined;
  if (cleanDedupKey) {
    const claim = await claimEmailDedupSlot({
      dedupKey: cleanDedupKey,
      eventType: "ADMIN_NOTICE",
      userId: params.userId || null,
      toEmail: cleanEmail,
      subject: built.subject,
    });
    if (claim === "ALREADY_SENT") {
      return {
        ok: true,
        status: "ALREADY_SENT",
        provider: "GMAIL",
        skippedDuplicate: true,
      };
    }
    if (claim === "IN_PROGRESS") {
      return {
        ok: false,
        status: "IN_PROGRESS",
        error: "Thư thông báo này đang được gửi, vui lòng không bấm lặp lại.",
        skippedDuplicate: true,
      };
    }
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });

  if (cleanDedupKey) {
    await finalizeEmailDedupSlot({
      dedupKey: cleanDedupKey,
      eventType: "ADMIN_NOTICE",
      userId: params.userId || null,
      toEmail: cleanEmail,
      subject: built.subject,
      status: delivery.status,
      errorDetail: delivery.error,
    });
  } else {
    await prisma.emailNotificationLog
      .create({
        data: {
          dedupKey: `admin_notice:${Date.now()}:${crypto
            .randomBytes(4)
            .toString("hex")}`,
          eventType: "ADMIN_NOTICE",
          userId: params.userId || null,
          toEmail: cleanEmail,
          subject: built.subject,
          status: delivery.status,
          errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
        },
      })
      .catch(() => null);
  }

  return {
    ok: delivery.ok,
    status: delivery.status,
    provider: delivery.provider,
    messageId: delivery.messageId,
    isQuotaExceeded: delivery.isQuotaExceeded,
    error: delivery.error,
    skippedDuplicate: false,
  };
}

/**
 * Gửi lại thông tin đăng nhập cho sinh viên đã được tạo tài khoản từ Google Form
 * nhưng trước đó chưa nhận được email.
 * Có khóa nguyên tử chống gửi trùng khi bấm gửi lại liên tục.
 */
export async function sendGoogleFormResendCredentialsEmail(params: {
  userId: string;
  toEmail: string;
  fullName: string;
  username: string;
  tempPassword: string;
  classLabels: string[];
}): Promise<{
  ok: boolean;
  status: string;
  provider?: "GMAIL" | "RESEND" | "NONE";
  messageId?: string;
  isQuotaExceeded: boolean;
  skippedDuplicate?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.toEmail);
  if (!cleanEmail) {
    return {
      ok: false,
      status: "INVALID_EMAIL",
      isQuotaExceeded: false,
      error: "Địa chỉ Gmail không hợp lệ.",
    };
  }

  const priorAccountMail = await hasExistingAccountCredentialEmail(params.userId);
  if (priorAccountMail === "SENT") {
    return {
      ok: true,
      status: "ALREADY_SENT",
      isQuotaExceeded: false,
      skippedDuplicate: true,
    };
  }
  if (priorAccountMail === "IN_PROGRESS") {
    return {
      ok: false,
      status: "IN_PROGRESS",
      isQuotaExceeded: false,
      skippedDuplicate: true,
      error: "Hệ thống đang gửi thư cho sinh viên này, vui lòng chờ vài giây.",
    };
  }

  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const support = await getSupportContactLine();
  const classSummary =
    params.classLabels.filter((c) => c.trim().length > 0).join(", ") ||
    "Theo lớp đã đăng ký trên Google Form";

  const built = buildSupportEmailPair({
    subject: "Thông tin tài khoản Learn on FBU của bạn (gửi lại)",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      "Learn on FBU xin lỗi vì thư thông tin tài khoản đến chậm hơn dự kiến.",
      "Do trước đó hệ thống chạm giới hạn gửi trong ngày của Gmail nên thư chưa tới hộp thư của bạn. Tài khoản của bạn vẫn còn nguyên trên hệ thống và không bị khóa.",
      "Dưới đây là thông tin đăng nhập của bạn:",
    ],
    details: [
      { label: "Tên đăng nhập", value: params.username },
      { label: "Mật khẩu tạm", value: params.tempPassword },
      { label: "Lớp học phần", value: classSummary },
    ],
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Hướng dẫn đổi mật khẩu lần đầu: Sau khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ mở màn hình đổi mật khẩu. Bạn đặt mật khẩu mới tối thiểu 8 ký tự (gồm chữ hoa, chữ thường và số) để vào học.",
      "Bạn không cần điền lại Google Form để tránh trùng lặp. Vui lòng không chia sẻ mật khẩu cho người khác.",
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const dedupKey = `gf_resend_cred:${params.userId}`;
  const claim = await claimEmailDedupSlot({
    dedupKey,
    eventType: "GOOGLE_FORM_RESEND_CREDENTIALS",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
  });
  if (claim === "ALREADY_SENT") {
    return {
      ok: true,
      status: "ALREADY_SENT",
      isQuotaExceeded: false,
      skippedDuplicate: true,
    };
  }
  if (claim === "IN_PROGRESS") {
    return {
      ok: false,
      status: "IN_PROGRESS",
      isQuotaExceeded: false,
      skippedDuplicate: true,
      error: "Hệ thống đang gửi thư cho sinh viên này, vui lòng chờ vài giây.",
    };
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });

  const rawError = delivery.gmailError || delivery.error || "";
  const isQuotaExceeded =
    delivery.isQuotaExceeded || isGmailQuotaExceededError(rawError);
  const okViaGmail = delivery.ok && delivery.provider === "GMAIL";
  const finalStatus: Exclude<EmailDeliveryStatus, "SENDING"> = okViaGmail
    ? "SENT"
    : isQuotaExceeded
    ? "QUOTA_EXCEEDED"
    : delivery.status === "SKIPPED"
    ? "SKIPPED"
    : "FAILED";

  await finalizeEmailDedupSlot({
    dedupKey,
    eventType: "GOOGLE_FORM_RESEND_CREDENTIALS",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    status: finalStatus,
    errorDetail: okViaGmail
      ? null
      : rawError || `Provider=${delivery.provider || "NONE"}`,
  });

  return {
    ok: okViaGmail,
    status: finalStatus,
    provider: delivery.provider,
    messageId: delivery.messageId,
    isQuotaExceeded,
    error: okViaGmail ? undefined : rawError || undefined,
  };
}

/**
 * Gửi email thông tin tài khoản cho các đăng ký bị ảnh hưởng khi web tạm dừng (HTTP 402)
 * hoặc lỗi máy chủ tạm thời. Chống gửi trùng tuyệt đối theo userId.
 */
export async function sendGoogleFormRecoveryAccountEmail(params: {
  userId: string;
  toEmail: string;
  fullName: string;
  username: string;
  tempPassword: string;
  classLabels: string[];
}): Promise<{
  ok: boolean;
  status: string;
  provider?: "GMAIL" | "RESEND" | "NONE";
  messageId?: string;
  isQuotaExceeded: boolean;
  skippedDuplicate?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.toEmail);
  if (!cleanEmail) {
    return {
      ok: false,
      status: "INVALID_EMAIL",
      isQuotaExceeded: false,
      error: "Địa chỉ Gmail không hợp lệ.",
    };
  }

  const priorAccountMail = await hasExistingAccountCredentialEmail(params.userId);
  if (priorAccountMail === "SENT") {
    return {
      ok: true,
      status: "ALREADY_SENT",
      isQuotaExceeded: false,
      skippedDuplicate: true,
    };
  }
  if (priorAccountMail === "IN_PROGRESS") {
    return {
      ok: false,
      status: "IN_PROGRESS",
      isQuotaExceeded: false,
      skippedDuplicate: true,
      error: "Hệ thống đang gửi thư cho sinh viên này, vui lòng chờ vài giây.",
    };
  }

  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const support = await getSupportContactLine();
  const classSummary =
    params.classLabels.filter((c) => c.trim().length > 0).join(", ") ||
    "Theo lớp đã đăng ký trên Google Form";

  const built = buildSupportEmailPair({
    subject: "Thông tin tài khoản Learn on FBU của bạn",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      "Learn on FBU xin lỗi vì trước đó website tạm gián đoạn nên lượt đăng ký của bạn chưa được xử lý ngay.",
      "Hiện tài khoản Learn on FBU của bạn đã được tạo đầy đủ và xếp vào lớp bạn đã đăng ký trên Google Form.",
    ],
    details: [
      { label: "Tên đăng nhập", value: params.username },
      { label: "Mật khẩu tạm", value: params.tempPassword },
      { label: "Lớp học phần", value: classSummary },
    ],
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Hướng dẫn đổi mật khẩu lần đầu: Sau khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ yêu cầu bạn đổi sang mật khẩu mới (tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số).",
      "Bạn không cần điền lại Google Form. Vui lòng không chia sẻ mật khẩu cho người khác.",
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const dedupKey = `gf_recovery_402:${params.userId}`;
  const claim = await claimEmailDedupSlot({
    dedupKey,
    eventType: "GOOGLE_FORM_RECOVERY_402",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
  });
  if (claim === "ALREADY_SENT") {
    return {
      ok: true,
      status: "ALREADY_SENT",
      isQuotaExceeded: false,
      skippedDuplicate: true,
    };
  }
  if (claim === "IN_PROGRESS") {
    return {
      ok: false,
      status: "IN_PROGRESS",
      isQuotaExceeded: false,
      skippedDuplicate: true,
      error: "Hệ thống đang gửi thư cho sinh viên này, vui lòng chờ vài giây.",
    };
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });

  const rawError = delivery.gmailError || delivery.error || "";
  const isQuotaExceeded =
    delivery.isQuotaExceeded || isGmailQuotaExceededError(rawError);
  const finalStatus: Exclude<EmailDeliveryStatus, "SENDING"> = delivery.ok
    ? "SENT"
    : isQuotaExceeded
    ? "QUOTA_EXCEEDED"
    : delivery.status === "SKIPPED"
    ? "SKIPPED"
    : "FAILED";

  await finalizeEmailDedupSlot({
    dedupKey,
    eventType: "GOOGLE_FORM_RECOVERY_402",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    status: finalStatus,
    errorDetail: delivery.ok
      ? null
      : rawError || `Provider=${delivery.provider || "NONE"}`,
  });

  return {
    ok: delivery.ok,
    status: finalStatus,
    provider: delivery.provider,
    messageId: delivery.messageId,
    isQuotaExceeded,
    error: delivery.ok ? undefined : rawError || undefined,
  };
}

/**
 * Thư đầu tiên khi sinh viên gửi đăng ký (Google Form / Web / Lớp miễn phí):
 * CHỈ báo đã nhận đăng ký và đang chờ Admin/giáo viên duyệt.
 * TUYỆT ĐỐI không gửi mật khẩu và không báo "vào lớp thành công".
 */
export async function sendRegistrationReceivedPendingEmail(params: {
  dedupKey: string;
  userId?: string | null;
  email: string | null | undefined;
  fullName: string;
  username?: string | null;
  classLabels?: string[];
  sourceLabel?: string;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return { delivered: false, status: "NO_EMAIL" };
  }

  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const classSummary = (params.classLabels || [])
    .map((c) => c.trim())
    .filter(Boolean)
    .join(", ");

  const details: Array<{ label: string; value: string }> = [];
  if (params.username) {
    details.push({ label: "MSSV / Mã đăng nhập", value: params.username });
  }
  if (classSummary) {
    details.push({ label: "Lớp đăng ký", value: classSummary });
  }
  if (params.sourceLabel) {
    details.push({ label: "Nguồn đăng ký", value: params.sourceLabel });
  }
  details.push({
    label: "Trạng thái",
    value: "Đang chờ Admin / giáo viên duyệt",
  });

  const built = buildSupportEmailPair({
    subject: "Đã nhận đăng ký Learn on FBU — Đang chờ duyệt",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      "Learn on FBU đã nhận được yêu cầu đăng ký của bạn.",
      "Hiện tài khoản và/hoặc yêu cầu vào lớp của bạn đang ở trạng thái CHỜ DUYỆT. Bạn chưa thể vào lớp hoặc làm bài cho đến khi Admin hoặc giáo viên phụ trách lớp phê duyệt.",
      "Sau khi được duyệt, hệ thống sẽ gửi Gmail xác nhận (và mật khẩu tạm nếu là tài khoản mới). Nếu chưa được duyệt, bạn cũng sẽ nhận được thông báo lý do qua Gmail.",
    ],
    details,
    linkLabel: "Trang chủ Learn on FBU",
    linkUrl: baseUrl,
    afterParagraphs: [
      `Nếu cần kiểm tra nhanh hoặc hỗ trợ thêm, vui lòng liên hệ CSKH/Zalo: ${support.zaloPhone}.`,
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "REGISTRATION_PENDING",
    userId: params.userId ?? null,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

/**
 * Thư khi lớp có giá/NCKH đã ghi nhận thanh toán thành công nhưng CHƯA mở lớp vì chờ duyệt.
 */
export async function sendPaymentReceivedPendingApprovalEmail(params: {
  orderId: string;
  orderCode: string;
  userId?: string | null;
  email: string | null | undefined;
  recipientName: string;
  classNameOrCode: string;
  amountVnd?: number | null;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const amountText =
    typeof params.amountVnd === "number" && params.amountVnd > 0
      ? `${params.amountVnd.toLocaleString("vi-VN")}đ`
      : "Đã ghi nhận";

  const built = buildSupportEmailPair({
    subject: `Đã ghi nhận thanh toán đơn ${params.orderCode} — Chờ duyệt mở lớp`,
    greeting: `Chào bạn ${params.recipientName},`,
    paragraphs: [
      `Hệ thống đã ghi nhận thanh toán thành công cho đơn ${params.orderCode} (${params.classNameOrCode}).`,
      "Theo quy định mới, lớp học phần sẽ được mở sau khi Admin hoặc giáo viên phụ trách lớp phê duyệt. Đơn và lịch sử thanh toán của bạn được lưu giữ đầy đủ để đối chiếu.",
      "Bạn sẽ nhận được Gmail xác nhận ngay khi yêu cầu được duyệt.",
    ],
    details: [
      { label: "Mã đơn", value: params.orderCode },
      { label: "Học phần", value: params.classNameOrCode },
      { label: "Số tiền", value: amountText },
      { label: "Trạng thái thanh toán", value: "Đã thanh toán" },
      { label: "Trạng thái mở lớp", value: "Đang chờ Admin / giáo viên duyệt" },
    ],
    linkLabel: "Trang chủ Learn on FBU",
    linkUrl: baseUrl,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: `payment_pending_approval:${params.orderId}`,
    eventType: "PAYMENT_PENDING_APPROVAL",
    userId: params.userId ?? null,
    toEmail: params.email,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

/**
 * Thư xác nhận đã được duyệt vào lớp (dùng cho sinh viên đã có tài khoản hoạt động).
 */
export async function sendEnrollmentApprovedEmail(params: {
  enrollmentId: string;
  userId: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  classNameOrCode: string;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();

  const built = buildSupportEmailPair({
    subject: `Đã duyệt vào lớp ${params.classNameOrCode} trên Learn on FBU`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Yêu cầu vào lớp ${params.classNameOrCode} của bạn đã được phê duyệt.`,
      "Bạn có thể đăng nhập vào Learn on FBU để xem bài ôn tập và bắt đầu học ngay.",
    ],
    details: [
      { label: "Tên đăng nhập", value: params.username },
      { label: "Lớp đã duyệt", value: params.classNameOrCode },
      { label: "Trạng thái", value: "Đã được duyệt, vào học" },
    ],
    linkLabel: "Link vào lớp học",
    linkUrl: `${baseUrl}/student/classes`,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: `enrollment_approved:${params.enrollmentId}`,
    eventType: "ENROLLMENT_APPROVED",
    userId: params.userId,
    toEmail: params.email,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

/**
 * Thư thông báo từ chối yêu cầu đăng ký tài khoản / vào lớp / duyệt đơn.
 */
export async function sendApprovalRejectedEmail(params: {
  dedupKey: string;
  userId?: string | null;
  email: string | null | undefined;
  fullName: string;
  username?: string | null;
  targetLabel: string;
  reason?: string | null;
  isPaidOrder?: boolean;
  orderCode?: string | null;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return { delivered: false, status: "NO_EMAIL" };
  }

  const support = await getSupportContactLine();
  const cleanReason = (params.reason || "").trim();

  const paragraphs = [
    `Rất tiếc, yêu cầu đối với ${params.targetLabel} của bạn chưa được duyệt.`,
    ...(cleanReason ? [`Lý do: ${cleanReason}.`] : []),
    ...(params.isPaidOrder
      ? [
          `Lưu ý về thanh toán: Đơn ${params.orderCode || ""} đã ghi nhận thanh toán vẫn được GIỮ NGUYÊN lịch sử (không bị hủy tự động). Admin sẽ hỗ trợ xử lý hoàn tiền hoặc đổi lớp cho bạn.`,
        ]
      : []),
    `Nếu có thắc mắc hoặc cần kiểm tra lại thông tin, vui lòng liên hệ CSKH/Zalo: ${support.zaloPhone}.`,
  ];

  const details: Array<{ label: string; value: string }> = [
    ...(params.username ? [{ label: "MSSV / Mã đăng nhập", value: params.username }] : []),
    ...(params.orderCode ? [{ label: "Mã đơn", value: params.orderCode }] : []),
    { label: "Trạng thái", value: "Yêu cầu chưa được duyệt" },
    { label: "CSKH / Zalo hỗ trợ", value: support.zaloPhone },
  ];

  const built = buildSupportEmailPair({
    subject: `Thông báo trạng thái yêu cầu Learn on FBU — Chưa được duyệt`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs,
    details,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "APPROVAL_REJECTED",
    userId: params.userId ?? null,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}
