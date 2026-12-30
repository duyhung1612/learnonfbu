import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { FEEDBACK_REPLY_NOTIFICATION_TYPES } from "@/lib/feedback-notifications";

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
      type: { notIn: [...FEEDBACK_REPLY_NOTIFICATION_TYPES] },
    },
    data: { dismissedAt: now },
  });

  return NextResponse.json(
    { ok: true, markedCount: res.count, readAt: now.toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
