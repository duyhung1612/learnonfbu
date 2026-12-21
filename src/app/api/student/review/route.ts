import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  awardDiligencePoints,
  buildVisibleReviewCardWhere,
} from "@/lib/gamification";
import { getTodayVietnamDateKey } from "@/lib/dashboard-analytics";
import { shuffleArray } from "@/lib/grading";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const reviewSubmitSchema = z.object({
  cardId: z.string().min(1),
  remembered: z.boolean(),
  selectedChoiceLabel: z.string().trim().optional(),
  quickPractice: z.boolean().optional(),
});

const PREMIUM_REVIEW_MODES = new Set(["wrong", "unsure", "mixed"]);

export async function GET(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const language = searchParams.get("language")?.trim() || "";
  const includeAll = searchParams.get("all") === "true";
  const rawMode = (searchParams.get("mode") || "due").trim().toLowerCase();
  const examId = searchParams.get("examId")?.trim() || "";
  const rawQuickRound = Number(searchParams.get("quickRound") || 0);
  const isQuickRound =
    rawQuickRound === 10 || rawQuickRound === 20 || rawQuickRound === 30;
  const isPremiumMode = PREMIUM_REVIEW_MODES.has(rawMode) || isQuickRound;

  // Bảo vệ quyền Premium ở máy chủ cho chế độ ôn câu sai / chưa chắc / vòng ôn nhanh 10-20-30
  if (isPremiumMode && !guard.user.isPremium) {
    return NextResponse.json(
      { error: "Bạn không có quyền sử dụng tính năng này." },
      { status: 403 }
    );
  }

  const now = new Date();
  const visibleWhere = buildVisibleReviewCardWhere(guard.user.id, now);
  const dueWhere = { ...visibleWhere, nextReviewAt: { lte: now } };

  let modeWhere: Prisma.ReviewCardWhereInput = {};
  if (rawMode === "wrong") {
    modeWhere = { lastResultCorrect: false };
  } else if (rawMode === "unsure") {
    modeWhere = { isUnsure: true };
  } else if (rawMode === "mixed") {
    modeWhere = {
      OR: [{ lastResultCorrect: false }, { isUnsure: true }],
    };
  } else if (isQuickRound) {
    modeWhere = {
      OR: [{ lastResultCorrect: false }, { isUnsure: true }],
    };
  } else if (!includeAll) {
    modeWhere = { nextReviewAt: { lte: now } };
  }

  const takeLimit = isQuickRound ? 120 : 40;

  const [cardsRaw, dueCount, wrongCount, unsureCount] = await Promise.all([
    prisma.reviewCard.findMany({
      where: {
        ...visibleWhere,
        ...modeWhere,
        ...(language ? { language } : {}),
        ...(examId ? { examId } : {}),
      },
      orderBy: isPremiumMode ? { updatedAt: "desc" } : { nextReviewAt: "asc" },
      take: takeLimit,
      include: {
        exam: { select: { title: true, language: true } },
        question: {
          select: {
            id: true,
            questionType: true,
            content: true,
            imageFileKey: true,
            explanation: true,
            correctOptionLabel: true,
            essaySampleAnswer: true,
            matchingPairs: true,
            choices: {
              orderBy: { orderIndex: "asc" },
              select: { label: true, content: true, isCorrect: true },
            },
          },
        },
      },
    }),
    prisma.reviewCard.count({
      where: dueWhere,
    }),
    guard.user.isPremium
      ? prisma.reviewCard.count({
          where: { ...visibleWhere, lastResultCorrect: false },
        })
      : Promise.resolve(0),
    guard.user.isPremium
      ? prisma.reviewCard.count({
          where: { ...visibleWhere, isUnsure: true },
        })
      : Promise.resolve(0),
  ]);

  const selectedCards = isQuickRound
    ? shuffleArray(cardsRaw).slice(0, rawQuickRound)
    : cardsRaw;

  const enrichedCards = selectedCards.map((c) => ({
    id: c.id,
    language: c.language,
    repetition: c.repetition,
    intervalDays: c.intervalDays,
    reviewCount: c.reviewCount,
    lastResultCorrect: c.lastResultCorrect,
    isUnsure: c.isUnsure,
    examTitle: c.exam.title,
    question: {
      id: c.question.id,
      questionType: c.question.questionType,
      content: c.question.content,
      imageUrl: c.question.imageFileKey
        ? `/api/question-image?reviewCardId=${encodeURIComponent(
            c.id
          )}&questionId=${encodeURIComponent(c.question.id)}`
        : null,
      explanation: c.question.explanation,
      correctOptionLabel: c.question.correctOptionLabel,
      essaySampleAnswer: c.question.essaySampleAnswer,
      matchingPairs: Array.isArray(c.question.matchingPairs)
        ? (c.question.matchingPairs as Array<{
            id: string;
            left: string;
            right: string;
          }>)
        : [],
      choices: c.question.choices.map((ch) => ({
        label: ch.label,
        content: ch.content,
        isCorrect: ch.isCorrect,
      })),
    },
  }));

  return NextResponse.json({
    cards: enrichedCards,
    dueCount,
    ...(guard.user.isPremium
      ? { wrongCount, unsureCount, mode: rawMode, quickRound: isQuickRound ? rawQuickRound : null }
      : {}),
  });
}

export async function POST(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `review_post:${guard.user.id}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn ôn thẻ quá nhanh. Vui lòng đợi vài giây rồi tiếp tục.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = reviewSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu ôn tập không hợp lệ." },
      { status: 400 }
    );
  }

  const card = await prisma.reviewCard.findUnique({
    where: { id: parsed.data.cardId },
    include: {
      exam: {
        select: { status: true, revealMode: true, closeAt: true },
      },
      question: {
        include: { choices: true },
      },
    },
  });
  if (!card || card.userId !== guard.user.id) {
    return NextResponse.json(
      { error: "Không tìm thấy thẻ ôn tập này." },
      { status: 404 }
    );
  }

  const now = new Date();
  if (
    card.exam.status === "DRAFT" ||
    (card.exam.revealMode === "EXAM_AFTER_CLOSE" &&
      card.exam.closeAt &&
      card.exam.closeAt > now)
  ) {
    return NextResponse.json(
      { error: "Bài kiểm tra này chưa mở đáp án nên thẻ ôn tạm khóa." },
      { status: 403 }
    );
  }
  const isDue = card.nextReviewAt.getTime() <= now.getTime() + 60_000;
  const allowPremiumQuickPractice =
    guard.user.isPremium &&
    parsed.data.quickPractice === true &&
    (card.lastResultCorrect === false || card.isUnsure);

  if (!isDue && !allowPremiumQuickPractice) {
    return NextResponse.json(
      {
        error:
          "Thẻ ôn tập này chưa đến hạn ôn lại. Vui lòng quay lại đúng lịch nhắc để giữ chuẩn Spaced Repetition.",
      },
      { status: 400 }
    );
  }

  let effectiveRemembered = parsed.data.remembered;
  if (card.question.choices.length > 0 && effectiveRemembered) {
    if (!parsed.data.selectedChoiceLabel) {
      return NextResponse.json(
        {
          error:
            "Với câu có phương án lựa chọn, vui lòng chọn đáp án trực tiếp để hệ thống kiểm tra trước khi xác nhận đã nhớ.",
        },
        { status: 400 }
      );
    }
    const picked = card.question.choices.find(
      (c) =>
        c.label.toUpperCase() ===
        parsed.data.selectedChoiceLabel!.toUpperCase()
    );
    effectiveRemembered = Boolean(picked && picked.isCorrect);
  } else if (
    parsed.data.selectedChoiceLabel &&
    card.question.choices.length > 0
  ) {
    const picked = card.question.choices.find(
      (c) =>
        c.label.toUpperCase() ===
        parsed.data.selectedChoiceLabel!.toUpperCase()
    );
    if (!picked || !picked.isCorrect) {
      effectiveRemembered = false;
    }
  }

  const nextRep = effectiveRemembered ? card.repetition + 1 : 0;
  const nextIntervalDays = !effectiveRemembered
    ? 1
    : nextRep === 1
    ? 1
    : nextRep === 2
    ? 3
    : nextRep === 3
    ? 7
    : nextRep === 4
    ? 14
    : Math.min(30, card.intervalDays * 2);

  const nextReviewAt = new Date(
    now.getTime() + nextIntervalDays * 24 * 60 * 60 * 1000
  );

  const todayKey = getTodayVietnamDateKey();

  const result = await prisma.$transaction(async (tx) => {
    const updatedCard = await tx.reviewCard.update({
      where: { id: card.id },
      data: {
        repetition: nextRep,
        intervalDays: nextIntervalDays,
        nextReviewAt,
        lastReviewedAt: now,
        lastResultCorrect: effectiveRemembered,
        isUnsure: effectiveRemembered ? false : card.isUnsure,
        reviewCount: { increment: 1 },
      },
    });

    // Vòng ôn nhanh ngoài lịch nhắc KHÔNG cộng Điểm Chăm để bảo đảm công bằng tuyệt đối
    const award =
      effectiveRemembered && isDue
        ? await awardDiligencePoints(tx, {
            userId: guard.user.id,
            source: "REVIEW",
            points: 5,
            refId: `${card.id}_${todayKey}`,
            note: "Ôn tập thẻ chống quên hôm nay",
            updateStreak: true,
          })
        : { awarded: 0, cappedOut: false };

    return { updatedCard, awardedPoints: award.awarded };
  });

  return NextResponse.json({
    card: result.updatedCard,
    remembered: effectiveRemembered,
    nextIntervalDays,
    awardedPoints: result.awardedPoints,
  });
}
