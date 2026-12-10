import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  awardDiligencePoints,
  buildVisibleReviewCardWhere,
} from "@/lib/gamification";
import { getTodayVietnamDateKey } from "@/lib/dashboard-analytics";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const reviewSubmitSchema = z.object({
  cardId: z.string().min(1),
  remembered: z.boolean(),
  selectedChoiceLabel: z.string().trim().optional(),
});

export async function GET(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const language = searchParams.get("language")?.trim() || "";
  const includeAll = searchParams.get("all") === "true";
  const now = new Date();

  const visibleWhere = buildVisibleReviewCardWhere(guard.user.id, now);
  const dueWhere = { ...visibleWhere, nextReviewAt: { lte: now } };

  const [cards, dueCount] = await Promise.all([
    prisma.reviewCard.findMany({
      where: {
        ...visibleWhere,
        ...(language ? { language } : {}),
        ...(includeAll ? {} : { nextReviewAt: { lte: now } }),
      },
      orderBy: { nextReviewAt: "asc" },
      take: 40,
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
  ]);

  const enrichedCards = cards.map((c) => ({
    ...c,
    question: {
      ...c.question,
      imageUrl: c.question.imageFileKey
        ? `/api/question-image?reviewCardId=${encodeURIComponent(
            c.id
          )}&questionId=${encodeURIComponent(c.question.id)}`
        : null,
    },
  }));

  return NextResponse.json({ cards: enrichedCards, dueCount });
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
  if (!isDue) {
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
        reviewCount: { increment: 1 },
      },
    });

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
