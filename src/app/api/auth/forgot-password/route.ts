import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  generateRandomTempPassword,
  hashPassword,
  normalizeUsername,
} from "@/lib/auth/password";
import { extractClientIp, extractXffChain, recordAccessLog } from "@/lib/access-log";
import {
  normalizeOptionalEmail,
  resolveUserSavedGmail,
  sendPasswordResetTempEmail,
} from "@/lib/email";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const forgotPasswordSchema = z.object({
  username: z.string().trim().min(2, "Vui lòng nhập mã đăng nhập."),
  email: z
    .string()
    .trim()
    .email("Vui lòng nhập địa chỉ Gmail hợp lệ.")
    .max(160, "Địa chỉ email quá dài."),
  note: z.string().trim().max(240).optional(),
});

const GENERIC_FORGOT_PASSWORD_MESSAGE =
  "Yêu cầu cấp lại mật khẩu đã được tiếp nhận. Nếu mã đăng nhập và Gmail khớp với hồ sơ đã lưu, hệ thống đã gửi mật khẩu tạm mới vào Gmail của bạn (bắt buộc đổi ngay khi đăng nhập — vui lòng kiểm tra cả mục Thư rác / Spam nếu chưa thấy ở Hộp thư đến). Nếu tài khoản chưa lưu Gmail trong hồ sơ hoặc thông tin chưa khớp, yêu cầu đã được ghi nhận để Quản trị viên (ADMIN) hỗ trợ — vui lòng liên hệ Quản trị viên.";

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
  const inputEmail = normalizeOptionalEmail(parsed.data.email);
  if (!inputEmail) {
    return NextResponse.json(
      { error: "Vui lòng nhập địa chỉ Gmail hợp lệ." },
      { status: 400 }
    );
  }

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
          "Bạn đã gửi quá nhiều yêu cầu trong thời gian ngắn (tối đa 5 lần / 10 phút cho 1 tài khoản). Vui lòng thử lại sau ít phút.",
      },
      { status: 429 }
    );
  }
  const note = parsed.data.note?.trim();

  const user = await prisma.user.findUnique({
    where: { username: normalized },
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      status: true,
      email: true,
    },
  });

  let logDetail = `Yêu cầu cấp lại mật khẩu qua /login (tài khoản không tồn tại hoặc chưa khớp)${
    note ? ` — Ghi chú: ${note}` : ""
  }`;

  if (user) {
    if (user.status !== "ACTIVE") {
      logDetail = `Yêu cầu cấp lại mật khẩu qua /login (${user.fullName} — tài khoản ${user.status})${
        note ? ` — Ghi chú: ${note}` : ""
      }`;
    } else {
      const savedGmail = await resolveUserSavedGmail(user.id, user.email);
      if (!savedGmail) {
        logDetail = `Yêu cầu cấp lại mật khẩu từ /login (${user.fullName} — tài khoản chưa có Gmail trong hồ sơ, cần ADMIN cấp tay)${
          note ? ` — Ghi chú: ${note}` : ""
        }`;
      } else if (savedGmail !== inputEmail) {
        logDetail = `Yêu cầu cấp lại mật khẩu từ /login (${user.fullName} — Gmail đối chiếu chưa khớp hồ sơ)${
          note ? ` — Ghi chú: ${note}` : ""
        }`;
      } else {
        const tempPassword = generateRandomTempPassword(10);
        const passwordHash = await hashPassword(tempPassword);
        let autoDelivered = false;
        let mailStatus = "SKIPPED";

        try {
          await prisma.$transaction(async (tx) => {
            await tx.user.update({
              where: { id: user.id },
              data: {
                passwordHash,
                isDefaultPassword: true,
                mustChangePassword: true,
                tokenVersion: { increment: 1 },
              },
            });

            const mailRes = await sendPasswordResetTempEmail({
              userId: user.id,
              email: savedGmail,
              fullName: user.fullName,
              username: user.username,
              tempPassword,
              source: "SELF_SERVICE",
            });
            mailStatus = mailRes.status;
            if (!mailRes.delivered) {
              throw new Error("EMAIL_DELIVERY_FAILED");
            }
            autoDelivered = true;
          });
        } catch (err) {
          if (!(err instanceof Error && err.message === "EMAIL_DELIVERY_FAILED")) {
            throw err;
          }
        }

        if (autoDelivered) {
          logDetail = `Đã tự động sinh mật khẩu tạm, đặt cờ bắt buộc đổi mật khẩu và gửi qua Gmail đã lưu (${user.fullName})${
            note ? ` — Ghi chú: ${note}` : ""
          }`;
        } else {
          logDetail = `Gmail khớp hồ sơ nhưng gửi thư tự động không thành công (${mailStatus}) — chuyển ADMIN cấp tay (${user.fullName})${
            note ? ` — Ghi chú: ${note}` : ""
          }`;
        }

        await recordAccessLog({
          userId: user.id,
          username: user.username,
          action: autoDelivered
            ? "PASSWORD_RESET_REQUEST_DONE"
            : "PASSWORD_RESET_REQUEST",
          detail: logDetail,
          ipAddress: ip,
          xffChain,
        });
        return NextResponse.json({
          ok: true,
          message: GENERIC_FORGOT_PASSWORD_MESSAGE,
        });
      }
    }

    await recordAccessLog({
      userId: user.id,
      username: user.username,
      action: "PASSWORD_RESET_REQUEST",
      detail: logDetail,
      ipAddress: ip,
      xffChain,
    });
  } else {
    await recordAccessLog({
      username: normalized,
      action: "PASSWORD_RESET_REQUEST",
      detail: logDetail,
      ipAddress: ip,
      xffChain,
    });
  }

  return NextResponse.json({
    ok: true,
    message: GENERIC_FORGOT_PASSWORD_MESSAGE,
  });
}
