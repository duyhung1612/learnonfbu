import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";

const saveAnswerSchema = z.object({
  questionId: z.string().min(1),
  choiceId: z.string().min(1),
  timeSpentSeconds: z.number().int().min(0).max(86400).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = saveAnswerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu câu trả lời không hợp lệ." },
      { status: 400 }
    );
  }

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      exam: { select: { id: true, revealMode: true } },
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
      { error: "Bạn không có quyền sửa bài làm của người khác." },
      { status: 403 }
    );
  }

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json(
      { error: "Lượt làm bài này đã nộp.", finished: true },
      { status: 409 }
    );
  }

  const now = new Date();
  if (now >= new Date(attempt.expiresAt.getTime() + 5000)) {
    await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    return NextResponse.json(
      { error: "Đã hết giờ làm bài, hệ thống tự động nộp bài.", expired: true },
      { status: 409 }
    );
  }

  const question = await prisma.question.findFirst({
    where: { id: parsed.data.questionId, examId: attempt.examId },
    include: { choices: { orderBy: { orderIndex: "asc" } } },
  });

  if (!question) {
    return NextResponse.json(
      { error: "Câu hỏi không thuộc bài kiểm tra này." },
      { status: 400 }
    );
  }

  const chosen = question.choices.find((c) => c.id === parsed.data.choiceId);
  if (!chosen) {
    return NextResponse.json(
      { error: "Lựa chọn không hợp lệ." },
      { status: 400 }
    );
  }

  const existing = await prisma.attemptAnswer.findUnique({
    where: {
      attemptId_questionId: {
        attemptId: attempt.id,
        questionId: question.id,
      },
    },
  });

  if (
    attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
    existing?.selectedChoiceId
  ) {
    return NextResponse.json(
      {
        error:
          "Ở chế độ Ôn tập, đáp án câu này đã được kiểm tra và khóa trong lượt làm hiện tại.",
      },
      { status: 400 }
    );
  }

  const resolvedTimeSpentSeconds =
    parsed.data.timeSpentSeconds !== undefined
      ? Math.max(existing?.timeSpentSeconds ?? 0, parsed.data.timeSpentSeconds)
      : existing?.timeSpentSeconds ?? 0;

  await prisma.attemptAnswer.upsert({
    where: {
      attemptId_questionId: {
        attemptId: attempt.id,
        questionId: question.id,
      },
    },
    update: {
      selectedChoiceId: chosen.id,
      timeSpentSeconds: resolvedTimeSpentSeconds,
      isCorrect:
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE"
          ? chosen.isCorrect
          : null,
      answeredAt: now,
    },
    create: {
      attemptId: attempt.id,
      questionId: question.id,
      selectedChoiceId: chosen.id,
      timeSpentSeconds: resolvedTimeSpentSeconds,
      isCorrect:
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE"
          ? chosen.isCorrect
          : null,
      answeredAt: now,
    },
  });

  if (attempt.exam.revealMode === "PRACTICE_IMMEDIATE") {
    const choiceOrderMap =
      attempt.choiceOrders && typeof attempt.choiceOrders === "object"
        ? (attempt.choiceOrders as Record<string, string[]>)
        : {};
    const cOrder = choiceOrderMap[question.id];
    const cById = new Map(question.choices.map((c) => [c.id, c]));
    const orderedChoices = Array.isArray(cOrder)
      ? cOrder
          .map((cId) => cById.get(cId))
          .filter((c): c is NonNullable<typeof c> => Boolean(c))
      : question.choices;
    const displayLabels = ["A", "B", "C", "D"];
    const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);

    return NextResponse.json({
      saved: true,
      feedback: {
        isCorrect: chosen.isCorrect,
        correctChoiceId: orderedChoices.find((c) => c.isCorrect)?.id ?? null,
        correctDisplayLabel:
          correctIdx >= 0 ? displayLabels[correctIdx] : question.correctOptionLabel,
        explanation: question.explanation || "",
      },
    });
  }

  return NextResponse.json({ saved: true, feedback: null });
}
