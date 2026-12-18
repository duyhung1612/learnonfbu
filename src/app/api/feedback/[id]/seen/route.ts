import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { buildUnreadFeedbackReplyWhere } from "@/lib/feedback-notifications";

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

  // Chỉ đánh dấu đã đọc để tắt dấu chấm đỏ; không tự đóng thông báo nổi (chỉ đóng khi người dùng bấm X).
  if (report.studentSeenReplyAt === null) {
    await prisma.feedbackReport.updateMany({
      where: {
        id: report.id,
        userId: guard.user.id,
        studentSeenReplyAt: null,
      },
      data: { studentSeenReplyAt: new Date() },
    });
  }

  const unreadFeedbackReplyCount = await prisma.feedbackReport.count({
    where: buildUnreadFeedbackReplyWhere(guard.user.id),
  });

  return NextResponse.json(
    { ok: true, unreadFeedbackReplyCount },
    { headers: { "Cache-Control": "no-store" } }
  );
}
