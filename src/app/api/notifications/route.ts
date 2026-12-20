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
      ? prisma
          .$queryRaw<Array<{ total: number }>>`
            SELECT (
              (SELECT COUNT(*)::int FROM "ClassMaterialOrder" WHERE "status" = 'PENDING') +
              (SELECT COUNT(*)::int FROM "SupportMessage" WHERE "status" = 'NEW') +
              (SELECT COUNT(*)::int FROM "FeedbackReport" WHERE "status" = 'NEW')
            )::int AS "total"
          `
          .then((r) => Number(r[0]?.total) || 0)
          .catch(() => 0)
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
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
