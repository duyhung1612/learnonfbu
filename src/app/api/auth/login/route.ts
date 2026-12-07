import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { normalizeUsername, verifyPassword } from "@/lib/auth/password";
import { getHomePathForRole, setSessionCookie } from "@/lib/auth/session";
import {
  extractClientIp,
  recordAccessLog,
  recordAccessLogAsync,
} from "@/lib/access-log";
import { burstRateLimitResponse, consumeBurstRateLimit } from "@/lib/rate-limit";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Vui lòng nhập MSSV hoặc tên đăng nhập."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin đăng nhập không hợp lệ." },
        { status: 400 }
      );
    }

    const username = normalizeUsername(parsed.data.username);
    const ipAddress = extractClientIp(request);
    if (ipAddress && ipAddress !== "unknown") {
      const burst = consumeBurstRateLimit({
        key: `login_ip:${ipAddress}`,
        maxRequests: 60,
        windowMs: 60_000,
      });
      if (!burst.allowed) {
        return burstRateLimitResponse(
          "Quá nhiều yêu cầu đăng nhập trong thời gian ngắn. Vui lòng thử lại sau ít giây.",
          burst.retryAfterSeconds
        );
      }
    }

    const windowStart = new Date(Date.now() - 10 * 60 * 1000);
    const [recentFailures, recentIpFailures] = await Promise.all([
      prisma.accessLog.count({
        where: {
          action: "LOGIN_FAILED",
          username,
          createdAt: { gte: windowStart },
        },
      }),
      ipAddress && ipAddress !== "unknown"
        ? prisma.accessLog.count({
            where: {
              action: "LOGIN_FAILED",
              ipAddress,
              createdAt: { gte: windowStart },
            },
          })
        : Promise.resolve(0),
    ]);
    if (recentFailures >= 15 || recentIpFailures >= 30) {
      return NextResponse.json(
        {
          error:
            recentIpFailures >= 30
              ? "Địa chỉ mạng tạm bị giới hạn do đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 10 phút."
              : "Tài khoản tạm bị giới hạn do nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau 10 phút.",
        },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        fullName: true,
        username: true,
        passwordHash: true,
        role: true,
        status: true,
        isDefaultPassword: true,
        mustChangePassword: true,
        tokenVersion: true,
      },
    });

    if (!user) {
      await recordAccessLog({
        username,
        action: "LOGIN_FAILED",
        detail: "Đăng nhập thất bại",
        ipAddress,
      });
      return NextResponse.json(
        { error: "Sai mã đăng nhập hoặc mật khẩu. Vui lòng kiểm tra lại." },
        { status: 401 }
      );
    }

    const validPassword = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!validPassword) {
      await recordAccessLog({
        userId: user.id,
        username: user.username,
        action: "LOGIN_FAILED",
        detail: "Sai mật khẩu",
        ipAddress,
      });
      return NextResponse.json(
        { error: "Sai mã đăng nhập hoặc mật khẩu. Vui lòng kiểm tra lại." },
        { status: 401 }
      );
    }

    if (user.status === "PENDING") {
      recordAccessLogAsync({
        userId: user.id,
        username: user.username,
        action: "LOGIN_BLOCKED_PENDING",
        detail: "Đăng nhập khi tài khoản chưa được duyệt",
        ipAddress,
      });
      return NextResponse.json(
        {
          error:
            "Tài khoản của bạn đang ở trạng thái chờ duyệt. Khi Quản trị viên duyệt xong bạn mới có thể đăng nhập và vào làm bài.",
        },
        { status: 403 }
      );
    }

    if (user.status === "LOCKED") {
      recordAccessLogAsync({
        userId: user.id,
        username: user.username,
        action: "LOGIN_FAILED",
        detail: "Tài khoản bị khóa",
        ipAddress,
      });
      return NextResponse.json(
        {
          error:
            "Tài khoản của bạn hiện đang bị khóa. Vui lòng liên hệ Quản trị viên hoặc giáo viên.",
        },
        { status: 403 }
      );
    }

    await setSessionCookie({
      userId: user.id,
      tokenVersion: user.tokenVersion,
      role: user.role,
    });

    recordAccessLogAsync({
      userId: user.id,
      username: user.username,
      action: "LOGIN_SUCCESS",
      detail: `Đăng nhập thành công (${user.role})`,
      ipAddress,
    });

    return NextResponse.json(
      {
        user: {
          id: user.id,
          fullName: user.fullName,
          username: user.username,
          role: user.role,
          isDefaultPassword: user.isDefaultPassword,
          mustChangePassword: user.mustChangePassword,
        },
        redirectTo: user.mustChangePassword
          ? "/account/password?force=1"
          : getHomePathForRole(user.role),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Đã xảy ra lỗi hệ thống khi đăng nhập. Vui lòng thử lại sau." },
      { status: 500 }
    );
  }
}
