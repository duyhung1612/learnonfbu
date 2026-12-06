import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const attempt = await prisma.attempt.findUnique({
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

  if (!attempt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  if (attempt.studentId !== guard.user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập lượt làm bài của người khác." },
      { status: 403 }
    );
  }

  const now = new Date();
  if (attempt.status === "IN_PROGRESS" && now >= attempt.expiresAt) {
    const finalized = await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    return NextResponse.json({
      finished: true,
      attemptId: finalized?.id ?? attempt.id,
    });
  }

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({
      finished: true,
      attemptId: attempt.id,
    });
  }

  const qById = new Map(attempt.exam.questions.map((q) => [q.id, q]));
  const storedOrder = Array.isArray(attempt.questionOrder)
    ? (attempt.questionOrder as string[])
    : attempt.exam.questions.map((q) => q.id);

  const orderedQuestions = storedOrder
    .map((qId) => qById.get(qId))
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const choiceOrderMap =
    attempt.choiceOrders && typeof attempt.choiceOrders === "object"
      ? (attempt.choiceOrders as Record<string, string[]>)
      : {};

  const answerByQ = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const isPractice = attempt.exam.revealMode === "PRACTICE_IMMEDIATE";
  const displayLabels = ["A", "B", "C", "D"];

  const safeQuestions = orderedQuestions.map((q, idx) => {
    const cOrder = choiceOrderMap[q.id];
    const cById = new Map(q.choices.map((c) => [c.id, c]));
    const orderedChoices = Array.isArray(cOrder)
      ? cOrder
          .map((cId) => cById.get(cId))
          .filter((c): c is NonNullable<typeof c> => Boolean(c))
      : q.choices;

    const savedAns = answerByQ.get(q.id);
    const showPracticeFeedback =
      isPractice && Boolean(savedAns?.selectedChoiceId);

    const correctChoiceIndex = orderedChoices.findIndex((c) => c.isCorrect);

    return {
      id: q.id,
      displayNumber: idx + 1,
      content: q.content,
      selectedChoiceId: savedAns?.selectedChoiceId ?? null,
      choices: orderedChoices.map((c, cIdx) => ({
        id: c.id,
        displayLabel: displayLabels[cIdx] || c.label,
        content: c.content,
      })),
      // Chỉ gửi đáp án đúng/giải thích nếu là chế độ Ôn tập VÀ học sinh ĐÃ chọn câu này
      feedback: showPracticeFeedback
        ? {
            isCorrect: Boolean(savedAns?.isCorrect),
            correctChoiceId:
              orderedChoices.find((c) => c.isCorrect)?.id ?? null,
            correctDisplayLabel:
              correctChoiceIndex >= 0
                ? displayLabels[correctChoiceIndex]
                : q.correctOptionLabel,
            explanation: q.explanation || "",
          }
        : null,
    };
  });

  return NextResponse.json({
    finished: false,
    attempt: {
      id: attempt.id,
      attemptNumber: attempt.attemptNumber,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      serverNow: now,
      exam: {
        id: attempt.exam.id,
        title: attempt.exam.title,
        subject: attempt.exam.subject,
        durationMinutes: attempt.exam.durationMinutes,
        displayMode: attempt.exam.displayMode,
        revealMode: attempt.exam.revealMode,
      },
      questions: safeQuestions,
    },
  });
}
