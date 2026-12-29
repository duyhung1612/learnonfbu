import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { shuffleArray } from "@/lib/grading";
import { buildVisibleReviewCardWhere } from "@/lib/gamification";
import {
  OTHER_REVIEW_CLASS_BUCKET_ID,
  resolvePrimaryReviewClass,
} from "@/lib/review-counts";
import {
  buildLiveBellSummaryFromWorkCounts,
  getReqLayoutUserSummary,
} from "@/lib/layout-request-cache";
import { BellSummarySync } from "@/components/BellSummarySync";
import {
  ReviewCardItem,
  ReviewClassGroup,
  ReviewExamSummary,
  StudentReviewClient,
} from "@/components/StudentReviewClient";
import { MobileScreenPrivacyGuard } from "@/components/MobileScreenPrivacyGuard";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Ôn câu sai & Ôn tập thông minh",
  description:
    "Ôn lại các câu hỏi đã sai, chưa chắc hoặc đến hạn theo từng lớp và từng bài kiểm tra.",
  canonicalPath: "/student/review",
  noIndex: true,
});

const OTHER_CLASS_BUCKET_ID = OTHER_REVIEW_CLASS_BUCKET_ID;

export default async function StudentReviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string;
    classId?: string;
    examId?: string;
    quickRound?: string;
  }>;
}) {
  const [user, sp] = await Promise.all([
    requireRole(["STUDENT"]),
    searchParams,
  ]);
  const now = new Date();
  const nowMs = now.getTime();
  const isPremium = Boolean(user.isPremium);
  const rawMode = (sp.mode || "").trim().toLowerCase();
  const requestedClassId = (sp.classId || "").trim().slice(0, 64);
  const requestedExamId = (sp.examId || "").trim().slice(0, 64);
  const rawQuickRound = Number(sp.quickRound || 0);
  const isQuickRound =
    rawQuickRound === 10 || rawQuickRound === 20 || rawQuickRound === 30;

  const visibleWhere = buildVisibleReviewCardWhere(user.id, now);

  // Gộp toàn bộ metadata phân nhóm theo Lớp -> Bài + tổng số câu sai/chưa chắc/đến hạn trong 2 truy vấn nhẹ song song
  const [allMetaCards, enrolledRows, layoutSummary] = await Promise.all([
    prisma.reviewCard.findMany({
      where: visibleWhere,
      select: {
        id: true,
        examId: true,
        language: true,
        lastResultCorrect: true,
        isUnsure: true,
        nextReviewAt: true,
        exam: {
          select: {
            id: true,
            title: true,
            shareCode: true,
            subject: true,
            language: true,
            allowedClasses: {
              select: {
                class: {
                  select: { id: true, code: true, name: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.classEnrollment.findMany({
      where: {
        studentId: user.id,
        approvalStatus: "APPROVED",
      },
      select: {
        class: { select: { id: true, code: true, name: true } },
      },
      orderBy: { class: { code: "asc" } },
    }),
    getReqLayoutUserSummary(user.id, user.role),
  ]);

  const enrolledClassIdSet = new Set(enrolledRows.map((r) => r.class.id));

  let totalCardsCount = 0;
  let totalNeedReviewCount = 0;
  let globalDueCount = 0;
  let globalWrongCount = 0;
  let globalUnsureCount = 0;

  interface MutableClassAgg {
    classId: string;
    classCode: string;
    className: string;
    cardIds: Set<string>;
    wrongIds: Set<string>;
    unsureIds: Set<string>;
    dueIds: Set<string>;
    exams: Map<string, ReviewExamSummary>;
  }

  const classMap = new Map<string, MutableClassAgg>();

  const ensureClassAgg = (cls: { id: string; code: string; name: string }) => {
    let agg = classMap.get(cls.id);
    if (!agg) {
      agg = {
        classId: cls.id,
        classCode: cls.code,
        className: cls.name,
        cardIds: new Set(),
        wrongIds: new Set(),
        unsureIds: new Set(),
        dueIds: new Set(),
        exams: new Map(),
      };
      classMap.set(cls.id, agg);
    }
    return agg;
  };

  for (const card of allMetaCards) {
    totalCardsCount += 1;
    const isWrong = card.lastResultCorrect === false;
    const isUnsure = Boolean(card.isUnsure);
    const isDue = card.nextReviewAt.getTime() <= nowMs;

    if (isWrong) globalWrongCount += 1;
    if (isUnsure) globalUnsureCount += 1;
    if (isDue) globalDueCount += 1;

    // Bỏ qua thẻ đã thuộc và chưa đến hạn (không cần ôn tập lại)
    if (!isWrong && !isUnsure && !isDue) continue;
    totalNeedReviewCount += 1;

    // Gán mỗi bài dùng chung nhiều lớp vào ĐÚNG 1 lớp đại diện duy nhất để tuyệt đối không cộng trùng
    const assignedClasses = card.exam.allowedClasses.map((ac) => ac.class);
    const { primary: cls } = resolvePrimaryReviewClass({
      assignedClasses,
      enrolledClassIdSet,
    });

    const agg = ensureClassAgg(cls);
    agg.cardIds.add(card.id);
    if (isWrong) agg.wrongIds.add(card.id);
    if (isUnsure) agg.unsureIds.add(card.id);
    if (isDue) agg.dueIds.add(card.id);

    let examAgg = agg.exams.get(card.exam.id);
    if (!examAgg) {
      examAgg = {
        examId: card.exam.id,
        title: card.exam.title,
        shareCode: card.exam.shareCode,
        subject: card.exam.subject,
        language: card.exam.language,
        totalCards: 0,
        wrongCount: 0,
        unsureCount: 0,
        dueCount: 0,
      };
      agg.exams.set(card.exam.id, examAgg);
    }
    examAgg.totalCards += 1;
    if (isWrong) examAgg.wrongCount += 1;
    if (isUnsure) examAgg.unsureCount += 1;
    if (isDue) examAgg.dueCount += 1;
  }

  // Chỉ hiển thị các lớp và các bài thực sự có câu hỏi cần ôn tập lại (sai / chưa chắc / đến hạn)
  const classGroups: ReviewClassGroup[] = Array.from(classMap.values())
    .map((agg) => {
      const needReviewExams = Array.from(agg.exams.values())
        .filter(
          (ex) => ex.wrongCount > 0 || ex.unsureCount > 0 || ex.dueCount > 0
        )
        .sort(
          (a, b) =>
            b.wrongCount - a.wrongCount ||
            b.dueCount - a.dueCount ||
            a.title.localeCompare(b.title, "vi")
        );
      return {
        classId: agg.classId,
        classCode: agg.classCode,
        className: agg.className,
        totalCards: agg.cardIds.size,
        wrongCount: agg.wrongIds.size,
        unsureCount: agg.unsureIds.size,
        dueCount: agg.dueIds.size,
        exams: needReviewExams,
      };
    })
    .filter(
      (cg) =>
        cg.exams.length > 0 &&
        (cg.wrongCount > 0 || cg.unsureCount > 0 || cg.dueCount > 0)
    )
    .sort((a, b) => {
      if (a.classId === OTHER_CLASS_BUCKET_ID) return 1;
      if (b.classId === OTHER_CLASS_BUCKET_ID) return -1;
      if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
      if (b.dueCount !== a.dueCount) return b.dueCount - a.dueCount;
      return a.classCode.localeCompare(b.classCode, "vi");
    });

  // Nếu URL có truyền sẵn ?examId= hoặc ?quickRound= thì nạp luôn bộ thẻ tương ứng
  let initialClassId = "";
  let initialExamId = "";
  const initialMode: "wrong" | "unsure" | "due" =
    rawMode === "unsure" ? "unsure" : rawMode === "due" ? "due" : "wrong";

  if (requestedExamId) {
    initialExamId = requestedExamId;
    const ownerClass = classGroups.find((cg) =>
      cg.exams.some((ex) => ex.examId === requestedExamId)
    );
    if (ownerClass) initialClassId = ownerClass.classId;
  } else if (
    requestedClassId &&
    classGroups.some((cg) => cg.classId === requestedClassId)
  ) {
    initialClassId = requestedClassId;
  }

  let initialCards: ReviewCardItem[] = [];
  const shouldPreloadPractice = Boolean(initialExamId || isQuickRound);

  if (shouldPreloadPractice) {
    const scopeWhere = initialExamId
      ? { examId: initialExamId }
      : initialClassId === OTHER_CLASS_BUCKET_ID
      ? { exam: { allowedClasses: { none: {} } } }
      : initialClassId
      ? { exam: { allowedClasses: { some: { classId: initialClassId } } } }
      : {};

    const modeWhere = isQuickRound
      ? {
          OR: [
            { lastResultCorrect: false },
            { isUnsure: true },
            { nextReviewAt: { lte: now } },
          ],
        }
      : initialMode === "wrong"
      ? { lastResultCorrect: false }
      : initialMode === "unsure"
      ? { isUnsure: true }
      : { nextReviewAt: { lte: now } };

    const cardsRaw = await prisma.reviewCard.findMany({
      where: {
        AND: [visibleWhere, scopeWhere, modeWhere],
      },
      orderBy:
        initialMode === "due" && !isQuickRound
          ? { nextReviewAt: "asc" }
          : { updatedAt: "desc" },
      take: isQuickRound ? 120 : 50,
      include: {
        exam: { select: { id: true, title: true, language: true } },
        question: {
          include: { choices: { orderBy: { orderIndex: "asc" } } },
        },
      },
    });

    const selectedRaw = isQuickRound
      ? [
          ...shuffleArray(
            cardsRaw.filter((c) => c.lastResultCorrect === false || c.isUnsure)
          ),
          ...shuffleArray(
            cardsRaw.filter((c) => c.lastResultCorrect !== false && !c.isUnsure)
          ),
        ].slice(0, rawQuickRound)
      : cardsRaw;

    initialCards = selectedRaw.map((c) => ({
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
  }

  const reviewBellSummary = buildLiveBellSummaryFromWorkCounts(
    "STUDENT",
    {
      pendingOrders: 0,
      pendingEnrollments: 0,
      newFeedback: 0,
      newSupport: 0,
      pendingUsers: 0,
      pendingPasswordResets: 0,
      toeicIssues: 0,
      studentPendingEnrollments:
        layoutSummary.workCounts?.studentPendingEnrollments ?? 0,
      dueReviewCount: totalNeedReviewCount,
    },
    nowMs
  );

  return (
    <>
      <BellSummarySync summary={reviewBellSummary} />
      <div data-protected-print="true" className="flex-1 flex flex-col bg-slate-50">
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 sm:py-8 space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Ôn câu sai &amp; Ôn tập theo lớp
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Chọn lớp học phần trước, xem từng bài kèm số câu sai, câu chưa chắc, đến hạn rồi bấm vào bài để ôn ngay.
            </p>
          </div>

          <StudentReviewClient
            classGroups={classGroups}
            initialCards={initialCards}
            initialNeedReviewCount={totalNeedReviewCount}
            initialDueCount={globalDueCount}
            totalCardsCount={totalCardsCount}
            isPremium={isPremium}
            initialMode={initialMode}
            initialQuickRound={
              isQuickRound ? (rawQuickRound as 10 | 20 | 30) : null
            }
            initialClassId={initialClassId}
            initialExamId={initialExamId}
            initialWrongCount={globalWrongCount}
            initialUnsureCount={globalUnsureCount}
          />
        </main>
      </div>
      <MobileScreenPrivacyGuard mode="review" />
    </>
  );
}
