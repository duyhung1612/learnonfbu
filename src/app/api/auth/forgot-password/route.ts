import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { normalizeUsername } from "@/lib/auth/password";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

const forgotPasswordSchema = z.object({
  username: z.string().trim().min(2, "Vui lòng nhập mã đăng nhập."),
  note: z.string().trim().max(240).optional(),
});

// Bộ đếm giới hạn đơn giản theo IP trên instance để tránh spam yêu cầu cấp lại mật khẩu
const resetAttemptsByIp = new Map<string, number[]>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (resetAttemptsByIp.get(ip) || []).filter(
    (ts) => now - ts < WINDOW_MS
  );
  if (timestamps.length >= MAX_ATTEMPTS) {
    resetAttemptsByIp.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  resetAttemptsByIp.set(ip, timestamps);
  return false;
}

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  if (isRateLimited(ip)) {
    return NextResponse.json(
      {
        error:
          "Bạn đã gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút.",
      },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Vui lòng nhập mã đăng nhập hợp lệ.",
      },
      { status: 400 }
    );
  }

  const normalized = normalizeUsername(parsed.data.username);
  const note = parsed.data.note?.trim();

  const user = await prisma.user.findUnique({
    where: { username: normalized },
    select: { id: true, username: true, fullName: true, role: true },
  });

  if (user) {
    await recordAccessLog({
      userId: user.id,
      username: user.username,
      action: "PASSWORD_RESET_REQUEST",
      detail: `Yêu cầu cấp lại mật khẩu từ /login (${user.fullName})${
        note ? ` — Ghi chú: ${note}` : ""
      }`,
      ipAddress: ip,
    });
  } else {
    await recordAccessLog({
      username: normalized,
      action: "PASSWORD_RESET_REQUEST",
      detail: `Yêu cầu cấp lại mật khẩu (không khớp tài khoản)${
        note ? ` — Ghi chú: ${note}` : ""
      }`,
      ipAddress: ip,
    });
  }

  return NextResponse.json({
    ok: true,
    message:
      "Nếu mã đăng nhập tồn tại trong hệ thống, yêu cầu đặt lại mật khẩu đã được ghi nhận. Vui lòng liên hệ Quản trị viên (ADMIN) để được đặt lại về mật khẩu mặc định (123456).",
  });
}
