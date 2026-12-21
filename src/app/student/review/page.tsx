import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { shuffleArray } from "@/lib/grading";
import {
  buildVisibleReviewCardWhere,
  getReqDueReviewCount,
} from "@/lib/gamification";
import {
  ReviewCardItem,
  StudentReviewClient,
} from "@/components/StudentReviewClient";
import { AVATAR_ITEM_BY_KEY } from "@/lib/avatar-shop";
import { resolveStudentEffectiveEquippedCharacter } from "@/lib/avatar-shop-server";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Ôn tập thông minh",
  description: "Ôn lại các câu hỏi đã sai hoặc cần ghi nhớ theo chu kỳ khoa học.",
  canonicalPath: "/student/review",
  noIndex: true,
});

export default async function StudentReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; examId?: string; quickRound?: string }>;
}) {
  const [user, sp] = await Promise.all([
    requireRole(["STUDENT"]),
    searchParams,
  ]);
  const now = new Date();
  const isPremium = Boolean(user.isPremium);
  const rawMode = (sp.mode || "due").trim().toLowerCase();
  const examId = sp.examId?.trim() || "";
  const rawQuickRound = Number(sp.quickRound || 0);
  const isQuickRound =
    isPremium && (rawQuickRound === 10 || rawQuickRound === 20 || rawQuickRound === 30);
  const initialMode: "due" | "wrong" | "unsure" =
    isPremium && rawMode === "wrong"
      ? "wrong"
      : isPremium && rawMode === "unsure"
      ? "unsure"
      : "due";

  const visibleWhere = buildVisibleReviewCardWhere(user.id, now);
  const dueWhere = { ...visibleWhere, nextReviewAt: { lte: now } };
  const initialWhere = isQuickRound
    ? { ...visibleWhere, OR: [{ lastResultCorrect: false }, { isUnsure: true }] }
    : initialMode === "wrong"
    ? { ...visibleWhere, lastResultCorrect: false, ...(examId ? { examId } : {}) }
    : initialMode === "unsure"
    ? { ...visibleWhere, isUnsure: true, ...(examId ? { examId } : {}) }
    : dueWhere;

  const [initialCardsRaw, dueCount, totalCount, wrongCount, unsureCount] =
    await Promise.all([
      prisma.reviewCard.findMany({
        where: initialWhere,
        orderBy:
          initialMode === "due" && !isQuickRound
            ? { nextReviewAt: "asc" }
            : { updatedAt: "desc" },
        take: isQuickRound ? 120 : 40,
        include: {
          exam: { select: { title: true, language: true } },
          question: {
            include: { choices: { orderBy: { orderIndex: "asc" } } },
          },
        },
      }),
      getReqDueReviewCount(user.id),
      prisma.reviewCard.count({ where: visibleWhere }),
      isPremium
        ? prisma.reviewCard.count({
            where: { ...visibleWhere, lastResultCorrect: false },
          })
        : Promise.resolve(0),
      isPremium
        ? prisma.reviewCard.count({
            where: { ...visibleWhere, isUnsure: true },
          })
        : Promise.resolve(0),
    ]);

  const effectiveCharacter = await resolveStudentEffectiveEquippedCharacter({
    userId: user.id,
    equippedCharacter: user.equippedCharacter,
    gender: user.gender ?? "MALE",
    isPremium,
    currentStreak: user.currentStreak,
    longestStreak: user.longestStreak,
  });
  const petItem = AVATAR_ITEM_BY_KEY.get(effectiveCharacter.pet);

  const selectedRaw = isQuickRound
    ? shuffleArray(initialCardsRaw).slice(0, rawQuickRound)
    : initialCardsRaw;

  const initialCards: ReviewCardItem[] = selectedRaw.map((c) => ({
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

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Ôn tập hôm nay (Hàng đợi chống quên)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ôn lại những câu hỏi và thẻ kiến thức đến hạn theo chu kỳ lặp lại ngắt quãng để nhớ lâu trước mỗi kỳ kiểm tra.
          </p>
        </div>

        <StudentReviewClient
          initialCards={initialCards}
          initialDueCount={dueCount}
          totalCardsCount={totalCount}
          isPremium={isPremium}
          initialMode={initialMode}
          initialQuickRound={isQuickRound ? (rawQuickRound as 10 | 20 | 30) : null}
          initialExamId={examId}
          initialWrongCount={wrongCount}
          initialUnsureCount={unsureCount}
          equippedPetKey={effectiveCharacter.pet}
          equippedPetName={petItem?.name || "Thú cưng đồng hành"}
        />
      </main>
    </div>
  );
}
