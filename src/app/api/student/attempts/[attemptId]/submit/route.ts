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
      exam: { select: { title: true, closeAt: true } },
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
  const graceDeadlineMs = attempt.expiresAt.getTime() + 15000;
  const closedBeyondGrace =
    attempt.exam.closeAt &&
    now.getTime() > attempt.exam.closeAt.getTime() + 15000;
  const targetStatus =
    isAuto || now.getTime() > graceDeadlineMs || closedBeyondGrace
      ? "AUTO_SUBMITTED"
      : "SUBMITTED";

  const wasInProgress = attempt.status === "IN_PROGRESS";

  if (wasInProgress && targetStatus !== "AUTO_SUBMITTED") {
    const matchingQuestions = await prisma.question.findMany({
      where: { examId: attempt.examId, questionType: "MATCHING" },
      select: { id: true, orderIndex: true, matchingPairs: true },
    });
    if (matchingQuestions.length > 0) {
      const savedMatchingAnswers = await prisma.attemptAnswer.findMany({
        where: {
          attemptId: attempt.id,
          questionId: { in: matchingQuestions.map((m) => m.id) },
        },
        select: { questionId: true, matchingAnswers: true },
      });
      const ansByQ = new Map(
        savedMatchingAnswers.map((a) => [a.questionId, a.matchingAnswers])
      );
      for (const mq of matchingQuestions) {
        const pairs = Array.isArray(mq.matchingPairs)
          ? (mq.matchingPairs as unknown as Array<{ id: string; left: string }>)
          : [];
        const rawMap = ansByQ.get(mq.id);
        const mMap =
          rawMap && typeof rawMap === "object"
            ? (rawMap as Record<string, string>)
            : {};
        const missingNums: number[] = [];
        const usedNorms = new Set<string>();
        pairs.forEach((p, idx) => {
          const val = (mMap[p.id] || "").trim();
          if (!val) {
            missingNums.push(idx + 1);
          } else {
            usedNorms.add(val.toLowerCase());
          }
        });
        if (missingNums.length > 0) {
          return NextResponse.json(
            {
              error: `Phần Matching vẫn còn ${missingNums.length} từ chưa chọn (từ số ${missingNums.join(", ")}). Vui lòng chọn đủ tất cả các từ trước khi nộp bài.`,
            },
            { status: 400 }
          );
        }
        if (usedNorms.size !== pairs.length) {
          return NextResponse.json(
            {
              error:
                "Phần Matching có chữ cái định nghĩa bị chọn trùng. Mỗi chữ chỉ được dùng một lần.",
            },
            { status: 400 }
          );
        }
      }
    }
  }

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

  const pendingEssayReview = Boolean(
    finalized?.essayGradingStatus &&
      finalized.essayGradingStatus !== "TEACHER_FINALIZED"
  );

  return NextResponse.json({
    attemptId: finalized?.id ?? attempt.id,
    score: pendingEssayReview ? null : finalized?.score,
    correctCount: pendingEssayReview ? null : finalized?.correctCount,
    totalQuestions: finalized?.totalQuestions,
    durationSeconds: finalized?.durationSeconds,
    pendingEssayReview,
  });
}
