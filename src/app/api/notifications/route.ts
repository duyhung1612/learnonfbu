import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

export async function GET() {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"], {
    allowForcePasswordChange: true,
  });
  if (!guard.ok) return guard.response;

  const [rows, unreadFeedbackReplyCount] = await Promise.all([
    prisma.userNotification.findMany({
      where: {
        userId: guard.user.id,
        dismissedAt: null,
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        amountCoins: true,
        note: true,
        actionUrl: true,
        refId: true,
        createdAt: true,
      },
    }),
    guard.user.role === "STUDENT"
      ? prisma.feedbackReport.count({
          where: {
            userId: guard.user.id,
            studentSeenReplyAt: null,
            teacherReply: { not: null },
            NOT: { teacherReply: "" },
            replier: { role: "ADMIN" },
          },
        })
      : Promise.resolve(0),
  ]);

  return NextResponse.json(
    {
      notifications: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
      unreadFeedbackReplyCount,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
