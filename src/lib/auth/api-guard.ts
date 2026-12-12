import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { CurrentUser, getCurrentUser } from "./session";

export type ApiGuardResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; response: NextResponse };

export async function guardApi(
  allowedRoles?: Role[],
  options?: { allowForcePasswordChange?: boolean }
): Promise<ApiGuardResult> {
  const user = await getCurrentUser();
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
