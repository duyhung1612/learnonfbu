import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { isAttemptHardExpired } from "@/lib/grading";
import {
  buildOrderedQuestionIds,
  buildShuffledChoiceOrders,
  canPremiumShuffleExam,
  parseChoiceOrdersJson,
  parseStringArrayJson,
} from "@/lib/premium-shuffle";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const shuffleSchema = z.object({
  mode: z.enum([
    "shuffle_questions",
    "shuffle_choices",
    "shuffle_both",
    "restore",
  ]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  // Kiểm tra quyền Premium ở máy chủ: sinh viên thường hoặc Premium đã hết hạn bị chặn 403 tuyệt đối
  if (!guard.user.isPremium) {
    return NextResponse.json(
      { error: "Bạn không có quyền sử dụng tính năng này." },
      { status: 403 }
    );
  }

  const burst = consumeLocalMemoryRateLimit({
    key: `attempt_shuffle:${guard.user.id}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác tráo câu quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = shuffleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Chế độ tráo không hợp lệ." },
      { status: 400 }
    );
  }

  const { attemptId } = await context.params;
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      examId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
      questionOrder: true,
      choiceOrders: true,
      originalQuestionOrder: true,
      originalChoiceOrders: true,
      shuffleQuestionsApplied: true,
      shuffleChoicesApplied: true,
      exam: {
        select: {
          revealMode: true,
          allowPremiumShuffle: true,
          shuffleQuestions: true,
          shuffleChoices: true,
          deletedAt: true,
          closeAt: true,
          questions: {
            orderBy: { orderIndex: "asc" },
            select: {
              id: true,
              questionType: true,
              essaySubtype: true,
              readingPassage: true,
              choices: {
                orderBy: { orderIndex: "asc" },
                select: { id: true },
              },
            },
          },
        },
      },
    },
  });

  if (!attempt || attempt.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  if (attempt.studentId !== guard.user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền thao tác trên bài làm của người khác." },
      { status: 403 }
    );
  }

  if (attempt.exam.deletedAt) {
    return NextResponse.json(
      { error: "Bài kiểm tra này đã được chuyển vào thùng rác." },
      { status: 403 }
    );
  }

  if (
    !canPremiumShuffleExam({
      isPremium: guard.user.isPremium,
      revealMode: attempt.exam.revealMode,
      allowPremiumShuffle: attempt.exam.allowPremiumShuffle,
    })
  ) {
    return NextResponse.json(
      {
        error:
          "Bài kiểm tra chính thức này chưa bật cho phép sinh viên Premium tráo câu hỏi.",
      },
      { status: 403 }
    );
  }

  const now = new Date();
  if (
    attempt.status !== "IN_PROGRESS" ||
    isAttemptHardExpired(attempt, now) ||
    (attempt.exam.closeAt && now >= attempt.exam.closeAt)
  ) {
    return NextResponse.json(
      { error: "Lượt làm bài đã kết thúc hoặc hết giờ, không thể tráo câu hỏi." },
      { status: 409 }
    );
  }

  const simpleQuestionOrder = attempt.exam.questions.map((q) => q.id);
  const defaultQuestionOrder = buildOrderedQuestionIds({
    questions: attempt.exam.questions,
    shuffleQuestions: false,
  });
  const hasMatchingQuestions = attempt.exam.questions.some(
    (q) => q.questionType === "MATCHING"
  );
  const defaultChoiceOrders: Record<string, string[]> = {};
  for (const q of attempt.exam.questions) {
    defaultChoiceOrders[q.id] = q.choices.map((c) => c.id);
  }

  const currentQuestionOrder = parseStringArrayJson(attempt.questionOrder);
  const effectiveCurrentQOrder =
    currentQuestionOrder.length > 0
      ? currentQuestionOrder
      : defaultQuestionOrder;
  const currentChoiceOrders = parseChoiceOrdersJson(attempt.choiceOrders);
  const effectiveCurrentCOrders =
    Object.keys(currentChoiceOrders).length > 0
      ? currentChoiceOrders
      : defaultChoiceOrders;

  const storedOrigQ = parseStringArrayJson(attempt.originalQuestionOrder);
  const originalQuestionOrder =
    storedOrigQ.length > 0 ? storedOrigQ : effectiveCurrentQOrder;
  const storedOrigC = parseChoiceOrdersJson(attempt.originalChoiceOrders);
  const originalChoiceOrders =
    Object.keys(storedOrigC).length > 0 ? storedOrigC : effectiveCurrentCOrders;

  const qById = new Map(attempt.exam.questions.map((q) => [q.id, q]));
  const currentQuestionsOrdered = effectiveCurrentQOrder
    .map((id) => qById.get(id))
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const mode = parsed.data.mode;
  let nextQuestionOrder = effectiveCurrentQOrder;
  let nextChoiceOrders = effectiveCurrentCOrders;
  let nextShuffleQuestionsApplied = attempt.shuffleQuestionsApplied;
  let nextShuffleChoicesApplied = attempt.shuffleChoicesApplied;

  if (mode === "restore") {
    nextQuestionOrder = originalQuestionOrder;
    // Giữ nguyên thứ tự match_<id> nếu không lưu trong original
    nextChoiceOrders = { ...effectiveCurrentCOrders, ...originalChoiceOrders };
    nextShuffleQuestionsApplied = false;
    nextShuffleChoicesApplied = false;
  } else {
    if (mode === "shuffle_questions" || mode === "shuffle_both") {
      nextQuestionOrder = buildOrderedQuestionIds({
        questions:
          currentQuestionsOrdered.length === attempt.exam.questions.length
            ? currentQuestionsOrdered
            : attempt.exam.questions,
        shuffleQuestions: true,
        ensureChangedFrom: effectiveCurrentQOrder,
      });
      nextShuffleQuestionsApplied = true;
    }
    if (mode === "shuffle_choices" || mode === "shuffle_both") {
      nextChoiceOrders = buildShuffledChoiceOrders({
        questions: attempt.exam.questions,
        existingChoiceOrders: effectiveCurrentCOrders,
        ensureChanged: true,
      });
      nextShuffleChoicesApplied = true;
    }
  }

  const nextQDiffersFromSimple =
    nextQuestionOrder.length !== simpleQuestionOrder.length ||
    nextQuestionOrder.some((id, idx) => id !== simpleQuestionOrder[idx]);
  const shouldStoreQuestionOrder =
    nextShuffleQuestionsApplied ||
    attempt.exam.shuffleQuestions ||
    nextQDiffersFromSimple;
  const shouldStoreChoiceOrders =
    nextShuffleChoicesApplied ||
    attempt.exam.shuffleChoices ||
    hasMatchingQuestions;

  const questionOrderDb: Prisma.InputJsonValue | typeof Prisma.JsonNull =
    shouldStoreQuestionOrder ? nextQuestionOrder : Prisma.JsonNull;
  const choiceOrdersDb: Prisma.InputJsonValue | typeof Prisma.JsonNull =
    shouldStoreChoiceOrders ? nextChoiceOrders : Prisma.JsonNull;
  const origQuestionOrderDb: Prisma.InputJsonValue | typeof Prisma.JsonNull =
    nextShuffleQuestionsApplied ? originalQuestionOrder : Prisma.JsonNull;
  const origChoiceOrdersDb: Prisma.InputJsonValue | typeof Prisma.JsonNull =
    nextShuffleChoicesApplied ? originalChoiceOrders : Prisma.JsonNull;

  // Tuyệt đối không chạm vào AttemptAnswer, startedAt, expiresAt, attemptNumber hay status
  await prisma.attempt.update({
    where: { id: attempt.id },
    data: {
      originalQuestionOrder: origQuestionOrderDb,
      originalChoiceOrders: origChoiceOrdersDb,
      questionOrder: questionOrderDb,
      choiceOrders: choiceOrdersDb,
      shuffleQuestionsApplied: nextShuffleQuestionsApplied,
      shuffleChoicesApplied: nextShuffleChoicesApplied,
    },
  });

  return NextResponse.json({
    ok: true,
    mode,
    questionOrder: nextQuestionOrder,
    choiceOrders: nextChoiceOrders,
    shuffleQuestionsApplied: nextShuffleQuestionsApplied,
    shuffleChoicesApplied: nextShuffleChoicesApplied,
  });
}

