import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  buildUnreadFeedbackReplyWhere,
  FEEDBACK_REPLY_NOTIFICATION_TYPES,
} from "@/lib/feedback-notifications";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const report = await prisma.feedbackReport.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      studentSeenReplyAt: true,
    },
  });

  if (!report || report.userId !== guard.user.id) {
    return NextResponse.json(
      { error: "Không tìm thấy góp ý thuộc tài khoản của bạn." },
      { status: 404 }
    );
  }

  const now = new Date();
  // Đánh dấu đã đọc phản hồi và đồng bộ luôn bản ghi thông báo phản hồi tương ứng.
  await Promise.all([
    report.studentSeenReplyAt === null
      ? prisma.feedbackReport.updateMany({
          where: {
            id: report.id,
            userId: guard.user.id,
            studentSeenReplyAt: null,
          },
          data: { studentSeenReplyAt: now },
        })
      : Promise.resolve(),
    prisma.userNotification.updateMany({
      where: {
        userId: guard.user.id,
        type: { in: [...FEEDBACK_REPLY_NOTIFICATION_TYPES] },
        refId: report.id,
        dismissedAt: null,
      },
      data: { dismissedAt: now },
    }),
  ]);

  const unreadFeedbackReplyCount = await prisma.feedbackReport.count({
    where: buildUnreadFeedbackReplyWhere(guard.user.id),
  });

  return NextResponse.json(
    { ok: true, unreadFeedbackReplyCount },
    { headers: { "Cache-Control": "no-store" } }
  );
}
