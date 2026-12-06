import { NextResponse } from "next/server";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth/session";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (user) {
    await recordAccessLog({
      userId: user.id,
      username: user.username,
      action: "LOGOUT",
      detail: "Đăng xuất khỏi hệ thống",
      ipAddress: extractClientIp(request),
    });
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
