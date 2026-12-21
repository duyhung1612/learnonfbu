import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import {
  CurrentUser,
  SessionUserLite,
  getCurrentUser,
  getSessionUserLite,
} from "./session";

export type ApiGuardResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; response: NextResponse };

export type ApiGuardLiteResult =
  | { ok: true; user: SessionUserLite }
  | { ok: false; response: NextResponse };

function validateGuardedUser<
  T extends {
    role: Role;
    mustChangePassword: boolean;
    mustCompleteProfile: boolean;
    phone: string | null;
    email: string | null;
  },
>(
  user: T | null,
  allowedRoles?: Role[],
  options?: { allowForcePasswordChange?: boolean }
): { ok: true; user: T } | { ok: false; response: NextResponse } {
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Bạn chưa đăng nhập hoặc tài khoản đã bị khóa. Vui lòng đăng nhập lại.",
        },
        { status: 401 }
      ),
    };
  }

  if (user.mustChangePassword && !options?.allowForcePasswordChange) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Tài khoản đang dùng mật khẩu tạm sau khi được cấp lại. Bạn bắt buộc phải đổi mật khẩu mới trước khi sử dụng hệ thống.",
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
  const user = await getCurrentUser();
  return validateGuardedUser(user, allowedRoles, options);
}

/**
 * Phiên bản xác thực API siêu nhẹ (chỉ đọc các cột định danh tối thiểu, không kéo avatarUrl/JSON/appSettings)
 * cho các endpoint tần suất cao như lưu đáp án, nộp bài, chuyển tab, thông báo, heartbeat.
 */
export async function guardApiLite(
  allowedRoles?: Role[],
  options?: { allowForcePasswordChange?: boolean }
): Promise<ApiGuardLiteResult> {
  const user = await getSessionUserLite();
  return validateGuardedUser(user, allowedRoles, options);
}
