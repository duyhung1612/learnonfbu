import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { buildVisibleReviewCardWhere } from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import {
  ReviewCardItem,
  StudentReviewClient,
} from "@/components/StudentReviewClient";
import {
  AVATAR_ITEM_BY_KEY,
  resolveEffectiveEquippedCharacter,
} from "@/lib/avatar-shop";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Ôn tập thông minh",
  description: "Ôn lại các câu hỏi đã sai hoặc cần ghi nhớ theo chu kỳ khoa học.",
  canonicalPath: "/student/review",
  noIndex: true,
});

export default async function StudentReviewPage() {
  const user = await requireRole(["STUDENT"]);
  const now = new Date();

  const visibleWhere = buildVisibleReviewCardWhere(user.id, now);
  const dueWhere = { ...visibleWhere, nextReviewAt: { lte: now } };

  const [dueCards, dueCount, totalCount, studentProfile] = await Promise.all([
    prisma.reviewCard.findMany({
      where: dueWhere,
      orderBy: { nextReviewAt: "asc" },
      take: 40,
      include: {
        exam: { select: { title: true, language: true } },
        question: {
          include: { choices: { orderBy: { orderIndex: "asc" } } },
        },
      },
    }),
    prisma.reviewCard.count({ where: dueWhere }),
    prisma.reviewCard.count({ where: visibleWhere }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { equippedCharacter: true, gender: true, isPremium: true },
    }),
  ]);

  const effectiveCharacter = resolveEffectiveEquippedCharacter(
    studentProfile?.equippedCharacter,
    studentProfile?.gender ?? "MALE",
    { allowPremiumItems: Boolean(studentProfile?.isPremium) }
  );
  const petItem = AVATAR_ITEM_BY_KEY.get(effectiveCharacter.pet);

  const initialCards: ReviewCardItem[] = dueCards.map((c) => ({
    id: c.id,
    language: c.language,
    repetition: c.repetition,
    intervalDays: c.intervalDays,
    reviewCount: c.reviewCount,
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
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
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
          equippedPetKey={effectiveCharacter.pet}
          equippedPetName={petItem?.name || "Thú cưng đồng hành"}
        />
      </main>
    </div>
  );
}
