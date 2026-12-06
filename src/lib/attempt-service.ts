import { AttemptStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { calculateScore10 } from "@/lib/grading";

/**
 * Chốt bài và chấm điểm tự động một lượt làm (atomic transaction chống nộp trùng 2 lần).
 */
export async function finalizeAttempt(
  attemptId: string,
  targetStatus: "SUBMITTED" | "AUTO_SUBMITTED" = "SUBMITTED"
) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.attempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          include: {
            questions: {
              include: { choices: true },
            },
          },
        },
        answers: true,
      },
    });

    if (!attempt) {
      return null;
    }

    // Nếu đã nộp trước đó (nhấn đúp hoặc auto-submit trùng), trả về kết quả đã chốt
    if (attempt.status !== "IN_PROGRESS") {
      return attempt;
    }

    const now = new Date();
    const clampedSubmitTime =
      now > attempt.expiresAt ? attempt.expiresAt : now;
    const durationSeconds = Math.max(
      1,
      Math.round(
        (clampedSubmitTime.getTime() - attempt.startedAt.getTime()) / 1000
      )
    );

    const choiceById = new Map<string, { questionId: string; isCorrect: boolean }>();
    for (const q of attempt.exam.questions) {
      for (const c of q.choices) {
        choiceById.set(c.id, { questionId: q.id, isCorrect: c.isCorrect });
      }
    }

    let correctCount = 0;
    const answerByQuestionId = new Map(
      attempt.answers.map((a) => [a.questionId, a])
    );

    for (const q of attempt.exam.questions) {
      const existingAns = answerByQuestionId.get(q.id);
      if (existingAns && existingAns.selectedChoiceId) {
        const choice = choiceById.get(existingAns.selectedChoiceId);
        const isCorrect = Boolean(
          choice && choice.questionId === q.id && choice.isCorrect
        );
        if (isCorrect) correctCount++;
        if (existingAns.isCorrect !== isCorrect) {
          await tx.attemptAnswer.update({
            where: { id: existingAns.id },
            data: { isCorrect },
          });
        }
      }
    }

    const totalQuestions = attempt.exam.questions.length;
    const score = calculateScore10(correctCount, totalQuestions);

    const updated = await tx.attempt.updateMany({
      where: {
        id: attemptId,
        status: AttemptStatus.IN_PROGRESS,
      },
      data: {
        status: targetStatus,
        submittedAt: clampedSubmitTime,
        durationSeconds,
        correctCount,
        totalQuestions,
        score,
      },
    });

    // Nếu đã có request song song vừa update xong, đọc lại bản mới nhất
    const finalAttempt = await tx.attempt.findUnique({
      where: { id: attemptId },
    });

    return finalAttempt ?? (updated.count > 0 ? attempt : null);
  });
}
