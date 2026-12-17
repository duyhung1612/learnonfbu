import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Clock3, Lock, XCircle } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import {
  canRevealFullResult,
  computeAttemptBreakdown,
  computeMatchingRatio,
  formatDuration,
} from "@/lib/grading";
import { MatchingPairItem } from "@/lib/parsers/types";
import { ESSAY_SUBTYPE_LABELS, SECTION_LABELS } from "@/lib/exam-sections";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn, StaggerCard } from "@/components/MotionPrimitives";
import { StudentPinnedSkillBar } from "@/components/StudentPinnedSkillBar";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import {
  extractUnitFromExamTitle,
  scopeExamsForCurrentExam,
} from "@/lib/student-skill-nav";
import type { QuestionKind } from "@/lib/parsers/types";
import { StudentResultStatsGrid } from "@/components/StudentResultAnimatedStats";
import { QuestionBugButton } from "@/components/FeedbackModal";
import { ExamPetCompanion } from "@/components/ExamPetCompanion";
import {
  AVATAR_ITEM_BY_KEY,
  resolveEffectiveEquippedCharacter,
} from "@/lib/avatar-shop";

export const dynamic = "force-dynamic";

export default async function StudentResultPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireRole(["STUDENT"]);
  const { attemptId } = await params;

  const base = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      status: true,
      expiresAt: true,
      deletedAt: true,
    },
  });

  if (!base || base.deletedAt) notFound();
  if (base.studentId !== user.id) {
    redirect("/forbidden");
  }

  if (base.status === "IN_PROGRESS") {
    if (new Date() >= base.expiresAt) {
      await finalizeAttempt(base.id, "AUTO_SUBMITTED");
    } else {
      redirect(`/student/attempts/${base.id}`);
    }
  }

  const [full, catalogData, studentProfile] = await Promise.all([
    prisma.attempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          include: {
            sections: { orderBy: { orderIndex: "asc" } },
            questions: {
              orderBy: { orderIndex: "asc" },
              include: { choices: { orderBy: { orderIndex: "asc" } } },
            },
          },
        },
        answers: true,
      },
    }),
    loadStudentClassesAndExams({
      studentId: user.id,
      isPremium: user.isPremium,
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { equippedCharacter: true, gender: true, isPremium: true },
    }),
  ]);

  if (!full || full.deletedAt) notFound();

  const effectiveCharacter = resolveEffectiveEquippedCharacter(
    studentProfile?.equippedCharacter,
    studentProfile?.gender ?? "MALE",
    { allowPremiumItems: Boolean(studentProfile?.isPremium) }
  );
  const petItem = AVATAR_ITEM_BY_KEY.get(effectiveCharacter.pet);

  const courseNavExams = scopeExamsForCurrentExam(
    catalogData.exams,
    full.exam.id
  );
  const currentExamSummary = catalogData.exams.find(
    (e) => e.id === full.exam.id
  );
  const activeSkillKey =
    (full.exam.questions[0]?.questionType as QuestionKind | undefined) ?? null;
  const examCountsByType: Partial<Record<QuestionKind, number>> = {};
  for (const q of full.exam.questions) {
    const qType = q.questionType as QuestionKind;
    examCountsByType[qType] = (examCountsByType[qType] ?? 0) + 1;
  }
  const examTitleUnitKey =
    extractUnitFromExamTitle(full.exam.title)?.unitKey ?? null;
  const distinctTitleUnits = new Set(
    courseNavExams
      .map((ex) => extractUnitFromExamTitle(ex.title)?.unitKey)
      .filter((k): k is string => Boolean(k))
  );
  const activeUnitKey =
    distinctTitleUnits.size >= 2 ? examTitleUnitKey : null;

  const isEssayPending = Boolean(
    full.essayGradingStatus && full.essayGradingStatus !== "TEACHER_FINALIZED"
  );

  const canReveal = canRevealFullResult({
    revealMode: full.exam.revealMode,
    attemptStatus: full.status,
    examCloseAt: full.exam.closeAt,
    essayGradingStatus: full.essayGradingStatus,
  });

  const breakdown = computeAttemptBreakdown({
    sections: full.exam.sections,
    questions: full.exam.questions,
    answers: full.answers,
  });

  const finalScore = full.score ?? breakdown.totalScore;
  const resultPetMood = isEssayPending
    ? ("wave" as const)
    : finalScore >= 8
    ? ("happy" as const)
    : finalScore >= 5
    ? ("wave" as const)
    : ("sad" as const);
  const resultPetMessage = isEssayPending
    ? "Đã nộp bài xong! Chờ giáo viên chấm tự luận nhé!"
    : finalScore >= 8
    ? `Xuất sắc ${finalScore}/10 điểm! Mình tự hào về bạn! 🎉`
    : finalScore >= 5
    ? `Hoàn thành ${finalScore}/10 điểm! Cố gắng thêm chút nữa nhé!`
    : `Đạt ${finalScore}/10 điểm — đừng nản, ôn lại câu sai cùng mình nhé!`;

  const qById = new Map(full.exam.questions.map((q) => [q.id, q]));
  const storedOrder = Array.isArray(full.questionOrder)
    ? (full.questionOrder as string[])
    : full.exam.questions.map((q) => q.id);
  const orderedQuestions = storedOrder
    .map((qId) => qById.get(qId))
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const choiceOrderMap =
    full.choiceOrders && typeof full.choiceOrders === "object"
      ? (full.choiceOrders as Record<string, string[]>)
      : {};
  const answerMap = new Map(full.answers.map((a) => [a.questionId, a]));
  const displayLabels = ["A", "B", "C", "D"];

  const percent =
    full.totalQuestions > 0 && full.correctCount !== null
      ? Math.round((full.correctCount / full.totalQuestions) * 100)
      : 0;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <PageFadeIn className="space-y-5">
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
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                  {full.exam.subject}
                </span>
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
                        ? `Hết lượt hôm nay (${
                            currentExamSummary.attemptsUsedToday ?? 0
                          }/${
                            currentExamSummary.dailyMaxAttempts ??
                            currentExamSummary.maxAttempts
                          }) · Reset 00:00 ngày mai, mai làm tiếp`
                        : `Hôm nay còn ${currentExamSummary.remainingAttemptsToday}/${
                            currentExamSummary.dailyMaxAttempts ??
                            currentExamSummary.maxAttempts
                          } lượt làm bài`}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/student/exams/${full.exam.id}`}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
                >
                  Trang thông tin bài
                </Link>
                <Link
                  href="/student"
                  className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                >
                  Danh sách bài
                </Link>
              </div>
            </div>

            {effectiveCharacter.pet !== "pet_none" && (
              <div className="mt-4">
                <ExamPetCompanion
                  petKey={effectiveCharacter.pet}
                  petName={petItem?.name || "Thú cưng đồng hành"}
                  mood={resultPetMood}
                  message={resultPetMessage}
                  allowSleep={false}
                  variant="inline"
                />
              </div>
            )}

            {isEssayPending ? (
              <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-950">
                <Clock3 className="mx-auto h-8 w-8 text-amber-700 mb-2" />
                <div className="text-base font-bold">
                  Đã nộp bài thành công — Đang chờ giáo viên chấm &amp; chốt điểm Tự luận
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-amber-900 max-w-xl mx-auto">
                  Bài làm của bạn đã được ghi nhận (thời gian làm:{" "}
                  <strong>{formatDuration(full.durationSeconds)}</strong>). Theo quy định, điểm số từng phần, tổng điểm chính thức, đáp án đúng và phần giải thích sẽ hiển thị ngay sau khi giảng viên hoàn tất kiểm tra và chốt điểm Tự luận.
                </p>
              </div>
            ) : (
              <>
                <StudentResultStatsGrid
                  score={full.score ?? breakdown.totalScore}
                  correctCount={full.correctCount ?? breakdown.correctCount}
                  totalQuestions={full.totalQuestions}
                  percent={percent}
                  durationFormatted={formatDuration(full.durationSeconds)}
                />

                {(breakdown.sectionBreakdown.length > 1 ||
                  breakdown.sectionBreakdown.some(
                    (s) => s.type !== "MULTIPLE_CHOICE"
                  )) && (
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    {breakdown.sectionBreakdown.map((sec) => (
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
                Giáo viên cài đặt chỉ hiển thị đáp án đúng và giải thích sau thời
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
            <section className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">
                Xem lại từng câu hỏi và giải thích
              </h2>

              {orderedQuestions.map((q, idx) => {
                const ans = answerMap.get(q.id);

                if (q.questionType === "ESSAY") {
                  const essaySec = breakdown.sectionBreakdown.find(
                    (s) => s.type === "ESSAY"
                  );
                  const essayQsCount = orderedQuestions.filter(
                    (x) => x.questionType === "ESSAY"
                  ).length;
                  const maxPts =
                    essaySec && essayQsCount > 0
                      ? essaySec.maxPoints / essayQsCount
                      : 0;
                  const ratio =
                    ans?.manualScoreRatio !== null &&
                    ans?.manualScoreRatio !== undefined
                      ? ans.manualScoreRatio
                      : ans?.autoScoreRatio ?? 0;
                  const earned = Math.round(ratio * maxPts * 100) / 100;
                  const acceptable = Array.isArray(q.essayAcceptableAnswers)
                    ? (q.essayAcceptableAnswers as string[])
                    : [];

                  return (
                    <StaggerCard
                      key={q.id}
                      index={idx}
                      delayStepMs={45}
                      className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            Câu {idx + 1}: {q.content}
                          </span>
                          {q.essaySubtype && (
                            <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold text-purple-800">
                              {ESSAY_SUBTYPE_LABELS[q.essaySubtype]}
                            </span>
                          )}
                        </div>
                        <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-900">
                          Điểm: {earned}/{Math.round(maxPts * 100) / 100}đ
                        </span>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2 text-xs">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <div className="font-bold text-slate-700 mb-1">
                            Bài làm của bạn:
                          </div>
                          <div className="whitespace-pre-line text-slate-900">
                            {ans?.textAnswer?.trim() || "(Chưa trả lời)"}
                          </div>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-1">
                          <div className="font-bold text-emerald-900">
                            Đáp án mẫu:
                          </div>
                          <div className="text-slate-800">
                            {q.essaySampleAnswer || "—"}
                          </div>
                          {acceptable.length > 0 && (
                            <div className="text-[11px] text-slate-600">
                              Chấp nhận thêm: {acceptable.join(" | ")}
                            </div>
                          )}
                        </div>
                      </div>

                      {ans?.teacherFeedback && (
                        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950">
                          <strong>Nhận xét của giảng viên:</strong>{" "}
                          {ans.teacherFeedback}
                        </div>
                      )}

                      {q.explanation && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                          <strong>Giải thích:</strong> {q.explanation}
                        </div>
                      )}

                      <QuestionBugButton
                        examId={full.exam.id}
                        questionId={q.id}
                        attemptId={full.id}
                        questionNumber={idx + 1}
                        studentAnswerSummary={ans?.textAnswer || ""}
                      />
                    </StaggerCard>
                  );
                }

                if (q.questionType === "MATCHING") {
                  const pairs = Array.isArray(q.matchingPairs)
                    ? (q.matchingPairs as unknown as MatchingPairItem[])
                    : [];
                  const studentMap =
                    ans?.matchingAnswers &&
                    typeof ans.matchingAnswers === "object"
                      ? (ans.matchingAnswers as Record<string, string>)
                      : {};
                  const matchRes = computeMatchingRatio(
                    ans?.matchingAnswers,
                    pairs
                  );
                  const matchSec = breakdown.sectionBreakdown.find(
                    (s) => s.type === "MATCHING"
                  );
                  const matchQsCount = orderedQuestions.filter(
                    (x) => x.questionType === "MATCHING"
                  ).length;
                  const matchMaxPts =
                    matchSec && matchQsCount > 0
                      ? Math.round((matchSec.maxPoints / matchQsCount) * 100) / 100
                      : 0;
                  const matchEarnedPts =
                    Math.round(matchRes.ratio * matchMaxPts * 100) / 100;
                  const isOk =
                    matchRes.totalPairs > 0 &&
                    matchRes.matchedPairs === matchRes.totalPairs;

                  return (
                    <StaggerCard
                      key={q.id}
                      index={idx}
                      delayStepMs={45}
                      className={`rounded-2xl border bg-white p-5 shadow-sm space-y-3 ${
                        isOk ? "border-emerald-300" : "border-amber-300"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          Câu {idx + 1} (Matching): {q.content}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="whitespace-nowrap rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                            {`Đúng ${matchRes.matchedPairs}/${matchRes.totalPairs} cặp`}
                          </span>
                          {matchMaxPts > 0 && (
                            <span className="whitespace-nowrap rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-900">
                              {`Điểm: ${matchEarnedPts}/${matchMaxPts}đ`}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2 text-xs">
                        {pairs.map((p, pIdx) => {
                          const picked = studentMap[p.id] || "";
                          const ok =
                            picked.trim().toLowerCase() ===
                            p.right.trim().toLowerCase();
                          return (
                            <div
                              key={p.id}
                              className={`grid gap-2 rounded-xl border p-2.5 sm:grid-cols-[1.2fr_1.4fr_1.4fr_auto] sm:items-center ${
                                ok
                                  ? "border-emerald-300 bg-emerald-50 text-slate-900"
                                  : "border-red-200 bg-red-50 text-slate-900"
                              }`}
                            >
                              <div className="min-w-0 font-semibold break-words">
                                {pIdx + 1}. {p.left}
                              </div>
                              <div className="min-w-0 break-words">
                                Bạn chọn: <strong>{picked || "(Chưa chọn)"}</strong>
                              </div>
                              <div className="min-w-0 break-words">
                                Đáp án đúng: <strong>{p.right}</strong>
                              </div>
                              <div
                                className={`whitespace-nowrap sm:text-right font-bold ${
                                  ok ? "text-emerald-700" : "text-red-700"
                                }`}
                              >
                                {ok ? "✓ Đúng" : "✗ Sai"}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {q.explanation && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                          <strong>Giải thích:</strong> {q.explanation}
                        </div>
                      )}

                      <QuestionBugButton
                        examId={full.exam.id}
                        questionId={q.id}
                        attemptId={full.id}
                        questionNumber={idx + 1}
                        studentAnswerSummary={JSON.stringify(studentMap)}
                      />
                    </StaggerCard>
                  );
                }

                // Trắc nghiệm & Phần Nghe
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
                  correctIdx >= 0
                    ? displayLabels[correctIdx]
                    : q.correctOptionLabel;

                return (
                  <StaggerCard
                    key={q.id}
                    index={idx}
                    delayStepMs={45}
                    className={`rounded-2xl border bg-white p-5 shadow-sm ${
                      isCorrect ? "border-emerald-300" : "border-red-300"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-sm font-bold text-slate-900">
                        Câu {idx + 1}
                        {q.questionType === "LISTENING"
                          ? " (Phần Nghe)"
                          : q.questionType === "READING"
                          ? " (Phần Bài đọc)"
                          : ""}
                        : {q.content}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                          isCorrect
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {isCorrect ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Đúng</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Sai</span>
                          </>
                        )}
                      </span>
                    </div>

                    {q.questionType === "READING" && q.readingPassage && (
                      <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs leading-relaxed text-slate-800 whitespace-pre-line">
                        <div className="mb-1 font-bold text-emerald-900">
                          Đoạn văn bài đọc:
                        </div>
                        {q.readingPassage}
                      </div>
                    )}

                    {q.imageFileKey && (
                      <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/question-image?attemptId=${encodeURIComponent(
                            full.id
                          )}&questionId=${encodeURIComponent(q.id)}`}
                          alt={`Ảnh minh họa Câu ${idx + 1}`}
                          className="mx-auto max-h-60 w-auto rounded-lg object-contain"
                        />
                      </div>
                    )}

                    <div className="grid gap-2 sm:grid-cols-2 text-xs">
                      {orderedChoices.map((c, cIdx) => {
                        const label = displayLabels[cIdx] || c.label;
                        const isPicked = ans?.selectedChoiceId === c.id;
                        const isWrongPicked = isPicked && !c.isCorrect;

                        return (
                          <div
                            key={c.id}
                            className={`rounded-xl border p-3 ${
                              c.isCorrect
                                ? "border-emerald-400 bg-emerald-50 text-slate-900 font-semibold"
                                : isWrongPicked
                                ? "border-red-400 bg-red-50 text-slate-900 font-semibold"
                                : "border-slate-200 bg-slate-50 text-slate-700"
                            }`}
                          >
                            <span>
                              {c.content ? `${label}. ${c.content}` : `(${label})`}
                            </span>
                            {isPicked && (
                              <span
                                className={`ml-2 text-[11px] font-semibold underline ${
                                  isWrongPicked
                                    ? "text-red-700"
                                    : "text-emerald-700"
                                }`}
                              >
                                (Bạn chọn)
                              </span>
                            )}
                            {c.isCorrect && (
                              <span className="ml-2 text-[11px] font-bold text-emerald-700">
                                ✓ Đáp án đúng
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {!ans?.selectedChoiceId && (
                      <div className="mt-2 text-xs font-semibold text-red-700">
                        Bạn chưa chọn đáp án cho câu này. Đáp án đúng là{" "}
                        {correctLabel}.
                      </div>
                    )}

                    {q.explanation && (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                        <strong>Giải thích:</strong> {q.explanation}
                      </div>
                    )}

                    <QuestionBugButton
                      examId={full.exam.id}
                      questionId={q.id}
                      attemptId={full.id}
                      questionNumber={idx + 1}
                      studentAnswerSummary={
                        orderedChoices.find((c) => c.id === ans?.selectedChoiceId)
                          ?.content || ""
                      }
                    />
                  </StaggerCard>
                );
              })}
            </section>
          ) : null}
        </PageFadeIn>
      </main>
    </div>
  );
}
