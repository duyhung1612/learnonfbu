import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { normalizeUsername, verifyPassword } from "@/lib/auth/password";
import { getHomePathForRole, setSessionCookie } from "@/lib/auth/session";
import { clearRevokedNoticeCookie } from "@/lib/auth/revoked-notice";
import {
  autoUnlockSingleExpiredUser,
  buildAccountLockedMessage,
  isEffectivePremium,
  isTempLockExpired,
} from "@/lib/account-lifecycle";
import { getUserPurgeDate } from "@/lib/user-trash";
import { formatVietnamDateTime } from "@/lib/vn-time";
import { getAppSettings } from "@/lib/app-settings";
import { LOGIN_EPOCH_COOKIE } from "@/lib/announcements";
import { sanitizePresencePath } from "@/lib/presence";
import {
  extractClientIp,
  extractXffChain,
  recordAccessLog,
  recordAccessLogAsync,
} from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { sanitizePostLoginRedirect } from "@/lib/url-safety";

// Hash giả hợp lệ để cân bằng thời gian bcrypt khi tên đăng nhập không tồn tại
const DUMMY_BCRYPT_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKxGhu2cJvF9JYf7aP3u76R7R7Q5O9E3jJ8Ke";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Vui lòng nhập MSV hoặc mã đăng nhập."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
  turnstileToken: z.string().optional().nullable(),
  next: z.string().optional().nullable(),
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

    const username = normalizeUsername(
      parsed.data.username.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    );
    const rawPassword = parsed.data.password.replace(
      /[\u200B-\u200D\uFEFF\u00AD]/g,
      ""
    );
    const trimmedPassword = rawPassword.replace(/\u00A0/g, " ").trim();
    const verifyLoginPassword = async (hash: string): Promise<boolean> => {
      if (await verifyPassword(rawPassword, hash)) return true;
      if (trimmedPassword && trimmedPassword !== rawPassword) {
        return verifyPassword(trimmedPassword, hash);
      }
      return false;
    };
    const ipAddress = extractClientIp(request);
    const xffChain = extractXffChain(request);

    // 1. Chặn botnet qua Turnstile trước khi chạm vào Redis/Database
    const turnstile = await verifyTurnstileToken({
      token: parsed.data.turnstileToken,
      remoteIp: ipAddress,
    });
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: turnstile.error || "Xác minh bảo mật thất bại." },
        { status: 400 }
      );
    }

    // 2. Giới hạn tần suất phân tán: luôn giữ cặp (rateIpKey + username) kể cả khi thiếu IP nguồn
    const rateIpKey = ipAddress && ipAddress !== "unknown" ? ipAddress : "unknown";
    const [ipBurst, pairBurst] = await Promise.all([
      consumeDistributedRateLimit({
        key: `login_ip:${rateIpKey}`,
        maxRequests: rateIpKey === "unknown" ? 60 : 180,
        windowMs: 60_000,
      }),
      consumeDistributedRateLimit({
        key: `login_pair:${rateIpKey}:${username}`,
        maxRequests: 10,
        windowMs: 60_000,
      }),
    ]);
    if (!pairBurst.allowed) {
      return burstRateLimitResponse(
        "Bạn thử đăng nhập tài khoản này quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
        pairBurst.retryAfterSeconds
      );
    }
    if (!ipBurst.allowed) {
      return burstRateLimitResponse(
        "Quá nhiều yêu cầu đăng nhập từ địa chỉ mạng này. Vui lòng thử lại sau ít giây.",
        ipBurst.retryAfterSeconds
      );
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
        deletedAt: true,
        lockedAt: true,
        lockedUntil: true,
        lockReason: true,
        rejectionReason: true,
        isDefaultPassword: true,
        mustChangePassword: true,
        isPremium: true,
        premiumExpiresAt: true,
        email: true,
        phone: true,
        mustCompleteProfile: true,
        reduceMotion: true,
        tokenVersion: true,
      },
    });

    if (!user || user.deletedAt) {
      // Nếu không có tài khoản hoạt động trùng mã, kiểm tra xem có bản ghi thùng rác khớp mật khẩu không để thông báo rõ (không lộ tài khoản khi sai mật khẩu)
      const trashedMatch = !user
        ? await prisma.user.findFirst({
            where: {
              deletedOriginalUsername: { equals: username, mode: "insensitive" },
              deletedAt: { not: null },
            },
            orderBy: { deletedAt: "desc" },
            select: {
              id: true,
              passwordHash: true,
              deletedAt: true,
              deletedReason: true,
              deletedOriginalUsername: true,
            },
          })
        : null;

      if (trashedMatch && trashedMatch.deletedAt) {
        const trashedPwOk = await verifyLoginPassword(
          trashedMatch.passwordHash
        );
        if (trashedPwOk) {
          const delText = formatVietnamDateTime(trashedMatch.deletedAt);
          const purgeText = formatVietnamDateTime(
            getUserPurgeDate(trashedMatch.deletedAt)
          );
          await recordAccessLog({
            userId: trashedMatch.id,
            username: trashedMatch.deletedOriginalUsername || username,
            action: "LOGIN_FAILED",
            detail: "Đăng nhập tài khoản đang nằm trong thùng rác 30 ngày",
            ipAddress,
            xffChain,
          });
          return NextResponse.json(
            {
              error: `Tài khoản của bạn đã bị Quản trị viên xóa vào ngày ${delText} và đang nằm trong thùng rác (tự xóa vĩnh viễn ngày ${purgeText}).${
                trashedMatch.deletedReason
                  ? `\nLý do: ${trashedMatch.deletedReason}.`
                  : ""
              }\nVui lòng liên hệ Quản trị viên nếu cần khôi phục.`,
              code: "ACCOUNT_DELETED",
              deletedAt: trashedMatch.deletedAt.toISOString(),
              purgeAt: getUserPurgeDate(trashedMatch.deletedAt).toISOString(),
              deletedReason: trashedMatch.deletedReason ?? null,
            },
            { status: 403 }
          );
        }
      } else {
        await verifyPassword(parsed.data.password, DUMMY_BCRYPT_HASH);
      }

      await recordAccessLog({
        username,
        action: "LOGIN_FAILED",
        detail: user?.deletedAt ? "Đăng nhập tài khoản trong thùng rác" : "Đăng nhập thất bại",
        ipAddress,
        xffChain,
      });
      return NextResponse.json(
        { error: "Sai mã đăng nhập hoặc mật khẩu. Vui lòng kiểm tra lại." },
        { status: 401 }
      );
    }

    const validPassword = await verifyLoginPassword(user.passwordHash);
    if (!validPassword) {
      await recordAccessLog({
        userId: user.id,
        username: user.username,
        action: "LOGIN_FAILED",
        detail: "Sai mật khẩu",
        ipAddress,
        xffChain,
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
        xffChain,
      });
      return NextResponse.json(
        {
          error:
            "Tài khoản của bạn đang ở trạng thái chờ duyệt. Khi Admin hoặc giảng viên duyệt xong bạn mới có thể đăng nhập, vào lớp và làm bài. Cần hỗ trợ vui lòng liên hệ CSKH/Zalo 0356458178.",
        },
        { status: 403 }
      );
    }

    if (user.status === "REJECTED") {
      recordAccessLogAsync({
        userId: user.id,
        username: user.username,
        action: "LOGIN_BLOCKED_REJECTED",
        detail: "Đăng nhập khi tài khoản bị từ chối duyệt",
        ipAddress,
        xffChain,
      });
      return NextResponse.json(
        {
          error: `Yêu cầu đăng ký của bạn chưa được duyệt${
            user.rejectionReason ? ` (${user.rejectionReason})` : ""
          }. Vui lòng liên hệ CSKH/Zalo 0356458178 để được hỗ trợ.`,
        },
        { status: 403 }
      );
    }

    const nowLogin = new Date();
    if (user.status === "LOCKED") {
      if (isTempLockExpired(user, nowLogin)) {
        await autoUnlockSingleExpiredUser({
          userId: user.id,
          now: nowLogin,
          ipAddress,
          xffChain,
        });
      } else {
        recordAccessLogAsync({
          userId: user.id,
          username: user.username,
          action: "LOGIN_FAILED",
          detail: `Tài khoản bị khóa${user.lockReason ? `: ${user.lockReason}` : ""}`,
          ipAddress,
          xffChain,
        });
        return NextResponse.json(
          {
            error: buildAccountLockedMessage({
              lockReason: user.lockReason,
              lockedUntil: user.lockedUntil,
            }),
            code: "ACCOUNT_LOCKED",
            lockedAt: user.lockedAt ? user.lockedAt.toISOString() : null,
            lockReason: user.lockReason || "Tài khoản đang bị tạm khóa.",
            lockedUntil: user.lockedUntil ? user.lockedUntil.toISOString() : null,
            isPermanentLock: !user.lockedUntil,
          },
          { status: 403 }
        );
      }
    }

    const appSettings = await getAppSettings().catch(() => null);
    const effectiveIsPremium = isEffectivePremium(
      user,
      Boolean(appSettings?.premiumEnabled),
      nowLogin
    );

    await setSessionCookie({
      userId: user.id,
      tokenVersion: user.tokenVersion,
      role: user.role,
    });

    const safeNext = sanitizePostLoginRedirect(parsed.data.next, user.role);
    const redirectTo = user.mustChangePassword
      ? "/account/password?force=1"
      : user.mustCompleteProfile && (!user.phone || !user.email)
      ? "/account/password?force=1&complete=1"
      : safeNext ?? getHomePathForRole(user.role);

    await prisma.user
      .update({
        where: { id: user.id },
        data: {
          lastActiveAt: new Date(),
          lastOfflineAt: null,
          lastActivePath: sanitizePresencePath(redirectTo),
        },
        select: { id: true },
      })
      .catch(() => null);

    recordAccessLogAsync({
      userId: user.id,
      username: user.username,
      action: "LOGIN_SUCCESS",
      detail: `Đăng nhập thành công (${user.role})`,
      ipAddress,
      xffChain,
    });

    const response = NextResponse.json(
      {
        user: {
          id: user.id,
          fullName: user.fullName,
          username: user.username,
          role: user.role,
          isDefaultPassword: user.isDefaultPassword,
          mustChangePassword: user.mustChangePassword,
          isPremium: effectiveIsPremium,
          reduceMotion: user.reduceMotion,
        },
        redirectTo,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    response.cookies.set("fbu_reduce_motion", "", {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
    clearRevokedNoticeCookie(response);
    // Đánh dấu phiên đăng nhập mới để thông báo "mỗi lần đăng nhập đến khi bấm Đã hiểu" hiện đúng một lần mỗi phiên
    response.cookies.set(LOGIN_EPOCH_COOKIE, String(Date.now()), {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    return response;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Đã xảy ra lỗi hệ thống khi đăng nhập. Vui lòng thử lại sau." },
      { status: 500 }
    );
  }
}
