import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { buildAccountLockedMessage } from "@/lib/account-lifecycle";
import { formatVietnamDateTime } from "@/lib/vn-time";
import { attachRevokedNoticeCookie } from "./revoked-notice";
import {
  CurrentUser,
  SESSION_COOKIE_NAME,
  SessionCheckResult,
  SessionUserLite,
  getCurrentUserWithStatus,
  getSessionUserLiteWithStatus,
} from "./session";

export type ApiGuardResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; response: NextResponse };

export type ApiGuardLiteResult =
  | { ok: true; user: SessionUserLite }
  | { ok: false; response: NextResponse };

export function buildUnauthorizedResponse<T>(
  check: SessionCheckResult<T>
): NextResponse {
  const {
    revokedReason,
    lockedAt,
    lockReason,
    lockedUntil,
    isPermanentLock,
    deletedAt,
    purgeAt,
    deletedReason,
  } = check;
  let error =
    "Bạn chưa đăng nhập hoặc tài khoản đã bị khóa. Vui lòng đăng nhập lại.";
  let code: string | undefined;

  if (revokedReason === "account_locked") {
    error = buildAccountLockedMessage({ lockReason, lockedUntil });
    code = "ACCOUNT_LOCKED";
  } else if (revokedReason === "account_deleted") {
    const delParts = [
      "Tài khoản của bạn đã bị Quản trị viên xóa (chuyển vào thùng rác 30 ngày) và phiên đăng nhập đã bị đăng xuất ngay lập tức.",
      deletedAt ? `Thời điểm xóa: ${formatVietnamDateTime(deletedAt)} (giờ Việt Nam).` : null,
      purgeAt ? `Tự xóa vĩnh viễn vào: ${formatVietnamDateTime(purgeAt)} (giờ Việt Nam).` : null,
      deletedReason ? `Lý do: ${deletedReason}.` : null,
    ].filter(Boolean);
    error = delParts.join("\n");
    code = "ACCOUNT_DELETED";
  } else if (revokedReason === "session_revoked") {
    error =
      "Phiên đăng nhập của bạn đã hết hiệu lực hoặc bị quản trị viên thu hồi. Vui lòng đăng nhập lại.";
    code = "SESSION_REVOKED";
  }

  const response = NextResponse.json(
    {
      error,
      ...(code ? { code, forceLogout: true } : {}),
      ...(revokedReason === "account_locked"
        ? {
            accountLocked: true,
            lockedAt: lockedAt ?? null,
            lockReason: lockReason || "Tài khoản đang bị khóa bởi Quản trị viên.",
            lockedUntil: lockedUntil ?? null,
            isPermanentLock:
              isPermanentLock !== undefined ? Boolean(isPermanentLock) : !lockedUntil,
          }
        : {}),
      ...(revokedReason === "account_deleted"
        ? {
            accountDeleted: true,
            deletedAt: deletedAt ?? null,
            purgeAt: purgeAt ?? null,
            deletedReason: deletedReason ?? null,
          }
        : {}),
    },
    {
      status: 401,
      headers: {
        "Cache-Control": "no-store",
        ...(revokedReason ? { "X-Auth-Revoked": revokedReason } : {}),
      },
    }
  );

  // Xóa ngay cookie phiên trên trình duyệt khi tài khoản vừa bị khóa/xóa/thu hồi phiên
  // và gắn thông báo ngắn hạn để màn hình /login hiện rõ hạn khóa/lý do mà không gọi thêm API.
  if (revokedReason) {
    response.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
    if (revokedReason === "account_locked") {
      attachRevokedNoticeCookie(response, {
        reason: "account_locked",
        lockedAt: lockedAt ?? null,
        lockedUntil: lockedUntil ?? null,
        isPermanentLock:
          isPermanentLock !== undefined ? Boolean(isPermanentLock) : !lockedUntil,
        lockReason: lockReason ?? null,
      });
    } else if (revokedReason === "account_deleted") {
      attachRevokedNoticeCookie(response, {
        reason: "account_deleted",
        deletedAt: deletedAt ?? null,
        purgeAt: purgeAt ?? null,
        deletedReason: deletedReason ?? null,
      });
    } else {
      attachRevokedNoticeCookie(response, { reason: "session_revoked" });
    }
  }

  return response;
}

function validateGuardedUser<
  T extends {
    role: Role;
    mustChangePassword: boolean;
    mustCompleteProfile: boolean;
    phone: string | null;
    email: string | null;
  },
>(
  check: SessionCheckResult<T>,
  allowedRoles?: Role[],
  options?: { allowForcePasswordChange?: boolean }
): { ok: true; user: T } | { ok: false; response: NextResponse } {
  const user = check.user;
  if (!user) {
    return {
      ok: false,
      response: buildUnauthorizedResponse(check),
    };
  }

  if (user.mustChangePassword && !options?.allowForcePasswordChange) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Tài khoản đang dùng mật khẩu tạm do hệ thống cấp. Bạn bắt buộc phải đổi mật khẩu mới trước khi sử dụng hệ thống.",
          code: "FORCE_PASSWORD_CHANGE",
        },
        { status: 403 }
      ),
    };
  }

  if (
    user.mustCompleteProfile &&
    (!user.phone || !user.email) &&
    !options?.allowForcePasswordChange
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Tài khoản cấp từ đơn mua học phần còn thiếu số điện thoại/Gmail. Bạn cần bổ sung thông tin liên hệ trước khi sử dụng hệ thống.",
          code: "FORCE_COMPLETE_PROFILE",
        },
        { status: 403 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Bạn không có quyền thực hiện thao tác này." },
        { status: 403 }
      ),
    };
  }

  return { ok: true, user };
}

export async function guardApi(
  allowedRoles?: Role[],
  options?: { allowForcePasswordChange?: boolean }
): Promise<ApiGuardResult> {
  const check = await getCurrentUserWithStatus();
  return validateGuardedUser(check, allowedRoles, options);
}

/**
 * Phiên bản xác thực API siêu nhẹ (chỉ đọc các cột định danh tối thiểu, không kéo avatarUrl/JSON/appSettings)
 * cho các endpoint tần suất cao như lưu đáp án, nộp bài, chuyển tab, thông báo, heartbeat.
 */
export async function guardApiLite(
  allowedRoles?: Role[],
  options?: { allowForcePasswordChange?: boolean }
): Promise<ApiGuardLiteResult> {
  const check = await getSessionUserLiteWithStatus();
  return validateGuardedUser(check, allowedRoles, options);
}
