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
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";
import {
  OTHER_REVIEW_CLASS_BUCKET_ID,
  resolvePrimaryReviewClass,
} from "@/lib/review-counts";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const OTHER_CLASS_BUCKET_ID = OTHER_REVIEW_CLASS_BUCKET_ID;

const reviewSubmitSchema = z.object({
  cardId: z.string().min(1),
  remembered: z.boolean(),
  selectedChoiceLabel: z.string().trim().optional(),
  quickPractice: z.boolean().optional(),
});

function buildScopeWhere(params: {
  classId: string;
  examId: string;
  language: string;
}): Prisma.ReviewCardWhereInput {
  const scope: Prisma.ReviewCardWhereInput = {};
  if (params.language) {
    scope.language = params.language;
  }
  if (params.examId) {
    scope.examId = params.examId;
  } else if (params.classId === OTHER_CLASS_BUCKET_ID) {
    scope.exam = { allowedClasses: { none: {} } };
  } else if (params.classId) {
    scope.exam = { allowedClasses: { some: { classId: params.classId } } };
  }
  return scope;
}

export async function GET(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const language = searchParams.get("language")?.trim() || "";
  const rawMode = (searchParams.get("mode") || "wrong").trim().toLowerCase();
  const classId = (searchParams.get("classId") || "").trim().slice(0, 64);
  const examId = (searchParams.get("examId") || "").trim().slice(0, 64);
  const rawQuickRound = Number(searchParams.get("quickRound") || 0);
  const isQuickRound =
    rawQuickRound === 10 || rawQuickRound === 20 || rawQuickRound === 30;

  const now = new Date();
  const visibleWhere = buildVisibleReviewCardWhere(guard.user.id, now);
  let scopeWhere = buildScopeWhere({ classId, examId, language });

  // Khi lọc theo lớp (không chỉ định bài cụ thể), giữ đúng phân bổ 1 đề = 1 lớp đại diện (không cộng trùng lớp dùng chung đề)
  if (!examId && classId && classId !== OTHER_CLASS_BUCKET_ID) {
    const [candidateExams, enrolledRows] = await Promise.all([
      prisma.exam.findMany({
        where: {
          deletedAt: null,
          status: { in: ["PUBLISHED", "CLOSED"] },
          allowedClasses: { some: { classId } },
          reviewCards: { some: { userId: guard.user.id } },
        },
        select: {
          id: true,
          allowedClasses: {
            select: { class: { select: { id: true, code: true, name: true } } },
          },
        },
      }),
      prisma.classEnrollment.findMany({
        where: { studentId: guard.user.id, approvalStatus: "APPROVED" },
        select: { classId: true },
      }),
    ]);
    const enrolledClassIdSet = new Set(enrolledRows.map((r) => r.classId));
    const ownedExamIds = candidateExams
      .filter(
        (ex) =>
          resolvePrimaryReviewClass({
            assignedClasses: ex.allowedClasses.map((ac) => ac.class),
            enrolledClassIdSet,
          }).primary.id === classId
      )
      .map((ex) => ex.id);
    scopeWhere = {
      ...(language ? { language } : {}),
      examId: { in: ownedExamIds },
    };
  }

  const scopedBaseWhere: Prisma.ReviewCardWhereInput = {
    AND: [visibleWhere, scopeWhere],
  };

  let modeWhere: Prisma.ReviewCardWhereInput = {};
  if (isQuickRound || rawMode === "mixed") {
    modeWhere = {
      OR: [
        { lastResultCorrect: false },
        { isUnsure: true },
        { nextReviewAt: { lte: now } },
      ],
    };
  } else if (rawMode === "wrong") {
    modeWhere = { lastResultCorrect: false };
  } else if (rawMode === "unsure") {
    modeWhere = { isUnsure: true };
  } else {
    modeWhere = { nextReviewAt: { lte: now } };
  }

  const takeLimit = isQuickRound ? 120 : 50;

  const [cardsRaw, scopedMetaRows] = await Promise.all([
    prisma.reviewCard.findMany({
      where: {
        AND: [scopedBaseWhere, modeWhere],
      },
      orderBy:
        rawMode === "due" && !isQuickRound
          ? { nextReviewAt: "asc" }
          : { updatedAt: "desc" },
      take: takeLimit,
      include: {
        exam: { select: { id: true, title: true, language: true } },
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
    prisma.reviewCard.findMany({
      where: scopedBaseWhere,
      select: {
        lastResultCorrect: true,
        isUnsure: true,
        nextReviewAt: true,
      },
    }),
  ]);

  let dueCount = 0;
  let wrongCount = 0;
  let unsureCount = 0;
  const nowMs = now.getTime();
  for (const row of scopedMetaRows) {
    if (row.lastResultCorrect === false) wrongCount += 1;
    if (row.isUnsure) unsureCount += 1;
    if (row.nextReviewAt.getTime() <= nowMs) dueCount += 1;
  }

  // Với vòng ôn nhanh 10/20/30 câu: ưu tiên câu sai & câu chưa chắc trước, bổ sung câu đến hạn nếu cần
  let selectedCards = cardsRaw;
  if (isQuickRound) {
    const priority = cardsRaw.filter(
      (c) => c.lastResultCorrect === false || c.isUnsure
    );
    const others = cardsRaw.filter(
      (c) => c.lastResultCorrect !== false && !c.isUnsure
    );
    selectedCards = [
      ...shuffleArray(priority),
      ...shuffleArray(others),
    ].slice(0, rawQuickRound);
  }

  const enrichedCards = selectedCards.map((c) => ({
    id: c.id,
    examId: c.exam.id,
    language: c.language,
    repetition: c.repetition,
    intervalDays: c.intervalDays,
    reviewCount: c.reviewCount,
    lastResultCorrect: c.lastResultCorrect,
    isUnsure: c.isUnsure,
    isDue: c.nextReviewAt.getTime() <= nowMs,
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
    wrongCount,
    unsureCount,
    mode: rawMode,
    classId: classId || null,
    examId: examId || null,
    quickRound: isQuickRound ? rawQuickRound : null,
  });
}

export async function POST(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = consumeLocalMemoryRateLimit({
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
        select: { deletedAt: true, status: true, revealMode: true, closeAt: true },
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
    card.exam.deletedAt ||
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
  const allowWrongOrUnsurePractice =
    parsed.data.quickPractice === true &&
    (card.lastResultCorrect === false || card.isUnsure);

  if (!isDue && !allowWrongOrUnsurePractice) {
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

  const bellSummary = await getLiveBellWorkSummary(
    guard.user.id,
    guard.user.role
  );

  return NextResponse.json({
    card: result.updatedCard,
    remembered: effectiveRemembered,
    wasDue: isDue,
    wasWrong: card.lastResultCorrect === false,
    wasUnsure: card.isUnsure,
    nextIntervalDays,
    awardedPoints: result.awardedPoints,
    bellSummary,
  });
}
