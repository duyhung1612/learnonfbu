import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { CurrentUser, getCurrentUser } from "./session";

export type ApiGuardResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; response: NextResponse };

export async function guardApi(allowedRoles?: Role[]): Promise<ApiGuardResult> {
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
