import { NextResponse } from "next/server";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth/session";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (user) {
    recordAccessLogAsync({
      userId: user.id,
      username: user.username,
      action: "LOGOUT",
      detail: "Đăng xuất khỏi hệ thống",
      ...extractClientIpInfo(request),
    });
  }
  await clearSessionCookie();
  const response = NextResponse.json({ ok: true });
  response.cookies.set("fbu_reduce_motion", "", {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}
