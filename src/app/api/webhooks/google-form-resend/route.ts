import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  generateRandomTempPassword,
  hashPassword,
} from "@/lib/auth/password";
import {
  checkCredentialEmailRateLimit,
  checkGlobalEmailBurstPacing,
  hasPermanentBounce,
  normalizeOptionalEmail,
  sendGoogleFormResendCredentialsEmail,
} from "@/lib/email";
import { getGmailSafeLimits } from "@/lib/email-queue-policy";
import {
  extractWebhookSecretFromHeaders,
  safeCompareWebhookSecret,
} from "@/lib/google-form-register";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

export const runtime = "nodejs";

const resendSchema = z.object({
  mssv: z.string().trim().min(2).max(40),
  email: z.string().trim().max(160).optional(),
  sheetRow: z.number().int().positive().optional(),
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
 * Webhook gửi lại Gmail thông tin đăng nhập cho sinh viên ĐÃ TẠO tài khoản từ Google Form
 * nhưng trước đó chưa gửi được thư do chạm giới hạn Gmail. Tuyệt đối KHÔNG tạo mới tài khoản
 * và KHÔNG gửi trùng cho người đã nhận hoặc đã tự đổi mật khẩu.
 */
export async function POST(request: Request) {
  const expectedWebhookSecret =
    process.env.GOOGLE_FORM_WEBHOOK_SECRET?.trim().replace(/^["']|["']$/g, "") ||
    "";
  const providedWebhookSecret = extractWebhookSecretFromHeaders(request.headers);

  const authOk =
    (expectedWebhookSecret &&
      safeCompareWebhookSecret(providedWebhookSecret, expectedWebhookSecret)) ||
    hasValidNoticeSecret(request);

  if (!authOk) {
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Khóa bí mật không hợp lệ",
        error: "Khóa bí mật không hợp lệ.",
      },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = resendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Thiếu hoặc sai MSV",
        error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const username = parsed.data.mssv.trim().toUpperCase();
  const user = await prisma.user.findUnique({
    where: { username },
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
        select: {
          class: {
            select: { code: true, name: true },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        status: "NOT_FOUND",
        sheetStatus: "Lỗi: Không tìm thấy tài khoản trên hệ thống",
        error: "Không tìm thấy tài khoản tương ứng trên hệ thống.",
      },
      { status: 404 }
    );
  }

  if (user.role !== "STUDENT") {
    return NextResponse.json(
      {
        ok: false,
        status: "FORBIDDEN",
        sheetStatus: "Lỗi: Không áp dụng cho tài khoản quản trị/giảng viên",
        error: "Tài khoản không phải sinh viên.",
      },
      { status: 403 }
    );
  }

  if (user.status !== "ACTIVE") {
    const label =
      user.status === "PENDING"
        ? "Chờ duyệt (chưa gửi mật khẩu cho đến khi được Admin/giảng viên duyệt)"
        : user.status === "REJECTED"
        ? "Đã từ chối (không gửi mật khẩu)"
        : `Lỗi: Tài khoản không ở trạng thái hoạt động (${user.status})`;
    return NextResponse.json(
      {
        ok: false,
        status: user.status === "PENDING" ? "PENDING_ADMIN" : "INACTIVE",
        sheetStatus: label,
        error: label,
      },
      { status: 409 }
    );
  }

  const userNormalizedEmail = normalizeOptionalEmail(user.email);
  const sheetNormalizedEmail = parsed.data.email
    ? normalizeOptionalEmail(parsed.data.email)
    : null;

  if (parsed.data.email && !sheetNormalizedEmail) {
    return NextResponse.json(
      {
        ok: false,
        status: "INVALID_EMAIL",
        sheetStatus: "Lỗi: Địa chỉ Gmail trên Sheet không hợp lệ",
        error: "Địa chỉ Gmail trên Sheet không hợp lệ.",
      },
      { status: 400 }
    );
  }

  if (userNormalizedEmail && sheetNormalizedEmail && userNormalizedEmail !== sheetNormalizedEmail) {
    return NextResponse.json(
      {
        ok: false,
        status: "EMAIL_MISMATCH",
        sheetStatus: "Lỗi: Gmail trên Sheet không khớp Gmail tài khoản",
        error: "Gmail trên Sheet không khớp Gmail đã lưu trên tài khoản.",
      },
      { status: 409 }
    );
  }

  const targetEmail = userNormalizedEmail || sheetNormalizedEmail;
  if (!targetEmail) {
    return NextResponse.json(
      {
        ok: false,
        status: "INVALID_EMAIL",
        permanentEmailError: true,
        sheetStatus: "Lỗi vĩnh viễn Gmail: Tài khoản chưa có Gmail hợp lệ (dừng gửi)",
        error: "Không có địa chỉ Gmail hợp lệ để gửi.",
      },
      { status: 400 }
    );
  }

  if (await hasPermanentBounce(targetEmail)) {
    const bounceStatus =
      "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)";
    return NextResponse.json(
      {
        ok: false,
        status: "PERMANENT_FAILURE",
        permanentEmailError: true,
        sheetStatus: bounceStatus,
        error: bounceStatus,
      },
      { status: 400 }
    );
  }

  const matchingLogs = await prisma.googleFormSubmissionLog.findMany({
    where: {
      outcome: "CREATED",
      OR: [{ createdUserId: user.id }, { username: user.username }],
    },
    select: {
      id: true,
      emailSent: true,
      sheetStatus: true,
    },
    orderBy: { createdAt: "asc" },
  });

  const existingSentEmail = await prisma.emailNotificationLog.findFirst({
    where: {
      userId: user.id,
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
  });

  if (existingSentEmail || matchingLogs.some((l) => l.emailSent)) {
    return NextResponse.json({
      ok: true,
      status: "ALREADY_SENT",
      sheetStatus: "Đã gửi lại (trước đó đã nhận)",
      skipped: true,
      username: user.username,
    });
  }

  if (!user.isDefaultPassword || !user.mustChangePassword) {
    const activeStatus = "Đã đăng nhập & đổi mật khẩu (không gửi lại)";
    await prisma.googleFormSubmissionLog
      .updateMany({
        where: {
          outcome: "CREATED",
          OR: [{ createdUserId: user.id }, { username: user.username }],
        },
        data: {
          sheetStatus: activeStatus,
          reason: "Sinh viên đã tự đăng nhập và đổi mật khẩu trước khi gửi lại.",
        },
      })
      .catch(() => null);

    return NextResponse.json({
      ok: true,
      status: "ALREADY_ACTIVE",
      sheetStatus: activeStatus,
      skipped: true,
      username: user.username,
    });
  }

  const credRate = await checkCredentialEmailRateLimit({
    username: user.username,
    email: targetEmail,
    flow: "RESEND_CREDENTIALS",
  });
  if (!credRate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        status: "RATE_LIMITED",
        sheetStatus: "Chờ xếp hàng gửi Gmail (giới hạn tần suất)",
        error:
          credRate.reason ||
          "Vừa gửi thư cho tài khoản này, vui lòng thử lại sau.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(credRate.retryAfterSeconds) },
      }
    );
  }

  const globalPacing = await checkGlobalEmailBurstPacing({
    maxPerMinute: getGmailSafeLimits().perMinuteLimit,
  });
  if (!globalPacing.allowed) {
    return NextResponse.json(
      {
        ok: false,
        status: "RATE_PACED",
        sheetStatus: "Đã tạo (chờ xếp hàng gửi Gmail)",
        error: "Đang xếp hàng gửi đều qua Gmail để tránh dồn thư.",
      },
      {
        status: 202,
        headers: { "Retry-After": String(globalPacing.retryAfterSeconds) },
      }
    );
  }

  const tempPassword = generateRandomTempPassword(10);
  const classLabels = user.enrollments.map((e) => e.class.code);

  const delivery = await sendGoogleFormResendCredentialsEmail({
    userId: user.id,
    toEmail: targetEmail,
    fullName: user.fullName,
    username: user.username,
    tempPassword,
    classLabels,
  });

  if (delivery.skippedDuplicate) {
    if (delivery.status === "ALREADY_SENT") {
      return NextResponse.json({
        ok: true,
        status: "ALREADY_SENT",
        sheetStatus: "Đã gửi lại (trước đó đã nhận)",
        skipped: true,
        username: user.username,
      });
    }
    return NextResponse.json(
      {
        ok: true,
        status: "IN_PROGRESS",
        sheetStatus: "Đang gửi Gmail (vui lòng không bấm lặp)",
        skipped: true,
        username: user.username,
      },
      { status: 202 }
    );
  }

  if (!delivery.ok) {
    if (delivery.status === "PERMANENT_FAILURE") {
      const permStatus =
        "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)";
      await prisma.googleFormSubmissionLog
        .updateMany({
          where: {
            outcome: "CREATED",
            OR: [{ createdUserId: user.id }, { username: user.username }],
          },
          data: {
            emailSent: false,
            sheetStatus: permStatus,
            reason:
              delivery.error?.slice(0, 500) ||
              "Gmail sai hoặc chưa tồn tại (đã dừng gửi).",
          },
        })
        .catch(() => null);

      return NextResponse.json(
        {
          ok: false,
          status: "PERMANENT_FAILURE",
          permanentEmailError: true,
          sheetStatus: permStatus,
          error: permStatus,
        },
        { status: 400 }
      );
    }

    if (delivery.isQuotaExceeded) {
      await prisma.googleFormSubmissionLog
        .updateMany({
          where: {
            outcome: "CREATED",
            OR: [{ createdUserId: user.id }, { username: user.username }],
          },
          data: {
            emailSent: false,
            sheetStatus:
              "Đã tạo (chưa gửi được Gmail: Đang chờ mở lại hạn mức)",
            reason:
              delivery.error?.slice(0, 500) ||
              "Gmail chạm giới hạn gửi trong ngày.",
          },
        })
        .catch(() => null);

      return NextResponse.json(
        {
          ok: false,
          status: "QUOTA_EXCEEDED",
          sheetStatus:
            "Đã tạo (chưa gửi được Gmail: Đang chờ mở lại hạn mức)",
          error: delivery.error || "Gmail chạm giới hạn gửi trong ngày.",
        },
        { status: 429 }
      );
    }

    const shortErr = (delivery.error || "Không gửi được Gmail")
      .replace(/\s+/g, " ")
      .slice(0, 140);
    await prisma.googleFormSubmissionLog
      .updateMany({
        where: {
          outcome: "CREATED",
          OR: [{ createdUserId: user.id }, { username: user.username }],
        },
        data: {
          sheetStatus: `Lỗi: ${shortErr}`,
          reason: delivery.error?.slice(0, 500) || shortErr,
        },
      })
      .catch(() => null);

    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: `Lỗi: ${shortErr}`,
        error: delivery.error || "Không gửi được Gmail.",
      },
      { status: 500 }
    );
  }

  // Chỉ cập nhật mật khẩu tạm mới SAU KHI Gmail đã nhận gửi thành công
  const passwordHash = await hashPassword(tempPassword);
  await prisma.user.update({
    where: { id: user.id },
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
        OR: [{ createdUserId: user.id }, { username: user.username }],
      },
      data: {
        emailSent: true,
        sheetStatus: "Đã gửi lại",
        reason: null,
      },
    })
    .catch(() => null);

  recordAccessLogAsync({
    userId: user.id,
    username: user.username,
    action: "GOOGLE_FORM_RESEND_CREDENTIALS",
    detail: `Gửi lại Gmail thông tin tài khoản cho ${targetEmail}${
      parsed.data.sheetRow ? ` (dòng Sheet ${parsed.data.sheetRow})` : ""
    }${delivery.messageId ? ` [${delivery.messageId}]` : ""}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    status: "RESENT",
    sheetStatus: "Đã gửi lại",
    username: user.username,
    toEmail: targetEmail,
    messageId: delivery.messageId || null,
  });
}
