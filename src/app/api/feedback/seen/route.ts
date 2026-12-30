import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApiLite } from "@/lib/auth/api-guard";
import {
  buildUnreadFeedbackReplyWhere,
  FEEDBACK_REPLY_NOTIFICATION_TYPES,
} from "@/lib/feedback-notifications";

const bulkSeenSchema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1).max(100),
});

/**
 * Đánh dấu đã đọc nhiều phản hồi góp ý trong 1 lần gọi duy nhất thay vì gọi vòng lặp N lần.
 */
export async function POST(request: Request) {
  const guard = await guardApiLite(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = bulkSeenSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Danh sách góp ý cần đánh dấu không hợp lệ." },
      { status: 400 }
    );
  }

  const uniqueIds = Array.from(new Set(parsed.data.ids));
  const now = new Date();

  await Promise.all([
    prisma.feedbackReport.updateMany({
      where: {
        id: { in: uniqueIds },
        userId: guard.user.id,
        studentSeenReplyAt: null,
      },
      data: { studentSeenReplyAt: now },
    }),
    prisma.userNotification.updateMany({
      where: {
        userId: guard.user.id,
        type: { in: [...FEEDBACK_REPLY_NOTIFICATION_TYPES] },
        refId: { in: uniqueIds },
        dismissedAt: null,
      },
      data: { dismissedAt: now },
    }),
  ]);

  const unreadFeedbackReplyCount = await prisma.feedbackReport.count({
    where: buildUnreadFeedbackReplyWhere(guard.user.id),
  });

  return NextResponse.json(
    { ok: true, markedIds: uniqueIds, unreadFeedbackReplyCount },
    { headers: { "Cache-Control": "no-store" } }
  );
}
