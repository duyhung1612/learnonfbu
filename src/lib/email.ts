import nodemailer from "nodemailer";
import { prisma } from "@/lib/db/prisma";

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
}): Promise<{ ok: boolean; status: "SENT" | "SKIPPED" | "FAILED"; error?: string }> {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (gmailUser && gmailPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });
      await transporter.sendMail({
        from: `"Learn on FBU" <${gmailUser}>`,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return { ok: true, status: "SENT" };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Gmail SMTP send failed";
      if (!resendKey) {
        return { ok: false, status: "FAILED", error: message };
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
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        return {
          ok: false,
          status: "FAILED",
          error: `Resend HTTP ${res.status}: ${bodyText.slice(0, 180)}`,
        };
      }
      return { ok: true, status: "SENT" };
    } catch (err) {
      return {
        ok: false,
        status: "FAILED",
        error: err instanceof Error ? err.message : "Resend fetch failed",
      };
    }
  }

  return {
    ok: false,
    status: "SKIPPED",
    error: "Chưa cấu hình GMAIL_USER/GMAIL_APP_PASSWORD hoặc RESEND_API_KEY",
  };
}

export async function dispatchDeduplicatedEmail(params: {
  dedupKey: string;
  eventType:
    | "ACCOUNT_APPROVED"
    | "NEW_EXAM"
    | "ONE_ATTEMPT_LEFT"
    | "EXPIRING_3_DAYS";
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
}): Promise<{ delivered: boolean; status: string }> {
  const baseUrl = getAppBaseUrl();
  const todayKey = new Date().toISOString().slice(0, 10);
  const expiryText = params.expiresAt
    ? `Thời hạn ôn tập đợt hiện tại đến hết ngày ${params.expiresAt.toLocaleDateString(
        "vi-VN",
        { timeZone: "Asia/Ho_Chi_Minh" }
      )}.`
    : `Gói học phần có hiệu lực trong đợt hiện tại (~${DEFAULT_BATCH_DAYS} ngày).`;

  const lines = [
    `Tài khoản Learn on FBU của bạn (Tên đăng nhập / MSSV: ${params.username}) đã được kích hoạt thành công.`,
    params.classNameOrCode
      ? `Học phần / lớp đã mở quyền: ${params.classNameOrCode}.`
      : "Bạn đã có thể đăng nhập để làm các bài kiểm tra và xem tài liệu học phần đã đăng ký.",
    expiryText,
    ...(params.isAutoIssuedTempPassword
      ? [
          "Tài khoản này được hệ thống cấp mật khẩu tạm ban đầu: khi đăng nhập lần đầu, hệ thống sẽ yêu cầu bạn đổi sang mật khẩu cá nhân mới.",
        ]
      : []),
  ];

  return dispatchDeduplicatedEmail({
    dedupKey: `approved:${params.userId}:${todayKey}`,
    eventType: "ACCOUNT_APPROVED",
    userId: params.userId,
    toEmail: params.email,
    subject: `[Learn on FBU] Tài khoản ${params.username} đã được duyệt hoạt động`,
    html: wrapEmailHtml({
      title: "Tài khoản đã được duyệt",
      greeting: `Xin chào ${params.fullName} (${params.username}),`,
      paragraphs: lines,
      ctaLabel: "Vào học & làm bài ngay",
      ctaUrl: `${baseUrl}/student`,
    }),
    text: `Xin chào ${params.fullName} (${params.username}),\n\n${lines.join(
      "\n"
    )}\n\nTruy cập: ${baseUrl}/student`,
  });
}

export async function sendNewExamPublishedEmails(params: {
  examId: string;
  examTitle: string;
  classIds: string[];
  studentIds: string[];
  maxAttempts: number;
}): Promise<{ attempted: number; sent: number }> {
  if (params.classIds.length === 0 && params.studentIds.length === 0) {
    return { attempted: 0, sent: 0 };
  }

  const now = new Date();
  const recipients = await prisma.user.findMany({
    where: {
      role: "STUDENT",
      status: "ACTIVE",
      isTestAccount: false,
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
  });

  if (recipients.length === 0) {
    return { attempted: 0, sent: 0 };
  }

  const baseUrl = getAppBaseUrl();
  let sent = 0;
  for (const r of recipients) {
    const lines = [
      `Học phần bạn đang theo học vừa có bài kiểm tra mới: "${params.examTitle}".`,
      `Số lượt làm bài mặc định cho đề này là ${params.maxAttempts} lượt.`,
      "Hãy đăng nhập vào hệ thống để làm bài đúng thời gian quy định.",
    ];
    const res = await dispatchDeduplicatedEmail({
      dedupKey: `new_exam:${params.examId}:${r.id}`,
      eventType: "NEW_EXAM",
      userId: r.id,
      toEmail: r.email,
      subject: `[Learn on FBU] Có bài kiểm tra mới: ${params.examTitle}`,
      html: wrapEmailHtml({
        title: "Bài kiểm tra mới đã mở",
        greeting: `Xin chào ${r.fullName} (${r.username}),`,
        paragraphs: lines,
        ctaLabel: "Mở bài kiểm tra",
        ctaUrl: `${baseUrl}/student/exams/${params.examId}`,
      }),
      text: `Xin chào ${r.fullName},\n\n${lines.join(
        "\n"
      )}\n\nVào làm bài tại: ${baseUrl}/student/exams/${params.examId}`,
    });
    if (res.delivered) sent += 1;
  }

  return { attempted: recipients.length, sent };
}

export async function sendLowAttemptRemainingEmail(params: {
  attemptId: string;
  studentId: string;
  examId: string;
  examTitle: string;
  remainingAttempts: number;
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
    },
  });
  if (!student || student.isTestAccount || !student.email) {
    return { delivered: false, status: "NO_ELIGIBLE_STUDENT" };
  }

  const baseUrl = getAppBaseUrl();
  const lines = [
    `Bạn vừa hoàn thành một lượt làm bài "${params.examTitle}".`,
    "Hiện tại bạn chỉ còn ĐÚNG 1 LƯỢT làm bài cuối cùng cho đề này.",
    "Hãy ôn tập kỹ lại các câu đã sai trước khi dùng lượt cuối — hoặc bạn có thể mua thêm +3 lượt (15.000đ) nếu muốn luyện thêm sau khi hết lượt.",
  ];

  return dispatchDeduplicatedEmail({
    dedupKey: `low_attempt:${params.attemptId}`,
    eventType: "ONE_ATTEMPT_LEFT",
    userId: student.id,
    toEmail: student.email,
    subject: `[Learn on FBU] Nhắc nhở: Bạn chỉ còn 1 lượt làm bài "${params.examTitle}"`,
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
