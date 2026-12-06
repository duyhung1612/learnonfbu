import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import { RunnerAttemptData, StudentExamRunner } from "@/components/StudentExamRunner";

export const dynamic = "force-dynamic";

export default async function StudentAttemptPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireRole(["STUDENT"]);
  const { attemptId } = await params;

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

  if (!attempt) notFound();
  if (attempt.studentId !== user.id) redirect("/forbidden");

  const now = new Date();
  if (attempt.status === "IN_PROGRESS" && now >= attempt.expiresAt) {
    await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    redirect(`/student/attempts/${attempt.id}/result`);
  }

  if (attempt.status !== "IN_PROGRESS") {
    redirect(`/student/attempts/${attempt.id}/result`);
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

  const initialAttempt: RunnerAttemptData = {
    id: attempt.id,
    attemptNumber: attempt.attemptNumber,
    startedAt: attempt.startedAt.toISOString(),
    expiresAt: attempt.expiresAt.toISOString(),
    serverNow: now.toISOString(),
    exam: {
      id: attempt.exam.id,
      title: attempt.exam.title,
      subject: attempt.exam.subject,
      durationMinutes: attempt.exam.durationMinutes,
      displayMode: attempt.exam.displayMode,
      revealMode: attempt.exam.revealMode,
    },
    questions: orderedQuestions.map((q, idx) => {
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
      const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);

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
        feedback: showPracticeFeedback
          ? {
              isCorrect: Boolean(savedAns?.isCorrect),
              correctChoiceId:
                orderedChoices.find((c) => c.isCorrect)?.id ?? null,
              correctDisplayLabel:
                correctIdx >= 0
                  ? displayLabels[correctIdx]
                  : q.correctOptionLabel,
              explanation: q.explanation || "",
            }
          : null,
      };
    }),
  };

  return <StudentExamRunner initialAttempt={initialAttempt} />;
}
