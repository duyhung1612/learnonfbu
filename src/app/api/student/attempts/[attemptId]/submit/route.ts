import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const isAuto = Boolean(body?.autoSubmitted);

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      examId: true,
      expiresAt: true,
      status: true,
      exam: { select: { title: true } },
    },
  });

  if (!attempt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  if (attempt.studentId !== guard.user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền nộp bài của người khác." },
      { status: 403 }
    );
  }

  const now = new Date();
  const targetStatus =
    isAuto || now >= attempt.expiresAt ? "AUTO_SUBMITTED" : "SUBMITTED";

  const wasInProgress = attempt.status === "IN_PROGRESS";
  const finalized = await finalizeAttempt(attempt.id, targetStatus);

  if (wasInProgress && finalized) {
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action:
        targetStatus === "AUTO_SUBMITTED" ? "AUTO_SUBMIT_EXAM" : "SUBMIT_EXAM",
      examId: attempt.examId,
      detail: `Nộp bài "${attempt.exam.title}" - Điểm: ${finalized.score}/10 (${finalized.correctCount}/${finalized.totalQuestions})`,
      ipAddress: extractClientIp(request),
    });
  }

  return NextResponse.json({
    attemptId: finalized?.id ?? attempt.id,
    score: finalized?.score,
    correctCount: finalized?.correctCount,
    totalQuestions: finalized?.totalQuestions,
    durationSeconds: finalized?.durationSeconds,
  });
}
