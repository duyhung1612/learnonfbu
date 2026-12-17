import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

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
  await prisma.$transaction([
    ...(report.studentSeenReplyAt === null
      ? [
          prisma.feedbackReport.updateMany({
            where: {
              id: report.id,
              userId: guard.user.id,
              studentSeenReplyAt: null,
            },
            data: { studentSeenReplyAt: now },
          }),
        ]
      : []),
    prisma.userNotification.updateMany({
      where: {
        userId: guard.user.id,
        type: "ADMIN_FEEDBACK_REPLY",
        refId: report.id,
        dismissedAt: null,
      },
      data: { dismissedAt: now },
    }),
  ]);

  const unreadFeedbackReplyCount =
    guard.user.role === "STUDENT"
      ? await prisma.feedbackReport.count({
          where: {
            userId: guard.user.id,
            studentSeenReplyAt: null,
            teacherReply: { not: null },
            NOT: { teacherReply: "" },
            replier: { role: "ADMIN" },
          },
        })
      : 0;

  return NextResponse.json(
    { ok: true, unreadFeedbackReplyCount },
    { headers: { "Cache-Control": "no-store" } }
  );
}
