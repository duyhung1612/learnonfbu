import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import {
  hashPassword,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
  verifyPassword,
} from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại."),
    newPassword: z
      .string()
      .min(8, STRONG_PASSWORD_MESSAGE)
      .max(100, "Mật khẩu mới quá dài.")
      .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE),
    confirmPassword: z.string().min(1, "Vui lòng xác nhận mật khẩu mới."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp với mật khẩu mới.",
    path: ["confirmPassword"],
  });

export async function POST(request: Request) {
  const guard = await guardApi(undefined, { allowForcePasswordChange: true });
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `change_password:${guard.user.id}`,
    maxRequests: 10,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thử đổi mật khẩu quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: guard.user.id },
      select: { id: true, username: true, role: true, passwordHash: true, tokenVersion: true },
    });
    if (!dbUser) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản." },
        { status: 404 }
      );
    }

    const windowStart = new Date(Date.now() - 10 * 60 * 1000);
    const recentFailures = await prisma.accessLog.count({
      where: {
        userId: dbUser.id,
        action: "CHANGE_PASSWORD_FAILED",
        createdAt: { gte: windowStart },
      },
    });
    if (recentFailures >= 10) {
      return NextResponse.json(
        {
          error:
            "Bạn đã nhập sai mật khẩu hiện tại quá nhiều lần. Vui lòng thử lại sau 10 phút.",
        },
        { status: 429 }
      );
    }

    const matches = await verifyPassword(
      parsed.data.currentPassword,
      dbUser.passwordHash
    );
    if (!matches) {
      await recordAccessLogAsync({
        userId: dbUser.id,
        username: dbUser.username,
        action: "CHANGE_PASSWORD_FAILED",
        detail: "Nhập sai mật khẩu hiện tại khi đổi mật khẩu",
        ...extractClientIpInfo(request),
      });
      return NextResponse.json(
        { error: "Mật khẩu hiện tại không đúng." },
        { status: 400 }
      );
    }

    const sameAsCurrent = await verifyPassword(
      parsed.data.newPassword,
      dbUser.passwordHash
    );
    if (sameAsCurrent) {
      return NextResponse.json(
        { error: "Mật khẩu mới phải khác với mật khẩu tạm / hiện tại." },
        { status: 400 }
      );
    }

    const newHash = await hashPassword(parsed.data.newPassword);
    const updated = await prisma.user.update({
      where: { id: dbUser.id },
      data: {
        passwordHash: newHash,
        isDefaultPassword: false,
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
      select: { id: true, tokenVersion: true },
    });

    await setSessionCookie({
      userId: updated.id,
      tokenVersion: updated.tokenVersion,
      role: dbUser.role,
    });

    recordAccessLogAsync({
      userId: dbUser.id,
      username: dbUser.username,
      action: "PASSWORD_CHANGED",
      detail: "Người dùng tự đổi mật khẩu",
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({
      ok: true,
      message: "Đổi mật khẩu thành công!",
    });
  } catch (err) {
    console.error("Change password error:", err);
    return NextResponse.json(
      { error: "Không thể đổi mật khẩu lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
