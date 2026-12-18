import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import { canRevealFullResult, isAttemptHardExpired } from "@/lib/grading";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const existing = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
    },
  });

  if (!existing || existing.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  if (existing.studentId !== guard.user.id) {
    return NextResponse.json(
      {
        error:
          "Bạn không có quyền xem kết quả bài làm của học sinh khác.",
      },
      { status: 403 }
    );
  }

  if (existing.status === "IN_PROGRESS") {
    if (isAttemptHardExpired(existing)) {
      await finalizeAttempt(existing.id, "AUTO_SUBMITTED");
    } else {
      return NextResponse.json(
        { error: "Bài làm chưa được nộp." },
        { status: 400 }
      );
    }
  }

  const full = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      exam: {
        include: {
          questions: {
            orderBy: { orderIndex: "asc" },
            include: { choices: { orderBy: { orderIndex: "asc" } } },
          },
        },
      },
      answers: true,
    },
  });

  if (!full || full.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  const isEssayPending = Boolean(
    full.essayGradingStatus && full.essayGradingStatus !== "TEACHER_FINALIZED"
  );

  const canReveal = canRevealFullResult({
    revealMode: full.exam.revealMode,
    attemptStatus: full.status,
    examCloseAt: full.exam.closeAt,
    essayGradingStatus: full.essayGradingStatus,
  });

  const qById = new Map(full.exam.questions.map((q) => [q.id, q]));
  const storedOrder = Array.isArray(full.questionOrder)
    ? (full.questionOrder as string[])
    : full.exam.questions.map((q) => q.id);

  const orderedQuestions = storedOrder
    .map((qId) => qById.get(qId))
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const choiceOrderMap =
    full.choiceOrders && typeof full.choiceOrders === "object"
      ? (full.choiceOrders as Record<string, string[]>)
      : {};

  const answerMap = new Map(full.answers.map((a) => [a.questionId, a]));
  const displayLabels = ["A", "B", "C", "D"];

  return NextResponse.json({
    result: {
      id: full.id,
      attemptNumber: full.attemptNumber,
      startedAt: full.startedAt,
      submittedAt: full.submittedAt,
      durationSeconds: full.durationSeconds,
      score: isEssayPending ? null : full.score,
      sectionScores: isEssayPending ? null : full.sectionScores,
      essayGradingStatus: full.essayGradingStatus,
      waitingEssayFinalization: isEssayPending,
      correctCount: isEssayPending ? null : full.correctCount,
      totalQuestions: full.totalQuestions,
      percentage:
        !isEssayPending &&
        full.totalQuestions > 0 &&
        full.correctCount !== null
          ? Math.round((full.correctCount / full.totalQuestions) * 100)
          : 0,
      status: full.status,
      canRevealAnswers: canReveal,
      exam: {
        id: full.exam.id,
        title: full.exam.title,
        subject: full.exam.subject,
        revealMode: full.exam.revealMode,
        closeAt: full.exam.closeAt,
      },
      questions: orderedQuestions.map((q, idx) => {
        const cOrder = choiceOrderMap[q.id];
        const cById = new Map(q.choices.map((c) => [c.id, c]));
        const orderedChoices = Array.isArray(cOrder)
          ? cOrder
              .map((cId) => cById.get(cId))
              .filter((c): c is NonNullable<typeof c> => Boolean(c))
          : q.choices;

        const ans = answerMap.get(q.id);
        const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);

        return {
          id: q.id,
          displayNumber: idx + 1,
          questionType: q.questionType,
          readingPassage: q.readingPassage || null,
          content: q.content,
          imageFileName: q.imageFileName || null,
          imageUrl: q.imageFileKey
            ? `/api/question-image?attemptId=${encodeURIComponent(
                full.id
              )}&questionId=${encodeURIComponent(q.id)}`
            : null,
          selectedChoiceId: ans?.selectedChoiceId ?? null,
          textAnswer: ans?.textAnswer ?? null,
          matchingAnswers: ans?.matchingAnswers ?? null,
          essaySubtype: q.essaySubtype,
          essaySampleAnswer: canReveal ? q.essaySampleAnswer : null,
          matchingPairs: canReveal ? q.matchingPairs : null,
          isCorrect: canReveal ? Boolean(ans?.isCorrect) : null,
          correctChoiceId: canReveal
            ? orderedChoices.find((c) => c.isCorrect)?.id ?? null
            : null,
          correctDisplayLabel: canReveal
            ? correctIdx >= 0
              ? displayLabels[correctIdx]
              : q.correctOptionLabel
            : null,
          explanation: canReveal ? q.explanation || "" : null,
          choices: orderedChoices.map((c, cIdx) => ({
            id: c.id,
            displayLabel: displayLabels[cIdx] || c.label,
            content: c.content,
            isCorrect: canReveal ? c.isCorrect : null,
          })),
        };
      }),
    },
  });
}
