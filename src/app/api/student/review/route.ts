import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { awardDiligencePoints } from "@/lib/gamification";
import { getTodayVietnamDateKey } from "@/lib/dashboard-analytics";

const reviewSubmitSchema = z.object({
  cardId: z.string().min(1),
  remembered: z.boolean(),
});

export async function GET(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const language = searchParams.get("language")?.trim() || "";
  const includeAll = searchParams.get("all") === "true";
  const now = new Date();

  const [cards, dueCount] = await Promise.all([
    prisma.reviewCard.findMany({
      where: {
        userId: guard.user.id,
        ...(language ? { language } : {}),
        ...(includeAll ? {} : { nextReviewAt: { lte: now } }),
      },
      orderBy: { nextReviewAt: "asc" },
      take: 40,
      include: {
        exam: { select: { title: true, language: true } },
        question: {
          include: { choices: { orderBy: { orderIndex: "asc" } } },
        },
      },
    }),
    prisma.reviewCard.count({
      where: { userId: guard.user.id, nextReviewAt: { lte: now } },
    }),
  ]);

  return NextResponse.json({ cards, dueCount });
}

export async function POST(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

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
  });
  if (!card || card.userId !== guard.user.id) {
    return NextResponse.json(
      { error: "Không tìm thấy thẻ ôn tập này." },
      { status: 404 }
    );
  }

  const now = new Date();
  const nextRep = parsed.data.remembered ? card.repetition + 1 : 0;
  const nextIntervalDays = !parsed.data.remembered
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
        lastResultCorrect: parsed.data.remembered,
        reviewCount: { increment: 1 },
      },
    });

    const award = await awardDiligencePoints(tx, {
      userId: guard.user.id,
      source: "REVIEW",
      points: 5,
      refId: `${card.id}_${todayKey}`,
      note: "Ôn tập thẻ chống quên hôm nay",
      updateStreak: true,
    });

    return { updatedCard, awardedPoints: award.awarded };
  });

  return NextResponse.json({
    card: result.updatedCard,
    nextIntervalDays,
    awardedPoints: result.awardedPoints,
  });
}
