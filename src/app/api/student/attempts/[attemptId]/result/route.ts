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
          "Bạn không có quyền xem kết quả bài làm của sinh viên khác.",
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

  const summary = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      attemptNumber: true,
      startedAt: true,
      submittedAt: true,
      durationSeconds: true,
      score: true,
      sectionScores: true,
      essayGradingStatus: true,
      correctCount: true,
      totalQuestions: true,
      status: true,
      deletedAt: true,
      exam: {
        select: {
          id: true,
          title: true,
          subject: true,
          revealMode: true,
          closeAt: true,
        },
      },
    },
  });

  if (!summary || summary.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  const isEssayPending = Boolean(
    summary.essayGradingStatus &&
      summary.essayGradingStatus !== "TEACHER_FINALIZED"
  );

  const canReveal = canRevealFullResult({
    revealMode: summary.exam.revealMode,
    attemptStatus: summary.status,
    examCloseAt: summary.exam.closeAt,
    essayGradingStatus: summary.essayGradingStatus,
  });

  // Bảo mật: khi đề chưa mở đáp án (EXAM_AFTER_CLOSE trước closeAt) hoặc đang chờ chốt tự luận,
  // KHÔNG truy vấn và KHÔNG trả mảng câu hỏi/đáp án để tránh lộ đề qua REST API.
  const canReturnQuestions = !isEssayPending && canReveal;

  let formattedQuestions: Array<Record<string, unknown>> = [];
  if (canReturnQuestions) {
    const [orderMeta, examQuestions, attemptAnswers] = await Promise.all([
      prisma.attempt.findUnique({
        where: { id: summary.id },
        select: { questionOrder: true, choiceOrders: true },
      }),
      prisma.question.findMany({
        where: { examId: summary.exam.id },
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          questionType: true,
          readingPassage: true,
          content: true,
          imageFileKey: true,
          essaySubtype: true,
          essaySampleAnswer: true,
          matchingPairs: true,
          correctOptionLabel: true,
          explanation: true,
          choices: {
            orderBy: { orderIndex: "asc" },
            select: { id: true, label: true, content: true, isCorrect: true },
          },
        },
      }),
      prisma.attemptAnswer.findMany({
        where: { attemptId: summary.id },
        select: {
          questionId: true,
          selectedChoiceId: true,
          textAnswer: true,
          matchingAnswers: true,
          isCorrect: true,
        },
      }),
    ]);

    const qById = new Map(examQuestions.map((q) => [q.id, q]));
    const storedOrder = Array.isArray(orderMeta?.questionOrder)
      ? (orderMeta.questionOrder as string[])
      : examQuestions.map((q) => q.id);

    const orderedQuestions = storedOrder
      .map((qId) => qById.get(qId))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    const choiceOrderMap =
      orderMeta?.choiceOrders && typeof orderMeta.choiceOrders === "object"
        ? (orderMeta.choiceOrders as Record<string, string[]>)
        : {};

    const answerMap = new Map(attemptAnswers.map((a) => [a.questionId, a]));
    const displayLabels = ["A", "B", "C", "D"];

    formattedQuestions = orderedQuestions.map((q, idx) => {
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
        imageUrl: q.imageFileKey
          ? `/api/question-image?attemptId=${encodeURIComponent(
              summary.id
            )}&questionId=${encodeURIComponent(q.id)}`
          : null,
        selectedChoiceId: ans?.selectedChoiceId ?? null,
        textAnswer: ans?.textAnswer ?? null,
        matchingAnswers: ans?.matchingAnswers ?? null,
        essaySubtype: q.essaySubtype,
        essaySampleAnswer: q.essaySampleAnswer,
        matchingPairs: q.matchingPairs,
        isCorrect: Boolean(ans?.isCorrect),
        correctChoiceId: orderedChoices.find((c) => c.isCorrect)?.id ?? null,
        correctDisplayLabel:
          correctIdx >= 0 ? displayLabels[correctIdx] : q.correctOptionLabel,
        explanation: q.explanation || "",
        choices: orderedChoices.map((c, cIdx) => ({
          id: c.id,
          displayLabel: displayLabels[cIdx] || c.label,
          content: c.content,
          isCorrect: c.isCorrect,
        })),
      };
    });
  }

  return NextResponse.json({
    result: {
      id: summary.id,
      attemptNumber: summary.attemptNumber,
      startedAt: summary.startedAt,
      submittedAt: summary.submittedAt,
      durationSeconds: summary.durationSeconds,
      score: isEssayPending ? null : summary.score,
      sectionScores: isEssayPending ? null : summary.sectionScores,
      essayGradingStatus: summary.essayGradingStatus,
      waitingEssayFinalization: isEssayPending,
      correctCount: isEssayPending ? null : summary.correctCount,
      totalQuestions: summary.totalQuestions,
      percentage:
        !isEssayPending &&
        summary.totalQuestions > 0 &&
        summary.correctCount !== null
          ? Math.round((summary.correctCount / summary.totalQuestions) * 100)
          : 0,
      status: summary.status,
      canRevealAnswers: canReturnQuestions,
      exam: {
        id: summary.exam.id,
        title: summary.exam.title,
        subject: summary.exam.subject,
        revealMode: summary.exam.revealMode,
        closeAt: summary.exam.closeAt,
      },
      questions: formattedQuestions,
    },
  });
}
