import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth/session";
import { LOGIN_EPOCH_COOKIE } from "@/lib/announcements";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (user) {
    await prisma.user
      .update({
        where: { id: user.id },
        data: {
          tokenVersion: { increment: 1 },
          lastOfflineAt: new Date(),
        },
      })
      .catch(() => null);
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
  response.cookies.set(LOGIN_EPOCH_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}
