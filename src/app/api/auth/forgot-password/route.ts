import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { DEFAULT_SUPPORT_ZALO_PHONE } from "@/lib/app-settings";
import { notifyAllAdmins } from "@/lib/account-lifecycle";
import { getVietnamDayBoundsUtc } from "@/lib/daily-attempts";
import {
  generateRandomTempPassword,
  hashPassword,
  normalizeUsername,
} from "@/lib/auth/password";
import {
  extractClientIp,
  extractXffChain,
  recordAccessLog,
} from "@/lib/access-log";
import {
  checkCredentialEmailRateLimit,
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

async function getSupportZaloPhone(): Promise<string> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { id: "default" },
      select: { supportZaloPhone: true },
    });
    return row?.supportZaloPhone?.trim() || DEFAULT_SUPPORT_ZALO_PHONE;
  } catch {
    return DEFAULT_SUPPORT_ZALO_PHONE;
  }
}

function buildGenericMessage(zaloPhone: string): string {
  return `Yêu cầu cấp lại mật khẩu đã được tiếp nhận. Nếu mã đăng nhập và Gmail khớp với hồ sơ đã lưu, thông tin mật khẩu tạm sẽ được gửi qua Gmail. Nếu chưa thấy, kiểm tra Spam/Thư rác. Trường hợp tài khoản chưa lưu Gmail hoặc chưa nhận được thư, vui lòng liên hệ Zalo hỗ trợ ${zaloPhone}.`;
}

// Giới hạn dự phòng theo DB (tránh khóa nhầm Wi-Fi trường nhờ trần IP rộng hơn)
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS_PER_USER_WINDOW = 5;
const MAX_RESETS_PER_DAY = 3;
const MAX_ATTEMPTS_PER_IP = 25;

async function isRateLimitedByDb(ip: string, username: string): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MS);
  const perUserCount = await prisma.accessLog.count({
    where: {
      action: {
        in: ["PASSWORD_RESET_REQUEST", "PASSWORD_RESET_REQUEST_DONE"],
      },
      username,
      createdAt: { gte: since },
    },
  });
  if (perUserCount >= MAX_ATTEMPTS_PER_USER_WINDOW) {
    return true;
  }

  if (ip && ip !== "unknown") {
    const perIpCount = await prisma.accessLog.count({
      where: {
        action: {
          in: ["PASSWORD_RESET_REQUEST", "PASSWORD_RESET_REQUEST_DONE"],
        },
        ipAddress: ip,
        createdAt: { gte: since },
      },
    });
    return perIpCount >= MAX_ATTEMPTS_PER_IP;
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

  // Giới hạn tần suất theo tài khoản + Gmail trước khi tra cứu User (chống spam & chống dò tài khoản)
  const credRate = await checkCredentialEmailRateLimit({
    username: normalized,
    email: inputEmail,
    flow: "FORGOT_PASSWORD",
  });
  if (!credRate.allowed) {
    return burstRateLimitResponse(
      credRate.reason ||
        "Bạn đã gửi yêu cầu cấp lại mật khẩu quá nhanh. Vui lòng thử lại sau ít phút.",
      credRate.retryAfterSeconds
    );
  }

  const dayBounds = getVietnamDayBoundsUtc(new Date());
  const dailyDoneCount = await prisma.accessLog.count({
    where: {
      action: "PASSWORD_RESET_REQUEST_DONE",
      username: normalized,
      createdAt: {
        gte: dayBounds.startUtc,
        lt: dayBounds.nextDayStartUtc,
      },
    },
  });
  if (dailyDoneCount >= MAX_RESETS_PER_DAY) {
    return NextResponse.json(
      {
        error:
          "Tài khoản này đã đạt giới hạn tối đa 3 lần cấp lại mật khẩu trong ngày hôm nay (reset lúc 00:00 giờ Việt Nam). Vui lòng thử lại vào ngày mai hoặc liên hệ Zalo hỗ trợ.",
      },
      { status: 429 }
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

  const zaloPhone = await getSupportZaloPhone();
  const genericMessage = buildGenericMessage(zaloPhone);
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
      deletedAt: true,
    },
  });

  let logDetail = `Yêu cầu cấp lại mật khẩu qua /login (tài khoản không tồn tại hoặc chưa khớp)${
    note ? ` — Ghi chú: ${note}` : ""
  }`;

  if (user && !user.deletedAt) {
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

        // Gửi email NGOÀI transaction để không giữ kết nối DB và không đổi mật khẩu nếu Gmail lỗi
        const mailRes = await sendPasswordResetTempEmail({
          userId: user.id,
          email: savedGmail,
          fullName: user.fullName,
          username: user.username,
          tempPassword,
          source: "SELF_SERVICE",
        });

        if (mailRes.delivered) {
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

          logDetail = `Đã tự động sinh mật khẩu tạm, đặt cờ bắt buộc đổi mật khẩu và gửi qua Gmail đã lưu (${user.fullName})${
            note ? ` — Ghi chú: ${note}` : ""
          }`;

          await recordAccessLog({
            userId: user.id,
            username: user.username,
            action: "PASSWORD_RESET_REQUEST_DONE",
            detail: logDetail,
            ipAddress: ip,
            xffChain,
          });
          await notifyAllAdmins({
            type: "ADMIN_PASSWORD_RESET_AUTO",
            title: `Cấp lại MK tự động: ${user.fullName} (${user.username})`,
            message: `Hệ thống đã tự động cấp mật khẩu tạm và gửi Gmail cho ${user.fullName} (${user.username}) do Gmail khớp hồ sơ.`,
            actionUrl: `/admin/users?q=${encodeURIComponent(user.username)}&highlightUser=${encodeURIComponent(user.username)}`,
            refId: `pwd_reset_auto:${user.id}:${Date.now()}`,
          });
          return NextResponse.json({
            ok: true,
            message: genericMessage,
          });
        }

        if (mailRes.status === "PERMANENT_FAILURE") {
          logDetail = `PERMANENT_FAILURE: Gmail không tồn tại hoặc không nhận thư, ĐÃ DỪNG GỬI và CHƯA đổi mật khẩu (${user.fullName})${
            note ? ` — Ghi chú: ${note}` : ""
          }`;
          await recordAccessLog({
            userId: user.id,
            username: user.username,
            action: "PASSWORD_RESET_REQUEST",
            detail: logDetail,
            ipAddress: ip,
            xffChain,
          });
          return NextResponse.json(
            {
              error: `Địa chỉ Gmail này không tồn tại hoặc không nhận được thư (mật khẩu cũ vẫn giữ nguyên). Vui lòng liên hệ Zalo hỗ trợ ${zaloPhone} để cập nhật Gmail mới.`,
            },
            { status: 400 }
          );
        }

        if (mailRes.isQuotaExceeded) {
          logDetail = `QUOTA_EXCEEDED: Gmail chạm giới hạn gửi trong ngày, CHƯA đổi mật khẩu và CHƯA gửi thư (${user.fullName})${
            note ? ` — Ghi chú: ${note}` : ""
          }`;
          await recordAccessLog({
            userId: user.id,
            username: user.username,
            action: "PASSWORD_RESET_REQUEST",
            detail: logDetail,
            ipAddress: ip,
            xffChain,
          });
          return NextResponse.json(
            {
              error: `Hệ thống gửi Gmail tạm thời chạm giới hạn trong ngày nên chưa thể gửi mật khẩu tạm lúc này (mật khẩu cũ của bạn vẫn giữ nguyên). Vui lòng thử lại sau hoặc nhắn Zalo hỗ trợ: ${zaloPhone}.`,
            },
            { status: 429 }
          );
        }

        logDetail = `Gmail khớp hồ sơ nhưng gửi thư tự động không thành công (${mailRes.status}) — CHƯA đổi mật khẩu, chuyển ADMIN cấp tay (${user.fullName})${
          note ? ` — Ghi chú: ${note}` : ""
        }`;
        await recordAccessLog({
          userId: user.id,
          username: user.username,
          action: "PASSWORD_RESET_REQUEST",
          detail: logDetail,
          ipAddress: ip,
          xffChain,
        });
        return NextResponse.json(
          {
            error: `Chưa gửi được thư qua Gmail lúc này (mật khẩu cũ của bạn vẫn giữ nguyên). Vui lòng thử lại sau hoặc liên hệ Zalo hỗ trợ: ${zaloPhone}.`,
          },
          { status: 503 }
        );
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
    await notifyAllAdmins({
      type: "ADMIN_PASSWORD_RESET_MISMATCH",
      title: `Yêu cầu quên MK không khớp: ${user.username}`,
      message: logDetail,
      actionUrl: `/admin/users?q=${encodeURIComponent(user.username)}&highlightUser=${encodeURIComponent(user.username)}`,
      refId: `pwd_reset_mismatch:${user.username}:${dayBounds.dateKey}`,
    });
  } else {
    await recordAccessLog({
      username: normalized,
      action: "PASSWORD_RESET_REQUEST",
      detail: logDetail,
      ipAddress: ip,
      xffChain,
    });
    await notifyAllAdmins({
      type: "ADMIN_PASSWORD_RESET_MISMATCH",
      title: `Yêu cầu quên MK không khớp: ${normalized}`,
      message: logDetail,
      actionUrl: `/admin/users?q=${encodeURIComponent(normalized)}`,
      refId: `pwd_reset_mismatch:${normalized}:${dayBounds.dateKey}`,
    });
  }

  return NextResponse.json({
    ok: true,
    message: genericMessage,
  });
}
