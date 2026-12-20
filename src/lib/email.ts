import crypto from "crypto";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/db/prisma";
import { formatVietnamDateTime } from "@/lib/vn-time";

const DEFAULT_BATCH_DAYS = 20;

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

export function isEmailTransportConfigured(): boolean {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();
  return Boolean((gmailUser && gmailPass) || resendKey);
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

function wrapEmailHtml(params: {
  title: string;
  greeting: string;
  paragraphs: string[];
  extraHtml?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const paragraphsHtml = params.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6;">${escapeHtml(
          p
        )}</p>`
    )
    .join("");
  const ctaHtml =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin:20px 0 16px;">
          <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:10px;">
            ${escapeHtml(params.ctaLabel)}
          </a>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="vi">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#1e3a8a,#1d4ed8);color:#ffffff;padding:18px 24px;">
      <div style="font-size:12px;font-weight:700;opacity:0.85;letter-spacing:0.06em;">LEARN ON FBU</div>
      <div style="font-size:18px;font-weight:800;margin-top:4px;">${escapeHtml(params.title)}</div>
    </div>
    <div style="padding:22px 24px;">
      <p style="margin:0 0 12px;color:#0f172a;font-size:15px;font-weight:700;">${escapeHtml(params.greeting)}</p>
      ${paragraphsHtml}
      ${params.extraHtml || ""}
      ${ctaHtml}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 12px;" />
      <p style="margin:0;color:#64748b;font-size:12px;line-height:1.5;">
        ${escapeHtml(
          params.footerNote ||
            "Đây là email thông báo tự động từ hệ thống Learn on FBU. Vui lòng không chia sẻ thông tin đăng nhập cho người khác."
        )}
      </p>
    </div>
  </div>
</body>
</html>`;
}

async function deliverRawEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{
  ok: boolean;
  status: "SENT" | "SKIPPED" | "FAILED";
  provider?: "GMAIL" | "RESEND" | "NONE";
  error?: string;
  gmailError?: string;
  resendError?: string;
  messageId?: string;
}> {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "");
  const resendKey = process.env.RESEND_API_KEY?.trim();
  let gmailError: string | undefined;

  if (gmailUser && gmailPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });
      const info = await transporter.sendMail({
        from: `"Learn on FBU" <${gmailUser}>`,
        replyTo: gmailUser,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
        headers: {
          "Auto-Submitted": "auto-generated",
          "X-Auto-Response-Suppress": "OOF, AutoReply",
        },
      });
      return {
        ok: true,
        status: "SENT",
        provider: "GMAIL",
        messageId: info.messageId,
      };
    } catch (err) {
      gmailError =
        err instanceof Error ? err.message : "Gmail SMTP send failed";
      if (!resendKey) {
        return {
          ok: false,
          status: "FAILED",
          provider: "GMAIL",
          error: gmailError,
          gmailError,
        };
      }
    }
  }

  if (resendKey) {
    try {
      const fromAddress =
        process.env.RESEND_FROM_EMAIL?.trim() || "Learn on FBU <onboarding@resend.dev>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [params.to],
          subject: params.subject,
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
        return {
          ok: false,
          status: "FAILED",
          provider: "RESEND",
          error: gmailError ? `${gmailError} | ${resendError}` : resendError,
          gmailError,
          resendError,
        };
      }
      return {
        ok: true,
        status: "SENT",
        provider: "RESEND",
        gmailError,
      };
    } catch (err) {
      const resendError =
        err instanceof Error ? err.message : "Resend fetch failed";
      return {
        ok: false,
        status: "FAILED",
        provider: "RESEND",
        error: gmailError ? `${gmailError} | ${resendError}` : resendError,
        gmailError,
        resendError,
      };
    }
  }

  return {
    ok: false,
    status: "SKIPPED",
    provider: "NONE",
    error: "Chưa cấu hình GMAIL_USER/GMAIL_APP_PASSWORD hoặc RESEND_API_KEY",
  };
}

export async function dispatchDeduplicatedEmail(params: {
  dedupKey: string;
  eventType:
    | "ACCOUNT_APPROVED"
    | "NEW_EXAM"
    | "ONE_ATTEMPT_LEFT"
    | "EXPIRING_3_DAYS"
    | "ORDER_CREATED"
    | "ORDER_CONFIRMED";
  userId?: string | null;
  toEmail: string | null | undefined;
  subject: string;
  html: string;
  text: string;
}): Promise<{ delivered: boolean; status: string }> {
  const cleanEmail = normalizeOptionalEmail(params.toEmail);
  if (!cleanEmail) {
    return { delivered: false, status: "NO_EMAIL" };
  }

  const existingLog = await prisma.emailNotificationLog.findUnique({
    where: { dedupKey: params.dedupKey },
    select: { id: true, status: true },
  });
  if (existingLog) {
    return { delivered: false, status: `DEDUP_${existingLog.status}` };
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: params.subject,
    html: params.html,
    text: params.text,
  });

  await prisma.emailNotificationLog
    .create({
      data: {
        dedupKey: params.dedupKey,
        eventType: params.eventType,
        userId: params.userId || null,
        toEmail: cleanEmail,
        subject: params.subject,
        status: delivery.status,
        errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
      },
    })
    .catch(() => null);

  return { delivered: delivery.ok, status: delivery.status };
}

export async function sendAccountApprovedEmail(params: {
  userId: string;
  email: string | null | undefined;
  fullName: string;
  username: string;
  classNameOrCode?: string | null;
  expiresAt?: Date | null;
  isAutoIssuedTempPassword?: boolean;
  tempPassword?: string | null;
}): Promise<{ delivered: boolean; status: string }> {
  const baseUrl = getAppBaseUrl();
  const todayKey = new Date().toISOString().slice(0, 10);
  const expiryText = params.expiresAt
    ? `Thời hạn ôn tập đợt hiện tại đến hết ngày ${params.expiresAt.toLocaleDateString(
        "vi-VN",
        { timeZone: "Asia/Ho_Chi_Minh" }
      )}.`
    : `Gói học phần có hiệu lực trong đợt hiện tại (~${DEFAULT_BATCH_DAYS} ngày).`;

  const hasIssuedPass = Boolean(params.tempPassword && params.tempPassword.trim());
  const isTempPass = hasIssuedPass || Boolean(params.isAutoIssuedTempPassword);

  const lines = [
    `Tài khoản Learn on FBU của bạn đã được kích hoạt thành công.`,
    `Tên đăng nhập: ${params.username}`,
    ...(hasIssuedPass ? [`MẬT KHẨU TẠM: ${params.tempPassword}`] : []),
    params.classNameOrCode
      ? `Lớp / học phần đã mở: ${params.classNameOrCode}.`
      : "Bạn đã có thể đăng nhập để làm các bài kiểm tra và xem tài liệu học phần đã đăng ký.",
    expiryText,
    ...(isTempPass
      ? [
          "Lưu ý bảo mật bắt buộc: Hệ thống yêu cầu bạn đổi sang mật khẩu cá nhân mới ngay khi đăng nhập lần đầu trước khi vào làm bài.",
        ]
      : []),
    `Link vào học: ${baseUrl}/student`,
  ];

  const credentialsHtml = hasIssuedPass
    ? `<div style="margin:14px 0 16px;padding:14px 16px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;">
        <div style="font-size:12px;font-weight:700;color:#166534;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.04em;">Thông tin đăng nhập của bạn (dễ sao chép)</div>
        <div style="font-size:13px;color:#0f172a;margin-bottom:6px;">Tên đăng nhập: <code style="background:#ffffff;border:1px solid #cbd5e1;padding:3px 8px;border-radius:6px;font-weight:800;font-size:14px;color:#1d4ed8;">${escapeHtml(
          params.username
        )}</code></div>
        <div style="font-size:13px;color:#0f172a;">MẬT KHẨU TẠM: <code style="background:#ffffff;border:1px solid #fecdd3;padding:3px 8px;border-radius:6px;font-weight:800;font-size:14px;color:#be123c;">${escapeHtml(
          params.tempPassword || ""
        )}</code></div>
      </div>`
    : undefined;

  return dispatchDeduplicatedEmail({
    dedupKey: `approved:${params.userId}:${todayKey}`,
    eventType: "ACCOUNT_APPROVED",
    userId: params.userId,
    toEmail: params.email,
    subject: hasIssuedPass
      ? `[Learn on FBU] Thông tin tài khoản ${params.username} & mật khẩu tạm`
      : `[Learn on FBU] Tài khoản ${params.username} đã được duyệt hoạt động`,
    html: wrapEmailHtml({
      title: hasIssuedPass ? "Tài khoản học tập đã sẵn sàng" : "Tài khoản đã được duyệt",
      greeting: `Xin chào ${params.fullName} (${params.username}),`,
      paragraphs: lines.filter((l) => !hasIssuedPass || (!l.startsWith("Tên đăng nhập:") && !l.startsWith("MẬT KHẨU TẠM:"))),
      extraHtml: credentialsHtml,
      ctaLabel: hasIssuedPass ? "Đăng nhập & đổi mật khẩu ngay" : "Vào học & làm bài ngay",
      ctaUrl: hasIssuedPass ? `${baseUrl}/login` : `${baseUrl}/student`,
    }),
    text: `Xin chào ${params.fullName} (${params.username}),\n\n${lines.join(
      "\n"
    )}\n\nĐăng nhập: ${baseUrl}/login`,
  });
}

export async function sendNewExamPublishedEmails(params: {
  examId: string;
  examTitle: string;
  classIds: string[];
  studentIds: string[];
  maxAttempts: number;
}): Promise<{ attempted: number; sent: number }> {
  if (
    !isEmailTransportConfigured() ||
    (params.classIds.length === 0 && params.studentIds.length === 0)
  ) {
    return { attempted: 0, sent: 0 };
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
    return { attempted: 0, sent: 0 };
  }

  const eligible = recipients
    .map((r) => ({
      ...r,
      cleanEmail: normalizeOptionalEmail(r.email),
      dedupKey: `new_exam:${params.examId}:${r.id}`,
    }))
    .filter(
      (
        r
      ): r is typeof r & {
        cleanEmail: string;
      } => Boolean(r.cleanEmail)
    );

  if (eligible.length === 0) {
    return { attempted: 0, sent: 0 };
  }

  const existingLogs = await prisma.emailNotificationLog.findMany({
    where: { dedupKey: { in: eligible.map((r) => r.dedupKey) } },
    select: { dedupKey: true },
  });
  const alreadyHandled = new Set(existingLogs.map((l) => l.dedupKey));
  const pending = eligible.filter((r) => !alreadyHandled.has(r.dedupKey));

  if (pending.length === 0) {
    return { attempted: eligible.length, sent: 0 };
  }

  const baseUrl = getAppBaseUrl();
  const subject = `[Learn on FBU] Có bài kiểm tra mới: ${params.examTitle}`;
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "");
  const pooledTransporter =
    gmailUser && gmailPass
      ? nodemailer.createTransport({
          pool: true,
          maxConnections: 3,
          maxMessages: 100,
          service: "gmail",
          auth: { user: gmailUser, pass: gmailPass },
        })
      : null;

  let sent = 0;
  const CHUNK_SIZE = 5;
  try {
    for (let i = 0; i < pending.length; i += CHUNK_SIZE) {
      const slice = pending.slice(i, i + CHUNK_SIZE);
      const results = await Promise.all(
        slice.map(async (r) => {
          const lines = [
            `Học phần bạn đang theo học vừa có bài kiểm tra mới: "${params.examTitle}".`,
            `Số lượt làm bài mặc định cho đề này là ${params.maxAttempts} lượt.`,
            "Hãy đăng nhập vào hệ thống để làm bài đúng thời gian quy định.",
          ];
          const html = wrapEmailHtml({
            title: "Bài kiểm tra mới đã mở",
            greeting: `Xin chào ${r.fullName} (${r.username}),`,
            paragraphs: lines,
            ctaLabel: "Mở bài kiểm tra",
            ctaUrl: `${baseUrl}/student/exams/${params.examId}`,
          });
          const text = `Xin chào ${r.fullName},\n\n${lines.join(
            "\n"
          )}\n\nVào làm bài tại: ${baseUrl}/student/exams/${params.examId}`;

          let delivery: { ok: boolean; status: string; error?: string };
          if (pooledTransporter && gmailUser) {
            try {
              await pooledTransporter.sendMail({
                from: `"Learn on FBU" <${gmailUser}>`,
                to: r.cleanEmail,
                subject,
                text,
                html,
              });
              delivery = { ok: true, status: "SENT" };
            } catch {
              const fallback = await deliverRawEmail({
                to: r.cleanEmail,
                subject,
                html,
                text,
              });
              delivery = fallback;
            }
          } else {
            delivery = await deliverRawEmail({
              to: r.cleanEmail,
              subject,
              html,
              text,
            });
          }

          await prisma.emailNotificationLog
            .create({
              data: {
                dedupKey: r.dedupKey,
                eventType: "NEW_EXAM",
                userId: r.id,
                toEmail: r.cleanEmail,
                subject,
                status: delivery.status,
                errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
              },
            })
            .catch(() => null);

          return delivery.ok;
        })
      );
      sent += results.filter(Boolean).length;
    }
  } finally {
    pooledTransporter?.close();
  }

  return { attempted: eligible.length, sent };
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
  const limitLabel = params.dailyLimit ? `/${params.dailyLimit} lượt hôm nay` : " trong hôm nay";
  const lines = [
    `Bạn vừa hoàn thành một lượt làm bài "${params.examTitle}".`,
    `Hiện tại bạn chỉ còn ĐÚNG 1 LƯỢT làm bài cuối cùng${limitLabel} cho đề này.`,
    "Hãy ôn tập kỹ lại các câu đã sai trước khi dùng lượt cuối hôm nay. Sang 00:00 ngày mai, số lượt làm bài sẽ tự động làm mới lại từ đầu (không cộng dồn lượt thừa).",
  ];

  return dispatchDeduplicatedEmail({
    dedupKey: `low_attempt:${params.attemptId}`,
    eventType: "ONE_ATTEMPT_LEFT",
    userId: student.id,
    toEmail: student.email,
    subject: `[Learn on FBU] Nhắc nhở: Bạn chỉ còn 1 lượt làm bài hôm nay "${params.examTitle}"`,
    html: wrapEmailHtml({
      title: "Nhắc nhở còn 1 lượt làm bài",
      greeting: `Xin chào ${student.fullName} (${student.username}),`,
      paragraphs: lines,
      ctaLabel: "Xem lại đề & kết quả",
      ctaUrl: `${baseUrl}/student/exams/${params.examId}`,
    }),
    text: `Xin chào ${student.fullName},\n\n${lines.join(
      "\n"
    )}\n\nChi tiết: ${baseUrl}/student/exams/${params.examId}`,
  });
}

export async function sendBatchExpiringSoonEmails(params?: {
  now?: Date;
}): Promise<{ checked: number; sent: number }> {
  const now = params?.now ?? new Date();
  const threeDaysLater = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  const expiringEnrollments = await prisma.classEnrollment.findMany({
    where: {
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
    take: 100,
    orderBy: { expiresAt: "asc" },
  });

  const baseUrl = getAppBaseUrl();
  let sent = 0;

  for (const enr of expiringEnrollments) {
    if (!enr.expiresAt) continue;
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

    const lines = [
      `Gói ôn tập học phần ${enr.class.code} (${enr.class.name}) của bạn sẽ hết hạn vào ngày ${expiryDateStr} (còn khoảng ${daysText}).`,
      "Sau thời điểm hết hạn, hệ thống sẽ khóa quyền làm bài mới của đợt này nhưng vẫn giữ nguyên toàn bộ điểm số và lịch sử bạn đã làm (trước khi Admin dọn đợt cũ).",
      "Hãy tranh thủ hoàn thành các bài kiểm tra còn lại trước khi hết hạn nhé!",
    ];

    const res = await dispatchDeduplicatedEmail({
      dedupKey: `expiry_3d:${enr.id}:${enr.batchId || enr.expiresAt.toISOString().slice(0, 10)}`,
      eventType: "EXPIRING_3_DAYS",
      userId: enr.student.id,
      toEmail: enr.student.email,
      subject: `[Learn on FBU] Gói học phần ${enr.class.code} sắp hết hạn (còn ${daysText})`,
      html: wrapEmailHtml({
        title: "Thông báo gói học phần sắp hết hạn",
        greeting: `Xin chào ${enr.student.fullName} (${enr.student.username}),`,
        paragraphs: lines,
        ctaLabel: "Vào ôn tập trước khi hết hạn",
        ctaUrl: `${baseUrl}/student`,
      }),
      text: `Xin chào ${enr.student.fullName},\n\n${lines.join(
        "\n"
      )}\n\nVào học ngay: ${baseUrl}/student`,
    });

    await prisma.classEnrollment.update({
      where: { id: enr.id },
      data: { expiryReminderSentAt: now },
    });

    if (res.delivered) sent += 1;
  }

  return { checked: expiringEnrollments.length, sent };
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
}): Promise<{ delivered: boolean; status: string }> {
  const baseUrl = getAppBaseUrl();
  const amountText =
    typeof params.amountVnd === "number" && params.amountVnd > 0
      ? `${params.amountVnd.toLocaleString("vi-VN")}đ`
      : "Theo hướng dẫn lớp";
  const packageLabel =
    params.orderType === "EXTRA_ATTEMPTS"
      ? `Mua thêm lượt làm bài (${params.classNameOrCode})`
      : params.orderType === "BUNDLE_2_MODULES"
      ? `Combo 2 học phần (${params.classNameOrCode})`
      : `Gói học phần ${params.classNameOrCode}`;

  const lines = [
    `Hệ thống đã ghi nhận đơn đăng ký ${params.orderCode} cho ${packageLabel}.`,
    `Số tiền thanh toán: ${amountText}.`,
    `Nội dung chuyển khoản bắt buộc: ${params.orderCode}`,
    ...(params.bankInfoText ? [`Thông tin nhận chuyển khoản: ${params.bankInfoText}`] : []),
    "Nếu đã chuyển khoản qua QR SePay, hệ thống sẽ tự xác nhận sau vài giây; bạn cũng có thể dùng nút 'Đã từng tạo đơn / Nhập mã đơn' ở trang chủ để mở lại đơn bất cứ lúc nào.",
  ];

  return dispatchDeduplicatedEmail({
    dedupKey: `order_created:${params.orderId}`,
    eventType: "ORDER_CREATED",
    userId: params.userId ?? null,
    toEmail: params.email,
    subject: `[Learn on FBU] Mã đơn ${params.orderCode} (${amountText}) — ${params.classNameOrCode}`,
    html: wrapEmailHtml({
      title: `Đã tạo mã đơn ${params.orderCode}`,
      greeting: `Xin chào ${params.recipientName},`,
      paragraphs: lines,
      ctaLabel: "Mở trang chủ kiểm tra đơn",
      ctaUrl: baseUrl,
      footerNote:
        "Lưu lại mã đơn và dùng đúng Email này nếu cần khôi phục đơn trên thiết bị khác.",
    }),
    text: `Xin chào ${params.recipientName},\n\n${lines.join("\n")}\n\nTrang chủ: ${baseUrl}`,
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
}): Promise<{ delivered: boolean; status: string }> {
  const baseUrl = getAppBaseUrl();
  const isFree = params.amountVnd === 0;
  const amountText = isFree
    ? " (Miễn phí)"
    : typeof params.amountVnd === "number" && params.amountVnd > 0
    ? ` (${params.amountVnd.toLocaleString("vi-VN")}đ)`
    : "";
  const expiryText = params.expiresAt
    ? `Hạn đợt học tập hiện tại đến hết ngày ${params.expiresAt.toLocaleDateString(
        "vi-VN",
        { timeZone: "Asia/Ho_Chi_Minh" }
      )}.`
    : `Hiệu lực theo đợt học (~${DEFAULT_BATCH_DAYS} ngày).`;

  const displayRecipientName =
    params.recipientName && params.recipientName !== "Khách chờ thanh toán"
      ? params.recipientName
      : params.username || "bạn";

  const lines =
    params.orderType === "EXTRA_ATTEMPTS"
      ? [
          `Đơn mua thêm lượt ${params.orderCode}${amountText} — Trạng thái: Đã thanh toán thành công.`,
          `Học phần áp dụng: ${params.classNameOrCode}${
            params.username ? ` · Tài khoản: ${params.username}` : ""
          }.`,
          `Hệ thống đã cộng thêm +${params.extraAttemptsGranted || 3} lượt làm bài vào bài kiểm tra này.`,
          expiryText,
        ]
      : params.username
      ? [
          isFree
            ? `Đăng ký vào lớp miễn phí ${params.orderCode}${amountText} — Trạng thái: Đã mở lớp thành công (Thường 5 lượt/ngày/bài · Premium 20 lượt/ngày/bài).`
            : `Đơn đăng ký ${params.orderCode}${amountText} — Trạng thái: Đã thanh toán & mở lớp thành công.`,
          `Tên đăng nhập: ${params.username} · Lớp đã mở: ${params.classNameOrCode}.`,
          expiryText,
        ]
      : [
          isFree
            ? `Đăng ký ${params.orderCode}${amountText} (${params.classNameOrCode}) — Trạng thái: Đã mở lớp miễn phí thành công.`
            : `Đơn đăng ký ${params.orderCode}${amountText} (${params.classNameOrCode}) — Trạng thái: Đã thanh toán thành công.`,
          "Hướng dẫn nhận tài khoản: Nếu bạn chưa nhận tài khoản vào lớp, hãy mở lại đơn trên trang chủ (hoặc bấm 'Đã từng tạo đơn / Nhập mã đơn') rồi chọn 'Tạo tài khoản ngẫu nhiên' hoặc 'Tự tạo / Gắn tài khoản' để vào học ngay.",
          expiryText,
        ];

  return dispatchDeduplicatedEmail({
    dedupKey: `order_confirmed:${params.orderId}`,
    eventType: "ORDER_CONFIRMED",
    userId: params.userId ?? null,
    toEmail: params.email,
    subject: isFree
      ? `[Learn on FBU] Vào lớp miễn phí thành công — ${params.classNameOrCode}`
      : `[Learn on FBU] Thanh toán thành công đơn ${params.orderCode} — ${params.classNameOrCode}`,
    html: wrapEmailHtml({
      title: isFree
        ? `Xác nhận vào lớp miễn phí ${params.classNameOrCode}`
        : `Xác nhận thanh toán đơn ${params.orderCode}`,
      greeting: `Xin chào ${displayRecipientName}${
        params.username && displayRecipientName !== params.username
          ? ` (${params.username})`
          : ""
      },`,
      paragraphs: lines,
      ctaLabel: params.username ? "Vào học ngay" : "Hoàn tất nhận tài khoản & vào lớp",
      ctaUrl: params.username ? `${baseUrl}/student` : baseUrl,
    }),
    text: `Xin chào ${displayRecipientName},\n\n${lines.join(
      "\n"
    )}\n\nTruy cập: ${params.username ? `${baseUrl}/student` : baseUrl}`,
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
    orderBy: [{ reviewedAt: "desc" }, { fulfilledAt: "desc" }, { createdAt: "desc" }],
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
 * Không đưa mật khẩu tạm vào subject hay bản ghi EmailNotificationLog; gửi trực tiếp không bị deduplicate theo ngày.
 */
export async function sendPasswordResetTempEmail(params: {
  userId: string;
  email: string;
  fullName: string;
  username: string;
  tempPassword: string;
  source: "SELF_SERVICE" | "ADMIN_RESET";
}): Promise<{ delivered: boolean; status: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return { delivered: false, status: "NO_EMAIL" };
  }

  const baseUrl = getAppBaseUrl();
  const issuedAtVn = formatVietnamDateTime(new Date());
  const sourceLabel =
    params.source === "ADMIN_RESET"
      ? "Quản trị viên (ADMIN) đã đặt lại mật khẩu tạm mới cho tài khoản của bạn."
      : "Hệ thống đã tiếp nhận yêu cầu tự cấp lại mật khẩu qua Gmail khớp với hồ sơ tài khoản của bạn.";

  const subject = `[Learn on FBU] Mật khẩu tạm thời cho tài khoản ${params.username}`;
  const paragraphs = [
    sourceLabel,
    `Thời điểm cấp (giờ Việt Nam): ${issuedAtVn}.`,
    "Mật khẩu này chỉ là mật khẩu tạm dùng 1 lần. Các phiên đăng nhập cũ trên thiết bị khác đã được tự động đăng xuất.",
    "Quy định bảo mật bắt buộc: Ngay sau khi đăng nhập bằng mật khẩu tạm dưới đây, hệ thống sẽ chuyển bạn tới trang đổi sang mật khẩu cá nhân mới trước khi vào học.",
  ];

  const credentialsHtml = `<div style="margin:14px 0 16px;padding:14px 16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;">
    <div style="font-size:12px;font-weight:700;color:#9a3412;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.04em;">Thông tin đăng nhập tạm thời</div>
    <div style="font-size:13px;color:#0f172a;margin-bottom:6px;">Tên đăng nhập: <code style="background:#ffffff;border:1px solid #cbd5e1;padding:3px 8px;border-radius:6px;font-weight:800;font-size:14px;color:#1d4ed8;">${escapeHtml(
      params.username
    )}</code></div>
    <div style="font-size:13px;color:#0f172a;">MẬT KHẨU TẠM: <code style="background:#ffffff;border:1px solid #fecdd3;padding:3px 8px;border-radius:6px;font-weight:800;font-size:14px;color:#be123c;">${escapeHtml(
      params.tempPassword
    )}</code></div>
  </div>`;

  const textLines = [
    `Xin chào ${params.fullName} (${params.username}),`,
    "",
    ...paragraphs,
    `Tên đăng nhập: ${params.username}`,
    `MẬT KHẨU TẠM: ${params.tempPassword}`,
    "",
    `Đăng nhập tại: ${baseUrl}/login`,
  ];

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject,
    html: wrapEmailHtml({
      title: "Cấp mật khẩu tạm thời",
      greeting: `Xin chào ${params.fullName} (${params.username}),`,
      paragraphs,
      extraHtml: credentialsHtml,
      ctaLabel: "Đăng nhập & đổi mật khẩu ngay",
      ctaUrl: `${baseUrl}/login`,
    }),
    text: textLines.join("\n"),
  });

  await prisma.emailNotificationLog
    .create({
      data: {
        dedupKey: `pw_reset:${params.source}:${params.userId}:${Date.now()}:${crypto.randomUUID().slice(0, 8)}`,
        eventType: "PASSWORD_RESET_TEMP",
        userId: params.userId,
        toEmail: cleanEmail,
        subject,
        status: delivery.status,
        errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
      },
    })
    .catch(() => null);

  return { delivered: delivery.ok, status: delivery.status };
}

/**
 * Gửi email cấp tài khoản tự động cho khách mua học phần (đơn khách được xác nhận
 * thanh toán qua SePay hoặc duyệt tay mà khách chưa có tài khoản).
 * Mật khẩu tạm chỉ nằm trong nội dung email, không ghi vào EmailNotificationLog.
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
}): Promise<{ delivered: boolean; status: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return { delivered: false, status: "NO_EMAIL" };
  }

  const baseUrl = getAppBaseUrl();
  const isFree = params.amountVnd === 0;
  const amountText = isFree
    ? " (Miễn phí)"
    : typeof params.amountVnd === "number" && params.amountVnd > 0
    ? ` (${params.amountVnd.toLocaleString("vi-VN")}đ)`
    : "";
  const expiryText = params.expiresAt
    ? `Hạn đợt học tập hiện tại đến hết ngày ${params.expiresAt.toLocaleDateString(
        "vi-VN",
        { timeZone: "Asia/Ho_Chi_Minh" }
      )}.`
    : `Hiệu lực theo đợt học (~${DEFAULT_BATCH_DAYS} ngày).`;

  const subject = isFree
    ? `[Learn on FBU] Tài khoản học của bạn — Đã vào lớp miễn phí ${params.classNameOrCode}`
    : `[Learn on FBU] Tài khoản học của bạn — Đơn ${params.orderCode} đã mở lớp`;
  const paragraphs = [
    isFree
      ? `Đăng ký vào lớp miễn phí (${params.orderCode}) thành công! Hệ thống đã tự tạo tài khoản học cho bạn và mở lớp: ${params.classNameOrCode} (Thường 5 lượt/ngày/bài · Premium 20 lượt/ngày/bài).`
      : `Đơn đăng ký ${params.orderCode}${amountText} — Trạng thái: Đã thanh toán thành công. Hệ thống đã tự tạo tài khoản học cho bạn và mở lớp: ${params.classNameOrCode}.`,
    expiryText,
    "Mật khẩu dưới đây là mật khẩu tạm. Ngay sau khi đăng nhập lần đầu, hệ thống sẽ yêu cầu bạn đổi sang mật khẩu cá nhân mới và bổ sung số điện thoại/Gmail nếu còn thiếu, trước khi vào học.",
    "Vui lòng không chia sẻ thông tin đăng nhập cho người khác.",
  ];

  const credentialsHtml = `<div style="margin:14px 0 16px;padding:14px 16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;">
    <div style="font-size:12px;font-weight:700;color:#9a3412;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.04em;">Thông tin đăng nhập của bạn</div>
    <div style="font-size:13px;color:#0f172a;margin-bottom:6px;">Tên đăng nhập: <code style="background:#ffffff;border:1px solid #cbd5e1;padding:3px 8px;border-radius:6px;font-weight:800;font-size:14px;color:#1d4ed8;">${escapeHtml(
      params.username
    )}</code></div>
    <div style="font-size:13px;color:#0f172a;">MẬT KHẨU TẠM: <code style="background:#ffffff;border:1px solid #fecdd3;padding:3px 8px;border-radius:6px;font-weight:800;font-size:14px;color:#be123c;">${escapeHtml(
      params.tempPassword
    )}</code></div>
  </div>`;

  const textLines = [
    `Xin chào ${params.fullName},`,
    "",
    ...paragraphs,
    `Tên đăng nhập: ${params.username}`,
    `MẬT KHẨU TẠM: ${params.tempPassword}`,
    "",
    `Đăng nhập tại: ${baseUrl}/login`,
  ];

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject,
    html: wrapEmailHtml({
      title: isFree
        ? `Tài khoản học — Vào lớp miễn phí ${params.classNameOrCode}`
        : `Tài khoản học — Đơn ${params.orderCode}`,
      greeting: `Xin chào ${params.fullName},`,
      paragraphs,
      extraHtml: credentialsHtml,
      ctaLabel: "Đăng nhập & vào học ngay",
      ctaUrl: `${baseUrl}/login`,
    }),
    text: textLines.join("\n"),
  });

  await prisma.emailNotificationLog
    .create({
      data: {
        dedupKey: `guest_account_issued:${params.orderCode}:${params.userId}:${Date.now()}`,
        eventType: "ORDER_CONFIRMED",
        userId: params.userId,
        toEmail: cleanEmail,
        subject,
        status: delivery.status,
        errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
      },
    })
    .catch(() => null);

  return { delivered: delivery.ok, status: delivery.status };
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

function buildAdminCreatedAccountEmailContent(params: AdminCreatedAccountEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const baseUrl = getAppBaseUrl();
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

  const subject = `[Learn on FBU] Tài khoản ${roleLabel} đã được tạo — ${params.username}`;
  const paragraphs = [
    `Quản trị viên đã tạo tài khoản ${roleLabel} cho bạn trên hệ thống học và kiểm tra Learn on FBU (tài khoản đã kích hoạt sẵn, không phải chờ duyệt).`,
    ...(params.major ? [`Ngành học: ${params.major}.`] : []),
    ...(classesText
      ? [
          params.role === "TEACHER"
            ? `Lớp học phần gắn với tài khoản: ${classesText}.`
            : `Bạn đã được thêm trực tiếp vào lớp học phần: ${classesText}.`,
        ]
      : []),
    "Dưới đây là mật khẩu tạm được cấp tự động. Khi đăng nhập lần đầu, hệ thống sẽ bắt buộc bạn đổi sang mật khẩu cá nhân mới trước khi sử dụng.",
  ];

  const credentialsHtml = `<div style="margin:14px 0 16px;padding:14px 16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;">
    <div style="font-size:12px;font-weight:700;color:#9a3412;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.04em;">Thông tin đăng nhập lần đầu (${escapeHtml(
      roleLabel
    )})</div>
    <div style="font-size:13px;color:#0f172a;margin-bottom:6px;">Tên đăng nhập: <code style="background:#ffffff;border:1px solid #cbd5e1;padding:3px 8px;border-radius:6px;font-weight:800;font-size:14px;color:#1d4ed8;">${escapeHtml(
      params.username
    )}</code></div>
    <div style="font-size:13px;color:#0f172a;">MẬT KHẨU TẠM: <code style="background:#ffffff;border:1px solid #fecdd3;padding:3px 8px;border-radius:6px;font-weight:800;font-size:14px;color:#be123c;">${escapeHtml(
      params.tempPassword
    )}</code></div>
  </div>`;

  const textLines = [
    `Xin chào ${params.fullName} (${params.username}),`,
    "",
    ...paragraphs,
    `Tên đăng nhập: ${params.username}`,
    `MẬT KHẨU TẠM: ${params.tempPassword}`,
    "",
    `Đăng nhập tại: ${baseUrl}/login`,
  ];

  return {
    subject,
    html: wrapEmailHtml({
      title: `Cấp tài khoản ${roleLabel}`,
      greeting: `Xin chào ${params.fullName},`,
      paragraphs,
      extraHtml: credentialsHtml,
      ctaLabel: "Đăng nhập & đổi mật khẩu ngay",
      ctaUrl: `${baseUrl}/login`,
    }),
    text: textLines.join("\n"),
  };
}

/**
 * Gửi email cấp tài khoản khi Quản trị viên (ADMIN) tạo tài khoản mới cho Sinh viên hoặc Giảng viên.
 * Mật khẩu tạm chỉ gửi trong email, tuyệt đối không lưu plaintext vào EmailNotificationLog.
 */
export async function sendAdminCreatedAccountEmail(
  params: AdminCreatedAccountEmailInput
): Promise<{ delivered: boolean; status: string; error?: string }> {
  const cleanEmail = normalizeOptionalEmail(params.email);
  if (!cleanEmail) {
    return { delivered: false, status: "NO_EMAIL" };
  }

  const { subject, html, text } = buildAdminCreatedAccountEmailContent(params);

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject,
    html,
    text,
  });

  await prisma.emailNotificationLog
    .create({
      data: {
        dedupKey: `admin_user_created:${params.userId}:${Date.now()}:${crypto
          .randomUUID()
          .slice(0, 8)}`,
        eventType: "ADMIN_ACCOUNT_CREATED",
        userId: params.userId,
        toEmail: cleanEmail,
        subject,
        status: delivery.status,
        errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
      },
    })
    .catch(() => null);

  return { delivered: delivery.ok, status: delivery.status, error: delivery.error };
}

/**
 * Gửi email cấp tài khoản hàng loạt khi Admin import từ Excel/CSV.
 * Dùng pooled Gmail SMTP transporter (kèm fallback qua deliverRawEmail/Resend nếu cần),
 * chia nhóm 5 email song song để tối ưu thời gian và giới hạn kết nối.
 */
export async function sendBulkAdminCreatedAccountEmails(
  items: AdminCreatedAccountEmailInput[]
): Promise<Map<string, { delivered: boolean; status: string; error?: string }>> {
  const results = new Map<
    string,
    { delivered: boolean; status: string; error?: string }
  >();
  if (items.length === 0) return results;

  if (!isEmailTransportConfigured()) {
    for (const item of items) {
      const cleanEmail = normalizeOptionalEmail(item.email);
      results.set(
        item.userId,
        cleanEmail
          ? {
              delivered: false,
              status: "SKIPPED",
              error: "Chưa cấu hình GMAIL_USER/GMAIL_APP_PASSWORD hoặc RESEND_API_KEY",
            }
          : { delivered: false, status: "NO_EMAIL" }
      );
    }
    return results;
  }

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "");
  const pooledTransporter =
    gmailUser && gmailPass
      ? nodemailer.createTransport({
          pool: true,
          maxConnections: 3,
          maxMessages: 100,
          service: "gmail",
          auth: { user: gmailUser, pass: gmailPass },
        })
      : null;

  const CHUNK_SIZE = 5;
  try {
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const slice = items.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        slice.map(async (item) => {
          const cleanEmail = normalizeOptionalEmail(item.email);
          if (!cleanEmail) {
            results.set(item.userId, { delivered: false, status: "NO_EMAIL" });
            return;
          }

          const { subject, html, text } = buildAdminCreatedAccountEmailContent(item);
          let delivery: { ok: boolean; status: string; error?: string };

          if (pooledTransporter && gmailUser) {
            try {
              await pooledTransporter.sendMail({
                from: `"Learn on FBU" <${gmailUser}>`,
                replyTo: gmailUser,
                to: cleanEmail,
                subject,
                text,
                html,
                headers: {
                  "Auto-Submitted": "auto-generated",
                  "X-Auto-Response-Suppress": "OOF, AutoReply",
                },
              });
              delivery = { ok: true, status: "SENT" };
            } catch {
              delivery = await deliverRawEmail({
                to: cleanEmail,
                subject,
                html,
                text,
              });
            }
          } else {
            delivery = await deliverRawEmail({
              to: cleanEmail,
              subject,
              html,
              text,
            });
          }

          await prisma.emailNotificationLog
            .create({
              data: {
                dedupKey: `admin_user_created:${item.userId}:${Date.now()}:${crypto
                  .randomUUID()
                  .slice(0, 8)}`,
                eventType: "ADMIN_ACCOUNT_CREATED",
                userId: item.userId,
                toEmail: cleanEmail,
                subject,
                status: delivery.status,
                errorDetail: delivery.error ? delivery.error.slice(0, 500) : null,
              },
            })
            .catch(() => null);

          results.set(item.userId, {
            delivered: delivery.ok,
            status: delivery.status,
            error: delivery.error,
          });
        })
      );
    }
  } finally {
    pooledTransporter?.close();
  }

  return results;
}

export async function testEmailDelivery(toEmail: string): Promise<{
  ok: boolean;
  status: string;
  provider?: "GMAIL" | "RESEND" | "NONE";
  gmailConfigured: boolean;
  resendConfigured: boolean;
  error?: string;
  gmailError?: string;
  resendError?: string;
  messageId?: string;
}> {
  const cleanEmail = normalizeOptionalEmail(toEmail);
  const gmailConfigured = Boolean(
    process.env.GMAIL_USER?.trim() &&
      process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "")
  );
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

  const nowStr = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const baseUrl = getAppBaseUrl();
  const subject = "[Learn on FBU] Kiểm tra gửi Email tự động thành công";
  const paragraphs = [
    `Đây là thư kiểm tra kết nối gửi Email từ hệ thống Learn on FBU (${baseUrl}).`,
    `Thời điểm gửi (giờ Việt Nam): ${nowStr}.`,
    "Nếu bạn nhận được email này, cấu hình gửi thư tự động khi tạo đơn, xác nhận thanh toán, duyệt tài khoản, thông báo đề mới và nhắc sắp hết hạn đã hoạt động bình thường.",
  ];

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject,
    html: wrapEmailHtml({
      title: "Kiểm tra kết nối gửi Email thành công",
      greeting: "Xin chào Quản trị viên / Học viên Learn on FBU,",
      paragraphs,
      ctaLabel: "Mở Learn on FBU",
      ctaUrl: baseUrl,
    }),
    text: `${subject}\n\n${paragraphs.join("\n")}`,
  });

  await prisma.emailNotificationLog
    .create({
      data: {
        dedupKey: `test_email:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        eventType: "SYSTEM_TEST",
        userId: null,
        toEmail: cleanEmail,
        subject,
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
    error: delivery.error,
    gmailError: delivery.gmailError,
    resendError: delivery.resendError,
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

  const cleanDedupKey = params.dedupKey?.trim() || undefined;
  if (cleanDedupKey) {
    const existing = await prisma.emailNotificationLog
      .findUnique({ where: { dedupKey: cleanDedupKey } })
      .catch(() => null);
    if (existing?.status === "SENT") {
      return {
        ok: true,
        status: "ALREADY_SENT",
        provider: "GMAIL",
        skippedDuplicate: true,
      };
    }
  }

  const extraItems = (params.extraItems || []).filter((item) => item.trim().length > 0);
  const extraHtml =
    extraItems.length > 0 || params.extraTitle?.trim()
      ? `<div style="margin:16px 0;padding:14px 16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
          ${
            params.extraTitle?.trim()
              ? `<div style="font-size:13px;color:#0f172a;font-weight:700;margin-bottom:6px;">${escapeHtml(
                  params.extraTitle.trim()
                )}</div>`
              : ""
          }
          ${extraItems
            .map(
              (item) =>
                `<div style="font-size:13px;color:#334155;line-height:1.6;">• ${escapeHtml(
                  item.trim()
                )}</div>`
            )
            .join("")}
        </div>`
      : undefined;

  const textParts: string[] = [params.greeting, "", ...params.paragraphs];
  if (params.extraTitle?.trim() || extraItems.length > 0) {
    textParts.push("");
    if (params.extraTitle?.trim()) textParts.push(params.extraTitle.trim());
    for (const item of extraItems) {
      textParts.push(`- ${item.trim()}`);
    }
  }
  if (params.ctaUrl?.trim()) {
    textParts.push("");
    textParts.push(
      params.ctaLabel?.trim()
        ? `${params.ctaLabel.trim()}: ${params.ctaUrl.trim()}`
        : params.ctaUrl.trim()
    );
  }
  if (params.footerNote?.trim()) {
    textParts.push("", params.footerNote.trim());
  }

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject: params.subject,
    html: wrapEmailHtml({
      title: params.title,
      greeting: params.greeting,
      paragraphs: params.paragraphs,
      extraHtml,
      ctaLabel: params.ctaLabel,
      ctaUrl: params.ctaUrl,
      footerNote: params.footerNote,
    }),
    text: textParts.join("\n"),
  });

  const errorDetail = delivery.error ? delivery.error.slice(0, 500) : null;
  if (cleanDedupKey) {
    await prisma.emailNotificationLog
      .upsert({
        where: { dedupKey: cleanDedupKey },
        create: {
          dedupKey: cleanDedupKey,
          eventType: "ADMIN_NOTICE",
          userId: params.userId || null,
          toEmail: cleanEmail,
          subject: params.subject,
          status: delivery.status,
          errorDetail,
        },
        update: {
          toEmail: cleanEmail,
          subject: params.subject,
          status: delivery.status,
          errorDetail,
        },
      })
      .catch(() => null);
  } else {
    await prisma.emailNotificationLog
      .create({
        data: {
          dedupKey: `admin_notice:${Date.now()}:${crypto.randomBytes(4).toString("hex")}`,
          eventType: "ADMIN_NOTICE",
          userId: params.userId || null,
          toEmail: cleanEmail,
          subject: params.subject,
          status: delivery.status,
          errorDetail,
        },
      })
      .catch(() => null);
  }

  return {
    ok: delivery.ok,
    status: delivery.status,
    provider: delivery.provider,
    messageId: delivery.messageId,
    error: delivery.error,
    skippedDuplicate: false,
  };
}

/**
 * Gửi lại thông tin đăng nhập cho sinh viên đã được tạo tài khoản từ Google Form
 * nhưng trước đó chưa nhận được email do Gmail chạm giới hạn gửi trong ngày.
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

  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const classSummary =
    params.classLabels.filter((c) => c.trim().length > 0).join(", ") ||
    "Theo lớp đã đăng ký trên Google Form";

  const subject =
    "[Learn on FBU] Xin lỗi gửi chậm & gửi lại thông tin tài khoản của bạn";
  const greeting = `Chào bạn ${params.fullName},`;

  // Giữ đúng thứ tự nội dung theo yêu cầu:
  // 1) Xin lỗi gửi chậm -> 2) Giải thích chạm giới hạn & tài khoản vẫn còn, không bị khóa
  // -> 3) Cảm ơn đã kiên nhẫn chờ & tin tưởng -> 4) Thông tin đăng nhập, hướng dẫn, lưu ý & lời chúc ôn thi tốt.
  const introParagraphs = [
    "Đầu tiên, Learn on FBU thành thật xin lỗi bạn vì đã gửi thư thông tin tài khoản chậm hơn dự kiến và khiến bạn phải chờ đợi.",
    "Do số lượng sinh viên đăng ký cùng lúc rất đông nên hệ thống gửi thư của web tạm thời chạm giới hạn gửi trong ngày của Gmail, khiến mật khẩu trước đó chưa thể chuyển tới hộp thư của bạn. Bạn hoàn toàn yên tâm: tài khoản của bạn vẫn còn nguyên trên hệ thống và KHÔNG bị khóa.",
    "Ban Quản Trị Learn on FBU chân thành cảm ơn bạn đã kiên nhẫn chờ đợi và tin tưởng lựa chọn đồng hành ôn tập cùng Learn on FBU.",
  ];

  const guideParagraphs = [
    `Hướng dẫn đổi mật khẩu lần đầu: Bạn truy cập ${loginUrl}, nhập Tên đăng nhập và Mật khẩu tạm ở khung trên. Hệ thống sẽ tự động mở màn hình đổi mật khẩu lần đầu — bạn chỉ cần đặt mật khẩu mới (tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số) để bảo mật tài khoản và vào học ngay.`,
    "Lưu ý quan trọng: Bạn nhớ kiểm tra thêm mục Thư rác (Spam) hoặc Thư quảng cáo (Promotions) nếu tìm lại thư sau này nhé. Bạn KHÔNG cần điền lại Google Form nữa để tránh trùng lặp. Nếu cần hỗ trợ đăng nhập hoặc lớp học, bạn hãy nhắn trực tiếp Zalo chăm sóc khách hàng: 0356458178.",
    "Chúc bạn ôn tập thật hiệu quả, giữ tinh thần thật tốt và đạt kết quả thật cao trong kỳ thi sắp tới nhé!",
  ];

  const renderParagraphs = (list: string[]) =>
    list
      .map(
        (p) =>
          `<p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.65;">${escapeHtml(
            p
          )}</p>`
      )
      .join("");

  const credentialsBoxHtml = `
    <div style="margin:18px 0;padding:16px 18px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;">
      <div style="font-size:14px;font-weight:800;color:#1e3a8a;margin-bottom:10px;">
        Thông tin đăng nhập Learn on FBU của bạn
      </div>
      <table role="presentation" style="width:100%;border-collapse:collapse;font-size:13.5px;color:#0f172a;">
        <tr>
          <td style="padding:5px 8px 5px 0;color:#475569;width:145px;">Tên đăng nhập:</td>
          <td style="padding:5px 0;font-weight:800;font-family:monospace;font-size:14.5px;color:#1e3a8a;">${escapeHtml(
            params.username
          )}</td>
        </tr>
        <tr>
          <td style="padding:5px 8px 5px 0;color:#475569;">Mật khẩu tạm:</td>
          <td style="padding:5px 0;font-weight:800;font-family:monospace;font-size:14.5px;color:#0f172a;">${escapeHtml(
            params.tempPassword
          )}</td>
        </tr>
        <tr>
          <td style="padding:5px 8px 5px 0;color:#475569;">Lớp đã đăng ký:</td>
          <td style="padding:5px 0;font-weight:700;color:#0f172a;">${escapeHtml(
            classSummary
          )}</td>
        </tr>
        <tr>
          <td style="padding:5px 8px 5px 0;color:#475569;">Link web:</td>
          <td style="padding:5px 0;font-weight:700;"><a href="${escapeHtml(
            baseUrl
          )}" style="color:#1d4ed8;text-decoration:none;">${escapeHtml(
    baseUrl
  )}</a></td>
        </tr>
      </table>
    </div>
  `;

  const html = `<!DOCTYPE html>
<html lang="vi">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#1e3a8a,#1d4ed8);color:#ffffff;padding:20px 24px;">
      <div style="font-size:12px;font-weight:700;opacity:0.88;letter-spacing:0.06em;">LEARN ON FBU</div>
      <div style="font-size:18px;font-weight:800;margin-top:4px;">Gửi lại thông tin tài khoản &amp; lời xin lỗi gửi chậm</div>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 14px;color:#0f172a;font-size:15px;font-weight:700;">${escapeHtml(
        greeting
      )}</p>
      ${renderParagraphs(introParagraphs)}
      ${credentialsBoxHtml}
      ${renderParagraphs(guideParagraphs)}
      <div style="margin:20px 0 16px;">
        <a href="${escapeHtml(
          loginUrl
        )}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
          Đăng nhập Learn on FBU ngay
        </a>
      </div>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 12px;" />
      <p style="margin:0;color:#64748b;font-size:12px;line-height:1.5;">
        Email gửi từ hệ thống Learn on FBU (learnonfbu.support@gmail.com). Vui lòng không chia sẻ mật khẩu cho người khác. Hỗ trợ nhanh qua Zalo CSKH: 0356458178.
      </p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    greeting,
    "",
    ...introParagraphs,
    "",
    "--- THÔNG TIN ĐĂNG NHẬP CỦA BẠN ---",
    `- Tên đăng nhập: ${params.username}`,
    `- Mật khẩu tạm: ${params.tempPassword}`,
    `- Lớp đã đăng ký: ${classSummary}`,
    `- Link web: ${baseUrl}`,
    `- Link đăng nhập trực tiếp: ${loginUrl}`,
    "",
    ...guideParagraphs,
    "",
    "Trân trọng,",
    "Ban Quản Trị Learn on FBU",
  ].join("\n");

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject,
    html,
    text,
  });

  const rawError = delivery.gmailError || delivery.error || "";
  const isQuotaExceeded =
    /550[- ]5\.4\.5|Daily user sending limit exceeded|sending limit/i.test(
      rawError
    );
  const okViaGmail = delivery.ok && delivery.provider === "GMAIL";
  const errorDetail = rawError ? rawError.slice(0, 500) : null;

  if (okViaGmail) {
    await prisma.emailNotificationLog
      .upsert({
        where: { dedupKey: `gf_resend_cred:${params.userId}` },
        create: {
          dedupKey: `gf_resend_cred:${params.userId}`,
          eventType: "GOOGLE_FORM_RESEND_CREDENTIALS",
          userId: params.userId,
          toEmail: cleanEmail,
          subject,
          status: "SENT",
          errorDetail: null,
        },
        update: {
          toEmail: cleanEmail,
          subject,
          status: "SENT",
          errorDetail: null,
        },
      })
      .catch(() => null);
  } else {
    await prisma.emailNotificationLog
      .create({
        data: {
          dedupKey: `gf_resend_cred_fail:${params.userId}:${Date.now()}`,
          eventType: "GOOGLE_FORM_RESEND_CREDENTIALS",
          userId: params.userId,
          toEmail: cleanEmail,
          subject,
          status: "FAILED",
          errorDetail: errorDetail || `Provider=${delivery.provider || "NONE"}`,
        },
      })
      .catch(() => null);
  }

  return {
    ok: okViaGmail,
    status: okViaGmail ? "SENT" : "FAILED",
    provider: delivery.provider,
    messageId: delivery.messageId,
    isQuotaExceeded,
    error: rawError || undefined,
  };
}

/**
 * Gửi email xin lỗi & thông báo tạo/cấp lại tài khoản cho các đăng ký bị ảnh hưởng
 * khi web tạm dừng (HTTP 402) hoặc lỗi máy chủ tạm thời.
 * Chống gửi trùng tuyệt đối theo userId qua EmailNotificationLog.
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

  const existingSent = await prisma.emailNotificationLog
    .findFirst({
      where: {
        userId: params.userId,
        status: "SENT",
        eventType: {
          in: [
            "ADMIN_ACCOUNT_CREATED",
            "GOOGLE_FORM_RESEND_CREDENTIALS",
            "GOOGLE_FORM_RECOVERY_402",
          ],
        },
      },
      select: { id: true },
    })
    .catch(() => null);

  if (existingSent) {
    return {
      ok: true,
      status: "ALREADY_SENT",
      isQuotaExceeded: false,
      skippedDuplicate: true,
    };
  }

  const baseUrl = getAppBaseUrl();
  const loginUrl = `${baseUrl}/login`;
  const classSummary =
    params.classLabels.filter((c) => c.trim().length > 0).join(", ") ||
    "Theo lớp đã đăng ký trên Google Form";

  const subject =
    "[Learn on FBU] Xin lỗi sự cố tạm dừng web & thông tin tài khoản của bạn";
  const greeting = `Chào bạn ${params.fullName},`;

  const introParagraphs = [
    "Learn on FBU thành thật xin lỗi bạn vì trước đó website tạm thời bị gián đoạn hoạt động do vượt hạn mức vận hành (lỗi HTTP 402), khiến lượt đăng ký của bạn chưa được xử lý ngay lúc đó.",
    "Hiện website đã hoạt động trở lại bình thường và tài khoản Learn on FBU của bạn đã được tạo lại đầy đủ, xếp đúng lớp bạn đã chọn trên Google Form.",
  ];

  const guideParagraphs = [
    `Hướng dẫn đổi mật khẩu lần đầu: Bạn truy cập ${baseUrl} (hoặc bấm nút Đăng nhập bên dưới), nhập Tên đăng nhập và Mật khẩu tạm ở khung trên. Hệ thống sẽ yêu cầu bạn đổi sang mật khẩu cá nhân mới (tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số) ngay sau lần đăng nhập đầu tiên để bảo mật tài khoản.`,
    "Lưu ý: Bạn không cần điền lại Google Form nữa. Nếu tìm lại thư sau này, hãy kiểm tra thêm mục Thư rác (Spam) hoặc Quảng cáo (Promotions). Cần hỗ trợ thêm, bạn có thể nhắn Zalo CSKH: 0356458178.",
    "Cảm ơn bạn đã thông cảm và đồng hành cùng Learn on FBU. Chúc bạn ôn tập thật tốt!",
  ];

  const renderParagraphs = (list: string[]) =>
    list
      .map(
        (p) =>
          `<p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.65;">${escapeHtml(
            p
          )}</p>`
      )
      .join("");

  const credentialsBoxHtml = `
    <div style="margin:18px 0;padding:16px 18px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;">
      <div style="font-size:14px;font-weight:800;color:#1e3a8a;margin-bottom:10px;">
        Thông tin đăng nhập Learn on FBU của bạn
      </div>
      <table role="presentation" style="width:100%;border-collapse:collapse;font-size:13.5px;color:#0f172a;">
        <tr>
          <td style="padding:5px 8px 5px 0;color:#475569;width:145px;">Tên đăng nhập:</td>
          <td style="padding:5px 0;font-weight:800;font-family:monospace;font-size:14.5px;color:#1e3a8a;">${escapeHtml(
            params.username
          )}</td>
        </tr>
        <tr>
          <td style="padding:5px 8px 5px 0;color:#475569;">Mật khẩu tạm:</td>
          <td style="padding:5px 0;font-weight:800;font-family:monospace;font-size:14.5px;color:#0f172a;">${escapeHtml(
            params.tempPassword
          )}</td>
        </tr>
        <tr>
          <td style="padding:5px 8px 5px 0;color:#475569;">Lớp đã vào:</td>
          <td style="padding:5px 0;font-weight:700;color:#0f172a;">${escapeHtml(
            classSummary
          )}</td>
        </tr>
        <tr>
          <td style="padding:5px 8px 5px 0;color:#475569;">Link web:</td>
          <td style="padding:5px 0;font-weight:700;"><a href="${escapeHtml(
            baseUrl
          )}" style="color:#1d4ed8;text-decoration:none;">${escapeHtml(
    baseUrl
  )}</a></td>
        </tr>
      </table>
    </div>
  `;

  const html = `<!DOCTYPE html>
<html lang="vi">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#1e3a8a,#1d4ed8);color:#ffffff;padding:20px 24px;">
      <div style="font-size:12px;font-weight:700;opacity:0.88;letter-spacing:0.06em;">LEARN ON FBU</div>
      <div style="font-size:18px;font-weight:800;margin-top:4px;">Xin lỗi sự cố tạm dừng &amp; thông tin tài khoản của bạn</div>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 14px;color:#0f172a;font-size:15px;font-weight:700;">${escapeHtml(
        greeting
      )}</p>
      ${renderParagraphs(introParagraphs)}
      ${credentialsBoxHtml}
      ${renderParagraphs(guideParagraphs)}
      <div style="margin:20px 0 16px;">
        <a href="${escapeHtml(
          loginUrl
        )}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
          Đăng nhập &amp; đổi mật khẩu ngay
        </a>
      </div>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 12px;" />
      <p style="margin:0;color:#64748b;font-size:12px;line-height:1.5;">
        Email gửi tự động từ Learn on FBU. Vui lòng không chia sẻ mật khẩu cho người khác. Hỗ trợ nhanh qua Zalo CSKH: 0356458178.
      </p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    greeting,
    "",
    ...introParagraphs,
    "",
    "--- THÔNG TIN ĐĂNG NHẬP CỦA BẠN ---",
    `- Tên đăng nhập: ${params.username}`,
    `- Mật khẩu tạm: ${params.tempPassword}`,
    `- Lớp đã vào: ${classSummary}`,
    `- Link web: ${baseUrl}`,
    `- Link đăng nhập trực tiếp: ${loginUrl}`,
    "",
    ...guideParagraphs,
    "",
    "Trân trọng,",
    "Ban Quản Trị Learn on FBU",
  ].join("\n");

  const delivery = await deliverRawEmail({
    to: cleanEmail,
    subject,
    html,
    text,
  });

  const rawError = delivery.gmailError || delivery.error || "";
  const isQuotaExceeded =
    /550[- ]5\.4\.5|Daily user sending limit exceeded|sending limit/i.test(
      rawError
    );
  const errorDetail = rawError ? rawError.slice(0, 500) : null;

  if (delivery.ok) {
    await prisma.emailNotificationLog
      .upsert({
        where: { dedupKey: `gf_recovery_402:${params.userId}` },
        create: {
          dedupKey: `gf_recovery_402:${params.userId}`,
          eventType: "GOOGLE_FORM_RECOVERY_402",
          userId: params.userId,
          toEmail: cleanEmail,
          subject,
          status: "SENT",
          errorDetail: null,
        },
        update: {
          toEmail: cleanEmail,
          subject,
          status: "SENT",
          errorDetail: null,
        },
      })
      .catch(() => null);
  } else {
    await prisma.emailNotificationLog
      .create({
        data: {
          dedupKey: `gf_recovery_402_fail:${params.userId}:${Date.now()}:${crypto
            .randomBytes(3)
            .toString("hex")}`,
          eventType: "GOOGLE_FORM_RECOVERY_402",
          userId: params.userId,
          toEmail: cleanEmail,
          subject,
          status: "FAILED",
          errorDetail: errorDetail || `Provider=${delivery.provider || "NONE"}`,
        },
      })
      .catch(() => null);
  }

  return {
    ok: delivery.ok,
    status: delivery.ok ? "SENT" : "FAILED",
    provider: delivery.provider,
    messageId: delivery.messageId,
    isQuotaExceeded,
    error: rawError || undefined,
  };
}
