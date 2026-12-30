import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

export async function POST() {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"], {
    allowForcePasswordChange: true,
  });
  if (!guard.ok) return guard.response;

  const now = new Date();
  const res = await prisma.userNotification.updateMany({
    where: {
      userId: guard.user.id,
      dismissedAt: null,
    },
    data: { dismissedAt: now },
  });

  return NextResponse.json(
    { ok: true, markedCount: res.count, readAt: now.toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
