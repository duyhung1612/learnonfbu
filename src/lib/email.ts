import crypto from "crypto";
import { Prisma } from "@prisma/client";
import nodemailer from "nodemailer";
import type Mail from "nodemailer/lib/mailer";
import { prisma } from "@/lib/db/prisma";
import { DEFAULT_SUPPORT_ZALO_PHONE } from "@/lib/app-settings";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
  getVietnamDayBoundsUtc,
} from "@/lib/daily-attempts";
import {
  generateRandomTempPassword,
  hashPassword,
} from "@/lib/auth/password";
import { consumeDistributedRateLimit } from "@/lib/rate-limit";
import { formatVietnamDateTime } from "@/lib/vn-time";
import {
  CREDENTIAL_HIGH_EVENT_TYPES,
  classifyEmailError,
  computeEmailRetryDelayMs,
  createUnsubscribeToken,
  evaluateGmailBudget,
  formatQueuedErrorDetail,
  getEmailPriority,
  isGmailAuthOrLockError,
  isNotificationEmailEvent,
  parseQueuedErrorDetail,
  redactPotentialSecrets,
  sanitizeEmailSubject,
  selectPrioritizedQueueRows,
  type GmailWarningLevel,
} from "@/lib/email-queue-policy";
import {
  cleanCredentialValue,
  createCredentialCopyTicket,
} from "@/lib/credential-copy-ticket";
import {
  TOEIC_FORM_URL,
  TOEIC_PROMO_DEDUP_PREFIX,
  TOEIC_PROMO_EMAIL_CTA_LABEL,
  TOEIC_PROMO_EMAIL_FOOTER,
  TOEIC_PROMO_EMAIL_PARAGRAPHS,
  TOEIC_PROMO_EMAIL_TITLE,
  TOEIC_PROMO_SUBJECT,
} from "@/lib/toeic-order-shared";

const DEFAULT_BATCH_DAYS = 20;
const SENDING_LOCK_STALE_MS = 2 * 60 * 1000;
const PERMANENT_BOUNCE_SUPPRESS_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_BULK_EMAIL_DELAY_MS = 2000;
const DEFAULT_MAX_INLINE_BULK_EMAILS = 5;

export const EMAIL_SENDER_NAME = "Learn on FBU";
export const SPAM_NOTICE_TEXT =
  "Nếu thư nằm trong Spam/Thư rác, bạn hãy bấm Không phải thư rác và thêm địa chỉ gửi vào danh bạ để lần sau nhận thư ở hộp thư chính.";

export type EmailDeliveryStatus =
  | "SENT"
  | "SENDING"
  | "QUEUED"
  | "SKIPPED"
  | "FAILED"
  | "PERMANENT_FAILURE"
  | "QUOTA_EXCEEDED";

import {
  extractEmailFromContact,
  getConfiguredSenderEmail,
  isValidEmailFormat,
  normalizeOptionalEmail,
} from "@/lib/email-utils";

export {
  extractEmailFromContact,
  getConfiguredSenderEmail,
  isValidEmailFormat,
  normalizeOptionalEmail,
};

export function isGmailQuotaExceededError(
  errorText: string | null | undefined
): boolean {
  if (!errorText) return false;
  return /550[- ]5\.4\.5|daily (?:user )?sending limit|sending limit exceeded|user[- ]rate limit exceeded|quota exceeded|too many emails per second/i.test(
    errorText
  );
}

export function isEmailTransportConfigured(): boolean {
  const localSmtpPort = Number(process.env.LOCAL_SMTP_PORT?.trim() || "");
  if (Number.isFinite(localSmtpPort) && localSmtpPort > 0 && localSmtpPort < 65536) {
    return true;
  }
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
  return sanitizeEmailSubject(value);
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

export interface EmailCredentialsBlock {
  username: string;
  password?: string | null;
  passwordLabel?: string;
  copyPageUrl?: string | null;
  loginUrl: string;
}

function appendQueryFocus(
  baseUrl: string,
  focus: "username" | "password" | "both"
): string {
  const sep = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${sep}focus=${focus}`;
}

function buildCredentialsCardHtml(creds: EmailCredentialsBlock): string {
  const cleanUser = cleanCredentialValue(creds.username);
  const cleanPass = creds.password ? cleanCredentialValue(creds.password) : "";
  const passLabel = creds.passwordLabel?.trim() || "Mật khẩu tạm";
  const copyBase = creds.copyPageUrl?.trim() || null;

  const userCopyHref = copyBase
    ? appendQueryFocus(copyBase, "username")
    : null;
  const passCopyHref =
    copyBase && cleanPass ? appendQueryFocus(copyBase, "password") : null;
  const bothCopyHref =
    copyBase && cleanPass ? appendQueryFocus(copyBase, "both") : null;

  const btnStylePrimary =
    "display:inline-block;padding:8px 14px;background:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:700;line-height:1.2;";
  const btnStyleAmber =
    "display:inline-block;padding:8px 14px;background:#d97706;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:700;line-height:1.2;";
  const btnStyleOutline =
    "display:inline-block;padding:8px 14px;background:#ffffff;color:#1e293b;text-decoration:none;border:1px solid #94a3b8;border-radius:6px;font-size:13px;font-weight:700;line-height:1.2;";
  const btnStyleLogin =
    "display:inline-block;padding:11px 20px;background:#15803d;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:700;line-height:1.25;";

  const valueBoxStyle =
    "padding:10px 12px;background:#ffffff;border:1.5px dashed #94a3b8;border-radius:6px;font-family:Consolas,'Courier New',Menlo,monospace;font-size:16px;font-weight:700;color:#0f172a;letter-spacing:0.4px;word-break:break-all;user-select:all;-webkit-user-select:all;";

  const passwordSectionHtml = cleanPass
    ? `<tr>
        <td style="padding:12px 0 4px;font-size:12px;font-weight:700;color:#475569;">
          ${escapeHtml(passLabel)} (chỉ bấm giữ trong khung bên dưới — không thừa dấu hai chấm hay khoảng trắng):
        </td>
      </tr>
      <tr>
        <td style="padding:0 0 8px;">
          <table role="presentation" style="width:100%;border-collapse:collapse;">
            <tr>
              <td data-cred-field="password" style="${valueBoxStyle}">${escapeHtml(
        cleanPass
      )}</td>
            </tr>
          </table>
        </td>
      </tr>
      ${
        passCopyHref
          ? `<tr>
              <td style="padding:0 0 10px;">
                <a href="${escapeHtml(passCopyHref)}" style="${btnStyleAmber}">Copy mật khẩu</a>
              </td>
            </tr>`
          : ""
      }
      <tr>
        <td style="padding:10px 0 4px;border-top:1px solid #e2e8f0;font-size:12px;font-weight:700;color:#475569;">
          Sao chép cả tài khoản + mật khẩu (dán trực tiếp vào trang đăng nhập):
        </td>
      </tr>
      <tr>
        <td style="padding:0 0 8px;">
          <div data-cred-field="both" style="padding:10px 12px;background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;font-family:Consolas,'Courier New',Menlo,monospace;font-size:13px;font-weight:600;line-height:1.65;color:#0f172a;user-select:all;-webkit-user-select:all;">Tài khoản: ${escapeHtml(
            cleanUser
          )}<br />Mật khẩu: ${escapeHtml(cleanPass)}</div>
        </td>
      </tr>
      ${
        bothCopyHref
          ? `<tr>
              <td style="padding:0 0 12px;">
                <a href="${escapeHtml(
                  bothCopyHref
                )}" style="${btnStyleOutline}">Copy cả tài khoản + mật khẩu</a>
              </td>
            </tr>`
          : ""
      }`
    : "";

  return `<div style="margin:16px 0 18px;padding:16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;">
    <table role="presentation" style="width:100%;border-collapse:collapse;">
      <tr>
        <td style="padding:0 0 4px;font-size:12px;font-weight:700;color:#475569;">
          Tên đăng nhập / MSV (chỉ bấm giữ trong khung bên dưới — không thừa dấu hai chấm hay khoảng trắng):
        </td>
      </tr>
      <tr>
        <td style="padding:0 0 8px;">
          <table role="presentation" style="width:100%;border-collapse:collapse;">
            <tr>
              <td data-cred-field="username" style="${valueBoxStyle}">${escapeHtml(
    cleanUser
  )}</td>
            </tr>
          </table>
        </td>
      </tr>
      ${
        userCopyHref
          ? `<tr>
              <td style="padding:0 0 6px;">
                <a href="${escapeHtml(userCopyHref)}" style="${btnStylePrimary}">Copy tài khoản</a>
              </td>
            </tr>`
          : ""
      }
      ${passwordSectionHtml}
      <tr>
        <td style="padding:12px 0 4px;border-top:1px solid #e2e8f0;">
          <a href="${escapeHtml(creds.loginUrl)}" style="${btnStyleLogin}">Mở trang đăng nhập</a>
        </td>
      </tr>
      <tr>
        <td style="padding:6px 0 0;font-size:11.5px;line-height:1.55;color:#64748b;">
          Mẹo: Vì Gmail chặn mã copy tự động trong email, bạn có thể bấm giữ trực tiếp vào từng khung nét đứt phía trên để copy chính xác 100%, hoặc bấm nút Copy để mở trang copy 1 chạm an toàn của Learn on FBU (mật khẩu không đưa lên đường dẫn). Trang đăng nhập tự động bỏ khoảng trắng thừa đầu/cuối khi bạn dán.
        </td>
      </tr>
    </table>
  </div>`;
}

export function buildSupportEmailHtml(params: {
  subject: string;
  greeting: string;
  paragraphs: string[];
  details?: Array<{ label: string; value: string }>;
  credentialsBlock?: EmailCredentialsBlock | null;
  linkLabel?: string;
  linkUrl?: string;
  afterParagraphs?: string[];
  supportZaloPhone?: string;
  senderEmail?: string | null;
  footerNote?: string;
  unsubscribeUrl?: string | null;
}): string {
  const zaloPhone = params.supportZaloPhone || DEFAULT_SUPPORT_ZALO_PHONE;
  const senderLine = params.senderEmail
    ? `Email hỗ trợ: ${params.senderEmail}`
    : "";
  const spamLine = params.senderEmail
    ? `Nếu thư nằm trong Spam/Thư rác, hãy bấm Không phải thư rác và thêm ${params.senderEmail} vào danh bạ để lần sau nhận thư ở hộp thư chính.`
    : SPAM_NOTICE_TEXT;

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

  const credentialsHtml = params.credentialsBlock
    ? buildCredentialsCardHtml(params.credentialsBlock)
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
    ${credentialsHtml}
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
    <p style="margin:0 0 6px;color:#475569;font-size:12px;line-height:1.55;">
      ${escapeHtml(spamLine)}
    </p>
    ${
      params.unsubscribeUrl
        ? `<p style="margin:6px 0 0;color:#475569;font-size:12px;line-height:1.55;">
            Không muốn nhận email thông báo học tập? <a href="${escapeHtml(
              params.unsubscribeUrl
            )}" style="color:#1d4ed8;text-decoration:underline;">Ngừng nhận email thông báo</a> (bạn vẫn nhận thư tài khoản, mật khẩu và duyệt lớp bắt buộc).
          </p>`
        : ""
    }
  </div>
</body>
</html>`;
}

export function buildSupportEmailText(params: {
  greeting: string;
  paragraphs: string[];
  details?: Array<{ label: string; value: string }>;
  credentialsBlock?: EmailCredentialsBlock | null;
  linkLabel?: string;
  linkUrl?: string;
  afterParagraphs?: string[];
  supportZaloPhone?: string;
  senderEmail?: string | null;
  footerNote?: string;
  unsubscribeUrl?: string | null;
}): string {
  const zaloPhone = params.supportZaloPhone || DEFAULT_SUPPORT_ZALO_PHONE;
  const spamLine = params.senderEmail
    ? `Nếu thư nằm trong Spam/Thư rác, hãy bấm Không phải thư rác và thêm ${params.senderEmail} vào danh bạ để lần sau nhận thư ở hộp thư chính.`
    : SPAM_NOTICE_TEXT;
  const lines: string[] = [params.greeting, "", ...params.paragraphs];

  if (params.credentialsBlock) {
    const cleanUser = cleanCredentialValue(params.credentialsBlock.username);
    const cleanPass = params.credentialsBlock.password
      ? cleanCredentialValue(params.credentialsBlock.password)
      : "";
    const passLabel = params.credentialsBlock.passwordLabel?.trim() || "Mật khẩu tạm";
    lines.push("");
    lines.push("Tên đăng nhập / MSV (copy đúng dòng dưới):");
    lines.push(cleanUser);
    if (cleanPass) {
      lines.push("");
      lines.push(`${passLabel} (copy đúng dòng dưới):`);
      lines.push(cleanPass);
      lines.push("");
      lines.push("Copy cả tài khoản + mật khẩu:");
      lines.push(`Tài khoản: ${cleanUser}`);
      lines.push(`Mật khẩu: ${cleanPass}`);
    }
    if (params.credentialsBlock.copyPageUrl) {
      lines.push("");
      lines.push(
        `Trang copy 1 chạm an toàn Learn on FBU: ${params.credentialsBlock.copyPageUrl}`
      );
    }
    lines.push("");
    lines.push(`Mở trang đăng nhập: ${params.credentialsBlock.loginUrl}`);
  }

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
  lines.push(spamLine);
  if (params.unsubscribeUrl) {
    lines.push(
      `Ngừng nhận email thông báo học tập (vẫn nhận thư tài khoản/mật khẩu bắt buộc): ${params.unsubscribeUrl}`
    );
  }

  return lines.join("\n");
}

function buildSupportEmailPair(params: {
  subject: string;
  greeting: string;
  paragraphs: string[];
  details?: Array<{ label: string; value: string }>;
  credentialsBlock?: EmailCredentialsBlock | null;
  linkLabel?: string;
  linkUrl?: string;
  afterParagraphs?: string[];
  supportZaloPhone: string;
  senderEmail: string | null;
  footerNote?: string;
  unsubscribeUrl?: string | null;
}): { subject: string; html: string; text: string } {
  const cleanSubject = sanitizeHeaderText(params.subject);
  return {
    subject: cleanSubject,
    html: buildSupportEmailHtml({ ...params, subject: cleanSubject }),
    text: buildSupportEmailText(params),
  };
}

function buildNotificationUnsubscribeUrl(
  userId: string,
  email: string
): string {
  const baseUrl = getAppBaseUrl();
  const token = createUnsubscribeToken(userId, email);
  return `${baseUrl}/api/public/email-unsubscribe?token=${encodeURIComponent(token)}`;
}

export function buildGmailMessageOptions(params: {
  fromAddress: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  unsubscribeUrl?: string | null;
}): Mail.Options & { messageId: string } {
  const messageId = buildMessageId(params.fromAddress);
  const headers: Record<string, string> = {
    "Auto-Submitted": "auto-generated",
    "X-Auto-Response-Suppress": "OOF, AutoReply",
    "Content-Language": "vi",
  };
  if (params.unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${params.unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  return {
    from: { name: EMAIL_SENDER_NAME, address: params.fromAddress },
    replyTo: { name: EMAIL_SENDER_NAME, address: params.fromAddress },
    to: params.to,
    subject: sanitizeHeaderText(params.subject),
    text: params.text,
    html: params.html,
    messageId,
    date: new Date(),
    textEncoding: "quoted-printable",
    headers,
  };
}

function createGmailTransporter(options?: { pooled?: boolean }) {
  const localSmtpPort = Number(process.env.LOCAL_SMTP_PORT?.trim() || "");
  if (Number.isFinite(localSmtpPort) && localSmtpPort > 0 && localSmtpPort < 65536) {
    const user =
      normalizeOptionalEmail(process.env.GMAIL_USER?.trim()) ||
      "noreply@learnonfbu.local";
    return {
      user,
      transporter: nodemailer.createTransport({
        host: "127.0.0.1",
        port: Math.floor(localSmtpPort),
        secure: false,
        ignoreTLS: true,
        connectionTimeout: 5_000,
        greetingTimeout: 5_000,
        socketTimeout: 5_000,
      }),
    };
  }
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
  status: Exclude<EmailDeliveryStatus, "SENDING" | "QUEUED">;
  provider?: "GMAIL" | "RESEND" | "NONE";
  isQuotaExceeded: boolean;
  isPermanentFailure?: boolean;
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
  unsubscribeUrl?: string | null;
  sharedGmail?: ReturnType<typeof createGmailTransporter>;
}): Promise<RawDeliveryResult> {
  const gmail = params.sharedGmail ?? createGmailTransporter({ pooled: false });
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (gmail) {
    try {
      const mailOptions = buildGmailMessageOptions({
        fromAddress: gmail.user,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
        unsubscribeUrl: params.unsubscribeUrl,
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
      const errKind = classifyEmailError(gmailError);
      const quotaExceeded = errKind === "QUOTA";
      const permanentFailure = errKind === "PERMANENT";
      // Không tự chuyển sang nhà cung cấp Resend chưa được duyệt khi Gmail đang được cấu hình.
      return {
        ok: false,
        status: quotaExceeded
          ? "QUOTA_EXCEEDED"
          : permanentFailure
          ? "PERMANENT_FAILURE"
          : "FAILED",
        provider: "GMAIL",
        isQuotaExceeded: quotaExceeded,
        isPermanentFailure: permanentFailure,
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
      const headers: Record<string, string> = {
        "Auto-Submitted": "auto-generated",
      };
      if (params.unsubscribeUrl) {
        headers["List-Unsubscribe"] = `<${params.unsubscribeUrl}>`;
        headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
      }
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          reply_to: fromAddress,
          to: [params.to],
          subject: sanitizeHeaderText(params.subject),
          html: params.html,
          text: params.text,
          headers,
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        const resendError = `Resend HTTP ${res.status}: ${bodyText.slice(0, 180)}`;
        const errKind = classifyEmailError(resendError);
        const quotaExceeded = res.status === 429 || errKind === "QUOTA";
        const permanentFailure = errKind === "PERMANENT";
        return {
          ok: false,
          status: quotaExceeded
            ? "QUOTA_EXCEEDED"
            : permanentFailure
            ? "PERMANENT_FAILURE"
            : "FAILED",
          provider: "RESEND",
          isQuotaExceeded: quotaExceeded,
          isPermanentFailure: permanentFailure,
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

export async function getGmailUsageBudget(): Promise<{
  sent1m: number;
  sent1h: number;
  sent24h: number;
  pendingHighCount: number;
  warningLevel: GmailWarningLevel;
  allowHigh: boolean;
  allowLow: boolean;
  dailyLimit: number;
  hourlyLimit: number;
  perMinuteLimit: number;
  reason?: string;
}> {
  const now = Date.now();
  const since1m = new Date(now - 60_000);
  const since1h = new Date(now - 60 * 60_000);
  const since24h = new Date(now - 24 * 60 * 60_000);
  const since7d = new Date(now - 7 * 24 * 60 * 60_000);

  // Gộp 4 câu COUNT rời rạc trên EmailNotificationLog thành 1 câu SQL FILTER duy nhất
  const rows = await prisma
    .$queryRaw<
      Array<{
        sent1m: number;
        sent1h: number;
        sent24h: number;
        pendingHighCount: number;
      }>
    >(Prisma.sql`
      SELECT
        COUNT(*) FILTER (WHERE "status" = 'SENT' AND "createdAt" >= ${since1m})::int AS "sent1m",
        COUNT(*) FILTER (WHERE "status" = 'SENT' AND "createdAt" >= ${since1h})::int AS "sent1h",
        COUNT(*) FILTER (WHERE "status" = 'SENT' AND "createdAt" >= ${since24h})::int AS "sent24h",
        COUNT(*) FILTER (
          WHERE "status" IN ('QUEUED', 'QUOTA_EXCEEDED', 'SENDING')
            AND "eventType" NOT IN ('NEW_EXAM', 'ONE_ATTEMPT_LEFT', 'EXPIRING_3_DAYS', 'ADMIN_NOTICE', 'PROMO_TOEIC', 'PASSWORD_RESET_TEMP')
            AND "createdAt" >= ${since7d}
        )::int AS "pendingHighCount"
      FROM "EmailNotificationLog"
      WHERE "createdAt" >= ${since7d}
    `)
    .catch(() => []);

  const row = rows[0];
  const sent1m = Number(row?.sent1m) || 0;
  const sent1h = Number(row?.sent1h) || 0;
  const sent24h = Number(row?.sent24h) || 0;
  const pendingHighCount = Number(row?.pendingHighCount) || 0;

  const evaluated = evaluateGmailBudget({
    sent1m,
    sent1h,
    sent24h,
    pendingHighCount,
  });

  return {
    sent1m,
    sent1h,
    sent24h,
    pendingHighCount,
    ...evaluated,
  };
}

export async function hasPermanentBounce(email: string): Promise<boolean> {
  const clean = normalizeOptionalEmail(email);
  if (!clean) return false;
  const since = new Date(Date.now() - PERMANENT_BOUNCE_SUPPRESS_MS);
  const row = await prisma.emailNotificationLog
    .findFirst({
      where: {
        toEmail: clean,
        status: "PERMANENT_FAILURE",
        createdAt: { gte: since },
      },
      select: { id: true },
    })
    .catch(() => null);
  return Boolean(row);
}

export async function getPermanentBounceMap(
  emails: Array<string | null | undefined>
): Promise<Map<string, Date>> {
  const unique = Array.from(
    new Set(
      emails
        .map((e) => normalizeOptionalEmail(e))
        .filter((e): e is string => Boolean(e))
    )
  );
  const map = new Map<string, Date>();
  if (unique.length === 0) return map;
  const since = new Date(Date.now() - PERMANENT_BOUNCE_SUPPRESS_MS);
  const rows = await prisma.emailNotificationLog
    .findMany({
      where: {
        toEmail: { in: unique },
        status: "PERMANENT_FAILURE",
        createdAt: { gte: since },
      },
      orderBy: { createdAt: "desc" },
      select: { toEmail: true, createdAt: true },
    })
    .catch(() => []);
  for (const r of rows) {
    const key = r.toEmail.trim().toLowerCase();
    if (!map.has(key)) {
      map.set(key, r.createdAt);
    }
  }
  return map;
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
  }> =
    params.flow === "FORGOT_PASSWORD"
      ? [
          {
            key: `cred_mail_cd_u:${flowKey}:${cleanUser}`,
            maxRequests: 1,
            windowMs: 5_000,
            reason:
              "Vừa có yêu cầu gửi email cho tài khoản này. Vui lòng đợi ít giây trước khi thử lại.",
          },
        ]
      : [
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

  if (cleanEmail && params.flow !== "FORGOT_PASSWORD") {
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
  if (params.flow === "FORGOT_PASSWORD") {
    try {
      const vnBounds = getVietnamDayBoundsUtc(new Date());
      const sentToday = await prisma.accessLog.count({
        where: {
          username: cleanUser,
          action: "PASSWORD_RESET_REQUEST_DONE",
          createdAt: {
            gte: vnBounds.startUtc,
            lt: vnBounds.nextDayStartUtc,
          },
        },
      });
      if (sentToday >= 3) {
        return {
          allowed: false,
          retryAfterSeconds: 3600,
          reason:
            "Tài khoản này đã đạt giới hạn tối đa 3 lần cấp lại mật khẩu trong 1 ngày. Vui lòng thử lại vào ngày mai (00:00 giờ Việt Nam) hoặc liên hệ Zalo hỗ trợ.",
        };
      }
    } catch {
      // Bỏ qua lỗi đọc DB tạm thời
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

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
}): Promise<"CLAIMED" | "ALREADY_SENT" | "IN_PROGRESS" | "PERMANENT_FAILURE"> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - SENDING_LOCK_STALE_MS);
  const safeSubject = redactPotentialSecrets(sanitizeHeaderText(params.subject));

  try {
    await prisma.emailNotificationLog.create({
      data: {
        dedupKey: params.dedupKey,
        eventType: params.eventType,
        userId: params.userId || null,
        toEmail: params.toEmail,
        subject: safeSubject,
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
      select: { status: true, createdAt: true, toEmail: true },
    })
    .catch(() => null);

  if (!existing) {
    return "CLAIMED";
  }
  if (existing.status === "SENT") {
    return "ALREADY_SENT";
  }
  const sameRecipient =
    existing.toEmail.trim().toLowerCase() === params.toEmail.trim().toLowerCase();
  if (existing.status === "PERMANENT_FAILURE" && sameRecipient) {
    return "PERMANENT_FAILURE";
  }
  if (existing.status === "SENDING" && existing.createdAt > staleBefore) {
    return "IN_PROGRESS";
  }

  const reclaimed = await prisma.emailNotificationLog
    .updateMany({
      where: {
        dedupKey: params.dedupKey,
        OR: [
          { status: { in: ["QUEUED", "FAILED", "QUOTA_EXCEEDED", "SKIPPED"] } },
          {
            status: "PERMANENT_FAILURE",
            toEmail: { not: params.toEmail },
          },
          { status: "SENDING", createdAt: { lte: staleBefore } },
        ],
      },
      data: {
        eventType: params.eventType,
        userId: params.userId || null,
        toEmail: params.toEmail,
        subject: safeSubject,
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
      select: { status: true, toEmail: true },
    })
    .catch(() => null);

  if (latest?.status === "SENT") return "ALREADY_SENT";
  if (
    latest?.status === "PERMANENT_FAILURE" &&
    latest.toEmail.trim().toLowerCase() === params.toEmail.trim().toLowerCase()
  ) {
    return "PERMANENT_FAILURE";
  }
  return "IN_PROGRESS";
}

async function finalizeEmailDedupSlot(params: {
  dedupKey: string;
  eventType: string;
  userId?: string | null;
  toEmail: string;
  subject: string;
  status: Exclude<EmailDeliveryStatus, "SENDING">;
  errorDetail?: string | null;
  retryCount?: number;
  nextRetryAtMs?: number;
}): Promise<void> {
  const safeSubject = redactPotentialSecrets(sanitizeHeaderText(params.subject));
  let cleanError: string | null = null;
  if (params.errorDetail) {
    if (
      (params.status === "FAILED" ||
        params.status === "QUOTA_EXCEEDED" ||
        params.status === "QUEUED") &&
      (params.retryCount !== undefined || params.nextRetryAtMs !== undefined)
    ) {
      cleanError = formatQueuedErrorDetail({
        retryCount: params.retryCount ?? 0,
        nextRetryAtMs: params.nextRetryAtMs ?? 0,
        reason: params.errorDetail,
      });
    } else {
      cleanError = redactPotentialSecrets(params.errorDetail).slice(0, 500);
    }
  }
  await prisma.emailNotificationLog
    .upsert({
      where: { dedupKey: params.dedupKey },
      create: {
        dedupKey: params.dedupKey,
        eventType: params.eventType,
        userId: params.userId || null,
        toEmail: params.toEmail,
        subject: safeSubject,
        status: params.status,
        errorDetail: cleanError,
      },
      update: {
        toEmail: params.toEmail,
        subject: safeSubject,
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
    | "ACCOUNT_LOCKED"
    | "ACCOUNT_UNLOCKED"
    | "PREMIUM_GRANTED"
    | "ACCOUNT_DELETED_TRASH"
    | "ACCOUNT_RESTORED"
    | "ACCOUNT_PURGED"
    | "TEACHER_STUDENT_LIFECYCLE"
    | "NEW_EXAM"
    | "ONE_ATTEMPT_LEFT"
    | "EXPIRING_3_DAYS"
    | "ORDER_CREATED"
    | "ORDER_CONFIRMED"
    | "REGISTRATION_PENDING"
    | "PAYMENT_PENDING_APPROVAL"
    | "ENROLLMENT_APPROVED"
    | "APPROVAL_REJECTED"
    | "TOEIC_PAYMENT_INSTRUCTIONS"
    | "TOEIC_ACCOUNT_ISSUED"
    | "TOEIC_ENROLLED_EXISTING"
    | "TOEIC_ALREADY_ENROLLED";
  userId?: string | null;
  toEmail: string | null | undefined;
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl?: string | null;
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

  if (await hasPermanentBounce(cleanEmail)) {
    const bounceMsg =
      "Địa chỉ email đã bị trả lại vĩnh viễn trước đó, hệ thống ngừng gửi để bảo vệ uy tín Gmail.";
    await finalizeEmailDedupSlot({
      dedupKey: params.dedupKey,
      eventType: params.eventType,
      userId: params.userId,
      toEmail: cleanEmail,
      subject: params.subject,
      status: "PERMANENT_FAILURE",
      errorDetail: bounceMsg,
    });
    return { delivered: false, status: "PERMANENT_FAILURE", error: bounceMsg };
  }

  const priority = getEmailPriority(params.eventType);
  const budget = await getGmailUsageBudget();
  const allowedByBudget = priority === "HIGH" ? budget.allowHigh : budget.allowLow;

  if (!allowedByBudget) {
    const queueStatus: Exclude<EmailDeliveryStatus, "SENDING"> =
      priority === "HIGH" ? "QUOTA_EXCEEDED" : "QUEUED";
    const reason =
      budget.reason ||
      "Đang giãn nhịp gửi qua Gmail, thư được xếp hàng chờ.";
    const retryMs = computeEmailRetryDelayMs(1, priority === "HIGH");
    await finalizeEmailDedupSlot({
      dedupKey: params.dedupKey,
      eventType: params.eventType,
      userId: params.userId,
      toEmail: cleanEmail,
      subject: params.subject,
      status: queueStatus,
      errorDetail: reason,
      retryCount: 0,
      nextRetryAtMs: Date.now() + retryMs,
    });
    return {
      delivered: false,
      status: queueStatus,
      isQuotaExceeded: priority === "HIGH",
      error: reason,
    };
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
  if (claim === "PERMANENT_FAILURE") {
    return { delivered: false, status: "PERMANENT_FAILURE" };
  }
  if (claim === "IN_PROGRESS") {
    return { delivered: false, status: "IN_PROGRESS" };
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: params.subject,
    html: params.html,
    text: params.text,
    unsubscribeUrl: params.unsubscribeUrl,
  });

  const retryCount = delivery.ok ? 0 : 1;
  const nextRetryAtMs =
    delivery.status === "FAILED" || delivery.status === "QUOTA_EXCEEDED"
      ? Date.now() +
        computeEmailRetryDelayMs(retryCount, delivery.status === "QUOTA_EXCEEDED")
      : undefined;

  await finalizeEmailDedupSlot({
    dedupKey: params.dedupKey,
    eventType: params.eventType,
    userId: params.userId,
    toEmail: cleanEmail,
    subject: params.subject,
    status: delivery.status,
    errorDetail: delivery.error,
    retryCount: delivery.ok || delivery.isPermanentFailure ? undefined : retryCount,
    nextRetryAtMs,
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
  const cleanTempPass = hasIssuedPass ? (params.tempPassword || "").trim() : null;
  const copyPageUrl = await createCredentialCopyTicket({
    baseUrl,
    userId: params.userId,
    username: params.username,
    password: cleanTempPass,
    passwordLabel: "Mật khẩu tạm",
  });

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
    ...(params.classNameOrCode
      ? [{ label: "Lớp học phần", value: params.classNameOrCode }]
      : []),
    ...(params.orderCode ? [{ label: "Mã đơn", value: params.orderCode }] : []),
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
    credentialsBlock: {
      username: params.username,
      password: cleanTempPass,
      passwordLabel: "Mật khẩu tạm",
      copyPageUrl,
      loginUrl: hasIssuedPass ? loginUrl : studentUrl,
    },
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
      deletedAt: null,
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
          status: "QUEUED",
          errorDetail:
            quotaErrorMessage ||
            "Chờ mở lại hạn mức gửi Gmail để gửi thông báo bài kiểm tra mới.",
          retryCount: 0,
          nextRetryAtMs: Date.now() + computeEmailRetryDelayMs(1, true),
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
          status: "QUEUED",
          errorDetail:
            "Đang xếp hàng gửi giãn để tránh dồn thư Gmail.",
          retryCount: 0,
          nextRetryAtMs: Date.now() + 60_000,
        });
        queued++;
        continue;
      }

      const budget = await getGmailUsageBudget();
      if (!budget.allowLow) {
        quotaExceeded = budget.warningLevel === "blocked" || budget.warningLevel === "critical";
        quotaErrorMessage = budget.reason || "Đang nhường hạn mức Gmail cho thư giao dịch.";
        await finalizeEmailDedupSlot({
          dedupKey: r.dedupKey,
          eventType: "NEW_EXAM",
          userId: r.id,
          toEmail: r.cleanEmail,
          subject,
          status: "QUEUED",
          errorDetail: quotaErrorMessage,
          retryCount: 0,
          nextRetryAtMs: Date.now() + computeEmailRetryDelayMs(1, quotaExceeded),
        });
        queued++;
        continue;
      }

      if (await hasPermanentBounce(r.cleanEmail)) {
        await finalizeEmailDedupSlot({
          dedupKey: r.dedupKey,
          eventType: "NEW_EXAM",
          userId: r.id,
          toEmail: r.cleanEmail,
          subject,
          status: "PERMANENT_FAILURE",
          errorDetail: "Địa chỉ email đã lỗi vĩnh viễn trước đó, dừng gửi.",
        });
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

      const unsubscribeUrl = buildNotificationUnsubscribeUrl(r.id, r.cleanEmail);
      const built = buildSupportEmailPair({
        subject,
        greeting: `Chào bạn ${r.fullName},`,
        paragraphs: [
          `Học phần bạn đang theo học vừa có bài kiểm tra mới: "${params.examTitle}".`,
          `Giới hạn làm bài mỗi ngày: tối đa ${STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài (Thường) hoặc ${PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài (Premium), tự reset lúc 00:00 giờ Việt Nam.`,
          "Bạn vui lòng đăng nhập Learn on FBU để xem và hoàn thành bài đúng thời gian.",
        ],
        details: [{ label: "Tên đăng nhập", value: r.username }],
        linkLabel: "Đường dẫn bài kiểm tra",
        linkUrl: examUrl,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
        unsubscribeUrl,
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
            unsubscribeUrl,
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
          const errKind = classifyEmailError(msg);
          delivery = {
            ok: false,
            status:
              errKind === "QUOTA"
                ? "QUOTA_EXCEEDED"
                : errKind === "PERMANENT"
                ? "PERMANENT_FAILURE"
                : "FAILED",
            provider: "GMAIL",
            isQuotaExceeded: errKind === "QUOTA",
            isPermanentFailure: errKind === "PERMANENT",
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
          unsubscribeUrl,
        });
      }

      const nextRetryAtMs =
        delivery.status === "FAILED" || delivery.status === "QUOTA_EXCEEDED"
          ? Date.now() +
            computeEmailRetryDelayMs(1, delivery.status === "QUOTA_EXCEEDED")
          : undefined;

      await finalizeEmailDedupSlot({
        dedupKey: r.dedupKey,
        eventType: "NEW_EXAM",
        userId: r.id,
        toEmail: r.cleanEmail,
        subject: built.subject,
        status: delivery.status,
        errorDetail: delivery.error,
        retryCount: delivery.ok || delivery.isPermanentFailure ? undefined : 1,
        nextRetryAtMs,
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

  const unsubscribeUrl = buildNotificationUnsubscribeUrl(student.id, student.email);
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
    unsubscribeUrl,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: `low_attempt:${params.attemptId}`,
    eventType: "ONE_ATTEMPT_LEFT",
    userId: student.id,
    toEmail: student.email,
    subject: built.subject,
    html: built.html,
    text: built.text,
    unsubscribeUrl,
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

    const unsubscribeUrl = buildNotificationUnsubscribeUrl(
      enr.student.id,
      enr.student.email || ""
    );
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
      unsubscribeUrl,
    });

    const res = await dispatchDeduplicatedEmail({
      dedupKey: `expiry_3d:${enr.id}:${enr.batchId || enr.expiresAt.toISOString().slice(0, 10)}`,
      eventType: "EXPIRING_3_DAYS",
      userId: enr.student.id,
      toEmail: enr.student.email,
      subject: built.subject,
      html: built.html,
      text: built.text,
      unsubscribeUrl,
    });

    // Chỉ đánh dấu đã nhắc khi thư thật sự được gửi thành công
    if (res.delivered) {
      await prisma.classEnrollment.update({
        where: { id: enr.id },
        data: { expiryReminderSentAt: now },
      });
      sent += 1;
    } else if (res.isQuotaExceeded || res.status === "QUEUED") {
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

  if (await hasPermanentBounce(cleanEmail)) {
    return {
      delivered: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: "Địa chỉ email này đã lỗi vĩnh viễn trước đó, hệ thống ngừng gửi.",
    };
  }

  const budget = await getGmailUsageBudget();
  if (!budget.allowHigh) {
    return {
      delivered: false,
      status: "QUOTA_EXCEEDED",
      isQuotaExceeded: true,
      error: budget.reason || "Gmail đang tạm chạm giới hạn an toàn.",
    };
  }

  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const support = await getSupportContactLine();
  const issuedAtVn = formatVietnamDateTime(new Date());
  const isAdminReset = params.source === "ADMIN_RESET";
  const sourceLabel = isAdminReset
    ? "Quản trị viên Learn on FBU đã đặt lại mật khẩu mới cho tài khoản của bạn."
    : "Bạn vừa gửi yêu cầu đặt lại mật khẩu cho tài khoản Learn on FBU.";

  const passwordLabel = isAdminReset ? "Mật khẩu mới" : "Mật khẩu tạm";
  const copyPageUrl = await createCredentialCopyTicket({
    baseUrl,
    userId: params.userId,
    username: params.username,
    password: params.tempPassword,
    passwordLabel,
  });

  const built = buildSupportEmailPair({
    subject: isAdminReset
      ? "Mật khẩu mới Learn on FBU của bạn"
      : "Mật khẩu tạm Learn on FBU của bạn",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      sourceLabel,
      `${isAdminReset ? "Thời điểm đặt lại" : "Thời điểm cấp"} (giờ Việt Nam): ${issuedAtVn}.`,
      isAdminReset
        ? "Dưới đây là thông tin đăng nhập mới. Các phiên đăng nhập cũ trên thiết bị khác đã được đăng xuất."
        : "Dưới đây là thông tin đăng nhập tạm thời. Các phiên đăng nhập cũ trên thiết bị khác đã được đăng xuất.",
    ],
    credentialsBlock: {
      username: params.username,
      password: params.tempPassword,
      passwordLabel,
      copyPageUrl,
      loginUrl,
    },
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: isAdminReset
      ? [
          "Bạn có thể đăng nhập vào thẳng hệ thống bằng mật khẩu mới này (không bắt buộc đổi mật khẩu). Nếu muốn, bạn vẫn có thể tự đổi sang mật khẩu riêng bất cứ lúc nào trong mục Đổi mật khẩu.",
          "Nếu bạn không yêu cầu hỗ trợ này, vui lòng liên hệ hỗ trợ để được kiểm tra tài khoản.",
        ]
      : [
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

  const copyPageUrl = await createCredentialCopyTicket({
    baseUrl,
    userId: params.userId,
    username: params.username,
    password: params.tempPassword,
    passwordLabel: "Mật khẩu tạm",
  });

  const built = buildSupportEmailPair({
    subject: "Thông tin tài khoản Learn on FBU của bạn",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Hệ thống đã tạo tài khoản học tập Learn on FBU cho bạn từ đăng ký ${params.orderCode} và mở lớp ${params.classNameOrCode}.`,
      expiryText,
    ],
    credentialsBlock: {
      username: params.username,
      password: params.tempPassword,
      passwordLabel: "Mật khẩu tạm",
      copyPageUrl,
      loginUrl,
    },
    details: [{ label: "Lớp đã mở", value: params.classNameOrCode }],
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
  if (claim === "PERMANENT_FAILURE") {
    return {
      delivered: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: "Địa chỉ email đã lỗi vĩnh viễn trước đó.",
    };
  }
  if (claim === "IN_PROGRESS") {
    return { delivered: false, status: "IN_PROGRESS", isQuotaExceeded: false };
  }

  if (await hasPermanentBounce(cleanEmail)) {
    await finalizeEmailDedupSlot({
      dedupKey,
      eventType: "ORDER_CONFIRMED",
      userId: params.userId,
      toEmail: cleanEmail,
      subject: built.subject,
      status: "PERMANENT_FAILURE",
      errorDetail: "Địa chỉ email đã lỗi vĩnh viễn trước đó.",
    });
    return {
      delivered: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: "Địa chỉ email đã lỗi vĩnh viễn trước đó.",
    };
  }

  const budget = await getGmailUsageBudget();
  if (!budget.allowHigh) {
    await finalizeEmailDedupSlot({
      dedupKey,
      eventType: "ORDER_CONFIRMED",
      userId: params.userId,
      toEmail: cleanEmail,
      subject: built.subject,
      status: "QUOTA_EXCEEDED",
      errorDetail: budget.reason || "Gmail đang tạm chạm giới hạn an toàn.",
      retryCount: 0,
      nextRetryAtMs: Date.now() + computeEmailRetryDelayMs(1, true),
    });
    return {
      delivered: false,
      status: "QUOTA_EXCEEDED",
      isQuotaExceeded: true,
      error: budget.reason,
    };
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
  support: { zaloPhone: string; senderEmail: string | null },
  copyPageUrl?: string | null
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
    ...(params.major ? [{ label: "Ngành học", value: params.major }] : []),
    ...(classesText ? [{ label: "Lớp học phần", value: classesText }] : []),
  ];

  return buildSupportEmailPair({
    subject,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      params.role === "STUDENT" && classesText
        ? "Tài khoản Learn on FBU của bạn đã được tạo, duyệt và xếp vào lớp theo đăng ký. Bạn có thể đăng nhập để bắt đầu học."
        : `Tài khoản Learn on FBU (${roleLabel}) của bạn đã được tạo và sẵn sàng sử dụng.`,
      "Thông tin đăng nhập lần đầu:",
    ],
    credentialsBlock: {
      username: params.username,
      password: params.tempPassword,
      passwordLabel: "Mật khẩu tạm",
      copyPageUrl: copyPageUrl ?? null,
      loginUrl,
    },
    details,
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ chuyển bạn tới màn hình đổi mật khẩu mới (tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số).",
      "Bạn vui lòng không chia sẻ mật khẩu cho người khác.",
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
  const copyPageUrl = await createCredentialCopyTicket({
    baseUrl: getAppBaseUrl(),
    userId: params.userId,
    username: params.username,
    password: params.tempPassword,
    passwordLabel: "Mật khẩu tạm",
  });
  const { subject, html, text } = buildAdminCreatedAccountEmailContent(
    params,
    support,
    copyPageUrl
  );

  if (await hasPermanentBounce(cleanEmail)) {
    const bounceMsg = "Địa chỉ email đã lỗi vĩnh viễn trước đó, dừng gửi.";
    await finalizeEmailDedupSlot({
      dedupKey,
      eventType: "ADMIN_ACCOUNT_CREATED",
      userId: params.userId,
      toEmail: cleanEmail,
      subject,
      status: "PERMANENT_FAILURE",
      errorDetail: bounceMsg,
    });
    return {
      delivered: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: bounceMsg,
    };
  }

  const budget = await getGmailUsageBudget();
  if (!budget.allowHigh) {
    const reason = budget.reason || "Gmail đang tạm chạm giới hạn an toàn.";
    await finalizeEmailDedupSlot({
      dedupKey,
      eventType: "ADMIN_ACCOUNT_CREATED",
      userId: params.userId,
      toEmail: cleanEmail,
      subject,
      status: "QUOTA_EXCEEDED",
      errorDetail: reason,
      retryCount: 0,
      nextRetryAtMs: Date.now() + computeEmailRetryDelayMs(1, true),
    });
    return {
      delivered: false,
      status: "QUOTA_EXCEEDED",
      isQuotaExceeded: true,
      error: reason,
    };
  }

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
  if (claim === "PERMANENT_FAILURE") {
    return {
      delivered: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: "Địa chỉ email đã lỗi vĩnh viễn trước đó.",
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
      const copyPageUrl = await createCredentialCopyTicket({
        baseUrl: getAppBaseUrl(),
        userId: item.userId,
        username: item.username,
        password: item.tempPassword,
        passwordLabel: "Mật khẩu tạm",
      });
      const { subject, html, text } = buildAdminCreatedAccountEmailContent(
        item,
        support,
        copyPageUrl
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
          status: "QUEUED",
          errorDetail: msg,
          retryCount: 0,
          nextRetryAtMs: Date.now() + 60_000,
        });
        results.set(item.userId, {
          delivered: false,
          status: "QUEUED",
          error: msg,
        });
        continue;
      }

      const budget = await getGmailUsageBudget();
      if (!budget.allowHigh) {
        quotaExceeded = true;
        quotaError = budget.reason || "Gmail tạm chạm giới hạn an toàn.";
        await finalizeEmailDedupSlot({
          dedupKey,
          eventType: "ADMIN_ACCOUNT_CREATED",
          userId: item.userId,
          toEmail: cleanEmail,
          subject,
          status: "QUOTA_EXCEEDED",
          errorDetail: quotaError,
          retryCount: 0,
          nextRetryAtMs: Date.now() + computeEmailRetryDelayMs(1, true),
        });
        results.set(item.userId, {
          delivered: false,
          status: "QUOTA_EXCEEDED",
          isQuotaExceeded: true,
          error: quotaError,
        });
        continue;
      }

      if (await hasPermanentBounce(cleanEmail)) {
        const bounceMsg = "Địa chỉ email đã lỗi vĩnh viễn trước đó, dừng gửi.";
        await finalizeEmailDedupSlot({
          dedupKey,
          eventType: "ADMIN_ACCOUNT_CREATED",
          userId: item.userId,
          toEmail: cleanEmail,
          subject,
          status: "PERMANENT_FAILURE",
          errorDetail: bounceMsg,
        });
        results.set(item.userId, {
          delivered: false,
          status: "PERMANENT_FAILURE",
          error: bounceMsg,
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
      if (claim === "PERMANENT_FAILURE") {
        results.set(item.userId, {
          delivered: false,
          status: "PERMANENT_FAILURE",
        });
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
          const errKind = classifyEmailError(msg);
          delivery = {
            ok: false,
            status:
              errKind === "QUOTA"
                ? "QUOTA_EXCEEDED"
                : errKind === "PERMANENT"
                ? "PERMANENT_FAILURE"
                : "FAILED",
            provider: "GMAIL",
            isQuotaExceeded: errKind === "QUOTA",
            isPermanentFailure: errKind === "PERMANENT",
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

export type TestEmailSampleType =
  | "TEST"
  | "REGISTER_PENDING"
  | "ACCOUNT_APPROVED"
  | "TEMP_PASSWORD"
  | "ORDER_CREATED"
  | "NEW_EXAM";

export async function testEmailDelivery(
  toEmail: string,
  sampleType: TestEmailSampleType = "TEST"
): Promise<{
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
  sampleType: TestEmailSampleType;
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
      sampleType,
    };
  }

  const nowStr = formatVietnamDateTime(new Date());
  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();

  let built: { subject: string; html: string; text: string };
  let unsubscribeUrl: string | undefined;

  switch (sampleType) {
    case "REGISTER_PENDING":
      built = buildSupportEmailPair({
        subject: "[Thử mẫu] Đã nhận đăng ký Learn on FBU (chờ duyệt)",
        greeting: "Chào bạn (thư thử nghiệm),",
        paragraphs: [
          "Learn on FBU đã nhận được yêu cầu đăng ký thử nghiệm của bạn.",
          "Yêu cầu đăng ký trên web hiện ở trạng thái đang chờ Admin hoặc giảng viên duyệt.",
        ],
        details: [
          { label: "MSV mẫu", value: "TEST0001" },
          { label: "Trạng thái", value: "Đang chờ duyệt" },
        ],
        linkLabel: "Trang chủ Learn on FBU",
        linkUrl: baseUrl,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });
      break;
    case "ACCOUNT_APPROVED": {
      const sampleCopyUrl = await createCredentialCopyTicket({
        baseUrl,
        userId: null,
        username: "TEST0001",
        password: null,
        passwordLabel: "Mật khẩu tạm",
        ttlDays: 1,
      });
      built = buildSupportEmailPair({
        subject: "[Thử mẫu] Tài khoản Learn on FBU của bạn đã được kích hoạt",
        greeting: "Chào bạn (thư thử nghiệm),",
        paragraphs: [
          "Đây là mẫu thư thông báo tài khoản Learn on FBU đã được duyệt và mở lớp.",
        ],
        credentialsBlock: {
          username: "TEST0001",
          password: null,
          copyPageUrl: sampleCopyUrl,
          loginUrl: `${baseUrl}/login`,
        },
        details: [{ label: "Lớp học phần", value: "TA1" }],
        linkLabel: "Link đăng nhập",
        linkUrl: `${baseUrl}/login`,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });
      break;
    }
    case "TEMP_PASSWORD": {
      const sampleCopyUrl = await createCredentialCopyTicket({
        baseUrl,
        userId: null,
        username: "TEST0001",
        password: "MauThu-0000",
        passwordLabel: "Mật khẩu tạm",
        ttlDays: 1,
      });
      built = buildSupportEmailPair({
        subject: "[Thử mẫu] Mật khẩu tạm Learn on FBU của bạn",
        greeting: "Chào bạn (thư thử nghiệm),",
        paragraphs: [
          "Đây là mẫu thư cấp mật khẩu tạm (không gắn với tài khoản sinh viên thật).",
          `Thời điểm thử (giờ Việt Nam): ${nowStr}.`,
        ],
        credentialsBlock: {
          username: "TEST0001",
          password: "MauThu-0000",
          passwordLabel: "Mật khẩu tạm",
          copyPageUrl: sampleCopyUrl,
          loginUrl: `${baseUrl}/login`,
        },
        linkLabel: "Link đăng nhập",
        linkUrl: `${baseUrl}/login`,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });
      break;
    }
    case "ORDER_CREATED":
      built = buildSupportEmailPair({
        subject: "[Thử mẫu] Xác nhận tạo đơn TEST-001 trên Learn on FBU",
        greeting: "Chào bạn (thư thử nghiệm),",
        paragraphs: [
          "Đây là mẫu thư xác nhận tạo đơn đăng ký học phần trên Learn on FBU.",
        ],
        details: [
          { label: "Mã đơn mẫu", value: "TEST-001" },
          { label: "Gói đăng ký", value: "Học phần mẫu" },
        ],
        linkLabel: "Trang chủ Learn on FBU",
        linkUrl: baseUrl,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });
      break;
    case "NEW_EXAM":
      unsubscribeUrl = `${baseUrl}/student/profile`;
      built = buildSupportEmailPair({
        subject: "[Thử mẫu] Bài kiểm tra mới trên Learn on FBU",
        greeting: "Chào bạn (thư thử nghiệm),",
        paragraphs: [
          "Đây là mẫu thư thông báo bài kiểm tra mới có liên kết ngừng nhận thông báo.",
        ],
        linkLabel: "Xem bài kiểm tra",
        linkUrl: `${baseUrl}/student`,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
        unsubscribeUrl,
      });
      break;
    default:
      built = buildSupportEmailPair({
        subject: "Thư kiểm tra gửi email Learn on FBU",
        greeting: "Chào Quản trị viên Learn on FBU,",
        paragraphs: [
          "Đây là thư kiểm tra kết nối gửi email từ hệ thống Learn on FBU.",
          `Thời điểm gửi (giờ Việt Nam): ${nowStr}.`,
          "Bạn kiểm tra giúp thư này vào hộp thư chính hay Spam/Thư rác.",
        ],
        linkLabel: "Link đăng nhập",
        linkUrl: `${baseUrl}/login`,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });
      break;
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
    unsubscribeUrl,
  });

  await prisma.emailNotificationLog
    .create({
      data: {
        dedupKey: `test_email:${sampleType}:${Date.now()}:${crypto
          .randomBytes(3)
          .toString("hex")}`,
        eventType: "SYSTEM_TEST",
        userId: null,
        toEmail: cleanEmail,
        subject: built.subject,
        status: delivery.status,
        errorDetail: delivery.error ? redactPotentialSecrets(delivery.error).slice(0, 500) : null,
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
    sampleType,
  };
}

/**
 * Gửi email thông báo chính thức từ quản trị viên Learn on FBU (hỗ trợ dedupKey chống gửi trùng).
 */
export async function sendAdminNoticeEmail(params: {
  toEmail: string;
  eventType?: "ADMIN_NOTICE" | "PROMO_TOEIC";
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
  const targetEventType =
    params.eventType === "PROMO_TOEIC" ? "PROMO_TOEIC" : "ADMIN_NOTICE";
  const cleanEmail = normalizeOptionalEmail(params.toEmail);
  if (!cleanEmail) {
    return {
      ok: false,
      status: "INVALID_EMAIL",
      error: "Địa chỉ email không hợp lệ.",
      skippedDuplicate: false,
    };
  }

  let unsubscribeUrl: string | undefined;
  if (params.userId) {
    const recipientUser = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { emailNotificationsEnabled: true },
    });
    if (recipientUser && !recipientUser.emailNotificationsEnabled) {
      return {
        ok: true,
        status: "OPTED_OUT",
        skippedDuplicate: true,
      };
    }
    unsubscribeUrl = buildNotificationUnsubscribeUrl(params.userId, cleanEmail);
  }

  if (await hasPermanentBounce(cleanEmail)) {
    return {
      ok: false,
      status: "PERMANENT_FAILURE",
      error: "Địa chỉ email đã lỗi vĩnh viễn trước đó, dừng gửi để bảo vệ Gmail.",
      skippedDuplicate: false,
    };
  }

  const budget = await getGmailUsageBudget();
  if (!budget.allowLow) {
    return {
      ok: false,
      status: "QUOTA_EXCEEDED",
      isQuotaExceeded: true,
      error:
        budget.reason ||
        "Đang giãn nhịp hoặc ưu tiên thư giao dịch, vui lòng gửi thông báo sau ít phút.",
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
    unsubscribeUrl,
  });

  const cleanDedupKey = params.dedupKey?.trim() || undefined;
  if (cleanDedupKey) {
    const claim = await claimEmailDedupSlot({
      dedupKey: cleanDedupKey,
      eventType: targetEventType,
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
    if (claim === "PERMANENT_FAILURE") {
      return {
        ok: false,
        status: "PERMANENT_FAILURE",
        error: "Địa chỉ email đã lỗi vĩnh viễn trước đó, dừng gửi.",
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
    unsubscribeUrl,
  });

  if (cleanDedupKey) {
    await finalizeEmailDedupSlot({
      dedupKey: cleanDedupKey,
      eventType: targetEventType,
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
          dedupKey: `${targetEventType.toLowerCase()}:${Date.now()}:${crypto
            .randomBytes(4)
            .toString("hex")}`,
          eventType: targetEventType,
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

  const copyPageUrl = await createCredentialCopyTicket({
    baseUrl,
    userId: params.userId,
    username: params.username,
    password: params.tempPassword,
    passwordLabel: "Mật khẩu tạm",
  });

  const built = buildSupportEmailPair({
    subject: "Thông tin tài khoản Learn on FBU của bạn",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      "Đây là thư gửi lại thông tin đăng nhập tài khoản Learn on FBU mà bạn đã đăng ký qua Google Form.",
      "Tài khoản của bạn vẫn hoạt động bình thường. Dưới đây là thông tin đăng nhập:",
    ],
    credentialsBlock: {
      username: params.username,
      password: params.tempPassword,
      passwordLabel: "Mật khẩu tạm",
      copyPageUrl,
      loginUrl,
    },
    details: [{ label: "Lớp học phần", value: classSummary }],
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Sau khi đăng nhập bằng mật khẩu tạm, bạn vui lòng đổi sang mật khẩu mới tối thiểu 8 ký tự (gồm chữ hoa, chữ thường và số).",
      "Bạn không cần điền lại Google Form và không chia sẻ mật khẩu cho người khác.",
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  if (await hasPermanentBounce(cleanEmail)) {
    return {
      ok: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: "Địa chỉ Gmail đã lỗi vĩnh viễn trước đó, dừng gửi để bảo vệ Gmail.",
    };
  }

  const resendBudget = await getGmailUsageBudget();
  if (!resendBudget.allowHigh) {
    return {
      ok: false,
      status: "QUOTA_EXCEEDED",
      isQuotaExceeded: true,
      error: resendBudget.reason || "Gmail đang tạm chạm giới hạn an toàn.",
    };
  }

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
  if (claim === "PERMANENT_FAILURE") {
    return {
      ok: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: "Địa chỉ Gmail đã lỗi vĩnh viễn trước đó, dừng gửi.",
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
  const isPermanentFailure = Boolean(delivery.isPermanentFailure);
  const okViaGmail = delivery.ok && delivery.provider === "GMAIL";
  const finalStatus: Exclude<EmailDeliveryStatus, "SENDING"> = okViaGmail
    ? "SENT"
    : isQuotaExceeded
    ? "QUOTA_EXCEEDED"
    : isPermanentFailure
    ? "PERMANENT_FAILURE"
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

  const copyPageUrl = await createCredentialCopyTicket({
    baseUrl,
    userId: params.userId,
    username: params.username,
    password: params.tempPassword,
    passwordLabel: "Mật khẩu tạm",
  });

  const built = buildSupportEmailPair({
    subject: "Thông tin tài khoản Learn on FBU của bạn",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      "Learn on FBU xin lỗi vì trước đó website tạm gián đoạn nên lượt đăng ký của bạn chưa được xử lý ngay.",
      "Hiện tài khoản Learn on FBU của bạn đã được tạo đầy đủ và xếp vào lớp bạn đã đăng ký trên Google Form.",
    ],
    credentialsBlock: {
      username: params.username,
      password: params.tempPassword,
      passwordLabel: "Mật khẩu tạm",
      copyPageUrl,
      loginUrl,
    },
    details: [{ label: "Lớp học phần", value: classSummary }],
    linkLabel: "Link đăng nhập",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Hướng dẫn đổi mật khẩu lần đầu: Sau khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ yêu cầu bạn đổi sang mật khẩu mới (tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số).",
      "Bạn không cần điền lại Google Form. Vui lòng không chia sẻ mật khẩu cho người khác.",
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  if (await hasPermanentBounce(cleanEmail)) {
    return {
      ok: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: "Địa chỉ Gmail đã lỗi vĩnh viễn trước đó, dừng gửi để bảo vệ Gmail.",
    };
  }

  const recoveryBudget = await getGmailUsageBudget();
  if (!recoveryBudget.allowHigh) {
    return {
      ok: false,
      status: "QUOTA_EXCEEDED",
      isQuotaExceeded: true,
      error: recoveryBudget.reason || "Gmail đang tạm chạm giới hạn an toàn.",
    };
  }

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
  if (claim === "PERMANENT_FAILURE") {
    return {
      ok: false,
      status: "PERMANENT_FAILURE",
      isQuotaExceeded: false,
      error: "Địa chỉ Gmail đã lỗi vĩnh viễn trước đó, dừng gửi.",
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
  const isPermanentFailure = Boolean(delivery.isPermanentFailure);
  const finalStatus: Exclude<EmailDeliveryStatus, "SENDING"> = delivery.ok
    ? "SENT"
    : isQuotaExceeded
    ? "QUOTA_EXCEEDED"
    : isPermanentFailure
    ? "PERMANENT_FAILURE"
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
 * CHỈ báo đã nhận đăng ký và đang chờ Admin/giảng viên duyệt.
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
    details.push({ label: "MSV / Mã đăng nhập", value: params.username });
  }
  if (classSummary) {
    details.push({ label: "Lớp đăng ký", value: classSummary });
  }
  if (params.sourceLabel) {
    details.push({ label: "Nguồn đăng ký", value: params.sourceLabel });
  }
  details.push({
    label: "Trạng thái",
    value: "Đang chờ Admin hoặc giảng viên duyệt",
  });

  const built = buildSupportEmailPair({
    subject: "Đã nhận đăng ký Learn on FBU (đang chờ duyệt)",
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      "Learn on FBU đã nhận được yêu cầu đăng ký của bạn.",
      "Hiện tài khoản hoặc yêu cầu vào lớp của bạn đang chờ duyệt. Bạn chưa thể vào lớp làm bài cho đến khi Admin hoặc giảng viên phê duyệt.",
      "Khi có kết quả duyệt, hệ thống sẽ gửi thông báo qua Gmail này.",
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
    subject: `Đã nhận thanh toán đơn ${params.orderCode} (chờ duyệt lớp)`,
    greeting: `Chào bạn ${params.recipientName},`,
    paragraphs: [
      `Learn on FBU đã ghi nhận thanh toán cho đơn ${params.orderCode} (${params.classNameOrCode}).`,
      "Lớp học phần sẽ được mở sau khi Admin hoặc giảng viên phê duyệt. Lịch sử thanh toán của bạn được lưu đầy đủ để đối chiếu.",
    ],
    details: [
      { label: "Mã đơn", value: params.orderCode },
      { label: "Học phần", value: params.classNameOrCode },
      { label: "Số tiền", value: amountText },
      { label: "Trạng thái thanh toán", value: "Đã thanh toán" },
      { label: "Trạng thái mở lớp", value: "Đang chờ Admin / giảng viên duyệt" },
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
          `Đơn ${params.orderCode || ""} đã ghi nhận thanh toán vẫn được giữ nguyên lịch sử (không bị hủy tự động). Admin sẽ hỗ trợ xử lý hoàn tiền hoặc đổi lớp cho bạn.`,
        ]
      : []),
    `Nếu có thắc mắc hoặc cần kiểm tra lại thông tin, vui lòng liên hệ CSKH/Zalo: ${support.zaloPhone}.`,
  ];

  const details: Array<{ label: string; value: string }> = [
    ...(params.username ? [{ label: "MSV / Mã đăng nhập", value: params.username }] : []),
    ...(params.orderCode ? [{ label: "Mã đơn", value: params.orderCode }] : []),
    { label: "Trạng thái", value: "Yêu cầu chưa được duyệt" },
    { label: "CSKH / Zalo hỗ trợ", value: support.zaloPhone },
  ];

  const built = buildSupportEmailPair({
    subject: "Cập nhật yêu cầu đăng ký Learn on FBU",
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

export async function sendAccountLockedEmail(params: {
  dedupKey: string;
  userId: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  reason: string;
  lockedAt: Date;
  lockedUntil?: Date | null;
  durationDays?: number | null;
  durationLabel?: string | null;
  actorLabel?: string | null;
}): Promise<{ delivered: boolean; status: string; error?: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) return { delivered: false, status: "NO_EMAIL" };

  const support = await getSupportContactLine();
  const lockedAtText = formatVietnamDateTime(params.lockedAt);
  const durationText = params.durationLabel?.trim()
    ? params.durationLabel.trim()
    : params.lockedUntil
    ? params.durationDays
      ? `${params.durationDays} ngày`
      : "Tạm khóa có thời hạn"
    : "Vĩnh viễn";
  const unlockText = params.lockedUntil
    ? `${formatVietnamDateTime(params.lockedUntil)} (giờ Việt Nam)`
    : "Không tự mở (khóa vĩnh viễn)";

  const built = buildSupportEmailPair({
    subject: `Thông báo khóa tài khoản Learn on FBU (${params.username})`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Tài khoản Learn on FBU của bạn (${params.username}) đã bị khóa và phiên đăng nhập hiện tại đã bị đăng xuất ngay lập tức.`,
      params.lockedUntil
        ? "Trong thời gian bị khóa, bạn sẽ không thể đăng nhập hay làm bài. Khi hết thời hạn khóa, hệ thống sẽ tự động mở khóa tài khoản (hoặc Quản trị viên có thể mở sớm). Toàn bộ lớp học, điểm số và lượt làm bài của bạn vẫn được giữ nguyên."
        : "Tài khoản đang bị khóa vĩnh viễn. Toàn bộ dữ liệu lớp học, điểm số và lượt làm bài vẫn được lưu giữ; nếu cần hỗ trợ hoặc khiếu nại, vui lòng liên hệ Quản trị viên.",
    ],
    details: [
      { label: "Tài khoản (MSV / Mã)", value: params.username },
      { label: "Lý do khóa", value: params.reason },
      { label: "Ngày bắt đầu khóa", value: `${lockedAtText} (giờ Việt Nam)` },
      { label: "Thời hạn khóa", value: durationText },
      { label: "Ngày hết hạn khóa", value: unlockText },
      ...(params.actorLabel
        ? [{ label: "Thực hiện bởi", value: params.actorLabel }]
        : []),
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "ACCOUNT_LOCKED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  }).catch((err) => ({
    delivered: false,
    status: "FAILED",
    error: err instanceof Error ? err.message : "Email send error",
  }));
}

export async function sendAccountUnlockedEmail(params: {
  dedupKey: string;
  userId: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  unlockedAt: Date;
  note?: string | null;
  wasEarlyUnlock?: boolean;
  isAutoUnlock?: boolean;
  previousLockedAt?: Date | null;
  previousLockedUntil?: Date | null;
  previousLockReason?: string | null;
  actorLabel?: string | null;
}): Promise<{ delivered: boolean; status: string; error?: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) return { delivered: false, status: "NO_EMAIL" };

  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const unlockedAtText = formatVietnamDateTime(params.unlockedAt);
  const cleanPrevReason = params.previousLockReason?.trim() || null;

  const built = buildSupportEmailPair({
    subject: params.isAutoUnlock
      ? `Tài khoản Learn on FBU đã tự động mở khóa (${params.username})`
      : `Tài khoản Learn on FBU đã được mở khóa (${params.username})`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      params.isAutoUnlock
        ? `Thời hạn khóa tài khoản Learn on FBU (${params.username}) đã kết thúc. Hệ thống đã tự động mở khóa tài khoản của bạn.`
        : params.wasEarlyUnlock
        ? `Quản trị viên đã mở khóa sớm tài khoản Learn on FBU của bạn (${params.username}).`
        : `Tài khoản Learn on FBU của bạn (${params.username}) đã được mở khóa và hoạt động bình thường trở lại.`,
      "Toàn bộ lớp học, điểm số và lịch sử làm bài của bạn đều được giữ nguyên.",
      ...(params.note ? [`Ghi chú: ${params.note}`] : []),
    ],
    details: [
      { label: "Tài khoản (MSV / Mã)", value: params.username },
      ...(params.previousLockedAt
        ? [
            {
              label: "Giờ bắt đầu khóa trước đó",
              value: `${formatVietnamDateTime(params.previousLockedAt)} (giờ Việt Nam)`,
            },
          ]
        : []),
      {
        label: "Hạn khóa cũ",
        value: params.previousLockedUntil
          ? `${formatVietnamDateTime(params.previousLockedUntil)} (giờ Việt Nam)`
          : "Vĩnh viễn",
      },
      ...(cleanPrevReason
        ? [{ label: "Lý do khóa trước đó", value: cleanPrevReason }]
        : []),
      { label: "Ngày giờ mở khóa", value: `${unlockedAtText} (giờ Việt Nam)` },
      { label: "Trạng thái hiện tại", value: "Đang hoạt động" },
      ...(params.actorLabel
        ? [{ label: "Thực hiện bởi", value: params.actorLabel }]
        : []),
    ],
    linkLabel: "Đăng nhập ngay",
    linkUrl: `${baseUrl}/login`,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "ACCOUNT_UNLOCKED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  }).catch((err) => ({
    delivered: false,
    status: "FAILED",
    error: err instanceof Error ? err.message : "Email send error",
  }));
}

export async function sendPremiumGrantedEmail(params: {
  dedupKey: string;
  userId: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  grantedAt: Date;
  expiresAt?: Date | null;
  durationDays?: number | null;
  bonusCoinsAwarded?: number;
}): Promise<{ delivered: boolean; status: string; error?: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) return { delivered: false, status: "NO_EMAIL" };

  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const grantedAtText = formatVietnamDateTime(params.grantedAt);
  const bonusCoins =
    typeof params.bonusCoinsAwarded === "number" && params.bonusCoinsAwarded > 0
      ? params.bonusCoinsAwarded
      : 0;
  const formattedBonus = bonusCoins > 0 ? bonusCoins.toLocaleString("vi-VN") : "";
  const durationText = params.expiresAt
    ? params.durationDays
      ? `${params.durationDays} ngày`
      : "Có thời hạn"
    : "Vĩnh viễn";
  const expiresText = params.expiresAt
    ? `${formatVietnamDateTime(params.expiresAt)} (giờ Việt Nam)`
    : "Không hết hạn (Vĩnh viễn)";

  const paragraphs = [
    `Quản trị viên Learn on FBU vừa tặng gói Premium cho tài khoản ${params.username}.`,
    params.expiresAt
      ? "Gói Premium theo ngày không kèm Xu Chăm. Khi hết hạn Premium, tài khoản sẽ tự động chuyển về gói thường (dữ liệu và điểm số vẫn giữ nguyên)."
      : bonusCoins > 0
      ? `Tài khoản của bạn được kích hoạt Premium vĩnh viễn và tặng kèm +${formattedBonus} Xu Chăm để đổi phụ kiện trong Cửa hàng nhân vật.`
      : "Tài khoản của bạn được kích hoạt Premium vĩnh viễn.",
  ];

  const details: Array<{ label: string; value: string }> = [
    { label: "Tài khoản (MSV)", value: params.username },
    { label: "Ngày nhận Premium", value: `${grantedAtText} (giờ Việt Nam)` },
    { label: "Thời hạn", value: durationText },
    { label: "Ngày hết hạn", value: expiresText },
  ];
  if (bonusCoins > 0) {
    details.push({ label: "Quà tặng kèm", value: `+${formattedBonus} Xu Chăm` });
  }

  const built = buildSupportEmailPair({
    subject:
      bonusCoins > 0
        ? `Chúc mừng bạn nhận Premium vĩnh viễn (+${formattedBonus} Xu Chăm) — ${params.username}`
        : `Chúc mừng bạn nhận Premium trên Learn on FBU (${params.username})`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs,
    details,
    linkLabel: "Truy cập Learn on FBU",
    linkUrl: `${baseUrl}/student`,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "PREMIUM_GRANTED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  }).catch((err) => ({
    delivered: false,
    status: "FAILED",
    error: err instanceof Error ? err.message : "Email send error",
  }));
}

export async function sendAccountDeletedEmail(params: {
  dedupKey: string;
  userId: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  deletedAt: Date;
  purgeAt: Date;
  reason?: string | null;
  actorLabel?: string | null;
}): Promise<{ delivered: boolean; status: string; error?: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) return { delivered: false, status: "NO_EMAIL" };

  const support = await getSupportContactLine();
  const deletedAtText = formatVietnamDateTime(params.deletedAt);
  const purgeAtText = formatVietnamDateTime(params.purgeAt);

  const built = buildSupportEmailPair({
    subject: `Thông báo xóa tài khoản Learn on FBU (${params.username})`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Tài khoản Learn on FBU của bạn (${params.username}) đã được chuyển vào thùng rác và phiên đăng nhập đã bị đăng xuất ngay lập tức.`,
      "Trong vòng 30 ngày kể từ ngày xóa, Quản trị viên có thể khôi phục lại toàn bộ tài khoản, lớp học, điểm số và lượt làm bài như chưa xóa. Sau 30 ngày, hệ thống sẽ tự động xóa vĩnh viễn.",
      "Bạn vẫn được phép đăng ký lại tài khoản mới bằng MSV cũ nếu cần.",
    ],
    details: [
      { label: "Tài khoản (MSV / Mã)", value: params.username },
      { label: "Ngày bắt đầu xóa", value: `${deletedAtText} (giờ Việt Nam)` },
      { label: "Thời hạn lưu thùng rác", value: "30 ngày" },
      { label: "Ngày hết hạn (tự xóa vĩnh viễn)", value: `${purgeAtText} (giờ Việt Nam)` },
      ...(params.reason ? [{ label: "Lý do xóa", value: params.reason }] : []),
      ...(params.actorLabel
        ? [{ label: "Thực hiện bởi", value: params.actorLabel }]
        : []),
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "ACCOUNT_DELETED_TRASH",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  }).catch((err) => ({
    delivered: false,
    status: "FAILED",
    error: err instanceof Error ? err.message : "Email send error",
  }));
}

export async function sendAccountRestoredEmail(params: {
  dedupKey: string;
  userId: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  deletedAt: Date;
  purgeAt: Date;
  restoredAt: Date;
  deletedReason?: string | null;
  actorLabel?: string | null;
}): Promise<{ delivered: boolean; status: string; error?: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) return { delivered: false, status: "NO_EMAIL" };

  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const deletedAtText = formatVietnamDateTime(params.deletedAt);
  const purgeAtText = formatVietnamDateTime(params.purgeAt);
  const restoredAtText = formatVietnamDateTime(params.restoredAt);
  const cleanDeleteReason = params.deletedReason?.trim() || null;

  const built = buildSupportEmailPair({
    subject: `Tài khoản Learn on FBU đã được khôi phục (${params.username})`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Quản trị viên đã khôi phục tài khoản Learn on FBU của bạn (${params.username}) từ thùng rác.`,
      "Toàn bộ tài khoản, lớp học, điểm số và lượt làm bài của bạn đã trở lại đầy đủ như trước khi xóa.",
    ],
    details: [
      { label: "Tài khoản (MSV / Mã)", value: params.username },
      { label: "Ngày xóa trước đó", value: `${deletedAtText} (giờ Việt Nam)` },
      { label: "Hạn thùng rác 30 ngày cũ", value: `${purgeAtText} (giờ Việt Nam)` },
      ...(cleanDeleteReason
        ? [{ label: "Lý do xóa trước đó", value: cleanDeleteReason }]
        : []),
      { label: "Ngày giờ khôi phục", value: `${restoredAtText} (giờ Việt Nam)` },
      { label: "Trạng thái hiện tại", value: "Đã khôi phục (hoạt động trở lại)" },
      ...(params.actorLabel
        ? [{ label: "Thực hiện bởi", value: params.actorLabel }]
        : []),
    ],
    linkLabel: "Đăng nhập lại ngay",
    linkUrl: `${baseUrl}/login`,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "ACCOUNT_RESTORED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  }).catch((err) => ({
    delivered: false,
    status: "FAILED",
    error: err instanceof Error ? err.message : "Email send error",
  }));
}

export async function sendAccountPurgedEmail(params: {
  dedupKey: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  deletedAt: Date;
  purgeAt: Date;
}): Promise<{ delivered: boolean; status: string; error?: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) return { delivered: false, status: "NO_EMAIL" };

  const support = await getSupportContactLine();
  const deletedAtText = formatVietnamDateTime(params.deletedAt);
  const purgeAtText = formatVietnamDateTime(params.purgeAt);

  const built = buildSupportEmailPair({
    subject: `Tài khoản Learn on FBU đã tự xóa vĩnh viễn sau 30 ngày (${params.username})`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Tài khoản Learn on FBU (${params.username}) đã hết thời hạn 30 ngày trong thùng rác và vừa được hệ thống tự động xóa vĩnh viễn.`,
    ],
    details: [
      { label: "Tài khoản (MSV / Mã)", value: params.username },
      { label: "Ngày đưa vào thùng rác", value: `${deletedAtText} (giờ Việt Nam)` },
      { label: "Ngày hết hạn tự xóa vĩnh viễn", value: `${purgeAtText} (giờ Việt Nam)` },
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "ACCOUNT_PURGED",
    userId: null,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  }).catch((err) => ({
    delivered: false,
    status: "FAILED",
    error: err instanceof Error ? err.message : "Email send error",
  }));
}

export async function sendTeacherRelatedStudentLifecycleEmail(params: {
  dedupKey: string;
  teacherId: string;
  teacherEmail: string | null | undefined;
  teacherName: string;
  studentFullName: string;
  studentUsername: string;
  classCodes: string[];
  eventKind:
    | "LOCKED"
    | "UNLOCKED"
    | "AUTO_UNLOCKED"
    | "DELETED_TRASH"
    | "RESTORED"
    | "PURGED";
  startedAt: Date;
  expiresAt?: Date | null;
  durationLabel?: string | null;
  reason?: string | null;
  actorLabel?: string | null;
}): Promise<{ delivered: boolean; status: string; error?: string }> {
  const cleanEmail = normalizeOptionalEmail(params.teacherEmail);
  if (!cleanEmail) return { delivered: false, status: "NO_EMAIL" };

  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const startedText = `${formatVietnamDateTime(params.startedAt)} (giờ Việt Nam)`;
  const expiresText = params.expiresAt
    ? `${formatVietnamDateTime(params.expiresAt)} (giờ Việt Nam)`
    : params.eventKind === "LOCKED"
    ? "Vĩnh viễn (không tự mở)"
    : "Không áp dụng";
  const classText =
    params.classCodes.length > 0 ? params.classCodes.join(", ") : "Lớp phụ trách";

  const actionMeta: Record<
    typeof params.eventKind,
    { subject: string; headline: string; statusLabel: string }
  > = {
    LOCKED: {
      subject: `Thông báo khóa tài khoản SV ${params.studentUsername} (${classText})`,
      headline: `Tài khoản sinh viên ${params.studentFullName} (${params.studentUsername}) thuộc lớp ${classText} vừa bị khóa. Lớp học, điểm và lượt làm bài vẫn được giữ nguyên.`,
      statusLabel: "Đã khóa",
    },
    UNLOCKED: {
      subject: `Thông báo mở khóa tài khoản SV ${params.studentUsername} (${classText})`,
      headline: `Tài khoản sinh viên ${params.studentFullName} (${params.studentUsername}) thuộc lớp ${classText} vừa được mở khóa và hoạt động trở lại.`,
      statusLabel: "Đã mở khóa (Hoạt động)",
    },
    AUTO_UNLOCKED: {
      subject: `SV ${params.studentUsername} đã tự động mở khóa khi hết hạn (${classText})`,
      headline: `Tài khoản sinh viên ${params.studentFullName} (${params.studentUsername}) thuộc lớp ${classText} đã hết hạn khóa và được hệ thống tự động mở khóa.`,
      statusLabel: "Tự động mở khóa (Hoạt động)",
    },
    DELETED_TRASH: {
      subject: `Thông báo xóa tài khoản SV ${params.studentUsername} vào thùng rác 30 ngày (${classText})`,
      headline: `Tài khoản sinh viên ${params.studentFullName} (${params.studentUsername}) thuộc lớp ${classText} vừa được chuyển vào thùng rác 30 ngày và ẩn khỏi danh sách lớp. Trong 30 ngày Admin có thể khôi phục nguyên vẹn.`,
      statusLabel: "Đã xóa vào thùng rác (30 ngày)",
    },
    RESTORED: {
      subject: `Thông báo khôi phục tài khoản SV ${params.studentUsername} (${classText})`,
      headline: `Tài khoản sinh viên ${params.studentFullName} (${params.studentUsername}) thuộc lớp ${classText} vừa được khôi phục từ thùng rác. Lớp học, điểm và lượt làm bài đã trở lại đầy đủ.`,
      statusLabel: "Đã khôi phục từ thùng rác",
    },
    PURGED: {
      subject: `SV ${params.studentUsername} đã tự xóa vĩnh viễn sau 30 ngày (${classText})`,
      headline: `Tài khoản sinh viên ${params.studentFullName} (${params.studentUsername}) thuộc lớp ${classText} đã hết hạn 30 ngày trong thùng rác và vừa bị xóa vĩnh viễn.`,
      statusLabel: "Đã tự xóa vĩnh viễn",
    },
  };

  const meta = actionMeta[params.eventKind];
  const details: Array<{ label: string; value: string }> = [
    { label: "Sinh viên", value: `${params.studentFullName} (${params.studentUsername})` },
    { label: "Lớp liên quan", value: classText },
    { label: "Trạng thái", value: meta.statusLabel },
    { label: "Ngày bắt đầu", value: startedText },
  ];
  if (params.durationLabel) {
    details.push({ label: "Thời hạn", value: params.durationLabel });
  }
  if (
    params.eventKind === "LOCKED" ||
    params.eventKind === "DELETED_TRASH" ||
    params.eventKind === "RESTORED" ||
    params.eventKind === "PURGED"
  ) {
    details.push({
      label:
        params.eventKind === "DELETED_TRASH" || params.eventKind === "PURGED"
          ? "Ngày hết hạn tự xóa vĩnh viễn"
          : params.eventKind === "RESTORED"
          ? "Hạn thùng rác 30 ngày cũ"
          : "Ngày hết hạn khóa",
      value: expiresText,
    });
  }
  if (params.reason) {
    details.push({ label: "Lý do", value: params.reason });
  }
  if (params.actorLabel) {
    details.push({ label: "Thực hiện bởi", value: params.actorLabel });
  }

  const built = buildSupportEmailPair({
    subject: meta.subject,
    greeting: `Chào thầy/cô ${params.teacherName},`,
    paragraphs: [meta.headline],
    details,
    linkLabel: "Xem danh sách sinh viên",
    linkUrl: `${baseUrl}/teacher/students`,
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  return dispatchDeduplicatedEmail({
    dedupKey: params.dedupKey,
    eventType: "TEACHER_STUDENT_LIFECYCLE",
    userId: params.teacherId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  }).catch((err) => ({
    delivered: false,
    status: "FAILED",
    error: err instanceof Error ? err.message : "Email send error",
  }));
}

/**
 * Xử lý giãn nhịp hàng đợi email:
 * - Luôn ưu tiên thư GIAO DỊCH (tạo tài khoản, mật khẩu tạm Google Form, duyệt lớp, xác nhận đơn)
 *   trước thư THÔNG BÁO (NEW_EXAM / EXPIRING_3_DAYS).
 * - Không gửi lại địa chỉ lỗi vĩnh viễn (PERMANENT_FAILURE); dừng mọi retry ngay khi phát hiện lỗi 550.
 * - Với thư cấp tài khoản/mật khẩu: chỉ gửi khi tài khoản còn dùng mật khẩu mặc định, chưa từng gửi thành công,
 *   và Gmail trên tài khoản trùng đúng dòng chờ. Mật khẩu tạm sinh mới ngay lúc gửi, chỉ lưu hash sau khi SMTP nhận,
 *   và KHÔNG bao giờ ghi mật khẩu vào nhật ký.
 * - Dừng ngay ở lỗi chạm hạn mức Gmail (550-5.4.5) đầu tiên để tránh dồn thư.
 */
export async function processEmailQueueBatch(options?: {
  maxItems?: number;
  delayMs?: number;
}): Promise<{
  checked: number;
  sent: number;
  sentHigh: number;
  sentLow: number;
  failed: number;
  permanentFailed: number;
  skipped: number;
  stoppedByBudget: boolean;
  budgetReason?: string;
}> {
  const maxItems = Math.min(20, Math.max(1, options?.maxItems ?? 5));
  const delayMs = options?.delayMs ?? DEFAULT_BULK_EMAIL_DELAY_MS;

  if (!isEmailTransportConfigured()) {
    return {
      checked: 0,
      sent: 0,
      sentHigh: 0,
      sentLow: 0,
      failed: 0,
      permanentFailed: 0,
      skipped: 0,
      stoppedByBudget: false,
      budgetReason: "Chưa cấu hình Gmail SMTP trên máy chủ.",
    };
  }

  const initialBudget = await getGmailUsageBudget();
  if (!initialBudget.allowHigh) {
    return {
      checked: 0,
      sent: 0,
      sentHigh: 0,
      sentLow: 0,
      failed: 0,
      permanentFailed: 0,
      skipped: 0,
      stoppedByBudget: true,
      budgetReason: initialBudget.reason,
    };
  }

  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60_000);
  const [highRows, lowRows] = await Promise.all([
    prisma.emailNotificationLog.findMany({
      where: {
        eventType: {
          notIn: [
            "NEW_EXAM",
            "ONE_ATTEMPT_LEFT",
            "EXPIRING_3_DAYS",
            "ADMIN_NOTICE",
            "PROMO_TOEIC",
          ],
        },
        status: { in: ["QUEUED", "FAILED", "QUOTA_EXCEEDED"] },
        createdAt: { gte: since7d },
      },
      orderBy: { createdAt: "asc" },
      take: maxItems * 6,
      select: {
        id: true,
        dedupKey: true,
        eventType: true,
        userId: true,
        toEmail: true,
        subject: true,
        errorDetail: true,
        status: true,
        createdAt: true,
      },
    }),
    initialBudget.allowLow
      ? prisma.emailNotificationLog.findMany({
          where: {
            eventType: { in: ["NEW_EXAM", "EXPIRING_3_DAYS"] },
            status: { in: ["QUEUED", "FAILED", "QUOTA_EXCEEDED"] },
          },
          orderBy: { createdAt: "asc" },
          take: maxItems * 4,
          select: {
            id: true,
            dedupKey: true,
            eventType: true,
            userId: true,
            toEmail: true,
            subject: true,
            errorDetail: true,
            status: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const nowMs = Date.now();
  const dueRows = selectPrioritizedQueueRows([...highRows, ...lowRows], nowMs);

  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  // Tái sử dụng 1 kết nối SMTP pooled cho cả lô thay vì mở/đóng TLS cho từng email
  const pooledGmail =
    dueRows.length > 0 ? createGmailTransporter({ pooled: true }) : null;
  let trackedSent1m = initialBudget.sent1m;
  let trackedSent1h = initialBudget.sent1h;
  let trackedSent24h = initialBudget.sent24h;
  let trackedPendingHigh = initialBudget.pendingHighCount;

  let checked = 0;
  let sent = 0;
  let sentHigh = 0;
  let sentLow = 0;
  let failed = 0;
  let permanentFailed = 0;
  let skipped = 0;
  let stoppedByBudget = false;
  let budgetReason: string | undefined;

  try {
  for (let i = 0; i < dueRows.length && checked < maxItems; i++) {
    const row = dueRows[i];
    const rowPriority = getEmailPriority(row.eventType);
    const budget = evaluateGmailBudget({
      sent1m: trackedSent1m,
      sent1h: trackedSent1h,
      sent24h: trackedSent24h,
      pendingHighCount: trackedPendingHigh,
    });

    if (rowPriority === "HIGH" && !budget.allowHigh) {
      stoppedByBudget = true;
      budgetReason = budget.reason;
      break;
    }
    if (rowPriority === "LOW" && !budget.allowLow) {
      stoppedByBudget = true;
      budgetReason = budget.reason;
      break;
    }

    const cleanEmail = normalizeOptionalEmail(row.toEmail);
    if (!cleanEmail || (await hasPermanentBounce(cleanEmail))) {
      await finalizeEmailDedupSlot({
        dedupKey: row.dedupKey,
        eventType: row.eventType,
        userId: row.userId,
        toEmail: row.toEmail,
        subject: row.subject,
        status: "PERMANENT_FAILURE",
        errorDetail: "Địa chỉ email không hợp lệ hoặc đã lỗi vĩnh viễn trước đó.",
      });
      if (row.userId && CREDENTIAL_HIGH_EVENT_TYPES.has(row.eventType)) {
        await prisma.googleFormSubmissionLog
          .updateMany({
            where: { outcome: "CREATED", createdUserId: row.userId },
            data: {
              emailSent: false,
              sheetStatus:
                "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)",
            },
          })
          .catch(() => null);
      }
      permanentFailed++;
      continue;
    }

    const meta = parseQueuedErrorDetail(row.errorDetail);
    const nextRetry = meta.retryCount + 1;
    let built: { subject: string; html: string; text: string } | null = null;
    let unsubscribeUrl: string | undefined;
    let pendingCredentialUpdate: { userId: string; tempPassword: string } | null =
      null;

    if (CREDENTIAL_HIGH_EVENT_TYPES.has(row.eventType)) {
      if (!row.userId) {
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: "Thiếu mã tài khoản để cấp lại mật khẩu tạm.",
        });
        skipped++;
        continue;
      }

      const [user, priorCredMail, priorFormSent] = await Promise.all([
        prisma.user.findUnique({
          where: { id: row.userId },
          select: {
            id: true,
            username: true,
            fullName: true,
            email: true,
            role: true,
            status: true,
            isDefaultPassword: true,
            mustChangePassword: true,
            enrollments: {
              select: { class: { select: { code: true } } },
              orderBy: { createdAt: "asc" },
            },
          },
        }),
        hasExistingAccountCredentialEmail(row.userId),
        prisma.googleFormSubmissionLog.findFirst({
          where: { outcome: "CREATED", emailSent: true, createdUserId: row.userId },
          select: { id: true },
        }),
      ]);

      const userEmailNorm = normalizeOptionalEmail(user?.email);
      if (
        !user ||
        user.role !== "STUDENT" ||
        user.status !== "ACTIVE" ||
        !user.isDefaultPassword ||
        !user.mustChangePassword ||
        priorCredMail === "SENT" ||
        Boolean(priorFormSent) ||
        userEmailNorm !== cleanEmail
      ) {
        const skipReason =
          priorCredMail === "SENT" || priorFormSent
            ? "Tài khoản đã được gửi thư thông tin trước đó (không gửi trùng)."
            : user && (!user.isDefaultPassword || !user.mustChangePassword)
            ? "Sinh viên đã tự đăng nhập và đổi mật khẩu (không gửi lại)."
            : userEmailNorm && userEmailNorm !== cleanEmail
            ? "Gmail tài khoản đã đổi sang địa chỉ khác; chờ Admin xác nhận gửi lại 1 lần."
            : "Tài khoản không còn ở trạng thái cần gửi mật khẩu tạm.";
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: skipReason,
        });
        skipped++;
        continue;
      }

      const tempPassword = generateRandomTempPassword(10);
      const classSummary =
        user.enrollments.map((e) => e.class.code).filter(Boolean).join(", ") ||
        "Theo lớp đã đăng ký";
      const queuedCopyUrl = await createCredentialCopyTicket({
        baseUrl,
        userId: user.id,
        username: user.username,
        password: tempPassword,
        passwordLabel: "Mật khẩu tạm",
      });
      built = buildSupportEmailPair({
        subject: "Thông tin tài khoản Learn on FBU của bạn",
        greeting: `Chào bạn ${user.fullName},`,
        paragraphs: [
          "Tài khoản Learn on FBU của bạn đã được tạo và kích hoạt.",
          "Dưới đây là thông tin đăng nhập của bạn:",
        ],
        credentialsBlock: {
          username: user.username,
          password: tempPassword,
          passwordLabel: "Mật khẩu tạm",
          copyPageUrl: queuedCopyUrl,
          loginUrl: `${baseUrl}/login`,
        },
        details: [{ label: "Lớp học phần", value: classSummary }],
        linkLabel: "Link đăng nhập",
        linkUrl: `${baseUrl}/login`,
        afterParagraphs: [
          "Sau khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ yêu cầu bạn đổi sang mật khẩu mới tối thiểu 8 ký tự (gồm chữ hoa, chữ thường và số).",
          "Vui lòng không chia sẻ mật khẩu cho người khác.",
        ],
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });
      pendingCredentialUpdate = { userId: user.id, tempPassword };
    } else if (row.eventType === "PASSWORD_RESET_TEMP") {
      await finalizeEmailDedupSlot({
        dedupKey: row.dedupKey,
        eventType: row.eventType,
        userId: row.userId,
        toEmail: cleanEmail,
        subject: row.subject,
        status: "SKIPPED",
        errorDetail:
          "Không tự đặt lại mật khẩu trong hàng đợi nền. Sinh viên hãy bấm Quên mật khẩu nếu vẫn cần.",
      });
      skipped++;
      continue;
    } else if (row.eventType === "ACCOUNT_APPROVED" && row.userId) {
      const user = await prisma.user.findUnique({
        where: { id: row.userId },
        select: {
          id: true,
          fullName: true,
          username: true,
          email: true,
          status: true,
        },
      });
      if (
        !user ||
        user.status !== "ACTIVE" ||
        normalizeOptionalEmail(user.email) !== cleanEmail
      ) {
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: "Tài khoản không còn hoạt động hoặc Gmail đã thay đổi.",
        });
        skipped++;
        continue;
      }
      built = buildSupportEmailPair({
        subject: "Tài khoản Learn on FBU của bạn đã được kích hoạt",
        greeting: `Chào bạn ${user.fullName},`,
        paragraphs: [
          "Tài khoản Learn on FBU của bạn đã được kích hoạt.",
          "Bạn có thể đăng nhập để làm bài tập và xem tài liệu học phần.",
        ],
        details: [{ label: "Tên đăng nhập", value: user.username }],
        linkLabel: "Link vào học",
        linkUrl: `${baseUrl}/student`,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });
    } else if (
      (row.eventType === "ACCOUNT_LOCKED" ||
        row.eventType === "ACCOUNT_UNLOCKED" ||
        row.eventType === "PREMIUM_GRANTED" ||
        row.eventType === "ACCOUNT_DELETED_TRASH" ||
        row.eventType === "ACCOUNT_RESTORED") &&
      row.userId
    ) {
      const user = await prisma.user.findUnique({
        where: { id: row.userId },
        select: {
          id: true,
          fullName: true,
          username: true,
          deletedOriginalUsername: true,
          lockedAt: true,
          lockedUntil: true,
          lockReason: true,
          premiumGrantedAt: true,
          premiumExpiresAt: true,
          deletedAt: true,
          deletedReason: true,
        },
      });
      if (!user) {
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: "Tài khoản không còn tồn tại.",
        });
        skipped++;
        continue;
      }
      const displayUser = user.deletedOriginalUsername || user.username;
      if (row.eventType === "ACCOUNT_LOCKED") {
        built = buildSupportEmailPair({
          subject: `Thông báo khóa tài khoản Learn on FBU (${displayUser})`,
          greeting: `Chào bạn ${user.fullName},`,
          paragraphs: [
            `Tài khoản Learn on FBU của bạn (${displayUser}) đã bị khóa.`,
          ],
          details: [
            { label: "Tài khoản (MSV)", value: displayUser },
            { label: "Lý do khóa", value: user.lockReason || "Bị khóa bởi hệ thống / Quản trị viên" },
            {
              label: "Ngày giờ bị khóa",
              value: user.lockedAt ? `${formatVietnamDateTime(user.lockedAt)} (giờ Việt Nam)` : "—",
            },
            {
              label: "Ngày giờ mở khóa",
              value: user.lockedUntil
                ? `${formatVietnamDateTime(user.lockedUntil)} (giờ Việt Nam)`
                : "Khóa vĩnh viễn",
            },
          ],
          supportZaloPhone: support.zaloPhone,
          senderEmail: support.senderEmail,
        });
      } else if (row.eventType === "ACCOUNT_UNLOCKED") {
        built = buildSupportEmailPair({
          subject: `Tài khoản Learn on FBU đã được mở khóa (${displayUser})`,
          greeting: `Chào bạn ${user.fullName},`,
          paragraphs: [
            `Tài khoản Learn on FBU của bạn (${displayUser}) đã được mở khóa và hoạt động bình thường.`,
          ],
          linkLabel: "Đăng nhập ngay",
          linkUrl: `${baseUrl}/login`,
          supportZaloPhone: support.zaloPhone,
          senderEmail: support.senderEmail,
        });
      } else if (row.eventType === "PREMIUM_GRANTED") {
        built = buildSupportEmailPair({
          subject: `Chúc mừng bạn nhận Premium trên Learn on FBU (${displayUser})`,
          greeting: `Chào bạn ${user.fullName},`,
          paragraphs: [
            `Tài khoản ${displayUser} của bạn đã được kích hoạt gói Premium.`,
          ],
          details: [
            {
              label: "Ngày nhận Premium",
              value: user.premiumGrantedAt
                ? `${formatVietnamDateTime(user.premiumGrantedAt)} (giờ Việt Nam)`
                : "—",
            },
            {
              label: "Ngày hết hạn",
              value: user.premiumExpiresAt
                ? `${formatVietnamDateTime(user.premiumExpiresAt)} (giờ Việt Nam)`
                : "Vĩnh viễn",
            },
          ],
          linkLabel: "Truy cập Learn on FBU",
          linkUrl: `${baseUrl}/student`,
          supportZaloPhone: support.zaloPhone,
          senderEmail: support.senderEmail,
        });
      } else if (row.eventType === "ACCOUNT_RESTORED") {
        built = buildSupportEmailPair({
          subject: `Tài khoản Learn on FBU đã được khôi phục (${displayUser})`,
          greeting: `Chào bạn ${user.fullName},`,
          paragraphs: [
            `Tài khoản Learn on FBU (${displayUser}) đã được khôi phục từ thùng rác. Toàn bộ lớp học, điểm số và lượt làm bài đã trở lại đầy đủ.`,
          ],
          linkLabel: "Đăng nhập lại ngay",
          linkUrl: `${baseUrl}/login`,
          supportZaloPhone: support.zaloPhone,
          senderEmail: support.senderEmail,
        });
      } else {
        const deletedAt = user.deletedAt || new Date();
        const purgeAt = new Date(deletedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
        built = buildSupportEmailPair({
          subject: `Thông báo xóa tài khoản Learn on FBU (${displayUser})`,
          greeting: `Chào bạn ${user.fullName},`,
          paragraphs: [
            `Tài khoản Learn on FBU (${displayUser}) đã được chuyển vào thùng rác 30 ngày.`,
            "Trong 30 ngày Admin có thể khôi phục; sau 30 ngày tự xóa vĩnh viễn. Bạn được phép đăng ký lại bằng MSV cũ.",
          ],
          details: [
            { label: "Ngày xóa", value: `${formatVietnamDateTime(deletedAt)} (giờ Việt Nam)` },
            { label: "Ngày tự xóa vĩnh viễn", value: `${formatVietnamDateTime(purgeAt)} (giờ Việt Nam)` },
            ...(user.deletedReason ? [{ label: "Lý do", value: user.deletedReason }] : []),
          ],
          supportZaloPhone: support.zaloPhone,
          senderEmail: support.senderEmail,
        });
      }
    } else if (row.eventType === "ENROLLMENT_APPROVED") {
      const enrollmentId = row.dedupKey.split(":")[1];
      const enr = enrollmentId
        ? await prisma.classEnrollment.findUnique({
            where: { id: enrollmentId },
            select: {
              approvalStatus: true,
              class: { select: { code: true } },
              student: {
                select: {
                  fullName: true,
                  username: true,
                  email: true,
                  status: true,
                },
              },
            },
          })
        : null;
      if (
        !enr ||
        enr.approvalStatus !== "APPROVED" ||
        enr.student.status !== "ACTIVE" ||
        normalizeOptionalEmail(enr.student.email) !== cleanEmail
      ) {
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: "Lượt duyệt vào lớp không còn cần gửi lại.",
        });
        skipped++;
        continue;
      }
      built = buildSupportEmailPair({
        subject: `Đã duyệt vào lớp ${enr.class.code} trên Learn on FBU`,
        greeting: `Chào bạn ${enr.student.fullName},`,
        paragraphs: [
          `Yêu cầu vào lớp ${enr.class.code} của bạn đã được phê duyệt.`,
          "Bạn có thể đăng nhập Learn on FBU để xem bài ôn tập và bắt đầu học ngay.",
        ],
        details: [
          { label: "Tên đăng nhập", value: enr.student.username },
          { label: "Lớp đã duyệt", value: enr.class.code },
        ],
        linkLabel: "Link vào lớp học",
        linkUrl: `${baseUrl}/student/classes`,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
      });
    } else if (
      row.eventType === "ORDER_CONFIRMED" ||
      row.eventType === "PAYMENT_PENDING_APPROVAL"
    ) {
      const orderId = row.dedupKey.split(":")[1];
      const ord = orderId
        ? await prisma.classMaterialOrder.findUnique({
            where: { id: orderId },
            select: {
              orderCode: true,
              buyerName: true,
              buyerContact: true,
              status: true,
              approvalStatus: true,
              amountVnd: true,
              user: { select: { username: true, email: true } },
              class: { select: { code: true } },
              extraClass: { select: { code: true } },
            },
          })
        : null;
      const orderEmail =
        normalizeOptionalEmail(ord?.user?.email) ||
        extractEmailFromContact(ord?.buyerContact);
      if (!ord || orderEmail !== cleanEmail) {
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: "Đơn hàng không còn tồn tại hoặc Gmail liên hệ đã thay đổi.",
        });
        skipped++;
        continue;
      }
      const clsText = ord.extraClass?.code
        ? `${ord.class.code}, ${ord.extraClass.code}`
        : ord.class.code;
      built =
        row.eventType === "ORDER_CONFIRMED"
          ? buildSupportEmailPair({
              subject: `Xác nhận đơn ${ord.orderCode} trên Learn on FBU`,
              greeting: `Chào bạn ${ord.buyerName || ord.user?.username || "bạn"},`,
              paragraphs: [
                `Đơn ${ord.orderCode} (${clsText}) trên Learn on FBU đã được xác nhận.`,
              ],
              details: [
                { label: "Mã đơn", value: ord.orderCode },
                { label: "Học phần", value: clsText },
                ...(ord.user?.username
                  ? [{ label: "Tên đăng nhập", value: ord.user.username }]
                  : []),
              ],
              linkLabel: ord.user?.username ? "Link vào học" : "Trang chủ Learn on FBU",
              linkUrl: ord.user?.username ? `${baseUrl}/student` : baseUrl,
              supportZaloPhone: support.zaloPhone,
              senderEmail: support.senderEmail,
            })
          : buildSupportEmailPair({
              subject: `Đã nhận thanh toán đơn ${ord.orderCode} (chờ duyệt lớp)`,
              greeting: `Chào bạn ${ord.buyerName || "bạn"},`,
              paragraphs: [
                `Learn on FBU đã ghi nhận thanh toán cho đơn ${ord.orderCode} (${clsText}).`,
                "Lớp học phần sẽ được mở sau khi Admin hoặc giảng viên phê duyệt.",
              ],
              details: [
                { label: "Mã đơn", value: ord.orderCode },
                { label: "Học phần", value: clsText },
              ],
              linkLabel: "Trang chủ Learn on FBU",
              linkUrl: baseUrl,
              supportZaloPhone: support.zaloPhone,
              senderEmail: support.senderEmail,
            });
    } else if (row.eventType === "NEW_EXAM" && isNotificationEmailEvent(row.eventType)) {
      const parts = row.dedupKey.split(":");
      const examId = parts[1];
      const userId = parts[2] || row.userId || "";
      if (!examId || !userId) {
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: "Thiếu mã đề/sinh viên để tạo lại thư thông báo.",
        });
        skipped++;
        continue;
      }

      const [exam, user] = await Promise.all([
        prisma.exam.findUnique({
          where: { id: examId },
          select: { id: true, title: true, maxAttempts: true, status: true, deletedAt: true },
        }),
        prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, fullName: true, username: true, status: true, emailNotificationsEnabled: true },
        }),
      ]);

      if (!exam || exam.deletedAt || exam.status !== "PUBLISHED" || !user || user.status !== "ACTIVE" || !user.emailNotificationsEnabled) {
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: !user?.emailNotificationsEnabled
            ? "Sinh viên đã ngừng nhận email thông báo."
            : "Đề hoặc tài khoản không còn hiệu lực.",
        });
        skipped++;
        continue;
      }

      unsubscribeUrl = buildNotificationUnsubscribeUrl(user.id, cleanEmail);
      built = buildSupportEmailPair({
        subject: `Bài kiểm tra mới trên Learn on FBU: ${exam.title}`,
        greeting: `Chào bạn ${user.fullName},`,
        paragraphs: [
          `Học phần bạn đang theo học có bài kiểm tra mới: "${exam.title}".`,
          `Giới hạn làm bài mỗi ngày: tối đa ${STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài (Thường) hoặc ${PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài (Premium), tự reset lúc 00:00 giờ Việt Nam.`,
          "Bạn vui lòng đăng nhập Learn on FBU để xem và hoàn thành bài đúng thời gian.",
        ],
        details: [{ label: "Tên đăng nhập", value: user.username }],
        linkLabel: "Đường dẫn bài kiểm tra",
        linkUrl: `${baseUrl}/student/exams/${exam.id}`,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
        unsubscribeUrl,
      });
    } else if (row.eventType === "EXPIRING_3_DAYS" && isNotificationEmailEvent(row.eventType)) {
      const parts = row.dedupKey.split(":");
      const enrollmentId = parts[1];
      if (!enrollmentId) {
        skipped++;
        continue;
      }
      const enr = await prisma.classEnrollment.findUnique({
        where: { id: enrollmentId },
        select: {
          id: true,
          expiresAt: true,
          approvalStatus: true,
          class: { select: { code: true, name: true } },
          student: {
            select: {
              id: true,
              fullName: true,
              username: true,
              status: true,
              emailNotificationsEnabled: true,
            },
          },
        },
      });
      if (
        !enr ||
        enr.approvalStatus !== "APPROVED" ||
        !enr.expiresAt ||
        enr.expiresAt.getTime() <= Date.now() ||
        enr.student.status !== "ACTIVE" ||
        !enr.student.emailNotificationsEnabled
      ) {
        await finalizeEmailDedupSlot({
          dedupKey: row.dedupKey,
          eventType: row.eventType,
          userId: row.userId,
          toEmail: cleanEmail,
          subject: row.subject,
          status: "SKIPPED",
          errorDetail: !enr?.student.emailNotificationsEnabled
            ? "Sinh viên đã ngừng nhận email thông báo."
            : "Lượt ghi danh không còn cần nhắc hạn.",
        });
        skipped++;
        continue;
      }

      const expiryDateStr = enr.expiresAt.toLocaleDateString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      });
      unsubscribeUrl = buildNotificationUnsubscribeUrl(enr.student.id, cleanEmail);
      built = buildSupportEmailPair({
        subject: `Thông báo thời hạn học phần ${enr.class.code}`,
        greeting: `Chào bạn ${enr.student.fullName},`,
        paragraphs: [
          `Đợt ôn tập học phần ${enr.class.code} (${enr.class.name}) của bạn sẽ hết hạn vào ngày ${expiryDateStr}.`,
          "Bạn vui lòng sắp xếp hoàn thành các bài còn lại trước ngày hết hạn.",
        ],
        details: [{ label: "Tên đăng nhập", value: enr.student.username }],
        linkLabel: "Link vào học",
        linkUrl: `${baseUrl}/student`,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
        unsubscribeUrl,
      });
    } else {
      await finalizeEmailDedupSlot({
        dedupKey: row.dedupKey,
        eventType: row.eventType,
        userId: row.userId,
        toEmail: cleanEmail,
        subject: row.subject,
        status: "SKIPPED",
        errorDetail: "Loại thư này không tự gửi lại nền; vui lòng kiểm tra hoặc gửi thủ công nếu cần.",
      });
      skipped++;
      continue;
    }

    if (!built) {
      skipped++;
      continue;
    }

    const claim = await claimEmailDedupSlot({
      dedupKey: row.dedupKey,
      eventType: row.eventType,
      userId: row.userId,
      toEmail: cleanEmail,
      subject: built.subject,
    });
    if (claim !== "CLAIMED") {
      skipped++;
      continue;
    }

    checked++;
    const delivery = await deliverRawEmail({
      to: cleanEmail,
      subject: built.subject,
      html: built.html,
      text: built.text,
      unsubscribeUrl,
      sharedGmail: pooledGmail,
    });

    if (delivery.ok) {
      if (pendingCredentialUpdate) {
        const passwordHash = await hashPassword(
          pendingCredentialUpdate.tempPassword
        );
        await prisma.user.update({
          where: { id: pendingCredentialUpdate.userId },
          data: {
            passwordHash,
            isDefaultPassword: true,
            mustChangePassword: true,
            tokenVersion: { increment: 1 },
          },
        });
        await prisma.googleFormSubmissionLog
          .updateMany({
            where: {
              outcome: "CREATED",
              createdUserId: pendingCredentialUpdate.userId,
            },
            data: {
              emailSent: true,
              sheetStatus: "Đã gửi lại",
              reason: `Hàng đợi ưu tiên gửi thành công tới ${cleanEmail}`,
            },
          })
          .catch(() => null);
      }

      await finalizeEmailDedupSlot({
        dedupKey: row.dedupKey,
        eventType: row.eventType,
        userId: row.userId,
        toEmail: cleanEmail,
        subject: built.subject,
        status: "SENT",
      });
      sent++;
      trackedSent1m++;
      trackedSent1h++;
      trackedSent24h++;
      if (rowPriority === "HIGH") {
        sentHigh++;
        trackedPendingHigh = Math.max(0, trackedPendingHigh - 1);
      } else {
        sentLow++;
      }
    } else if (delivery.isPermanentFailure) {
      if (pendingCredentialUpdate) {
        await prisma.googleFormSubmissionLog
          .updateMany({
            where: {
              outcome: "CREATED",
              createdUserId: pendingCredentialUpdate.userId,
            },
            data: {
              emailSent: false,
              sheetStatus:
                "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)",
            },
          })
          .catch(() => null);
      }
      await finalizeEmailDedupSlot({
        dedupKey: row.dedupKey,
        eventType: row.eventType,
        userId: row.userId,
        toEmail: cleanEmail,
        subject: built.subject,
        status: "PERMANENT_FAILURE",
        errorDetail: delivery.error || "Địa chỉ lỗi vĩnh viễn, dừng gửi.",
      });
      permanentFailed++;
    } else {
      await finalizeEmailDedupSlot({
        dedupKey: row.dedupKey,
        eventType: row.eventType,
        userId: row.userId,
        toEmail: cleanEmail,
        subject: built.subject,
        status: delivery.isQuotaExceeded ? "QUOTA_EXCEEDED" : "FAILED",
        errorDetail: delivery.error || "Lỗi tạm thời khi gửi email.",
        retryCount: nextRetry,
        nextRetryAtMs:
          Date.now() + computeEmailRetryDelayMs(nextRetry, delivery.isQuotaExceeded),
      });
      failed++;
      if (delivery.isQuotaExceeded) {
        stoppedByBudget = true;
        budgetReason = delivery.error || "Gmail tạm chạm giới hạn gửi.";
        break;
      }
    }

    if (checked < maxItems && i < dueRows.length - 1) {
      await sleep(delayMs);
    }
  }
  } finally {
    try {
      pooledGmail?.transporter.close();
    } catch {
      // Ignore transporter close errors
    }
  }

  return {
    checked,
    sent,
    sentHigh,
    sentLow,
    failed,
    permanentFailed,
    skipped,
    stoppedByBudget,
    budgetReason,
  };
}

/**
 * Các hàm gửi Gmail riêng cho luồng bán lớp TOEIC 30.000đ qua Google Form + SePay.
 * Tái sử dụng hoàn toàn bộ dựng email, chống gửi trùng (dedupKey) và transporter Gmail hiện có.
 * Tuyệt đối KHÔNG ghi mật khẩu tạm vào subject hay bản ghi EmailNotificationLog.
 */
export async function sendToeicPaymentInstructionsEmail(params: {
  orderId: string;
  orderCode: string;
  email: string;
  fullName: string;
  studentCode: string;
  amountVnd: number;
  vietQrUrl: string | null;
  bankInfoText: string | null;
  lookupUrl: string;
  dedupSuffix?: string;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return {
      delivered: false,
      status: "NO_EMAIL",
      error: "Địa chỉ Gmail không hợp lệ.",
    };
  }

  const support = await getSupportContactLine();
  const amountText = `${Math.round(params.amountVnd).toLocaleString("vi-VN")}đ`;
  const details: Array<{ label: string; value: string }> = [
    { label: "Mã đơn / Nội dung CK bắt buộc", value: params.orderCode },
    { label: "MSV đăng ký", value: params.studentCode },
    { label: "Học phí lớp TOEIC", value: amountText },
    ...(params.bankInfoText
      ? [{ label: "Tài khoản nhận", value: params.bankInfoText }]
      : []),
    ...(params.vietQrUrl
      ? [{ label: "Link ảnh mã QR VietQR (đúng số tiền & mã đơn)", value: params.vietQrUrl }]
      : []),
  ];

  const built = buildSupportEmailPair({
    subject: `Mã QR thanh toán lớp TOEIC 30.000đ — ${params.orderCode}`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Learn on FBU đã tiếp nhận đăng ký lớp TOEIC của bạn (mã đơn ${params.orderCode}).`,
      `Form đăng ký không có mã QR tĩnh. Bạn vui lòng quét mã QR riêng bên dưới bằng app ngân hàng: hệ thống đã gắn sẵn đúng ${amountText} và nội dung chuyển khoản bắt buộc ${params.orderCode}. Vui lòng KHÔNG sửa nội dung chuyển khoản để SePay tự động duyệt ngay.`,
    ],
    details,
    linkLabel: "Xem trạng thái đơn & mở lại mã QR",
    linkUrl: params.lookupUrl,
    afterParagraphs: [
      "Nếu không thấy thư trong hộp thư chính, vui lòng kiểm tra mục Spam / Quảng cáo / Thư rác và đánh dấu Không phải thư rác để nhận thư tài khoản ngay sau khi thanh toán.",
      "Nếu bạn đã chuyển khoản trước khi điền Form, lỡ chuyển sai số tiền hoặc quên mã đơn, đơn vẫn được lưu an toàn — hãy mở link tra cứu ở trên hoặc nhắn Zalo hỗ trợ kèm mã đơn.",
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const qrImgHtml = params.vietQrUrl
    ? `<div style="margin:14px 0 16px;text-align:center;">
        <img src="${escapeHtml(
          params.vietQrUrl
        )}" alt="QR thanh toán TOEIC ${escapeHtml(
        params.orderCode
      )}" style="max-width:280px;width:100%;height:auto;border:1px solid #cbd5e1;border-radius:10px;padding:8px;background:#ffffff;" />
        <p style="margin:8px 0 4px;font-size:12px;color:#0f172a;font-weight:600;">Quét bằng app ngân hàng — số tiền 30.000đ và nội dung ${escapeHtml(
          params.orderCode
        )} đã điền sẵn (KHÔNG sửa nội dung).</p>
        <p style="margin:0;font-size:12px;"><a href="${escapeHtml(
          params.vietQrUrl
        )}" style="color:#1d4ed8;text-decoration:underline;">Không thấy ảnh QR? Bấm vào đây để mở mã QR trên điện thoại</a></p>
      </div>`
    : "";

  const htmlWithQr = qrImgHtml
    ? built.html.replace("</div>\n    <p style=\"margin:14px 0 16px;", `</div>\n    ${qrImgHtml}\n    <p style="margin:14px 0 16px;`)
    : built.html;

  const dedupKey = params.dedupSuffix
    ? `toeic_pay_info:${params.orderId}:${params.dedupSuffix}`
    : `toeic_pay_info:${params.orderId}`;

  return dispatchDeduplicatedEmail({
    dedupKey,
    eventType: "TOEIC_PAYMENT_INSTRUCTIONS",
    userId: null,
    toEmail: cleanEmail,
    subject: built.subject,
    html: htmlWithQr,
    text: built.text,
  });
}

export async function sendToeicAccountIssuedEmail(params: {
  orderId: string;
  orderCode: string;
  userId: string;
  email: string;
  fullName: string;
  username: string;
  tempPassword: string;
  classLabel: string;
  lookupUrl: string;
  dedupSuffix?: string;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return {
      delivered: false,
      status: "NO_EMAIL",
      error: "Địa chỉ Gmail không hợp lệ.",
    };
  }

  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const support = await getSupportContactLine();

  const copyPageUrl = await createCredentialCopyTicket({
    baseUrl,
    userId: params.userId,
    username: params.username,
    password: params.tempPassword,
    passwordLabel: "Mật khẩu tạm",
  });

  const built = buildSupportEmailPair({
    subject: `Tài khoản & lớp TOEIC đã sẵn sàng — ${params.orderCode}`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Learn on FBU đã xác nhận thanh toán 30.000đ cho đơn ${params.orderCode}, tự tạo tài khoản học tập theo MSV của bạn và duyệt bạn vào lớp ${params.classLabel}.`,
      "Thông tin đăng nhập lần đầu (tuyệt đối không chia sẻ mật khẩu cho người khác):",
    ],
    credentialsBlock: {
      username: params.username,
      password: params.tempPassword,
      passwordLabel: "Mật khẩu tạm",
      copyPageUrl,
      loginUrl,
    },
    details: [
      { label: "Lớp đã vào", value: params.classLabel },
      { label: "Mã đơn", value: params.orderCode },
    ],
    linkLabel: "Link đăng nhập vào học",
    linkUrl: loginUrl,
    afterParagraphs: [
      "Khi đăng nhập bằng mật khẩu tạm, hệ thống sẽ yêu cầu bạn đổi sang mật khẩu mới (tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số).",
      `Bạn có thể kiểm tra lại trạng thái đơn tại: ${params.lookupUrl}`,
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const dedupKey = params.dedupSuffix
    ? `toeic_result_new:${params.orderId}:${params.dedupSuffix}`
    : `toeic_result_new:${params.orderId}:${params.userId}`;

  return dispatchDeduplicatedEmail({
    dedupKey,
    eventType: "TOEIC_ACCOUNT_ISSUED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

export async function sendToeicExistingAccountEnrolledEmail(params: {
  orderId: string;
  orderCode: string;
  userId: string;
  email: string;
  fullName: string;
  username: string;
  classLabel: string;
  lookupUrl: string;
  dedupSuffix?: string;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return {
      delivered: false,
      status: "NO_EMAIL",
      error: "Địa chỉ Gmail không hợp lệ.",
    };
  }

  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();

  const built = buildSupportEmailPair({
    subject: `Xác nhận đã vào lớp TOEIC — ${params.orderCode}`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Learn on FBU đã xác nhận thanh toán 30.000đ cho đơn ${params.orderCode} và đã duyệt thêm lớp ${params.classLabel} vào tài khoản hiện có của bạn.`,
      "Mật khẩu cũ của bạn được giữ nguyên (không thay đổi). Nếu quên mật khẩu, bạn có thể dùng chức năng Quên mật khẩu trên trang đăng nhập.",
    ],
    details: [
      { label: "Tên đăng nhập (MSV)", value: params.username },
      { label: "Lớp đã duyệt thêm", value: params.classLabel },
      { label: "Mã đơn", value: params.orderCode },
    ],
    linkLabel: "Link vào lớp học",
    linkUrl: `${baseUrl}/student/classes`,
    afterParagraphs: [
      `Bạn có thể kiểm tra lại trạng thái đơn tại: ${params.lookupUrl}`,
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const dedupKey = params.dedupSuffix
    ? `toeic_result_existing:${params.orderId}:${params.dedupSuffix}`
    : `toeic_result_existing:${params.orderId}:${params.userId}`;

  return dispatchDeduplicatedEmail({
    dedupKey,
    eventType: "TOEIC_ENROLLED_EXISTING",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

export async function sendToeicAlreadyEnrolledEmail(params: {
  orderId: string;
  orderCode: string;
  userId: string;
  email: string;
  fullName: string;
  username: string;
  classLabel: string;
  paidAmountVnd?: number | null;
  lookupUrl: string;
  dedupSuffix?: string;
}): Promise<{
  delivered: boolean;
  status: string;
  isQuotaExceeded?: boolean;
  error?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return {
      delivered: false,
      status: "NO_EMAIL",
      error: "Địa chỉ Gmail không hợp lệ.",
    };
  }

  const baseUrl = getAppBaseUrl();
  const support = await getSupportContactLine();
  const hasPaid = typeof params.paidAmountVnd === "number" && params.paidAmountVnd > 0;

  const built = buildSupportEmailPair({
    subject: `Bạn đã ở trong lớp TOEIC — ${params.orderCode}`,
    greeting: `Chào bạn ${params.fullName},`,
    paragraphs: [
      `Tài khoản ${params.username} của bạn hiện đã ở sẵn trong lớp ${params.classLabel} trên Learn on FBU.`,
      hasPaid
        ? `Hệ thống đã ghi nhận đơn ${params.orderCode} hoàn tất và KHÔNG tạo trùng tài khoản/ghi danh. Do hệ thống ghi nhận bạn đã chuyển ${params.paidAmountVnd?.toLocaleString(
            "vi-VN"
          )}đ, nếu đây là chuyển dư vui lòng nhắn Zalo CSKH kèm mã đơn để được kiểm tra hoàn tiền.`
        : `Hệ thống đã ghi nhận đơn ${params.orderCode} hoàn tất, KHÔNG tạo trùng tài khoản và KHÔNG thu thêm học phí. Bạn có thể vào học ngay bằng mật khẩu hiện tại.`,
    ],
    details: [
      { label: "Tên đăng nhập (MSV)", value: params.username },
      { label: "Lớp hiện có", value: params.classLabel },
      { label: "Mã đơn", value: params.orderCode },
    ],
    linkLabel: "Link vào lớp học",
    linkUrl: `${baseUrl}/student/classes`,
    afterParagraphs: [
      `Xem lại trạng thái đơn tại: ${params.lookupUrl}`,
    ],
    supportZaloPhone: support.zaloPhone,
    senderEmail: support.senderEmail,
  });

  const dedupKey = params.dedupSuffix
    ? `toeic_result_already:${params.orderId}:${params.dedupSuffix}`
    : `toeic_result_already:${params.orderId}:${params.userId}`;

  return dispatchDeduplicatedEmail({
    dedupKey,
    eventType: "TOEIC_ALREADY_ENROLLED",
    userId: params.userId,
    toEmail: cleanEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
  });
}

/* ============================================================================
 * HÀNG ĐỢI GỬI NGẦM QUẢNG BÁ LỚP TOEIC (AN TOÀN, CHỐNG TRÙNG, TỰ DỪNG KHI LỖI)
 * ============================================================================ */

const TOEIC_PROMO_TYPO_DOMAIN_RE =
  /^(?:gmail\.con|gmai\.com|gmial\.com|gamil\.com|gnail\.com|gmal\.com|gmaill\.com|gmil\.com|gmail\.co|yaho\.com|yahoo\.con|hotmai\.com|outlook\.con|iclod\.com)$/i;
const TOEIC_PROMO_MAX_PERMANENT_BOUNCES = 5;

export interface ToeicPromoQueueStats {
  autoEnabled: boolean;
  autoPausedAt: string | null;
  autoPauseReason: string | null;
  sentCount: number;
  queuedCount: number;
  sendingCount: number;
  permanentFailedCount: number;
  skippedCount: number;
  failedCount: number;
  sentEmails: string[];
  permanentFailedEmails: string[];
  sent1h: number;
  sent24h: number;
  pendingHighCount: number;
  dailyLimit: number;
  hourlyLimit: number;
  budgetReason: string | null;
}

export async function getToeicPromoAutoState(): Promise<{
  enabled: boolean;
  pausedAt: string | null;
  pauseReason: string | null;
}> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { id: "default" },
      select: {
        promoToeicAutoEnabled: true,
        promoToeicAutoPausedAt: true,
        promoToeicAutoPauseReason: true,
      },
    });
    if (!row) {
      return { enabled: true, pausedAt: null, pauseReason: null };
    }
    return {
      enabled: row.promoToeicAutoEnabled,
      pausedAt: row.promoToeicAutoPausedAt
        ? row.promoToeicAutoPausedAt.toISOString()
        : null,
      pauseReason: row.promoToeicAutoPauseReason?.trim() || null,
    };
  } catch {
    return { enabled: false, pausedAt: null, pauseReason: "Chưa đồng bộ cột promoToeicAutoEnabled trên DB." };
  }
}

export async function setToeicPromoAutoState(params: {
  enabled: boolean;
  reason?: string | null;
}): Promise<void> {
  const cleanReason = params.reason ? redactPotentialSecrets(params.reason).slice(0, 500) : null;
  await prisma.appSetting.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      promoToeicAutoEnabled: params.enabled,
      promoToeicAutoPausedAt: params.enabled ? null : new Date(),
      promoToeicAutoPauseReason: params.enabled ? null : cleanReason,
    },
    update: {
      promoToeicAutoEnabled: params.enabled,
      promoToeicAutoPausedAt: params.enabled ? null : new Date(),
      promoToeicAutoPauseReason: params.enabled ? null : cleanReason,
    },
  });
}

export async function getToeicPromoQueueStats(): Promise<ToeicPromoQueueStats> {
  const [autoState, budget, rows] = await Promise.all([
    getToeicPromoAutoState(),
    getGmailUsageBudget(),
    prisma.emailNotificationLog
      .findMany({
        where: {
          eventType: "PROMO_TOEIC",
          dedupKey: { startsWith: TOEIC_PROMO_DEDUP_PREFIX },
        },
        select: { toEmail: true, status: true },
      })
      .catch(() => []),
  ]);

  let sentCount = 0;
  let queuedCount = 0;
  let sendingCount = 0;
  let permanentFailedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const sentEmails: string[] = [];
  const permanentFailedEmails: string[] = [];

  for (const r of rows) {
    const email = r.toEmail.trim().toLowerCase();
    switch (r.status) {
      case "SENT":
        sentCount += 1;
        sentEmails.push(email);
        break;
      case "QUEUED":
        queuedCount += 1;
        break;
      case "SENDING":
        sendingCount += 1;
        break;
      case "PERMANENT_FAILURE":
        permanentFailedCount += 1;
        permanentFailedEmails.push(email);
        break;
      case "SKIPPED":
        skippedCount += 1;
        break;
      default:
        failedCount += 1;
        break;
    }
  }

  return {
    autoEnabled: autoState.enabled,
    autoPausedAt: autoState.pausedAt,
    autoPauseReason: autoState.pauseReason,
    sentCount,
    queuedCount,
    sendingCount,
    permanentFailedCount,
    skippedCount,
    failedCount,
    sentEmails,
    permanentFailedEmails,
    sent1h: budget.sent1h,
    sent24h: budget.sent24h,
    pendingHighCount: budget.pendingHighCount,
    dailyLimit: budget.dailyLimit,
    hourlyLimit: budget.hourlyLimit,
    budgetReason: budget.reason ?? null,
  };
}

export async function enqueueToeicPromoRecipients(
  recipients: Array<{ email: string; userId?: string | null }>
): Promise<{
  enqueued: number;
  skippedInvalid: number;
  skippedDuplicate: number;
}> {
  const seen = new Set<string>();
  const toInsert: Array<{
    dedupKey: string;
    eventType: string;
    userId: string | null;
    toEmail: string;
    subject: string;
    status: string;
  }> = [];
  let skippedInvalid = 0;
  let skippedDuplicate = 0;

  for (const item of recipients) {
    const cleanEmail = normalizeOptionalEmail(item.email);
    if (!cleanEmail) {
      skippedInvalid += 1;
      continue;
    }
    const domain = cleanEmail.split("@")[1] || "";
    if (TOEIC_PROMO_TYPO_DOMAIN_RE.test(domain)) {
      skippedInvalid += 1;
      continue;
    }
    if (seen.has(cleanEmail)) {
      skippedDuplicate += 1;
      continue;
    }
    seen.add(cleanEmail);
    toInsert.push({
      dedupKey: `${TOEIC_PROMO_DEDUP_PREFIX}${cleanEmail}`,
      eventType: "PROMO_TOEIC",
      userId: item.userId?.trim() || null,
      toEmail: cleanEmail,
      subject: TOEIC_PROMO_SUBJECT,
      status: "QUEUED",
    });
  }

  if (toInsert.length === 0) {
    return { enqueued: 0, skippedInvalid, skippedDuplicate };
  }

  const res = await prisma.emailNotificationLog.createMany({
    data: toInsert,
    skipDuplicates: true,
  });

  return {
    enqueued: res.count,
    skippedInvalid,
    skippedDuplicate: skippedDuplicate + (toInsert.length - res.count),
  };
}

export async function processToeicPromoQueueBatch(options?: {
  maxItems?: number;
  delayMs?: number;
}): Promise<{
  checked: number;
  sent: number;
  skipped: number;
  permanentFailed: number;
  failed: number;
  deferredByBudget: boolean;
  budgetReason?: string;
  paused: boolean;
  autoPaused: boolean;
  pauseReason?: string;
  lastRawError?: string;
  remainingQueued: number;
}> {
  const maxItems = Math.min(6, Math.max(1, Math.floor(options?.maxItems ?? 4)));
  const delayMs = Math.max(0, Math.min(10_000, Math.floor(options?.delayMs ?? 3000)));

  const autoState = await getToeicPromoAutoState();
  if (!autoState.enabled) {
    const remainingQueued = await prisma.emailNotificationLog
      .count({
        where: {
          eventType: "PROMO_TOEIC",
          dedupKey: { startsWith: TOEIC_PROMO_DEDUP_PREFIX },
          status: "QUEUED",
        },
      })
      .catch(() => 0);
    return {
      checked: 0,
      sent: 0,
      skipped: 0,
      permanentFailed: 0,
      failed: 0,
      deferredByBudget: false,
      paused: true,
      autoPaused: false,
      pauseReason: autoState.pauseReason || "Chiến dịch gửi ngầm đang tạm dừng.",
      remainingQueued,
    };
  }

  if (!isEmailTransportConfigured()) {
    return {
      checked: 0,
      sent: 0,
      skipped: 0,
      permanentFailed: 0,
      failed: 0,
      deferredByBudget: false,
      paused: true,
      autoPaused: false,
      pauseReason: "Chưa cấu hình GMAIL_USER / GMAIL_APP_PASSWORD trên máy chủ.",
      remainingQueued: 0,
    };
  }

  // Không tự gửi lại các dòng SENDING để đảm bảo tuyệt đối 0% nguy cơ gửi trùng nếu SMTP đã đi trước khi timeout
  const rows = await prisma.emailNotificationLog.findMany({
    where: {
      eventType: "PROMO_TOEIC",
      dedupKey: { startsWith: TOEIC_PROMO_DEDUP_PREFIX },
      status: "QUEUED",
    },
    orderBy: { createdAt: "asc" },
    take: maxItems,
    select: {
      id: true,
      dedupKey: true,
      userId: true,
      toEmail: true,
      subject: true,
    },
  });

  if (rows.length === 0) {
    return {
      checked: 0,
      sent: 0,
      skipped: 0,
      permanentFailed: 0,
      failed: 0,
      deferredByBudget: false,
      paused: false,
      autoPaused: false,
      remainingQueued: 0,
    };
  }

  let totalPermanentFailures = await prisma.emailNotificationLog
    .count({
      where: {
        eventType: "PROMO_TOEIC",
        dedupKey: { startsWith: TOEIC_PROMO_DEDUP_PREFIX },
        status: "PERMANENT_FAILURE",
      },
    })
    .catch(() => 0);

  if (totalPermanentFailures >= TOEIC_PROMO_MAX_PERMANENT_BOUNCES) {
    const reason = `Tự tạm dừng: chiến dịch đã có ${totalPermanentFailures} email sai/trả về vĩnh viễn (>= ${TOEIC_PROMO_MAX_PERMANENT_BOUNCES}).`;
    await setToeicPromoAutoState({ enabled: false, reason });
    const remainingQueued = await prisma.emailNotificationLog
      .count({
        where: {
          eventType: "PROMO_TOEIC",
          dedupKey: { startsWith: TOEIC_PROMO_DEDUP_PREFIX },
          status: "QUEUED",
        },
      })
      .catch(() => rows.length);
    return {
      checked: 0,
      sent: 0,
      skipped: 0,
      permanentFailed: 0,
      failed: 0,
      deferredByBudget: false,
      paused: true,
      autoPaused: true,
      pauseReason: reason,
      remainingQueued,
    };
  }

  const initialBudget = await getGmailUsageBudget();
  if (!initialBudget.allowLow) {
    const remainingQueued = await prisma.emailNotificationLog
      .count({
        where: {
          eventType: "PROMO_TOEIC",
          dedupKey: { startsWith: TOEIC_PROMO_DEDUP_PREFIX },
          status: "QUEUED",
        },
      })
      .catch(() => rows.length);
    return {
      checked: 0,
      sent: 0,
      skipped: 0,
      permanentFailed: 0,
      failed: 0,
      deferredByBudget: true,
      budgetReason: initialBudget.reason,
      paused: false,
      autoPaused: false,
      remainingQueued,
    };
  }

  const support = await getSupportContactLine();
  const pooledGmail = createGmailTransporter({ pooled: true });

  let trackedSent1m = initialBudget.sent1m;
  let trackedSent1h = initialBudget.sent1h;
  let trackedSent24h = initialBudget.sent24h;
  const trackedPendingHigh = initialBudget.pendingHighCount;

  let checked = 0;
  let sent = 0;
  let skipped = 0;
  let permanentFailed = 0;
  let failed = 0;
  let deferredByBudget = false;
  let budgetReason: string | undefined;
  let autoPaused = false;
  let pauseReason: string | undefined;
  let lastRawError: string | undefined;

  try {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const budget = evaluateGmailBudget({
        sent1m: trackedSent1m,
        sent1h: trackedSent1h,
        sent24h: trackedSent24h,
        pendingHighCount: trackedPendingHigh,
      });
      if (!budget.allowLow) {
        deferredByBudget = true;
        budgetReason = budget.reason;
        break;
      }

      const cleanEmail = normalizeOptionalEmail(row.toEmail);
      const domain = cleanEmail?.split("@")[1] || "";
      if (
        !cleanEmail ||
        TOEIC_PROMO_TYPO_DOMAIN_RE.test(domain) ||
        (await hasPermanentBounce(cleanEmail))
      ) {
        const reason = !cleanEmail || TOEIC_PROMO_TYPO_DOMAIN_RE.test(domain)
          ? "Địa chỉ Gmail sai định dạng hoặc gõ nhầm đuôi."
          : "Địa chỉ Gmail đã lỗi vĩnh viễn trước đó, bỏ qua để bảo vệ Gmail.";
        await prisma.emailNotificationLog.updateMany({
          where: { id: row.id, status: "QUEUED" },
          data: { status: "PERMANENT_FAILURE", errorDetail: reason },
        });
        permanentFailed += 1;
        totalPermanentFailures += 1;
        checked += 1;
        if (totalPermanentFailures >= TOEIC_PROMO_MAX_PERMANENT_BOUNCES) {
          pauseReason = `Tự tạm dừng: đã gặp ${totalPermanentFailures} email sai/trả về vĩnh viễn (>= ${TOEIC_PROMO_MAX_PERMANENT_BOUNCES}).`;
          await setToeicPromoAutoState({ enabled: false, reason: pauseReason });
          autoPaused = true;
          break;
        }
        continue;
      }

      // Khóa nguyên tử chống 2 lượt lịch nền gửi trùng cùng 1 địa chỉ
      const claimed = await prisma.emailNotificationLog.updateMany({
        where: { id: row.id, status: "QUEUED" },
        data: { status: "SENDING", createdAt: new Date() },
      });
      if (claimed.count !== 1) {
        continue;
      }

      checked += 1;

      let greetingName = "";
      let unsubscribeUrl: string | undefined;
      if (row.userId) {
        const user = await prisma.user.findUnique({
          where: { id: row.userId },
          select: {
            fullName: true,
            emailNotificationsEnabled: true,
            enrollments: {
              where: {
                approvalStatus: "APPROVED",
                class: { code: "TOEIC" },
              },
              select: { id: true },
              take: 1,
            },
          },
        });
        if (user && !user.emailNotificationsEnabled) {
          await prisma.emailNotificationLog.update({
            where: { id: row.id },
            data: {
              status: "SKIPPED",
              errorDetail: "Sinh viên đã ngừng nhận email thông báo.",
            },
          });
          skipped += 1;
          continue;
        }
        if (user && user.enrollments.length > 0) {
          await prisma.emailNotificationLog.update({
            where: { id: row.id },
            data: {
              status: "SKIPPED",
              errorDetail: "Sinh viên đã ở trong lớp TOEIC rồi.",
            },
          });
          skipped += 1;
          continue;
        }
        greetingName = user?.fullName?.trim() || "";
        unsubscribeUrl = buildNotificationUnsubscribeUrl(row.userId, cleanEmail);
      }

      const built = buildSupportEmailPair({
        subject: TOEIC_PROMO_SUBJECT,
        greeting: greetingName ? `Chào ${greetingName},` : "Chào bạn,",
        paragraphs: [TOEIC_PROMO_EMAIL_TITLE, ...TOEIC_PROMO_EMAIL_PARAGRAPHS],
        linkLabel: TOEIC_PROMO_EMAIL_CTA_LABEL,
        linkUrl: TOEIC_FORM_URL,
        footerNote: TOEIC_PROMO_EMAIL_FOOTER,
        supportZaloPhone: support.zaloPhone,
        senderEmail: support.senderEmail,
        unsubscribeUrl,
      });

      const delivery = await deliverRawEmail({
        to: cleanEmail,
        subject: built.subject,
        html: built.html,
        text: built.text,
        unsubscribeUrl,
        sharedGmail: pooledGmail,
      });

      if (delivery.ok) {
        await prisma.emailNotificationLog.update({
          where: { id: row.id },
          data: { status: "SENT", errorDetail: null },
        });
        sent += 1;
        trackedSent1m += 1;
        trackedSent1h += 1;
        trackedSent24h += 1;
        if (i < rows.length - 1 && delayMs > 0) {
          await sleep(delayMs);
        }
        continue;
      }

      const rawError = redactPotentialSecrets(delivery.error || delivery.status).slice(0, 500);
      lastRawError = rawError;

      if (delivery.isPermanentFailure) {
        await prisma.emailNotificationLog.update({
          where: { id: row.id },
          data: { status: "PERMANENT_FAILURE", errorDetail: rawError },
        });
        permanentFailed += 1;
        totalPermanentFailures += 1;
        if (totalPermanentFailures >= TOEIC_PROMO_MAX_PERMANENT_BOUNCES) {
          pauseReason = `Tự tạm dừng: quá nhiều email sai/trả về vĩnh viễn (${totalPermanentFailures}). Lỗi gần nhất: ${rawError}`;
          await setToeicPromoAutoState({ enabled: false, reason: pauseReason });
          autoPaused = true;
          break;
        }
        if (i < rows.length - 1 && delayMs > 0) {
          await sleep(delayMs);
        }
        continue;
      }

      // Dừng NGAY khi Gmail báo khóa, xác minh, sai đăng nhập, chạm hạn mức hoặc bất kỳ lỗi SMTP nào
      failed += 1;
      await prisma.emailNotificationLog.update({
        where: { id: row.id },
        data: { status: "QUEUED", errorDetail: rawError },
      });
      const prefix = isGmailAuthOrLockError(rawError)
        ? "Gmail báo lỗi khóa/xác minh/đăng nhập"
        : delivery.isQuotaExceeded
        ? "Gmail báo chạm giới hạn (quota/429)"
        : "Lỗi Gmail SMTP";
      pauseReason = `${prefix}: ${rawError}`;
      await setToeicPromoAutoState({ enabled: false, reason: pauseReason });
      autoPaused = true;
      break;
    }
  } finally {
    pooledGmail?.transporter.close();
  }

  const remainingQueued = await prisma.emailNotificationLog
    .count({
      where: {
        eventType: "PROMO_TOEIC",
        dedupKey: { startsWith: TOEIC_PROMO_DEDUP_PREFIX },
        status: "QUEUED",
      },
    })
    .catch(() => 0);

  return {
    checked,
    sent,
    skipped,
    permanentFailed,
    failed,
    deferredByBudget,
    budgetReason,
    paused: autoPaused,
    autoPaused,
    pauseReason,
    lastRawError,
    remainingQueued,
  };
}
