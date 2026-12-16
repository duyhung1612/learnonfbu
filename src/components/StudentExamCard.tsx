"use client";

import Link from "next/link";
import {
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  PlayCircle,
  ShieldAlert,
  Shuffle,
  Users,
  Zap,
} from "lucide-react";
import {
  getAntiCheatModeLabel,
  getExamPublishStatusLabel,
  getRevealModeMeta,
  type StudentTodoBucket,
} from "@/lib/exam-meta";

export interface StudentExamCardData {
  id: string;
  title: string;
  subject: string;
  language: string;
  description: string | null;
  coverImageUrl: string;
  shareCode: string;
  creatorName: string;
  durationMinutes: number;
  maxAttempts: number;
  dailyMaxAttempts?: number;
  attemptsUsedToday?: number;
  remainingAttemptsToday?: number;
  extraAttempts?: number;
  isPremiumAttemptBoost?: boolean;
  isBatchExpired?: boolean;
  displayMode: "ALL_IN_ONE" | "ONE_BY_ONE";
  revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
  antiCheatMode: string;
  blockCopyPaste: boolean;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  isMiniTest: boolean;
  openAt: string | null;
  closeAt: string | null;
  status: string;
  questionCount: number;
  submittedCount: number;
  activeAttemptId: string | null;
  latestSubmittedId: string | null;
  bestScore: number | null;
  hasPendingEssayReview: boolean;
  classLabels: Array<{ code: string; name: string }>;
  classTotalStudents?: number;
  classCompletedCount?: number;
  peerStatsByClass?: Record<
    string,
    { totalStudents: number; completedStudents: number }
  >;
  todoBucket: StudentTodoBucket;
}

const TODO_BADGE_MAP: Record<
  StudentTodoBucket,
  { label: string; className: string }
> = {
  DO_NOW: {
    label: "Phải làm ngay",
    className: "bg-rose-600 text-white shadow-sm",
  },
  IN_PROGRESS: {
    label: "Đang làm dở",
    className: "bg-amber-500 text-white shadow-sm",
  },
  UPCOMING: {
    label: "Sắp làm",
    className: "bg-indigo-600 text-white shadow-sm",
  },
  DONE: {
    label: "Đã làm",
    className: "bg-emerald-600 text-white shadow-sm",
  },
  CLOSED: {
    label: "Đã đóng",
    className: "bg-slate-700 text-white shadow-sm",
  },
};

export function StudentExamCard({ exam }: { exam: StudentExamCardData }) {
  const revealMeta = getRevealModeMeta(exam.revealMode);
  const publishMeta = getExamPublishStatusLabel({
    status: exam.status,
    openAt: exam.openAt,
    closeAt: exam.closeAt,
  });
  const todoBadge = exam.isBatchExpired
    ? { label: "Hết hạn đợt", className: "bg-rose-700 text-white shadow-sm" }
    : TODO_BADGE_MAP[exam.todoBucket];
  const dailyMax = exam.dailyMaxAttempts ?? exam.maxAttempts;
  const usedToday = exam.attemptsUsedToday ?? 0;
  const remainingToday =
    exam.remainingAttemptsToday ?? Math.max(0, dailyMax - usedToday);
  const isExhaustedToday =
    !exam.isBatchExpired &&
    !publishMeta.isUpcoming &&
    !publishMeta.isClosed &&
    !exam.activeAttemptId &&
    remainingToday === 0;
  const canAttemptNow =
    !exam.isBatchExpired &&
    !publishMeta.isUpcoming &&
    !publishMeta.isClosed &&
    (Boolean(exam.activeAttemptId) || remainingToday > 0);

  return (
    <div
      data-testid={`student-exam-card-${exam.id}`}
      className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md"
    >
      <div>
        {/* Ảnh bìa bài kiểm tra + huy hiệu trực quan */}
        <div className="relative aspect-[16/7] w-full overflow-hidden bg-slate-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={exam.coverImageUrl}
            alt={`Ảnh bìa: ${exam.title}`}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-slate-950/35" />

          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-slate-900 backdrop-blur-xs">
                {exam.language}
              </span>
              {exam.subject !== exam.language && (
                <span className="rounded-full bg-slate-900/70 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                  {exam.subject}
                </span>
              )}
              {exam.isMiniTest && (
                <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/60 bg-slate-900/85 px-2 py-0.5 text-[10px] font-extrabold text-amber-300 backdrop-blur-xs">
                  <Zap className="h-3 w-3" />
                  Mini Test
                </span>
              )}
            </div>

            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${todoBadge.className}`}
            >
              {todoBadge.label}
            </span>
          </div>

          <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-white">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="rounded-md bg-slate-900/75 px-2 py-0.5 font-mono font-bold tracking-wide text-sky-200 backdrop-blur-xs">
                #{exam.shareCode}
              </span>
              {exam.classLabels.slice(0, 2).map((c) => (
                <span
                  key={c.code}
                  className="truncate max-w-[140px] rounded-md bg-white/20 px-2 py-0.5 font-semibold text-white backdrop-blur-xs"
                  title={`${c.code} — ${c.name}`}
                >
                  {c.code}
                </span>
              ))}
              {exam.classLabels.length > 2 && (
                <span className="rounded-md bg-white/20 px-1.5 py-0.5 font-semibold text-white">
                  +{exam.classLabels.length - 2}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Nội dung thông tin chi tiết */}
        <div className="p-5 pb-3 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${revealMeta.badgeTone}`}
            >
              {revealMeta.fullLabel}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${publishMeta.tone}`}
            >
              {publishMeta.label}
            </span>
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-900 line-clamp-2">
              <Link
                href={`/student/exams/${exam.id}`}
                className="hover:text-blue-700 transition-colors"
              >
                {exam.title}
              </Link>
            </h3>
            {exam.description && (
              <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                {exam.description}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <BookOpenCheck className="h-3.5 w-3.5 shrink-0 text-blue-600" />
              <span>
                <strong>{exam.questionCount}</strong> câu hỏi
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                <strong>{exam.durationMinutes}</strong> phút
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>
                Hôm nay <strong>{usedToday}/{dailyMax}</strong>
              </span>
            </span>
            {typeof exam.classTotalStudents === "number" &&
              exam.classTotalStudents > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                  <span>
                    Lớp:{" "}
                    <strong>
                      {exam.classCompletedCount ?? 0}/{exam.classTotalStudents}
                    </strong>{" "}
                    đã làm
                  </span>
                </span>
              )}
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200/70 pt-2 mt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="text-slate-600">Lượt còn lại hôm nay:</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    remainingToday === 0
                      ? "bg-rose-100 text-rose-800"
                      : remainingToday === 1
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {remainingToday === 0
                    ? "Hết lượt hôm nay · Reset 00:00 ngày mai"
                    : remainingToday === 1
                    ? "Còn 1 lượt hôm nay"
                    : `Còn ${remainingToday}/${dailyMax} lượt hôm nay`}
                </span>
              </span>
              {exam.isPremiumAttemptBoost && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  ★ Premium · {!exam.extraAttempts && dailyMax === 20 ? "20 lượt/ngày" : `${dailyMax} lượt/ngày`}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
              <ShieldAlert className="h-3 w-3 text-slate-500" />
              {getAntiCheatModeLabel(exam.antiCheatMode)}
            </span>
            {exam.shuffleQuestions && (
              <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                <Shuffle className="h-3 w-3" />
                Trộn câu
              </span>
            )}
            {exam.shuffleChoices && (
              <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                <Shuffle className="h-3 w-3" />
                Trộn đáp án
              </span>
            )}
            {exam.blockCopyPaste && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                <Lock className="h-3 w-3" />
                Khóa Copy
              </span>
            )}
          </div>

          {(exam.openAt || exam.closeAt || exam.bestScore !== null || exam.hasPendingEssayReview) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[11px] text-slate-500 space-x-2">
                {exam.openAt && (
                  <span>
                    Mở:{" "}
                    {new Date(exam.openAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </span>
                )}
                {exam.closeAt && (
                  <span>
                    Đóng:{" "}
                    {new Date(exam.closeAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </span>
                )}
              </div>

              {exam.bestScore !== null ? (
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  Điểm cao nhất của bạn: {exam.bestScore}/10
                </span>
              ) : exam.hasPendingEssayReview ? (
                <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                  Chờ GV chốt Tự luận
                </span>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Chân thẻ nút thao tác */}
      <div className="space-y-2 border-t border-slate-100 px-5 py-3.5 bg-slate-50/40">
        {isExhaustedToday && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
            Bạn đã hết lượt hôm nay — 00:00 ngày mai tự reset, mai làm tiếp nhé!
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canAttemptNow ? (
              <Link
                href={`/student/exams/${exam.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
              >
                <PlayCircle className="h-4 w-4" />
                {exam.activeAttemptId
                  ? "Tiếp tục làm bài"
                  : exam.submittedCount > 0
                  ? "Làm lại bài"
                  : "Vào làm bài"}
              </Link>
            ) : (
              <Link
                href={`/student/exams/${exam.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Xem thông tin &amp; bảng điểm lớp</span>
              </Link>
            )}

            {exam.latestSubmittedId && (
              <Link
                href={`/student/attempts/${exam.latestSubmittedId}/result`}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Xem kết quả gần nhất</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
