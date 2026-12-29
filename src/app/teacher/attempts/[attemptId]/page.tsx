import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { canTeacherManageExam } from "@/lib/exam-access";
import { finalizeAttempt } from "@/lib/attempt-service";
import {
  computeAttemptBreakdown,
  computeEffectiveAttemptDurationSeconds,
  computeMatchingRatio,
  formatDuration,
  getEffectiveEssayAnswerRatio,
  isAttemptHardExpired,
  resolveAttemptQuestionTimings,
  roundScore2,
} from "@/lib/grading";
import { MatchingPairItem } from "@/lib/parsers/types";
import { SECTION_LABELS } from "@/lib/exam-sections";
import {
  EssayGradingHistoryEntry,
  EssayGradingRow,
  TeacherEssayGraderClient,
} from "@/components/TeacherEssayGraderClient";
import {
  AttemptDetailTrashActions,
  type AttemptTrashInfo,
} from "@/components/AttemptTrashModals";
import { TeacherAttemptStudentHeading } from "@/components/TeacherAttemptStudentHeading";
import {
  formatTabEventTimestamp,
  formatTabLeaveDurationVerbose,
  formatTabSummaryDuration,
  summarizeTabSwitchLogs,
} from "@/lib/tab-switch-log";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Chi tiết & Chấm bài làm",
  description: "Chấm tự luận, rà soát đáp án và xem thống kê thời gian làm bài.",
  canonicalPath: "/teacher/submissions",
  noIndex: true,
});

export default async function TeacherAttemptDetailPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const { attemptId } = await params;

  const base = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      examId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
    },
  });
  if (!base) notFound();

  const access = await canTeacherManageExam({
    userId: user.id,
    role: user.role,
    examId: base.examId,
  });
  if (!access.allowed) redirect("/forbidden");

  if (!base.deletedAt && isAttemptHardExpired(base)) {
    await finalizeAttempt(base.id, "AUTO_SUBMITTED");
  }

  const full = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      student: {
        select: {
          fullName: true,
          username: true,
          nickname: true,
          enrollments: { include: { class: { select: { code: true } } } },
        },
      },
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
      audioPlays: true,
    },
  });
  if (!full) notFound();

  const deletedByUser = full.deletedById
    ? await prisma.user.findUnique({
        where: { id: full.deletedById },
        select: { fullName: true, username: true },
      })
    : null;
  const trashInfo: AttemptTrashInfo = {
    id: full.id,
    studentName: full.student.fullName,
    studentUsername: full.student.username,
    examTitle: full.exam.title,
    attemptNumber: full.attemptNumber,
    score:
      full.essayGradingStatus && full.essayGradingStatus !== "TEACHER_FINALIZED"
        ? null
        : full.score,
    essayGradingStatus: full.essayGradingStatus,
    status: full.status,
    submittedAt: full.submittedAt ? full.submittedAt.toISOString() : null,
    deletedAt: full.deletedAt ? full.deletedAt.toISOString() : null,
    deletedByName: deletedByUser
      ? `${deletedByUser.fullName} (${deletedByUser.username})`
      : null,
  };

  const answerMap = new Map(full.answers.map((a) => [a.questionId, a]));
  const audioPlayMap = new Map<string, number>();
  for (const p of full.audioPlays) {
    if (p.questionKey) {
      audioPlayMap.set(`${p.audioKey}:${p.questionKey}`, p.playCount);
    } else {
      audioPlayMap.set(p.audioKey, p.playCount);
    }
  }

  const breakdown = computeAttemptBreakdown({
    sections: full.exam.sections,
    questions: full.exam.questions,
    answers: full.answers,
  });

  const answeredWithTiming = full.answers.filter(
    (a) =>
      (Boolean(a.selectedChoiceId) || Boolean(a.textAnswer?.trim())) &&
      a.timeSpentSeconds > 0
  );
  const fastAnswerCount = full.answers.filter(
    (a) =>
      Boolean(a.selectedChoiceId) &&
      a.timeSpentSeconds > 0 &&
      a.timeSpentSeconds <= 5
  ).length;
  const effectiveDurationSeconds = computeEffectiveAttemptDurationSeconds({
    status: full.status,
    durationSeconds: full.durationSeconds,
    startedAt: full.startedAt,
    submittedAt: full.submittedAt,
    expiresAt: full.expiresAt,
  });

  const resolvedQuestionTimings = resolveAttemptQuestionTimings(
    effectiveDurationSeconds,
    full.exam.questions.map((q) => q.id),
    Object.fromEntries(full.answers.map((a) => [a.questionId, a.timeSpentSeconds]))
  );

  const avgQuestionSeconds =
    answeredWithTiming.length > 0 && !resolvedQuestionTimings.estimated
      ? Math.round(
          answeredWithTiming.reduce((sum, a) => sum + a.timeSpentSeconds, 0) /
            answeredWithTiming.length
        )
      : effectiveDurationSeconds && full.totalQuestions > 0
      ? Math.max(1, Math.round(effectiveDurationSeconds / full.totalQuestions))
      : null;
  const avgQuestionSecondsEstimated =
    resolvedQuestionTimings.estimated || answeredWithTiming.length === 0;

  const essayQuestions = full.exam.questions.filter(
    (q) => q.questionType === "ESSAY"
  );
  const essaySec = breakdown.sectionBreakdown.find((s) => s.type === "ESSAY");
  const essaySectionMaxPoints = roundScore2(
    essaySec ? essaySec.maxPoints : essayQuestions.length > 0 ? 2 : 0
  );
  const maxPerEssayQuestion =
    essayQuestions.length > 0 ? essaySectionMaxPoints / essayQuestions.length : 0;
  const maxPerEssayDisplay =
    Math.abs(roundScore2(maxPerEssayQuestion) - maxPerEssayQuestion) > 0.0001
      ? Number(maxPerEssayQuestion.toFixed(4))
      : roundScore2(maxPerEssayQuestion);

  const essayRows: EssayGradingRow[] = essayQuestions.map((q) => {
    const ans = answerMap.get(q.id);
    const acceptable = Array.isArray(q.essayAcceptableAnswers)
      ? (q.essayAcceptableAnswers as string[])
      : [];
    const { ratio: effectiveRatio, liveMatched: autoMatched } =
      getEffectiveEssayAnswerRatio({
        manualScoreRatio: ans?.manualScoreRatio,
        autoScoreRatio: ans?.autoScoreRatio,
        textAnswer: ans?.textAnswer,
        essaySampleAnswer: q.essaySampleAnswer,
        essayAcceptableAnswers: acceptable,
      });
    const rawEarned = effectiveRatio * maxPerEssayQuestion;
    const earnedDisplay =
      Math.abs(roundScore2(rawEarned) - rawEarned) > 0.0001
        ? Number(rawEarned.toFixed(4))
        : roundScore2(rawEarned);

    return {
      questionId: q.id,
      orderIndex: q.orderIndex,
      subtype: q.essaySubtype,
      content: q.content,
      promptHint: q.essayPromptHint,
      sampleAnswer: q.essaySampleAnswer,
      acceptableAnswers: acceptable,
      explanation: q.explanation,
      studentAnswer: ans?.textAnswer || "",
      autoMatched,
      essayStatus: ans?.essayStatus || null,
      initialRatio: effectiveRatio,
      initialPoints: earnedDisplay,
      maxPoints: maxPerEssayDisplay,
      maxPointsRaw: maxPerEssayQuestion,
      initialFeedback: ans?.teacherFeedback || "",
      timeSpentSeconds: ans?.timeSpentSeconds ?? 0,
    };
  });

  const nonEssayQuestions = full.exam.questions.filter(
    (q) => q.questionType !== "ESSAY"
  );

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <TeacherAttemptStudentHeading
            studentFullName={full.student.fullName}
            studentUsername={full.student.username}
            studentNickname={full.student.nickname}
            examTitle={full.exam.title}
            attemptNumber={full.attemptNumber}
            classCodes={full.student.enrollments.map((e) => e.class.code)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <AttemptDetailTrashActions
              attempt={trashInfo}
              examId={full.exam.id}
              canManage={access.canEdit}
              variant="button"
            />
            <Link
              href={`/teacher/exams/${full.exam.id}/results`}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              ← Quay lại bảng điểm
            </Link>
          </div>
        </div>

        <AttemptDetailTrashActions
          attempt={trashInfo}
          examId={full.exam.id}
          canManage={access.canEdit}
          variant="banner"
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">
              Tổng điểm
            </div>
            <div className="mt-1 text-2xl font-bold text-blue-700">
              {full.essayGradingStatus &&
              full.essayGradingStatus !== "TEACHER_FINALIZED" ? (
                <div className="space-y-0.5">
                  <span className="inline-block rounded-full border border-amber-200 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                    Chưa chốt tự luận
                  </span>
                  <div className="text-xs font-medium text-slate-600">
                    Tạm tính: {breakdown.totalScore}/10
                  </div>
                </div>
              ) : full.score !== null ? (
                `${full.score}/10`
              ) : (
                <span className="text-lg text-amber-700">
                  Chưa chốt (tạm {breakdown.totalScore}/10)
                </span>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">
              Số câu đúng
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {full.essayGradingStatus &&
              full.essayGradingStatus !== "TEACHER_FINALIZED"
                ? breakdown.correctCount
                : full.correctCount ?? breakdown.correctCount}
              /{full.totalQuestions}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">
              Tổng thời gian
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {formatDuration(effectiveDurationSeconds)}
            </div>
            {full.status === "IN_PROGRESS" && (
              <div className="mt-0.5 text-[11px] font-medium text-amber-700">
                Đang làm bài (tính đến hiện tại)
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">
              TB mỗi câu
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {avgQuestionSeconds !== null
                ? `${avgQuestionSecondsEstimated ? "~" : ""}${avgQuestionSeconds}s`
                : "—"}
            </div>
            {avgQuestionSeconds !== null && avgQuestionSecondsEstimated && (
              <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                ~ước tính chia đều (lượt cũ)
              </div>
            )}
            {fastAnswerCount > 0 && (
              <div className="mt-0.5 text-[11px] font-semibold text-amber-700">
                ⚡ {fastAnswerCount} câu chọn nhanh (≤ 5s)
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">
              Trạng thái bài
            </div>
            <div className="mt-1 text-sm font-bold text-slate-800">
              {full.status === "AUTO_SUBMITTED"
                ? "Tự nộp khi hết giờ"
                : full.status === "SUBMITTED"
                ? "Đã nộp bài"
                : "Đang làm"}
            </div>
            {full.essayGradingStatus && (
              <div className="mt-1 text-[11px] font-semibold text-purple-700">
                {full.essayGradingStatus === "TEACHER_FINALIZED"
                  ? "Tự luận: Đã chốt"
                  : "Tự luận: Chưa chốt (chờ GV duyệt)"}
              </div>
            )}
          </div>
        </div>

        {/* Lịch sử phiên làm bài: bắt đầu, các lần out/quay lại/vắng, nộp bài & hình thức nộp */}
        {(() => {
          const tabSummary = summarizeTabSwitchLogs(
            full.tabSwitchLogs,
            full.tabSwitchCount
          );
          const hasFlags =
            Array.isArray(full.antiCheatFlags) && full.antiCheatFlags.length > 0;
          const submitModeLabel =
            full.status === "AUTO_SUBMITTED"
              ? "Tự nộp do hết giờ"
              : full.status === "SUBMITTED"
              ? "Sinh viên bấm nộp"
              : "Đang làm bài";
          return (
            <div
              data-testid="teacher-attempt-tab-switch-card"
              className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-amber-950">
                  Lịch sử phiên làm bài &amp; Theo dõi out / rời trang
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                      full.status === "AUTO_SUBMITTED"
                        ? "bg-rose-100 text-rose-800"
                        : full.status === "SUBMITTED"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-blue-100 text-blue-800"
                    }`}
                  >
                    {submitModeLabel}
                  </span>
                  <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-900">
                    Số lần out / chuyển tab: {tabSummary.count} lần
                  </span>
                  <span className="rounded-full bg-white px-3 py-0.5 font-mono text-xs font-bold text-slate-800 border border-amber-200">
                    Tổng thời gian vắng:{" "}
                    {formatTabSummaryDuration({
                      totalDurationSeconds: tabSummary.totalDurationSeconds,
                      count: tabSummary.count,
                      eventCount: tabSummary.events.length,
                      unreturnedCount: tabSummary.unreturnedCount,
                    })}
                  </span>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-3 rounded-xl border border-amber-200/80 bg-white px-3.5 py-2.5 text-xs">
                <div>
                  <span className="text-slate-500 font-semibold">Bắt đầu lúc: </span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatTabEventTimestamp(full.startedAt.toISOString())}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-semibold">Nộp lúc: </span>
                  <span className="font-mono font-bold text-slate-900">
                    {full.submittedAt
                      ? formatTabEventTimestamp(full.submittedAt.toISOString())
                      : "Chưa nộp (đang làm)"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-semibold">Hình thức nộp: </span>
                  <span className="font-bold text-slate-900">{submitModeLabel}</span>
                </div>
              </div>

              {hasFlags && (
                <ul className="space-y-1 text-xs text-red-900">
                  {(
                    full.antiCheatFlags as Array<{
                      code: string;
                      severity: string;
                      message: string;
                    }>
                  ).map((fl, fIdx) => (
                    <li key={`${fl.code}-${fIdx}`} className="font-semibold">
                      {fl.severity === "RED" ? "🚨 " : "⚠️ "}
                      {fl.message}
                    </li>
                  ))}
                </ul>
              )}

              <p className="rounded-xl border border-amber-200/80 bg-white/80 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                Lưu ý bảo mật trình duyệt: web không biết sinh viên chuyển sang
                tab, ứng dụng hay trang web nào, và không ghi tên tab/trang khác.
                Hệ thống chỉ ghi nhận thời điểm rời trang, thời điểm quay lại và
                thời lượng rời trang.
              </p>

              {tabSummary.events.length > 0 ? (
                <div className="overflow-hidden rounded-xl border border-amber-200 bg-white">
                  <div className="divide-y divide-slate-200 md:hidden">
                    {tabSummary.events.map((ev, idx) => (
                      <div key={`m-${ev.id}-${idx}`} className="space-y-1.5 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">Lần {idx + 1}</span>
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-950">
                            Thời gian rời: {formatTabLeaveDurationVerbose(ev.durationSeconds)}
                          </span>
                        </div>
                        <div className="space-y-0.5 text-[11px] text-slate-700">
                          <div className="flex flex-wrap justify-between gap-x-2">
                            <span className="font-semibold text-slate-500">Rời lúc:</span>
                            <span className="font-mono text-slate-900 tabular-nums">
                              {formatTabEventTimestamp(ev.leftAt)}
                            </span>
                          </div>
                          <div className="flex flex-wrap justify-between gap-x-2">
                            <span className="font-semibold text-slate-500">Quay lại lúc:</span>
                            <span className="font-mono text-slate-800 tabular-nums">
                              {ev.returnedAt
                                ? formatTabEventTimestamp(ev.returnedAt)
                                : "Chưa ghi nhận quay lại"}
                            </span>
                          </div>
                          <div className="flex flex-wrap justify-between gap-x-2">
                            <span className="font-semibold text-slate-500">Ghi chú:</span>
                            <span className="min-w-0 break-words text-right text-slate-600">
                              {ev.reason}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block overflow-x-hidden">
                    <table className="w-full table-auto text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                        <tr>
                          <th className="px-2.5 py-2 whitespace-nowrap">Lần</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">Rời lúc</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">Quay lại lúc</th>
                          <th className="px-2.5 py-2 whitespace-nowrap">Thời gian rời</th>
                          <th className="px-2.5 py-2">Ghi chú</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {tabSummary.events.map((ev, idx) => (
                          <tr key={`${ev.id}-${idx}`}>
                            <td className="px-2.5 py-2 font-bold text-slate-800 whitespace-nowrap">
                              Lần {idx + 1}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-slate-800 whitespace-nowrap tabular-nums">
                              {formatTabEventTimestamp(ev.leftAt)}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                              {ev.returnedAt
                                ? formatTabEventTimestamp(ev.returnedAt)
                                : "Chưa ghi nhận quay lại"}
                            </td>
                            <td className="px-2.5 py-2 font-mono font-bold text-amber-900 whitespace-nowrap tabular-nums">
                              {formatTabLeaveDurationVerbose(ev.durationSeconds)}
                            </td>
                            <td className="px-2.5 py-2 break-words text-slate-600">{ev.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div
                    data-testid="teacher-attempt-tab-switch-footer"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950"
                  >
                    <span className="font-bold">
                      Tổng số lần chuyển tab: {tabSummary.count} lần
                      {tabSummary.unreturnedCount > 0
                        ? ` (${tabSummary.unreturnedCount} lần chưa quay lại)`
                        : ""}
                    </span>
                    <span className="font-mono font-bold">
                      Tổng thời gian chuyển tab:{" "}
                      {formatTabSummaryDuration({
                        totalDurationSeconds: tabSummary.totalDurationSeconds,
                        count: tabSummary.count,
                        eventCount: tabSummary.events.length,
                        unreturnedCount: tabSummary.unreturnedCount,
                        verbose: true,
                      })}
                    </span>
                  </div>
                  {tabSummary.count > tabSummary.events.length && (
                    <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600">
                      Có {tabSummary.count - tabSummary.events.length} lần chuyển
                      tab trước đó chưa lưu mốc giờ chi tiết.
                    </div>
                  )}
                </div>
              ) : (
                tabSummary.count > 0 && (
                  <div
                    data-testid="teacher-attempt-tab-switch-footer"
                    className="rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 space-y-1"
                  >
                    <p className="text-slate-600">
                      Lượt làm cũ này chỉ lưu tổng số lần chuyển tab, chưa có mốc
                      thời gian chi tiết từng lần.
                    </p>
                    <p className="font-bold text-amber-950">
                      Tổng số lần chuyển tab: {tabSummary.count} lần · Tổng thời
                      gian chuyển tab:{" "}
                      {formatTabSummaryDuration({
                        totalDurationSeconds: tabSummary.totalDurationSeconds,
                        count: tabSummary.count,
                        eventCount: tabSummary.events.length,
                        unreturnedCount: tabSummary.unreturnedCount,
                        verbose: true,
                      })}
                    </p>
                  </div>
                )
              )}
            </div>
          );
        })()}

        {/* Thống kê điểm tách riêng từng phần */}
        {breakdown.sectionBreakdown.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {breakdown.sectionBreakdown.map((sec) => (
              <div
                key={sec.type}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="text-xs font-bold text-slate-500">
                  {SECTION_LABELS[sec.type]}
                </div>
                <div className="mt-1 text-lg font-bold text-slate-900">
                  {sec.earnedPoints} / {sec.maxPoints}đ
                </div>
                <div className="text-[11px] text-slate-500">
                  Đạt {sec.correctCount}/{sec.totalQuestions} câu
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Khung chấm & chốt Tự luận */}
        {essayRows.length > 0 &&
          (full.deletedAt ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
              Lượt làm bài đang nằm trong thùng rác. Vui lòng bấm{" "}
              <strong>Khôi phục</strong> ở phía trên trước khi chấm và chốt điểm
              Tự luận.
            </div>
          ) : (
            <TeacherEssayGraderClient
              attemptId={full.id}
              essayGradingStatus={full.essayGradingStatus}
              userRole={user.role}
              essaySectionMaxPoints={essaySectionMaxPoints}
              essayGradingHistory={
                Array.isArray(full.essayGradingHistory)
                  ? (full.essayGradingHistory as unknown as EssayGradingHistoryEntry[])
                  : []
              }
              rows={essayRows}
            />
          ))}

        {/* Các phần Trắc nghiệm, Bài đọc, Nghe, Matching */}
        <div className="space-y-4">
          {nonEssayQuestions.map((q) => {
            const ans = answerMap.get(q.id);
            const spent = ans?.timeSpentSeconds ?? 0;
            const isFastGuess =
              Boolean(ans?.selectedChoiceId) && spent > 0 && spent <= 5;
            const listenCount = q.audioFileKey
              ? audioPlayMap.get(`${q.audioFileKey}:${q.id}`) ??
                audioPlayMap.get(q.audioFileKey) ??
                0
              : null;

            if (q.questionType === "MATCHING") {
              const pairs = Array.isArray(q.matchingPairs)
                ? (q.matchingPairs as unknown as MatchingPairItem[])
                : [];
              const studentMap =
                ans?.matchingAnswers && typeof ans.matchingAnswers === "object"
                  ? (ans.matchingAnswers as Record<string, string>)
                  : {};
              const matchRes = computeMatchingRatio(
                ans?.matchingAnswers,
                pairs
              );
              const matchSec = breakdown.sectionBreakdown.find(
                (s) => s.type === "MATCHING"
              );
              const matchQsCount = full.exam.questions.filter(
                (x) => x.questionType === "MATCHING"
              ).length;
              const matchMaxPts =
                matchSec && matchQsCount > 0
                  ? Number((matchSec.maxPoints / matchQsCount).toFixed(4))
                  : 0;
              const matchEarnedPts = Number(
                (matchRes.ratio * matchMaxPts).toFixed(4)
              );
              const perPairPts =
                pairs.length > 0
                  ? Number((matchMaxPts / pairs.length).toFixed(4))
                  : 0;
              const isAllCorrect =
                matchRes.totalPairs > 0 &&
                matchRes.matchedPairs === matchRes.totalPairs;

              return (
                <div
                  key={q.id}
                  className={`rounded-2xl border bg-white p-5 shadow-sm ${
                    isAllCorrect ? "border-emerald-300" : "border-amber-300"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-sm font-bold text-slate-900">
                      Câu {q.orderIndex} (Matching): {q.content}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-900">
                        {`Đúng ${matchRes.matchedPairs}/${matchRes.totalPairs} cặp`}
                      </span>
                      {matchMaxPts > 0 && (
                        <span className="rounded-full bg-blue-100 px-3 py-0.5 text-xs font-bold text-blue-900">
                          {`Điểm: ${matchEarnedPts}/${matchMaxPts}đ${
                            perPairPts > 0 ? ` (${perPairPts}đ/cặp)` : ""
                          }`}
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
                          className={`grid gap-2 rounded-xl border p-2.5 sm:grid-cols-3 ${
                            ok
                              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                              : "border-red-200 bg-red-50 text-red-950"
                          }`}
                        >
                          <div className="font-semibold">
                            {pIdx + 1}. {p.left}
                          </div>
                          <div>
                            SV chọn: <strong>{picked || "—"}</strong>
                          </div>
                          <div>
                            Đáp án đúng: <strong>{p.right}</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            const isCorrect = Boolean(ans?.isCorrect);
            return (
              <div
                key={q.id}
                className={`rounded-2xl border bg-white p-5 shadow-sm ${
                  isCorrect ? "border-emerald-300" : "border-red-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-bold text-slate-900">
                    Câu {q.orderIndex}
                    {q.questionType === "LISTENING"
                      ? " (Phần Nghe)"
                      : q.questionType === "READING"
                      ? " (Phần Bài đọc)"
                      : ""}
                    : {q.content}
                  </span>
                  <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                    {q.questionType === "LISTENING" && listenCount !== null && (
                      <span
                        title="Số lần sinh viên đã bật file nghe này"
                        className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800"
                      >
                        {`🔊 Đã nghe: ${listenCount}/2 lượt`}
                      </span>
                    )}
                    {spent > 0 && (
                      <span
                        title="Thời gian sinh viên dành cho câu hỏi này"
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isFastGuess
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {isFastGuess
                          ? `⚡ Chọn nhanh: ${spent}s`
                          : `Thời gian: ${
                              spent >= 60
                                ? `${Math.floor(spent / 60)}p ${spent % 60}s`
                                : `${spent}s`
                            }`}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                        isCorrect
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {isCorrect ? "Đúng" : "Sai"}
                    </span>
                  </div>
                </div>

                {q.imageFileKey && (
                  <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/question-image?attemptId=${encodeURIComponent(
                        full.id
                      )}&questionId=${encodeURIComponent(q.id)}`}
                      alt={`Ảnh minh họa Câu ${q.orderIndex}`}
                      className="mx-auto max-h-56 w-auto rounded-lg object-contain"
                    />
                  </div>
                )}

                <div className="grid gap-2 sm:grid-cols-2 text-xs mt-3">
                  {q.choices.map((c) => {
                    const isPicked = ans?.selectedChoiceId === c.id;
                    return (
                      <div
                        key={c.id}
                        className={`rounded-xl border p-2.5 ${
                          c.isCorrect
                            ? "border-emerald-400 bg-emerald-50 text-emerald-950 font-semibold"
                            : isPicked
                            ? "border-red-400 bg-red-50 text-red-950 font-semibold"
                            : "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        <span>
                          {c.content
                            ? `${c.label}. ${c.content}`
                            : `(${c.label})`}
                        </span>
                        {isPicked && (
                          <span className="ml-2 text-[11px] underline">
                            (Sinh viên chọn)
                          </span>
                        )}
                        {c.isCorrect && (
                          <span className="ml-2 text-[11px] font-bold">
                            ✓ Đáp án đúng
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {q.explanation && (
                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 border border-slate-200 whitespace-pre-line">
                    <strong>Giải thích:</strong> {q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
