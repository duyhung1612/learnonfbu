import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";

const saveAnswerSchema = z.object({
  questionId: z.string().min(1),
  choiceId: z.string().optional(),
  textAnswer: z.string().optional(),
  matchingAnswers: z.record(z.string(), z.string()).optional(),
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
      exam: { select: { id: true, revealMode: true, closeAt: true } },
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
  const isPastClose =
    attempt.exam.closeAt && now >= new Date(attempt.exam.closeAt.getTime() + 5000);
  if (now >= new Date(attempt.expiresAt.getTime() + 5000) || isPastClose) {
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

  const existing = await prisma.attemptAnswer.findUnique({
    where: {
      attemptId_questionId: {
        attemptId: attempt.id,
        questionId: question.id,
      },
    },
  });

  const resolvedTimeSpentSeconds =
    parsed.data.timeSpentSeconds !== undefined
      ? Math.max(existing?.timeSpentSeconds ?? 0, parsed.data.timeSpentSeconds)
      : existing?.timeSpentSeconds ?? 0;

  if (question.questionType === "ESSAY") {
    const textVal = parsed.data.textAnswer ?? "";
    await prisma.attemptAnswer.upsert({
      where: {
        attemptId_questionId: {
          attemptId: attempt.id,
          questionId: question.id,
        },
      },
      update: {
        textAnswer: textVal,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        answeredAt: now,
      },
      create: {
        attemptId: attempt.id,
        questionId: question.id,
        textAnswer: textVal,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        answeredAt: now,
      },
    });
    return NextResponse.json({ saved: true, feedback: null });
  }

  if (question.questionType === "MATCHING") {
    const pairs = Array.isArray(question.matchingPairs)
      ? (question.matchingPairs as unknown as Array<{
          id: string;
          left: string;
          right: string;
        }>)
      : [];
    const validLeftIds = new Set(pairs.map((p) => p.id));
    const cleanedMap: Record<string, string> = {};
    const usedRightNorms = new Map<string, string>();

    for (const [k, rawVal] of Object.entries(parsed.data.matchingAnswers || {})) {
      if (validLeftIds.size > 0 && !validLeftIds.has(k)) continue;
      const trimmed = (rawVal || "").trim();
      if (!trimmed) continue;
      const norm = trimmed.toLowerCase();
      if (usedRightNorms.has(norm)) {
        return NextResponse.json(
          {
            error:
              "Mỗi chữ cái định nghĩa chỉ được dùng một lần. Không thể lưu đáp án bị trùng.",
          },
          { status: 400 }
        );
      }
      usedRightNorms.set(norm, k);
      cleanedMap[k] = trimmed;
    }

    await prisma.attemptAnswer.upsert({
      where: {
        attemptId_questionId: {
          attemptId: attempt.id,
          questionId: question.id,
        },
      },
      update: {
        matchingAnswers: cleanedMap as Prisma.InputJsonValue,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        answeredAt: now,
      },
      create: {
        attemptId: attempt.id,
        questionId: question.id,
        matchingAnswers: cleanedMap as Prisma.InputJsonValue,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        answeredAt: now,
      },
    });
    return NextResponse.json({ saved: true, feedback: null });
  }

  // MULTIPLE_CHOICE hoặc LISTENING
  if (!parsed.data.choiceId) {
    return NextResponse.json(
      { error: "Thiếu lựa chọn đáp án." },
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
          correctIdx >= 0
            ? displayLabels[correctIdx]
            : question.correctOptionLabel || "",
        explanation: question.explanation || "",
      },
    });
  }

  return NextResponse.json({ saved: true, feedback: null });
}
