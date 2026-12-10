import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { normalizeUsername } from "@/lib/auth/password";
import { extractClientIp, extractXffChain, recordAccessLog } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const forgotPasswordSchema = z.object({
  username: z.string().trim().min(2, "Vui lòng nhập mã đăng nhập."),
  note: z.string().trim().max(240).optional(),
});

// Giới hạn theo (username + IP) và trần IP tổng rộng hơn để tránh khóa nhầm Wi-Fi trường
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS_PER_USER_IP = 5;
const MAX_ATTEMPTS_PER_IP = 30;

async function isRateLimitedByDb(ip: string, username: string): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MS);
  const perUserCount = await prisma.accessLog.count({
    where: {
      action: "PASSWORD_RESET_REQUEST",
      username,
      createdAt: { gte: since },
    },
  });
  if (perUserCount >= MAX_ATTEMPTS_PER_USER_IP) {
    return true;
  }

  if (ip && ip !== "unknown") {
    const [perUserIpCount, perIpCount] = await Promise.all([
      prisma.accessLog.count({
        where: {
          action: "PASSWORD_RESET_REQUEST",
          ipAddress: ip,
          username,
          createdAt: { gte: since },
        },
      }),
      prisma.accessLog.count({
        where: {
          action: "PASSWORD_RESET_REQUEST",
          ipAddress: ip,
          createdAt: { gte: since },
        },
      }),
    ]);
    return (
      perUserIpCount >= MAX_ATTEMPTS_PER_USER_IP || perIpCount >= MAX_ATTEMPTS_PER_IP
    );
  }
  return false;
}

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const xffChain = extractXffChain(request);
  const ipBurst = await consumeDistributedRateLimit({
    key: `forgot_ip:${ip}`,
    maxRequests: ip === "unknown" ? 10 : 20,
    windowMs: 60_000,
  });
  if (!ipBurst.allowed) {
    return burstRateLimitResponse(
      "Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít giây.",
      ipBurst.retryAfterSeconds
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
  const userBurst = await consumeDistributedRateLimit({
    key: `forgot_user:${normalized}`,
    maxRequests: 5,
    windowMs: 60_000,
  });
  if (!userBurst.allowed) {
    return burstRateLimitResponse(
      "Bạn đã gửi quá nhiều yêu cầu cho tài khoản này. Vui lòng thử lại sau.",
      userBurst.retryAfterSeconds
    );
  }
  if (await isRateLimitedByDb(ip, normalized)) {
    return NextResponse.json(
      {
        error:
          "Bạn đã gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút.",
      },
      { status: 429 }
    );
  }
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
      xffChain,
    });
  } else {
    await recordAccessLog({
      username: normalized,
      action: "PASSWORD_RESET_REQUEST",
      detail: `Yêu cầu cấp lại mật khẩu (không khớp tài khoản)${
        note ? ` — Ghi chú: ${note}` : ""
      }`,
      ipAddress: ip,
      xffChain,
    });
  }

  return NextResponse.json({
    ok: true,
    message:
      "Yêu cầu cấp lại mật khẩu đã được ghi nhận. Vui lòng liên hệ Quản trị viên (ADMIN) để được cấp lại mật khẩu tạm và bắt buộc đổi ở lần đăng nhập kế tiếp.",
  });
}
