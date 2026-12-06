import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";

const submitSchema = z
  .object({
    autoSubmitted: z.boolean().optional(),
    questionTimings: z.record(z.string(), z.number().int().min(0).max(86400)).optional(),
  })
  .optional();

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const rawBody = await request.json().catch(() => ({}));
  const parsedBody = submitSchema.safeParse(rawBody);
  const isAuto = Boolean(parsedBody.success && parsedBody.data?.autoSubmitted);
  const questionTimings = parsedBody.success
    ? parsedBody.data?.questionTimings
    : undefined;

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

  if (wasInProgress && questionTimings && Object.keys(questionTimings).length > 0) {
    const existingAnswers = await prisma.attemptAnswer.findMany({
      where: { attemptId: attempt.id },
      select: { id: true, questionId: true, timeSpentSeconds: true },
    });
    const updates = existingAnswers
      .map((ans) => {
        const reported = questionTimings[ans.questionId];
        if (typeof reported !== "number" || reported <= ans.timeSpentSeconds) {
          return null;
        }
        return prisma.attemptAnswer.update({
          where: { id: ans.id },
          data: { timeSpentSeconds: reported },
        });
      })
      .filter((op): op is NonNullable<typeof op> => Boolean(op));

    if (updates.length > 0) {
      await prisma.$transaction(updates);
    }
  }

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
