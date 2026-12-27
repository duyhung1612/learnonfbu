"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { prefetchRouteOnce } from "@/lib/route-prefetch";
import {
  AlertTriangle,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  GitCompareArrows,
  GraduationCap,
  Headphones,
  Layers,
  Lock,
  PenTool,
  PlayCircle,
  RotateCcw,
} from "lucide-react";
import {
  formatDailyRemainingText,
  formatVietnamResetShortDate,
} from "@/lib/daily-attempts";
import {
  getExamPublishStatusLabel,
  type StudentTodoBucket,
} from "@/lib/exam-meta";
import type { QuestionKind } from "@/lib/parsers/types";
import {
  extractUnitFromExamTitle,
  type StudentExamUnitInfo,
} from "@/lib/student-skill-nav";
import {
  ExamTicketSeasonalBackdrop,
  SeasonalTicketChip,
  type ExamTicketSeasonTheme,
} from "./ExamTicketSeasonalArt";
import { Christmas3DTreeSvg } from "./Christmas3DTreeSvg";

export type { ExamTicketSeasonTheme };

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
  dailyResetAt?: string | null;
  overLimitToday?: boolean;
  extraAttempts?: number;
  isPremiumAttemptBoost?: boolean;
  isBatchExpired?: boolean;
  batchExpiresAt?: string | null;
  seasonalTheme?: ExamTicketSeasonTheme;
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
  sectionTypes?: string[];
  questionCountsByType?: Partial<Record<QuestionKind, number>>;
  unitSummaries?: StudentExamUnitInfo[];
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

type PrimaryTicketSkill = QuestionKind | "BALANCED";

const FIVE_SKILLS_SHORT: ReadonlyArray<{
  key: QuestionKind;
  shortLabel: string;
}> = [
  { key: "MULTIPLE_CHOICE", shortLabel: "Trắc nghiệm" },
  { key: "ESSAY", shortLabel: "Tự luận" },
  { key: "LISTENING", shortLabel: "Nghe" },
  { key: "MATCHING", shortLabel: "Nối" },
  { key: "READING", shortLabel: "Đọc" },
];

const SKILL_COLUMN_LABEL: Record<PrimaryTicketSkill, string> = {
  MULTIPLE_CHOICE: "Trắc nghiệm",
  ESSAY: "Tự luận",
  LISTENING: "Luyện nghe",
  MATCHING: "Nối cặp",
  READING: "Đọc hiểu",
  BALANCED: "Đề tổng hợp",
};

function renderPrimarySkillIcon(skill: PrimaryTicketSkill, className: string) {
  switch (skill) {
    case "ESSAY":
      return <PenTool className={className} />;
    case "LISTENING":
      return <Headphones className={className} />;
    case "MATCHING":
      return <GitCompareArrows className={className} />;
    case "READING":
      return <BookOpen className={className} />;
    case "BALANCED":
      return <Layers className={className} />;
    case "MULTIPLE_CHOICE":
    default:
      return <BookOpenCheck className={className} />;
  }
}

function resolvePrimarySkill(exam: StudentExamCardData): PrimaryTicketSkill {
  const counts = exam.questionCountsByType ?? {};
  const sectionSet = new Set(exam.sectionTypes ?? []);
  const activeParts = FIVE_SKILLS_SHORT.map((s) => {
    const count = counts[s.key] ?? 0;
    const active = count > 0 || (exam.questionCount > 0 && sectionSet.has(s.key));
    return { ...s, count, active };
  }).filter((p) => p.active);

  if (activeParts.length >= 4) {
    return "BALANCED";
  }
  if (activeParts.length === 0) {
    const fallbackText = `${exam.title} ${exam.subject}`.toLowerCase();
    if (/nghe|listening/.test(fallbackText)) {
      return "LISTENING";
    }
    if (/tự luận|writing|essay/.test(fallbackText)) {
      return "ESSAY";
    }
    if (/đọc|reading/.test(fallbackText)) {
      return "READING";
    }
    if (/nối|matching/.test(fallbackText)) {
      return "MATCHING";
    }
    return "MULTIPLE_CHOICE";
  }

  const top = [...activeParts].sort((a, b) => b.count - a.count)[0];
  return top.key;
}

function resolveUnitDisplay(exam: StudentExamCardData): {
  badgeTitle: string;
  subCode: string;
} {
  const fromTitle = extractUnitFromExamTitle(exam.title);
  if (fromTitle) {
    return {
      badgeTitle: fromTitle.label.toUpperCase(),
      subCode: `#${exam.shareCode}`,
    };
  }
  const explicitUnit = exam.unitSummaries?.find((u) => u.isExplicitUnit);
  if (explicitUnit) {
    return {
      badgeTitle: explicitUnit.label.toUpperCase(),
      subCode: `#${exam.shareCode}`,
    };
  }
  if (exam.isMiniTest) {
    return { badgeTitle: "MINI TEST", subCode: `#${exam.shareCode}` };
  }
  if (exam.revealMode === "PRACTICE_IMMEDIATE") {
    return { badgeTitle: "ÔN TẬP", subCode: `#${exam.shareCode}` };
  }
  if (exam.revealMode === "EXAM_AFTER_CLOSE") {
    return { badgeTitle: "KIỂM TRA", subCode: `#${exam.shareCode}` };
  }
  return { badgeTitle: "PHIẾU THI", subCode: `#${exam.shareCode}` };
}

export function StudentExamCard({
  exam,
  seasonalThemeOverride,
}: {
  exam: StudentExamCardData;
  seasonalThemeOverride?: ExamTicketSeasonTheme;
}) {
  const router = useRouter();
  const cardRef = useRef<HTMLElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isFinePointer, setIsFinePointer] = useState<boolean>(false);
  const [prefersReduced, setPrefersReduced] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const pointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const reduced =
        motionQuery.matches ||
        document.documentElement.dataset.reduceMotion === "true";
      setPrefersReduced(reduced);
      setIsFinePointer(
        pointerQuery.matches && !reduced && window.innerWidth >= 768
      );
    };
    sync();
    pointerQuery.addEventListener("change", sync);
    motionQuery.addEventListener("change", sync);
    window.addEventListener("resize", sync);
    window.addEventListener("fbu-motion-change", sync);
    let id: number | null = null;
    const stopClock = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const startClock = () => {
      if (id !== null || document.visibilityState !== "visible") return;
      id = window.setInterval(() => {
        if (document.visibilityState === "visible") setNowMs(Date.now());
      }, 60000);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
        startClock();
      } else {
        stopClock();
      }
    };
    startClock();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      pointerQuery.removeEventListener("change", sync);
      motionQuery.removeEventListener("change", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("fbu-motion-change", sync);
      document.removeEventListener("visibilitychange", onVis);
      stopClock();
    };
  }, []);

  const primarySkill = useMemo(() => resolvePrimarySkill(exam), [exam]);
  const unitInfo = useMemo(() => resolveUnitDisplay(exam), [exam]);
  const publishMeta = getExamPublishStatusLabel({
    status: exam.status,
    openAt: exam.openAt,
    closeAt: exam.closeAt,
    now: new Date(nowMs),
  });

  const dailyMax = exam.dailyMaxAttempts ?? exam.maxAttempts;
  const usedToday = exam.attemptsUsedToday ?? 0;
  const remainingToday =
    exam.remainingAttemptsToday ?? Math.max(0, dailyMax - usedToday);
  const resetShortDate = exam.dailyResetAt
    ? formatVietnamResetShortDate(exam.dailyResetAt)
    : "";
  const resetHintText = resetShortDate
    ? `Reset 00:00 ngày ${resetShortDate} (giờ VN)`
    : "Reset 00:00 giờ VN";

  const isLocked =
    Boolean(exam.isBatchExpired) || publishMeta.isClosed || publishMeta.isUpcoming;
  const isExhaustedToday =
    !isLocked && !exam.activeAttemptId && remainingToday === 0;
  const canAttemptNow =
    !isLocked && (Boolean(exam.activeAttemptId) || remainingToday > 0);

  const effectiveDeadlineIso = exam.closeAt || exam.batchExpiresAt || null;
  const deadlineMs = effectiveDeadlineIso ? Date.parse(effectiveDeadlineIso) : NaN;
  const isExpiringSoon =
    !isLocked &&
    Number.isFinite(deadlineMs) &&
    deadlineMs > nowMs &&
    deadlineMs - nowMs <= 72 * 3600 * 1000;

  const primaryStatusMeta = useMemo(() => {
    if (isLocked) {
      const reason = exam.isBatchExpired
        ? "Khóa · Hết hạn đợt"
        : publishMeta.isClosed
        ? "Khóa · Đã đóng"
        : "Khóa · Sắp mở";
      return {
        code: "LOCKED",
        label: reason,
        badgeCls: "border-slate-300 bg-slate-100 text-slate-800",
      };
    }
    if (exam.activeAttemptId) {
      return {
        code: "IN_PROGRESS",
        label: "Làm dở · Tiếp tục",
        badgeCls: "border-amber-300 bg-amber-100 text-amber-900",
      };
    }
    if (isExhaustedToday) {
      return {
        code: "EXHAUSTED",
        label: "Hết lượt hôm nay",
        badgeCls: "border-rose-300 bg-rose-100 text-rose-800",
      };
    }
    if (exam.bestScore !== null) {
      if (exam.bestScore >= 5) {
        return {
          code: "PASSED",
          label: "Đạt",
          badgeCls: "border-emerald-300 bg-emerald-100 text-emerald-800",
        };
      }
      return {
        code: "NEEDS_PRACTICE",
        label: "Cần luyện",
        badgeCls: "border-orange-300 bg-orange-100 text-orange-900",
      };
    }
    if (exam.submittedCount > 0) {
      return {
        code: "SUBMITTED",
        label: exam.hasPendingEssayReview
          ? "Chờ chốt tự luận"
          : `Đã nộp ${exam.submittedCount} lần`,
        badgeCls: "border-indigo-300 bg-indigo-100 text-indigo-800",
      };
    }
    return {
      code: "NOT_STARTED",
      label: "Chưa làm",
      badgeCls: "border-sky-300 bg-sky-100 text-sky-900",
    };
  }, [
    exam.activeAttemptId,
    exam.bestScore,
    exam.hasPendingEssayReview,
    exam.isBatchExpired,
    exam.submittedCount,
    isExhaustedToday,
    isLocked,
    publishMeta.isClosed,
  ]);

  const scoreRingCircumference = 163.36;
  const clampedScore =
    exam.bestScore !== null
      ? Math.max(0, Math.min(10, exam.bestScore))
      : 0;
  const scoreRingOffset =
    exam.bestScore !== null
      ? Number(
          (scoreRingCircumference * (1 - clampedScore / 10)).toFixed(2)
        )
      : scoreRingCircumference;

  const scoreSummaryMeta = useMemo(() => {
    if (exam.bestScore !== null) {
      return exam.bestScore >= 5
        ? { label: "Đạt yêu cầu", cls: "text-emerald-200" }
        : { label: "Cần luyện thêm", cls: "text-amber-200" };
    }
    if (exam.hasPendingEssayReview) {
      return { label: "Chờ chấm tự luận", cls: "text-indigo-100" };
    }
    if (exam.submittedCount > 0) {
      return { label: "Chưa có điểm", cls: "text-white" };
    }
    return { label: "Chưa làm bài", cls: "text-white" };
  }, [exam.bestScore, exam.hasPendingEssayReview, exam.submittedCount]);

  const activeSeason: ExamTicketSeasonTheme =
    seasonalThemeOverride !== undefined
      ? seasonalThemeOverride
      : exam.seasonalTheme ?? null;
  const isChristmasScene = activeSeason === "christmas";

  function handleMouseMove(e: React.MouseEvent<HTMLElement>) {
    if (!isFinePointer || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const rxRel = (e.clientX - rect.left) / rect.width;
    const ryRel = (e.clientY - rect.top) / rect.height;
    const ry = ((rxRel - 0.5) * 3.6).toFixed(2);
    const rx = (-(ryRel - 0.5) * 3).toFixed(2);
    cardRef.current.style.transform = `perspective(1100px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`;
    if (spotlightRef.current) {
      const mx = Math.round(rxRel * 100);
      const my = Math.round(ryRel * 100);
      spotlightRef.current.style.opacity = "1";
      spotlightRef.current.style.background = exam.isPremiumAttemptBoost
        ? `radial-gradient(300px circle at ${mx}% ${my}%, rgba(245, 158, 11, 0.22), transparent 72%)`
        : `radial-gradient(280px circle at ${mx}% ${my}%, rgba(99, 102, 241, 0.14), transparent 72%)`;
    }
  }

  function handleMouseLeave() {
    if (cardRef.current) {
      cardRef.current.style.transform =
        "perspective(1100px) rotateX(0deg) rotateY(0deg) translateY(0px)";
    }
    if (spotlightRef.current) {
      spotlightRef.current.style.opacity = "0";
    }
  }

  const deadlineText = effectiveDeadlineIso
    ? new Date(effectiveDeadlineIso).toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : exam.openAt
    ? `Mở ${new Date(exam.openAt).toLocaleDateString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      })}`
    : null;

  const primaryBtnLabel = exam.activeAttemptId
    ? "Tiếp tục"
    : exam.submittedCount > 0
    ? "Làm lại"
    : "Làm bài";

  const classLineText = exam.classLabels
    .map((c) => (c.name && c.name !== c.code ? `${c.code} · ${c.name}` : c.code))
    .join(" · ");

  const examHref = `/student/exams/${exam.id}`;
  const resultHref = exam.latestSubmittedId
    ? `/student/attempts/${exam.latestSubmittedId}/result`
    : null;

  return (
    <article
      ref={cardRef}
      data-testid={`student-exam-card-${exam.id}`}
      data-skill-theme={primarySkill}
      data-ticket-status={primaryStatusMeta.code}
      data-season-theme={activeSeason ?? "default"}
      onMouseEnter={() => prefetchRouteOnce(router, examHref)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`fbu-et-ticket fbu-et-skill-${primarySkill} ${
        activeSeason ? `fbu-et-ticket-season-${activeSeason}` : ""
      } ${
        exam.isPremiumAttemptBoost ? "fbu-et-ticket-premium" : ""
      } group relative flex w-full flex-col overflow-hidden rounded-2xl border-2 md:flex-row`}
    >
      {/* Vệt sáng lướt & ánh sáng theo chuột */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit]"
      >
        <div className="fbu-et-sheen-sweep absolute inset-y-0 -left-1/3 w-2/3" />
      </div>
      {isFinePointer && (
        <div
          ref={spotlightRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] opacity-0 transition-opacity duration-200"
        />
      )}

      {/* 1. CỘT TRÁI: SỐ UNIT, BIỂU TƯỢNG DẠNG BÀI (SÁNG GỌN) */}
      <div
        data-testid="ticket-left-column"
        className="fbu-et-left-col relative z-20 flex shrink-0 flex-row items-center justify-between gap-2.5 border-b px-4 py-3 md:w-[132px] md:flex-col md:justify-center md:border-r md:border-b-0 md:px-3 md:py-4"
      >
        <div className="flex items-center gap-2.5 md:flex-col md:gap-2">
          <div className="fbu-et-icon-badge flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs">
            {renderPrimarySkillIcon(primarySkill, "h-5 w-5")}
          </div>

          <div className="min-w-0 md:text-center">
            <span
              data-testid="ticket-unit-badge"
              className="fbu-et-unit-pill inline-flex items-center rounded-lg border px-2 py-0.5 font-mono text-[11px] font-extrabold tracking-wide"
            >
              {unitInfo.badgeTitle}
            </span>
            <div className="fbu-et-left-col-label mt-1 text-[11px] font-bold text-slate-700 break-words">
              {SKILL_COLUMN_LABEL[primarySkill]}
            </div>
          </div>
        </div>

        <span className="font-mono text-[11px] font-bold text-slate-500">
          {unitInfo.subCode}
        </span>
      </div>

      {/* 2. ĐOẠN GIỮA DÀI NHẤT: NỀN TRANG TRÍ CHÍNH THEO MÙA + HỌA TIẾT LỚN PHỦ NỀN + LỚP SÁNG MỜ RÕ ĐỌC */}
      <div
        data-testid="ticket-center-body"
        className={`fbu-et-season-bg-${activeSeason ?? "default"} relative z-20 flex min-w-0 flex-1 flex-col justify-center overflow-hidden p-2.5 sm:p-3.5 ${
          isChristmasScene ? "md:py-2.5 md:pr-2" : ""
        }`}
      >
        <ExamTicketSeasonalBackdrop
          season={activeSeason}
          reducedMotion={prefersReduced}
        />

        <div
          className={
            isChristmasScene
              ? "relative z-10 flex w-full flex-col gap-2 md:flex-row md:items-stretch md:gap-2.5"
              : "relative z-10 w-full"
          }
        >
          {/* Lớp sáng mờ rõ đọc đặt chữ nổi trên nền họa tiết */}
          <div
            data-testid="ticket-frosted-surface"
            className={`${
              isChristmasScene
                ? "fbu-et-frosted-christmas md:min-w-0 md:flex-1"
                : activeSeason
                ? "fbu-et-frosted-card"
                : "fbu-et-frosted-default"
            } @container relative z-10 flex flex-col justify-between gap-3 rounded-xl px-4 py-3.5 sm:px-5 sm:py-4`}
          >
            {/* Hàng trên cùng: trạng thái chính bên trái + nhãn mùa gọn góc phải */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-testid="ticket-primary-status"
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${primaryStatusMeta.badgeCls}`}
                >
                  {primaryStatusMeta.code === "LOCKED" && (
                    <Lock className="h-3 w-3 shrink-0" />
                  )}
                  {primaryStatusMeta.code === "PASSED" && (
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                  )}
                  <span>{primaryStatusMeta.label}</span>
                </span>

                {isExpiringSoon && (
                  <span
                    data-testid="ticket-expiring-badge"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-orange-300 bg-orange-100 px-2.5 py-0.5 text-[11px] font-extrabold text-orange-900"
                  >
                    <AlertTriangle className="h-3 w-3 shrink-0 text-orange-600" />
                    <span>Sắp hết hạn</span>
                  </span>
                )}
              </div>

              {activeSeason && (
                <div className="ml-auto shrink-0">
                  <SeasonalTicketChip season={activeSeason} />
                </div>
              )}
            </div>

            {/* Nhóm lớp học + tên đề rõ thứ bậc */}
            <div className="space-y-1">
              {exam.classLabels.length > 0 && (
                <div
                  title={classLineText}
                  className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-medium text-slate-600"
                >
                  <GraduationCap className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="min-w-0 truncate">
                    {exam.classLabels.map((c, idx) => (
                      <span key={`${c.code}-${idx}`}>
                        {idx > 0 && (
                          <span className="mx-1.5 text-slate-300">·</span>
                        )}
                        <span className="font-mono font-bold text-slate-700">
                          {c.code}
                        </span>
                        {c.name && c.name !== c.code && (
                          <span> · {c.name}</span>
                        )}
                      </span>
                    ))}
                  </span>
                </div>
              )}

              <h3 className="text-base font-extrabold leading-snug tracking-tight break-words [overflow-wrap:anywhere] sm:text-xl">
                <Link
                  href={`/student/exams/${exam.id}`}
                  title={exam.title}
                  className="fbu-et-title transition-colors"
                >
                  {exam.title}
                </Link>
              </h3>
            </div>

            {/* 3 ô thông số không lặp lại điểm/lượt ở cuống phải */}
            <div className="grid grid-cols-2 gap-2 @[420px]:grid-cols-3">
              <div className="fbu-et-stat-chip flex min-w-0 flex-col justify-center rounded-xl px-2.5 py-2">
                <div className="flex items-center gap-1 text-[10px] font-semibold leading-none text-slate-500">
                  <BookOpenCheck className="h-3 w-3 shrink-0 text-blue-600" />
                  <span className="truncate">Số câu</span>
                </div>
                <div className="mt-1 truncate text-[13px] font-extrabold leading-tight tabular-nums">
                  {exam.questionCount} câu
                </div>
              </div>

              <div className="fbu-et-stat-chip flex min-w-0 flex-col justify-center rounded-xl px-2.5 py-2">
                <div className="flex items-center gap-1 text-[10px] font-semibold leading-none text-slate-500">
                  <Clock className="h-3 w-3 shrink-0 text-amber-600" />
                  <span className="truncate">Thời gian</span>
                </div>
                <div className="mt-1 truncate text-[13px] font-extrabold leading-tight tabular-nums">
                  {exam.durationMinutes} phút
                </div>
              </div>

              <div className="fbu-et-stat-chip col-span-2 flex min-w-0 flex-col justify-center rounded-xl px-2.5 py-2 @[420px]:col-span-1">
                <div className="flex items-center gap-1 text-[10px] font-semibold leading-none text-slate-500">
                  <Eye className="h-3 w-3 shrink-0 text-indigo-600" />
                  <span className="truncate">Chế độ</span>
                </div>
                <div className="mt-1 truncate text-[13px] font-extrabold leading-tight">
                  {exam.revealMode === "PRACTICE_IMMEDIATE"
                    ? "Ôn tập"
                    : exam.revealMode === "EXAM_AFTER_CLOSE"
                    ? "Kiểm tra chặt"
                    : "Kiểm tra"}
                </div>
              </div>
            </div>

            {/* Chỉ hiện hạn nộp khi đề có đặt hạn */}
            {deadlineText && (
              <div className="flex flex-wrap items-center gap-1 text-[11px] font-medium text-slate-600">
                <span
                  className={`inline-flex items-center gap-1 ${
                    isExpiringSoon ? "font-bold text-orange-700" : ""
                  }`}
                >
                  <CalendarClock className="h-3 w-3 shrink-0" />
                  <span>Hạn: {deadlineText}</span>
                </span>
              </div>
            )}
          </div>

          {/* Cây thông Noel 3D lớn bên phải đoạn giữa, không che tên đề */}
          {isChristmasScene && (
            <div
              data-testid="ticket-christmas-3d-stage"
              className="relative z-10 flex items-end justify-end gap-2 px-1.5 pt-0.5 md:w-[188px] md:shrink-0 md:justify-center md:px-0 md:pt-0 lg:w-[206px]"
            >
              <div className="h-[124px] w-[120px] shrink-0 md:h-[188px] md:w-[182px] lg:h-[196px] lg:w-[196px]">
                <Christmas3DTreeSvg reducedMotion={prefersReduced} />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. CUỐNG PHẢI XANH TÍM: VÒNG ĐIỂM CAO NHẤT + LƯỢT HÔM NAY GỌN + NÚT HÀNH ĐỘNG */}
      <div
        data-testid="ticket-right-stub"
        className="fbu-et-stub fbu-et-tear-seam relative z-20 flex shrink-0 flex-col justify-between gap-2.5 p-3.5 md:w-[246px] lg:w-[258px]"
      >
        {/* Lỗ khuyết xé vé hai đầu đường seam */}
        <span
          aria-hidden="true"
          className="fbu-et-notch pointer-events-none absolute -top-2.5 -left-2.5 hidden h-5 w-5 rounded-full border-2 md:block"
        />
        <span
          aria-hidden="true"
          className="fbu-et-notch pointer-events-none absolute -bottom-2.5 -left-2.5 hidden h-5 w-5 rounded-full border-2 md:block"
        />
        <span
          aria-hidden="true"
          className="fbu-et-notch pointer-events-none absolute -top-2.5 -left-2.5 h-5 w-5 rounded-full border-2 md:hidden"
        />
        <span
          aria-hidden="true"
          className="fbu-et-notch pointer-events-none absolute -top-2.5 -right-2.5 h-5 w-5 rounded-full border-2 md:hidden"
        />

        {/* Đường chấm răng cưa dọc/ngang */}
        <span
          aria-hidden="true"
          className="fbu-et-serration-strip-v pointer-events-none absolute top-3 bottom-3 -left-[5px] hidden w-2.5 md:block"
        />
        <span
          aria-hidden="true"
          className="fbu-et-serration-strip-h pointer-events-none absolute -top-[5px] right-3 left-3 h-2.5 md:hidden"
        />

        {/* Khối 1: Vòng điểm cao nhất + nhận xét khớp điểm */}
        <div className="flex items-center gap-3">
          <div
            data-testid="ticket-score-ring"
            className="relative flex h-[56px] w-[56px] shrink-0 items-center justify-center"
          >
            <svg
              width="56"
              height="56"
              viewBox="0 0 64 64"
              className="-rotate-90"
            >
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke="rgba(255,255,255,0.25)"
                strokeWidth="5.5"
              />
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke={
                  exam.bestScore === null
                    ? "rgba(255,255,255,0.4)"
                    : exam.bestScore >= 5
                    ? "#4ade80"
                    : "#facc15"
                }
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={scoreRingCircumference}
                strokeDashoffset={scoreRingOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
              <span className="text-sm font-black tabular-nums text-white">
                {exam.bestScore !== null ? exam.bestScore : "--"}
              </span>
              <span className="mt-0.5 text-[9px] font-bold text-indigo-100">
                {exam.bestScore !== null ? "/10" : "ĐIỂM"}
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[10px] font-bold uppercase tracking-wider text-indigo-100/85">
                Điểm cao nhất
              </span>
              {exam.isPremiumAttemptBoost && !isLocked && (
                <span
                  title="Đã cộng lượt Premium"
                  className="fbu-premium-badge inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-black leading-none"
                >
                  ★ VIP
                </span>
              )}
            </div>
            <div
              className={`truncate text-[13.5px] font-extrabold leading-snug ${scoreSummaryMeta.cls}`}
            >
              {scoreSummaryMeta.label}
            </div>
            <div className="truncate text-[11px] font-medium text-indigo-100/80">
              {exam.submittedCount > 0
                ? `Đã nộp ${exam.submittedCount} lượt`
                : "Chưa có lượt nộp"}
            </div>
          </div>
        </div>

        {/* Khối 2: Lượt làm hôm nay gọn gàng, dễ đọc */}
        <div
          title={
            isLocked
              ? "Phiếu bài hiện đang khóa"
              : `${formatDailyRemainingText(remainingToday, dailyMax)} · ${resetHintText} · không cộng dồn`
          }
          className="flex flex-col gap-0.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5"
        >
          <div
            data-testid="ticket-attempts-today"
            className="flex items-center justify-between gap-2 text-xs font-extrabold text-white tabular-nums"
          >
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {isLocked ? (
                <Lock className="h-3.5 w-3.5 shrink-0 text-indigo-100" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              )}
              <span className="truncate">
                {isLocked
                  ? "Phiếu đang khóa"
                  : formatDailyRemainingText(remainingToday, dailyMax)}
              </span>
            </span>
          </div>
          {!isLocked && (
            <div className="truncate pl-5 text-[10.5px] font-medium text-indigo-100/80">
              {resetShortDate
                ? `Làm mới 00:00 · ${resetShortDate}`
                : "Làm mới 00:00 hằng ngày"}
            </div>
          )}
        </div>

        {/* Khối 3: Nút Làm bài / Tiếp tục / Làm lại & Xem lời giải nổi bật */}
        <div
          className={`grid gap-2 ${
            exam.latestSubmittedId
              ? "grid-cols-2 md:grid-cols-1"
              : "grid-cols-1"
          }`}
        >
          {canAttemptNow ? (
            <Link
              href={examHref}
              data-testid={`ticket-primary-btn-${exam.id}`}
              onMouseEnter={() => prefetchRouteOnce(router, examHref)}
              onFocus={() => prefetchRouteOnce(router, examHref)}
              onTouchStart={() => prefetchRouteOnce(router, examHref)}
              className="fbu-et-primary-cta inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black transition active:scale-[0.98]"
            >
              {exam.activeAttemptId ? (
                <PlayCircle className="h-4 w-4 shrink-0" />
              ) : exam.submittedCount > 0 ? (
                <RotateCcw className="h-4 w-4 shrink-0" />
              ) : (
                <PlayCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{primaryBtnLabel}</span>
            </Link>
          ) : isExhaustedToday ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              data-testid={`ticket-primary-btn-${exam.id}`}
              title={`Đã hết lượt làm bài này hôm nay. ${resetHintText}.`}
              className="inline-flex min-h-[38px] w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-white/35 bg-white/15 px-3 py-2 text-xs font-bold text-white/85 opacity-80"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Hết lượt hôm nay</span>
            </button>
          ) : (
            <Link
              href={`/student/exams/${exam.id}`}
              data-testid={`ticket-primary-btn-${exam.id}`}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/45 bg-white/20 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/30"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Xem chi tiết đề</span>
            </Link>
          )}

          {resultHref && (
            <Link
              href={resultHref}
              data-testid={`ticket-solution-btn-${exam.id}`}
              onMouseEnter={() => prefetchRouteOnce(router, resultHref)}
              onFocus={() => prefetchRouteOnce(router, resultHref)}
              onTouchStart={() => prefetchRouteOnce(router, resultHref)}
              className="fbu-et-solution-cta inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-black transition active:scale-[0.98]"
            >
              <Eye className="h-4 w-4 shrink-0" />
              <span>Xem lời giải</span>
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
