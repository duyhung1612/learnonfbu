import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Clock3, Lock } from "lucide-react";
import "./result-lite.css";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { finalizeAttempt } from "@/lib/attempt-service";
import {
  formatDailyRemainingText,
  formatVietnamResetLabel,
} from "@/lib/daily-attempts";
import {
  canRevealFullResult,
  computeAttemptBreakdown,
  computeMatchingRatio,
  formatDuration,
  getEffectiveEssayAnswerRatio,
} from "@/lib/grading";
import { MatchingPairItem } from "@/lib/parsers/types";
import { SECTION_LABELS } from "@/lib/exam-sections";
import { StudentPinnedSkillBar } from "@/components/StudentPinnedSkillBar";
import { loadStudentCourseNavExams } from "@/lib/student-exams-data";
import { extractUnitFromExamTitle } from "@/lib/student-skill-nav";
import type { QuestionKind } from "@/lib/parsers/types";
import { StudentResultStatsGrid } from "@/components/StudentResultAnimatedStats";
import { PetReactionTrigger } from "@/components/PetReactionTrigger";
import { PremiumBadge } from "@/components/PremiumBadge";
import { PremiumMomentEffect } from "@/components/PremiumMomentEffect";
import { isMobileUserAgent } from "@/lib/mobile-result-mode";
import { MobileResultDocumentFlag } from "@/components/MobileResultEffectsGate";
import {
  StudentResultReviewClient,
  type ResultReviewItem,
} from "@/components/StudentResultReviewClient";
import { MobileScreenPrivacyGuard } from "@/components/MobileScreenPrivacyGuard";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Kết quả bài làm",
  description: "Xem điểm số, thống kê theo phần và đáp án chi tiết sau khi nộp bài.",
  canonicalPath: "/student/history",
  noIndex: true,
});

export default async function StudentResultPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const [user, headerStore] = await Promise.all([
    requireRole(["STUDENT"]),
    headers().catch(() => null),
  ]);
  const initialIsMobile = isMobileUserAgent(headerStore?.get("user-agent"));
  const { attemptId } = await params;

  const attemptSelect = {
    id: true,
    examId: true,
    studentId: true,
    attemptNumber: true,
    status: true,
    startedAt: true,
    expiresAt: true,
    submittedAt: true,
    durationSeconds: true,
    score: true,
    sectionScores: true,
    essayGradingStatus: true,
    correctCount: true,
    totalQuestions: true,
    deletedAt: true,
    exam: {
      select: {
        id: true,
        title: true,
        subject: true,
        revealMode: true,
        closeAt: true,
      },
    },
  } as const;

  const initialSummary = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: attemptSelect,
  });

  if (!initialSummary || initialSummary.deletedAt) notFound();
  if (initialSummary.studentId !== user.id) {
    redirect("/forbidden");
  }

  let refetchedAfterFinalize = false;
  if (initialSummary.status === "IN_PROGRESS") {
    if (new Date() >= initialSummary.expiresAt) {
      await finalizeAttempt(initialSummary.id, "AUTO_SUBMITTED");
      refetchedAfterFinalize = true;
    } else {
      redirect(`/student/attempts/${initialSummary.id}`);
    }
  }

  const [summary, navData] = await Promise.all([
    refetchedAfterFinalize
      ? prisma.attempt.findUnique({
          where: { id: attemptId },
          select: attemptSelect,
        })
      : Promise.resolve(initialSummary),
    loadStudentCourseNavExams({
      studentId: user.id,
      currentExamId: initialSummary.examId,
      isPremium: user.isPremium,
    }),
  ]);

  if (!summary || summary.deletedAt) notFound();

  const courseNavExams = navData.courseExams;
  const currentExamSummary = navData.currentExamSummary;
  const examTitleUnitKey =
    extractUnitFromExamTitle(summary.exam.title)?.unitKey ?? null;
  const distinctTitleUnits = new Set(
    courseNavExams
      .map((ex) => extractUnitFromExamTitle(ex.title)?.unitKey)
      .filter((k): k is string => Boolean(k))
  );
  const activeUnitKey =
    distinctTitleUnits.size >= 2 ? examTitleUnitKey : null;

  const isEssayPending = Boolean(
    summary.essayGradingStatus &&
      summary.essayGradingStatus !== "TEACHER_FINALIZED"
  );

  const canReveal = canRevealFullResult({
    revealMode: summary.exam.revealMode,
    attemptStatus: summary.status,
    examCloseAt: summary.exam.closeAt,
    essayGradingStatus: summary.essayGradingStatus,
  });

  const canRenderFullReview = !isEssayPending && canReveal;

  // Bảo mật + giảm Egress: khi bài chưa mở đáp án (EXAM_AFTER_CLOSE) hoặc đang chờ chấm tự luận,
  // KHÔNG tải câu hỏi, lựa chọn, bài đọc, lời giải hay đáp án của lượt làm.
  let activeSkillKey: QuestionKind | null = null;
  const examCountsByType: Partial<Record<QuestionKind, number>> = {};
  let sectionBreakdown: ReturnType<typeof computeAttemptBreakdown>["sectionBreakdown"] = [];
  let finalScore = summary.score ?? 0;
  let expectedCorrectCount = summary.correctCount ?? 0;
  let isSummaryOnlyRecord = false;
  let reviewItems: ResultReviewItem[] = [];

  if (!canRenderFullReview) {
    const groupedTypes = await prisma.question.groupBy({
      by: ["questionType"],
      where: { examId: summary.exam.id },
      _count: { _all: true },
    });
    for (const g of groupedTypes) {
      const qType = g.questionType as QuestionKind;
      examCountsByType[qType] = g._count._all;
      if (!activeSkillKey) activeSkillKey = qType;
    }
    if (!isEssayPending && Array.isArray(summary.sectionScores)) {
      sectionBreakdown = summary.sectionScores as unknown as ReturnType<
        typeof computeAttemptBreakdown
      >["sectionBreakdown"];
    }
  } else {
    const [orderMeta, examSections, examQuestions, attemptAnswers] =
      await Promise.all([
        prisma.attempt.findUnique({
          where: { id: attemptId },
          select: { questionOrder: true, choiceOrders: true },
        }),
        prisma.examSection.findMany({
          where: { examId: summary.exam.id },
          orderBy: { orderIndex: "asc" },
          select: {
            id: true,
            type: true,
            title: true,
            points: true,
            orderIndex: true,
          },
        }),
        prisma.question.findMany({
          where: { examId: summary.exam.id },
          orderBy: { orderIndex: "asc" },
          select: {
            id: true,
            sectionId: true,
            questionType: true,
            readingPassage: true,
            content: true,
            imageFileKey: true,
            essaySubtype: true,
            essayPromptHint: true,
            essaySampleAnswer: true,
            essayAcceptableAnswers: true,
            matchingPairs: true,
            correctOptionLabel: true,
            explanation: true,
            choices: {
              orderBy: { orderIndex: "asc" },
              select: { id: true, label: true, content: true, isCorrect: true },
            },
          },
        }),
        prisma.attemptAnswer.findMany({
          where: { attemptId },
          select: {
            questionId: true,
            selectedChoiceId: true,
            textAnswer: true,
            matchingAnswers: true,
            isCorrect: true,
            autoScoreRatio: true,
            manualScoreRatio: true,
            essayStatus: true,
            teacherFeedback: true,
          },
        }),
      ]);

    activeSkillKey =
      (examQuestions[0]?.questionType as QuestionKind | undefined) ?? null;
    for (const q of examQuestions) {
      const qType = q.questionType as QuestionKind;
      examCountsByType[qType] = (examCountsByType[qType] ?? 0) + 1;
    }

    const breakdown = computeAttemptBreakdown({
      sections: examSections,
      questions: examQuestions,
      answers: attemptAnswers,
    });
    sectionBreakdown = breakdown.sectionBreakdown;
    finalScore = summary.score ?? breakdown.totalScore;
    expectedCorrectCount = summary.correctCount ?? breakdown.correctCount;

    const qById = new Map(examQuestions.map((q) => [q.id, q]));
    const storedOrder = Array.isArray(orderMeta?.questionOrder)
      ? (orderMeta.questionOrder as string[])
      : examQuestions.map((q) => q.id);
    const orderedQuestions = storedOrder
      .map((qId) => qById.get(qId))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    const choiceOrderMap =
      orderMeta?.choiceOrders && typeof orderMeta.choiceOrders === "object"
        ? (orderMeta.choiceOrders as Record<string, string[]>)
        : {};
    const answerMap = new Map(attemptAnswers.map((a) => [a.questionId, a]));
    const displayLabels = ["A", "B", "C", "D"];

    const recordedAnswerHits = attemptAnswers.filter(
      (a) =>
        a.isCorrect === true ||
        Boolean(a.selectedChoiceId) ||
        Boolean(a.textAnswer && a.textAnswer.trim()) ||
        Boolean(
          a.matchingAnswers &&
            Object.keys(a.matchingAnswers as object).length > 0
        )
    ).length;
    isSummaryOnlyRecord =
      expectedCorrectCount > 0 &&
      (attemptAnswers.length === 0 ||
        (attemptAnswers.filter((a) => a.isCorrect === true).length === 0 &&
          recordedAnswerHits < Math.min(expectedCorrectCount, 5)));

    const essaySec = sectionBreakdown.find((s) => s.type === "ESSAY");
    const essayQsCount = orderedQuestions.filter(
      (x) => x.questionType === "ESSAY"
    ).length;
    const matchSec = sectionBreakdown.find((s) => s.type === "MATCHING");
    const matchQsCount = orderedQuestions.filter(
      (x) => x.questionType === "MATCHING"
    ).length;
    const matchMaxPts =
      matchSec && matchQsCount > 0
        ? Math.round((matchSec.maxPoints / matchQsCount) * 100) / 100
        : 0;

    reviewItems = orderedQuestions.map((q, idx) => {
      const ans = answerMap.get(q.id);

      if (q.questionType === "ESSAY") {
        const maxPts =
          essaySec && essayQsCount > 0
            ? essaySec.maxPoints / essayQsCount
            : 0;
        const acceptable = Array.isArray(q.essayAcceptableAnswers)
          ? (q.essayAcceptableAnswers as string[])
          : [];
        const { ratio: clampedRatio, isCorrect: essayIsCorrect } =
          getEffectiveEssayAnswerRatio({
            manualScoreRatio: ans?.manualScoreRatio,
            autoScoreRatio: ans?.autoScoreRatio,
            textAnswer: ans?.textAnswer,
            essaySampleAnswer: q.essaySampleAnswer,
            essayAcceptableAnswers: acceptable,
          });
        const rawEarned = clampedRatio * maxPts;
        const earned =
          Math.abs(Math.round(rawEarned * 100) / 100 - rawEarned) > 0.0001
            ? Number(rawEarned.toFixed(4))
            : Math.round(rawEarned * 100) / 100;
        const maxPtsDisplay =
          Math.abs(Math.round(maxPts * 100) / 100 - maxPts) > 0.0001
            ? Number(maxPts.toFixed(4))
            : Math.round(maxPts * 100) / 100;

        return {
          id: q.id,
          questionNumber: idx + 1,
          questionType: "ESSAY",
          content: q.content,
          explanation: q.explanation,
          isCorrect: essayIsCorrect,
          essaySubtype: q.essaySubtype,
          essayPromptHint: q.essayPromptHint,
          essayEarned: earned,
          essayMaxPts: maxPtsDisplay,
          essayTextAnswer: ans?.textAnswer?.trim() || "",
          essaySampleAnswer: q.essaySampleAnswer,
          essayAcceptable: acceptable,
          essayTeacherFeedback: ans?.teacherFeedback,
          studentAnswerSummary: ans?.textAnswer || "",
        };
      }

      if (q.questionType === "MATCHING") {
        const pairs = Array.isArray(q.matchingPairs)
          ? (q.matchingPairs as unknown as MatchingPairItem[])
          : [];
        const studentMap =
          ans?.matchingAnswers && typeof ans.matchingAnswers === "object"
            ? (ans.matchingAnswers as Record<string, string>)
            : {};
        const matchRes = computeMatchingRatio(ans?.matchingAnswers, pairs);
        const matchEarnedPts =
          Math.round(matchRes.ratio * matchMaxPts * 100) / 100;
        const isOk =
          matchRes.totalPairs > 0 &&
          matchRes.matchedPairs === matchRes.totalPairs;

        return {
          id: q.id,
          questionNumber: idx + 1,
          questionType: "MATCHING",
          content: q.content,
          explanation: q.explanation,
          isCorrect: isOk,
          matchingPairs: pairs.map((p) => {
            const picked = studentMap[p.id] || "";
            const ok =
              picked.trim().toLowerCase() === p.right.trim().toLowerCase();
            return {
              id: p.id,
              left: p.left,
              picked,
              right: p.right,
              isOk: ok,
            };
          }),
          matchedPairs: matchRes.matchedPairs,
          totalPairs: matchRes.totalPairs,
          matchingEarnedPts: matchEarnedPts,
          matchingMaxPts: matchMaxPts,
          studentAnswerSummary: JSON.stringify(studentMap),
        };
      }

      const cOrder = choiceOrderMap[q.id];
      const cById = new Map(q.choices.map((c) => [c.id, c]));
      const orderedChoices = Array.isArray(cOrder)
        ? cOrder
            .map((cId) => cById.get(cId))
            .filter((c): c is NonNullable<typeof c> => Boolean(c))
        : q.choices;

      const isCorrect = Boolean(ans?.isCorrect);
      const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);
      const correctLabel =
        correctIdx >= 0 ? displayLabels[correctIdx] : q.correctOptionLabel;

      return {
        id: q.id,
        questionNumber: idx + 1,
        questionType: q.questionType as QuestionKind,
        content: q.content,
        explanation: q.explanation,
        isCorrect,
        readingPassage: q.readingPassage,
        imageUrl: q.imageFileKey
          ? `/api/question-image?attemptId=${encodeURIComponent(
              summary.id
            )}&questionId=${encodeURIComponent(q.id)}`
          : null,
        choices: orderedChoices.map((c, cIdx) => ({
          id: c.id,
          label: displayLabels[cIdx] || c.label,
          content: c.content,
          isCorrect: c.isCorrect,
          isPicked: ans?.selectedChoiceId === c.id,
        })),
        hasSelectedChoice: Boolean(ans?.selectedChoiceId),
        correctLabel,
        studentAnswerSummary:
          orderedChoices.find((c) => c.id === ans?.selectedChoiceId)?.content ||
          "",
      };
    });
  }

  const full = summary;
  const resultPetMood = isEssayPending
    ? ("wave" as const)
    : finalScore >= 8
    ? ("happy" as const)
    : finalScore >= 5
    ? ("wave" as const)
    : ("sad" as const);
  const resultPetMessage = isEssayPending
    ? "Đã nộp bài xong! Chờ giảng viên chấm tự luận nhé!"
    : finalScore >= 8
    ? `Xuất sắc ${finalScore}/10 điểm! Mình tự hào về bạn! 🎉`
    : finalScore >= 5
    ? `Hoàn thành ${finalScore}/10 điểm! Cố gắng thêm chút nữa nhé!`
    : `Đạt ${finalScore}/10 điểm — đừng nản, ôn lại câu sai cùng mình nhé!`;

  const percent =
    full.totalQuestions > 0 && full.correctCount !== null
      ? Math.round((full.correctCount / full.totalQuestions) * 100)
      : 0;

  return (
    <>
      <div
        data-protected-print="true"
        data-result-lite={initialIsMobile ? "true" : undefined}
        className={`flex-1 flex flex-col ${
          user.isPremium ? "fbu-premium-page-bg" : "bg-slate-50"
        }`}
      >
      <MobileResultDocumentFlag initialIsMobile={initialIsMobile} />
      {user.isPremium && !isEssayPending && finalScore >= 8 && (
        <PremiumMomentEffect
          variant="high-score"
          scopeKey={full.id}
          score={finalScore}
          isMobileLite={initialIsMobile}
        />
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <div className="space-y-5">
          {courseNavExams.length > 0 && (
            <StudentPinnedSkillBar
              exams={courseNavExams}
              activeSkillKey={activeSkillKey}
              activeUnitKey={activeUnitKey}
              currentExamId={full.exam.id}
              preferredExamId={full.exam.id}
              currentAttemptQuestionsByType={examCountsByType}
            />
          )}
          <div
            className={`relative rounded-2xl border p-4 shadow-sm sm:p-8 ${
              user.isPremium
                ? "fbu-premium-card border-2 border-amber-400"
                : "border-slate-200 bg-white"
            }`}
          >
            {user.isPremium && (
              <div aria-hidden="true" className="fbu-premium-sheen-layer" />
            )}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                    {full.exam.subject}
                  </span>
                  {user.isPremium && <PremiumBadge size="xs" />}
                </div>
                <h1 className="mt-3 text-2xl font-bold text-slate-900">
                  Kết quả: {full.exam.title}
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Lần làm thứ {full.attemptNumber} ·{" "}
                  {full.status === "AUTO_SUBMITTED"
                    ? "Tự động nộp khi hết thời gian"
                    : "Đã nộp bài"}
                </p>
                {currentExamSummary && (
                  <div className="mt-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        (currentExamSummary.remainingAttemptsToday ?? 0) === 0
                          ? "bg-rose-100 text-rose-800"
                          : (currentExamSummary.remainingAttemptsToday ?? 0) === 1
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {(currentExamSummary.remainingAttemptsToday ?? 0) === 0
                        ? `${formatDailyRemainingText(
                            0,
                            currentExamSummary.dailyMaxAttempts ??
                              currentExamSummary.maxAttempts
                          )} · Reset lúc ${
                            currentExamSummary.dailyResetAt
                              ? formatVietnamResetLabel(currentExamSummary.dailyResetAt)
                              : "00:00 ngày mai (giờ Việt Nam)"
                          }`
                        : formatDailyRemainingText(
                            currentExamSummary.remainingAttemptsToday ?? 0,
                            currentExamSummary.dailyMaxAttempts ??
                              currentExamSummary.maxAttempts
                          )}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:flex sm:flex-wrap">
                <Link
                  href={`/student/exams/${full.exam.id}`}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97] sm:px-4 sm:text-sm"
                >
                  Trang thông tin bài
                </Link>
                <Link
                  href="/student"
                  className={`inline-flex items-center justify-center rounded-xl px-3 py-2 text-center text-xs font-semibold transition-all duration-150 active:scale-[0.97] sm:px-4 sm:text-sm ${
                    user.isPremium
                      ? "fbu-premium-btn font-extrabold"
                      : "bg-blue-700 text-white hover:bg-blue-800"
                  }`}
                >
                  Danh sách bài
                </Link>
              </div>
            </div>

            {!initialIsMobile && (
              <PetReactionTrigger
                mood={resultPetMood}
                emotion={
                  !isEssayPending && finalScore >= 8
                    ? "joy"
                    : !isEssayPending && finalScore < 5
                    ? "sulk"
                    : "normal"
                }
                message={resultPetMessage}
                celebrate={!isEssayPending && finalScore >= 8}
                hearts={!isEssayPending && finalScore >= 8}
                clearSulk={isEssayPending || finalScore >= 5}
              />
            )}

            {isEssayPending ? (
              <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-950">
                <Clock3 className="mx-auto h-8 w-8 text-amber-700 mb-2" />
                <div className="text-base font-bold">
                  Đã nộp bài thành công — Đang chờ giảng viên chấm &amp; chốt điểm Tự luận
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-amber-900 max-w-xl mx-auto">
                  Bài làm của bạn đã được ghi nhận (thời gian làm:{" "}
                  <strong>{formatDuration(full.durationSeconds)}</strong>). Theo quy định, điểm số từng phần, tổng điểm chính thức, đáp án đúng và phần giải thích sẽ hiển thị ngay sau khi giảng viên hoàn tất kiểm tra và chốt điểm Tự luận.
                </p>
              </div>
            ) : (
              <>
                <StudentResultStatsGrid
                  score={full.score ?? finalScore}
                  correctCount={full.correctCount ?? expectedCorrectCount}
                  totalQuestions={full.totalQuestions}
                  percent={percent}
                  durationFormatted={formatDuration(full.durationSeconds)}
                  initialIsMobile={initialIsMobile}
                />

                {(sectionBreakdown.length > 1 ||
                  sectionBreakdown.some(
                    (s) => s.type !== "MULTIPLE_CHOICE"
                  )) && (
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:gap-3 lg:grid-cols-5">
                    {sectionBreakdown.map((sec) => (
                      <div
                        key={sec.type}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <div className="text-xs font-bold text-slate-500">
                          {SECTION_LABELS[sec.type]}
                        </div>
                        <div className="mt-1 text-lg font-bold text-blue-700">
                          {sec.earnedPoints} / {sec.maxPoints}đ
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Đạt {sec.correctCount}/{sec.totalQuestions} câu
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {!isEssayPending && !canReveal ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-950">
              <Lock className="mx-auto h-7 w-7 text-amber-700 mb-2" />
              <div className="font-bold">
                Đáp án chi tiết và giải thích đang được ẩn
              </div>
              <p className="mt-1 text-xs">
                Giảng viên cài đặt chỉ hiển thị đáp án đúng và giải thích sau thời
                điểm đóng bài (
                {full.exam.closeAt
                  ? new Date(full.exam.closeAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })
                  : ""}
                ).
              </p>
            </div>
          ) : !isEssayPending && canReveal ? (
            <StudentResultReviewClient
              examId={full.exam.id}
              attemptId={full.id}
              items={reviewItems}
              isPremium={Boolean(user.isPremium)}
              initialIsMobile={initialIsMobile}
              isSummaryOnlyRecord={isSummaryOnlyRecord}
              summaryCorrectCount={expectedCorrectCount}
              summaryTotalQuestions={full.totalQuestions}
              summaryPercent={percent}
            />
          ) : null}
        </div>
      </main>
      </div>
      <MobileScreenPrivacyGuard mode="result" />
    </>
  );
}
