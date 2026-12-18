import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  buildUnreadFeedbackReplyWhere,
  dedupeActiveNotifications,
} from "@/lib/feedback-notifications";

export async function GET() {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"], {
    allowForcePasswordChange: true,
  });
  if (!guard.ok) return guard.response;

  const [rows, unreadFeedbackReplyCount, adminInboxCount] = await Promise.all([
    prisma.userNotification.findMany({
      where: {
        userId: guard.user.id,
        dismissedAt: null,
      },
      orderBy: { createdAt: "desc" },
      take: 20,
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
    prisma.feedbackReport.count({
      where: buildUnreadFeedbackReplyWhere(guard.user.id),
    }),
    guard.user.role === "ADMIN"
      ? Promise.all([
          prisma.classMaterialOrder
            .count({ where: { status: "PENDING" } })
            .catch(() => 0),
          prisma.supportMessage
            .count({ where: { status: "NEW" } })
            .catch(() => 0),
          prisma.feedbackReport
            .count({ where: { status: "NEW" } })
            .catch(() => 0),
        ]).then(([orders, support, feedback]) => orders + support + feedback)
      : Promise.resolve<number | undefined>(undefined),
  ]);

  const notifications = dedupeActiveNotifications(rows).map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));

  return NextResponse.json(
    {
      notifications,
      unreadFeedbackReplyCount,
      ...(typeof adminInboxCount === "number" ? { adminInboxCount } : {}),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
