import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApi } from "@/lib/auth/api-guard";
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
import { formatGoogleFormErrorVi } from "@/lib/google-form-register";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

export const runtime = "nodejs";

const resendSchema = z.object({
  logId: z.string().trim().optional(),
  username: z.string().trim().min(2).max(40),
  email: z.string().trim().max(160).optional(),
  sheetRow: z.number().int().positive().optional(),
});

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = resendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thiếu MSV cần gửi lại." },
      { status: 400 }
    );
  }

  const username = parsed.data.username.trim().toUpperCase();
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
        select: { class: { select: { code: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!user) {
    return NextResponse.json(
      { error: `Không tìm thấy tài khoản "${username}" trên hệ thống.` },
      { status: 404 }
    );
  }
  if (user.role !== "STUDENT") {
    return NextResponse.json(
      { error: "Chỉ áp dụng gửi lại mật khẩu tạm cho tài khoản Sinh viên." },
      { status: 403 }
    );
  }
  if (user.status !== "ACTIVE") {
    return NextResponse.json(
      {
        error:
          user.status === "PENDING"
            ? "Tài khoản đang ở trạng thái Chờ duyệt. Hãy duyệt trong mục Tài khoản (/admin/users) trước — hệ thống sẽ tự gửi mật khẩu tạm khi duyệt."
            : user.status === "REJECTED"
            ? "Tài khoản đã bị từ chối duyệt, không gửi mật khẩu."
            : "Tài khoản đang bị khóa, không thể gửi lại.",
      },
      { status: 409 }
    );
  }

  const targetEmail = normalizeOptionalEmail(user.email);
  if (!targetEmail) {
    return NextResponse.json(
      {
        error:
          "Sinh viên chưa có Gmail hợp lệ hoặc tên miền Gmail sai định dạng. Hãy sửa Gmail trong mục Tài khoản trước khi gửi lại.",
        status: "INVALID_EMAIL",
        permanentEmailError: true,
      },
      { status: 400 }
    );
  }

  if (await hasPermanentBounce(targetEmail)) {
    const bounceMsg = `Gmail "${targetEmail}" đã báo lỗi vĩnh viễn (không tồn tại / không nhận thư). Hệ thống đã dừng mọi lần gửi tự động và thủ công vào địa chỉ này. Hãy sửa sang Gmail khác trong mục Tài khoản rồi mới gửi lại.`;
    return NextResponse.json(
      {
        error: bounceMsg,
        status: "PERMANENT_FAILURE",
        permanentEmailError: true,
      },
      { status: 400 }
    );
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
      message: "Sinh viên này đã tự đăng nhập và đổi mật khẩu rồi, không cần gửi lại.",
    });
  }

  const [existingSentEmail, existingSentSub] = await Promise.all([
    prisma.emailNotificationLog.findFirst({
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
    }),
    prisma.googleFormSubmissionLog.findFirst({
      where: {
        outcome: "CREATED",
        emailSent: true,
        OR: [{ createdUserId: user.id }, { username: user.username }],
      },
      select: { id: true },
    }),
  ]);

  if (existingSentEmail || existingSentSub) {
    return NextResponse.json({
      ok: true,
      status: "ALREADY_SENT",
      skipped: true,
      message:
        "Sinh viên này đã được gửi thư thông tin tài khoản trước đó, hệ thống không gửi trùng.",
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
        error:
          credRate.reason ||
          "Vừa gửi thư cho tài khoản này. Vui lòng đợi 2 phút trước khi bấm gửi lại.",
        status: "RATE_LIMITED",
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
        error:
          "Hệ thống đang xếp hàng gửi đều qua Gmail để tránh dồn thư. Vui lòng thử lại sau ít giây.",
        status: "RATE_PACED",
      },
      {
        status: 429,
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
    return NextResponse.json({
      ok: true,
      status: delivery.status,
      skipped: true,
      message:
        delivery.status === "ALREADY_SENT"
          ? "Sinh viên này đã được gửi thư thông tin tài khoản trước đó, hệ thống không gửi trùng."
          : "Thư thông tin tài khoản đang được gửi, vui lòng không bấm lặp lại.",
    });
  }

  if (!delivery.ok) {
    const isPermanent = delivery.status === "PERMANENT_FAILURE";
    const friendlyErr = isPermanent
      ? `Gmail sai hoặc chưa tồn tại (lỗi vĩnh viễn) — đã dừng gửi vào ${targetEmail}. Vui lòng sửa sang Gmail mới trong mục Tài khoản.`
      : formatGoogleFormErrorVi(delivery.error);
    await prisma.googleFormSubmissionLog
      .updateMany({
        where: {
          outcome: "CREATED",
          OR: [{ createdUserId: user.id }, { username: user.username }],
        },
        data: {
          emailSent: false,
          sheetStatus: isPermanent
            ? `Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)`
            : delivery.isQuotaExceeded
            ? "Đã tạo (chưa gửi được Gmail: Đang chờ mở lại hạn mức)"
            : `Đã tạo (chưa gửi được Gmail: ${friendlyErr.slice(0, 140)})`,
          reason: friendlyErr.slice(0, 500),
        },
      })
      .catch(() => null);

    return NextResponse.json(
      {
        error: friendlyErr,
        isQuotaExceeded: delivery.isQuotaExceeded,
        permanentEmailError: isPermanent,
        status: delivery.status,
      },
      { status: isPermanent ? 400 : delivery.isQuotaExceeded ? 429 : 500 }
    );
  }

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
        reason: `Admin gửi lại Gmail thành công tới ${targetEmail}`,
      },
    })
    .catch(() => null);

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "GOOGLE_FORM_RESEND_CREDENTIALS",
    detail: `Admin gửi lại Gmail thông tin tài khoản ${user.username} tới ${targetEmail}${
      parsed.data.sheetRow ? ` (dòng #${parsed.data.sheetRow})` : ""
    }`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    status: "RESENT",
    message: `Đã gửi lại Gmail kèm mật khẩu tạm mới tới ${targetEmail}!`,
  });
}
