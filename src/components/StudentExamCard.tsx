"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  GitCompareArrows,
  Headphones,
  Layers,
  Lock,
  PenTool,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Snowflake,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";
import {
  getAntiCheatModeLabel,
  getExamPublishStatusLabel,
  getRevealModeMeta,
  type StudentTodoBucket,
} from "@/lib/exam-meta";
import type { QuestionKind } from "@/lib/parsers/types";
import {
  extractUnitFromExamTitle,
  type StudentExamUnitInfo,
} from "@/lib/student-skill-nav";

export type ExamTicketSeasonTheme = "tet" | "christmas" | "black_friday" | null;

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

const FIVE_SKILLS_META: ReadonlyArray<{
  key: QuestionKind;
  shortLabel: string;
  pillActiveCls: string;
  pillMutedCls: string;
}> = [
  {
    key: "MULTIPLE_CHOICE",
    shortLabel: "Trắc nghiệm",
    pillActiveCls: "border-blue-300 bg-blue-50 text-blue-800",
    pillMutedCls: "border-slate-200/80 bg-slate-50/70 text-slate-400",
  },
  {
    key: "ESSAY",
    shortLabel: "Tự luận",
    pillActiveCls: "border-violet-300 bg-violet-50 text-violet-800",
    pillMutedCls: "border-slate-200/80 bg-slate-50/70 text-slate-400",
  },
  {
    key: "LISTENING",
    shortLabel: "Nghe",
    pillActiveCls: "border-amber-300 bg-amber-50 text-amber-800",
    pillMutedCls: "border-slate-200/80 bg-slate-50/70 text-slate-400",
  },
  {
    key: "MATCHING",
    shortLabel: "Nối",
    pillActiveCls: "border-cyan-300 bg-cyan-50 text-cyan-800",
    pillMutedCls: "border-slate-200/80 bg-slate-50/70 text-slate-400",
  },
  {
    key: "READING",
    shortLabel: "Đọc",
    pillActiveCls: "border-emerald-300 bg-emerald-50 text-emerald-800",
    pillMutedCls: "border-slate-200/80 bg-slate-50/70 text-slate-400",
  },
];

const SKILL_COLUMN_LABEL: Record<PrimaryTicketSkill, string> = {
  MULTIPLE_CHOICE: "Trắc nghiệm",
  ESSAY: "Tự luận",
  LISTENING: "Luyện nghe",
  MATCHING: "Nối cặp",
  READING: "Đọc hiểu",
  BALANCED: "Đề 5 phần",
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

function resolvePrimarySkill(exam: StudentExamCardData): {
  primarySkill: PrimaryTicketSkill;
  activeSkillsCount: number;
} {
  const counts = exam.questionCountsByType ?? {};
  const sectionSet = new Set(exam.sectionTypes ?? []);
  const entries = FIVE_SKILLS_META.map((s) => ({
    key: s.key,
    count: counts[s.key] ?? (sectionSet.has(s.key) && exam.questionCount > 0 ? 1 : 0),
  }));
  const activeEntries = entries.filter((e) => e.count > 0);
  if (activeEntries.length >= 4) {
    return { primarySkill: "BALANCED", activeSkillsCount: activeEntries.length };
  }
  if (activeEntries.length === 0) {
    const fallbackText = `${exam.title} ${exam.subject}`.toLowerCase();
    if (/nghe|listening/.test(fallbackText)) {
      return { primarySkill: "LISTENING", activeSkillsCount: 1 };
    }
    if (/tự luận|writing|essay/.test(fallbackText)) {
      return { primarySkill: "ESSAY", activeSkillsCount: 1 };
    }
    if (/đọc|reading/.test(fallbackText)) {
      return { primarySkill: "READING", activeSkillsCount: 1 };
    }
    if (/nối|matching/.test(fallbackText)) {
      return { primarySkill: "MATCHING", activeSkillsCount: 1 };
    }
    return { primarySkill: "MULTIPLE_CHOICE", activeSkillsCount: 1 };
  }
  const top = [...activeEntries].sort((a, b) => b.count - a.count)[0];
  return {
    primarySkill: top.key,
    activeSkillsCount: activeEntries.length,
  };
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
    return { badgeTitle: "KIỂM TRA CHẶT", subCode: `#${exam.shareCode}` };
  }
  return { badgeTitle: "PHIẾU THI", subCode: `#${exam.shareCode}` };
}

function PhoenixWatermarkSvg() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 140"
      fill="none"
      data-testid="ticket-phoenix-watermark"
      className="pointer-events-none absolute right-2 bottom-1 h-28 w-44 opacity-[0.07] select-none"
    >
      {/* Phượng hoàng FBU cách điệu nhẹ (không filter nặng để cuộn mượt tuyệt đối) */}
      <path
        d="M114 26 C122 14, 136 12, 144 20 C134 22, 128 28, 130 36 C148 26, 174 28, 196 42 C176 46, 158 54, 142 66 C164 62, 184 68, 200 84 C174 80, 150 84, 132 96 C124 108, 118 122, 112 134 C106 118, 98 106, 86 96 C66 84, 44 80, 20 84 C36 68, 56 62, 78 66 C62 54, 44 46, 24 42 C46 28, 72 26, 90 36 C94 26, 102 22, 114 26 Z"
        fill="currentColor"
      />
      <path
        d="M110 38 C115 30, 126 30, 130 38 C124 44, 118 52, 112 72 C106 52, 100 44, 110 38 Z"
        fill="currentColor"
        opacity="0.7"
      />
    </svg>
  );
}

function SeasonalTicketStamp({ season }: { season: ExamTicketSeasonTheme }) {
  if (!season) return null;
  if (season === "tet") {
    return (
      <span
        data-testid="ticket-season-badge-tet"
        className="fbu-et-season-tet inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold shadow-2xs"
      >
        <span aria-hidden="true">🧧</span>
        <span>Mùa Tết</span>
      </span>
    );
  }
  if (season === "christmas") {
    return (
      <span
        data-testid="ticket-season-badge-christmas"
        className="fbu-et-season-christmas inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold shadow-2xs"
      >
        <Snowflake className="h-3 w-3 shrink-0" />
        <span>Giáng sinh</span>
      </span>
    );
  }
  return (
    <span
      data-testid="ticket-season-badge-black_friday"
      className="fbu-et-season-black_friday inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold shadow-2xs"
    >
      <Zap className="h-3 w-3 shrink-0 fill-yellow-400 text-yellow-400" />
      <span>Black Friday</span>
    </span>
  );
}

export function StudentExamCard({
  exam,
  seasonalThemeOverride,
}: {
  exam: StudentExamCardData;
  seasonalThemeOverride?: ExamTicketSeasonTheme;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isFinePointer, setIsFinePointer] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const pointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setIsFinePointer(
        pointerQuery.matches &&
          !motionQuery.matches &&
          window.innerWidth >= 768 &&
          document.documentElement.dataset.reduceMotion !== "true"
      );
    };
    sync();
    pointerQuery.addEventListener("change", sync);
    motionQuery.addEventListener("change", sync);
    window.addEventListener("resize", sync);
    window.addEventListener("fbu-motion-change", sync);
    const id = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => {
      pointerQuery.removeEventListener("change", sync);
      motionQuery.removeEventListener("change", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("fbu-motion-change", sync);
      window.clearInterval(id);
    };
  }, []);

  const { primarySkill, activeSkillsCount } = useMemo(
    () => resolvePrimarySkill(exam),
    [exam]
  );
  const unitInfo = useMemo(() => resolveUnitDisplay(exam), [exam]);
  const revealMeta = getRevealModeMeta(exam.revealMode);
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

  const isLocked =
    Boolean(exam.isBatchExpired) || publishMeta.isClosed || publishMeta.isUpcoming;
  const isExhaustedToday =
    !isLocked && !exam.activeAttemptId && remainingToday === 0;
  const canAttemptNow =
    !isLocked && (Boolean(exam.activeAttemptId) || remainingToday > 0);

  // Sắp hết hạn: hạn đóng đề hoặc hạn đợt còn <= 72 giờ
  const effectiveDeadlineIso = exam.closeAt || exam.batchExpiresAt || null;
  const deadlineMs = effectiveDeadlineIso ? Date.parse(effectiveDeadlineIso) : NaN;
  const isExpiringSoon =
    !isLocked &&
    Number.isFinite(deadlineMs) &&
    deadlineMs > nowMs &&
    deadlineMs - nowMs <= 72 * 3600 * 1000;

  // Đủ 8 trạng thái: chưa làm, làm dở, đã nộp, đạt, cần luyện, hết lượt, khóa, sắp hết hạn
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
        badgeCls: "border-slate-300 bg-slate-200 text-slate-800",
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
          label: `Đạt (${exam.bestScore}/10)`,
          badgeCls: "border-emerald-300 bg-emerald-100 text-emerald-800",
        };
      }
      return {
        code: "NEEDS_PRACTICE",
        label: `Cần luyện (${exam.bestScore}/10)`,
        badgeCls: "border-orange-300 bg-orange-100 text-orange-900",
      };
    }
    if (exam.submittedCount > 0) {
      return {
        code: "SUBMITTED",
        label: exam.hasPendingEssayReview
          ? "Đã nộp · Chờ chốt tự luận"
          : "Đã nộp",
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

  // Vòng điểm cao nhất trên cuống xanh tím (chu vi vòng tròn bán kính 26 = 163.36)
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

  const activeSeason: ExamTicketSeasonTheme =
    seasonalThemeOverride !== undefined
      ? seasonalThemeOverride
      : exam.seasonalTheme ?? null;

  function handleMouseMove(e: React.MouseEvent<HTMLElement>) {
    if (!isFinePointer || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const rxRel = (e.clientX - rect.left) / rect.width;
    const ryRel = (e.clientY - rect.top) / rect.height;
    const ry = ((rxRel - 0.5) * 3.8).toFixed(2);
    const rx = (-(ryRel - 0.5) * 3.2).toFixed(2);
    cardRef.current.style.transform = `perspective(1100px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`;
    if (spotlightRef.current) {
      const mx = Math.round(rxRel * 100);
      const my = Math.round(ryRel * 100);
      spotlightRef.current.style.opacity = "1";
      spotlightRef.current.style.background = `radial-gradient(280px circle at ${mx}% ${my}%, rgba(99, 102, 241, 0.14), transparent 72%)`;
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
    : "Mở linh hoạt";

  const primaryBtnLabel = exam.activeAttemptId
    ? "Tiếp tục"
    : exam.submittedCount > 0
    ? "Làm lại"
    : "Làm bài";

  return (
    <article
      ref={cardRef}
      data-testid={`student-exam-card-${exam.id}`}
      data-skill-theme={primarySkill}
      data-ticket-status={primaryStatusMeta.code}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`fbu-et-ticket fbu-et-skill-${primarySkill} group relative flex w-full flex-col overflow-hidden rounded-2xl border-2 md:flex-row`}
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

      {/* 1. CỘT TRÁI: SỐ UNIT, BIỂU TƯỢNG DẠNG BÀI & MÀU RIÊNG */}
      <div
        data-testid="ticket-left-column"
        className="fbu-et-left-col relative z-20 flex shrink-0 flex-row items-center justify-between gap-3 border-b px-4 py-3.5 md:w-[148px] md:flex-col md:justify-center md:border-r md:border-b-0 md:px-3.5 md:py-5"
      >
        <div className="flex items-center gap-3 md:flex-col md:gap-2">
          <div className="fbu-et-icon-badge flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-sm">
            {renderPrimarySkillIcon(primarySkill, "h-5 w-5")}
          </div>

          <div className="min-w-0 md:text-center">
            <span
              data-testid="ticket-unit-badge"
              className="fbu-et-unit-pill inline-flex items-center rounded-lg border px-2 py-0.5 font-mono text-xs font-extrabold tracking-wide"
            >
              {unitInfo.badgeTitle}
            </span>
            <div className="mt-1 text-[11px] font-bold text-slate-700 break-words">
              {SKILL_COLUMN_LABEL[primarySkill]}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 md:items-center">
          <span className="font-mono text-[11px] font-bold text-slate-500">
            {unitInfo.subCode}
          </span>
          <SeasonalTicketStamp season={activeSeason} />
        </div>
      </div>

      {/* 2. PHẦN GIỮA: TÊN ĐỀ, LỚP, 5 DẠNG BÀI, SỐ CÂU, PHÚT, HẠN, TRẠNG THÁI + PHƯỢNG HOÀNG MỜ */}
      <div
        data-testid="ticket-center-body"
        className="relative z-20 flex min-w-0 flex-1 flex-col justify-between gap-3 p-4 sm:p-5 text-indigo-700"
      >
        <PhoenixWatermarkSvg />

        <div className="relative z-10 space-y-2.5 text-slate-800">
          {/* Hàng trạng thái & chế độ bài */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid="ticket-primary-status"
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${primaryStatusMeta.badgeCls}`}
            >
              {primaryStatusMeta.code === "LOCKED" && <Lock className="h-3 w-3 shrink-0" />}
              {primaryStatusMeta.code === "PASSED" && (
                <CheckCircle2 className="h-3 w-3 shrink-0" />
              )}
              <span>{primaryStatusMeta.label}</span>
            </span>

            {isExpiringSoon && (
              <span
                data-testid="ticket-expiring-badge"
                className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-100 px-2.5 py-0.5 text-[11px] font-extrabold text-orange-900"
              >
                <AlertTriangle className="h-3 w-3 shrink-0 text-orange-600" />
                <span>Sắp hết hạn</span>
              </span>
            )}

            {exam.submittedCount > 0 &&
              primaryStatusMeta.code !== "SUBMITTED" && (
                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                  Đã nộp {exam.submittedCount} lần
                </span>
              )}

            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${revealMeta.badgeTone}`}
            >
              {revealMeta.shortLabel}
            </span>

            {exam.isMiniTest && (
              <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                <Zap className="h-3 w-3 shrink-0" />
                <span>Mini Test</span>
              </span>
            )}
          </div>

          {/* Tên đề & Lớp */}
          <div>
            <h3 className="text-base font-extrabold leading-snug break-words sm:text-[17px]">
              <Link
                href={`/student/exams/${exam.id}`}
                className="fbu-et-title transition-colors"
              >
                {exam.title}
              </Link>
            </h3>

            {exam.classLabels.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-slate-500">Lớp:</span>
                {exam.classLabels.map((c) => (
                  <span
                    key={c.code}
                    className="rounded-md border border-blue-200 bg-blue-50/80 px-2 py-0.5 font-bold text-blue-800 break-words"
                    title={`${c.code} — ${c.name}`}
                  >
                    {c.code}
                    {c.name && c.name !== c.code ? ` · ${c.name}` : ""}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 5 dạng bài: Trắc nghiệm · Tự luận · Nghe · Nối · Đọc & Nhãn 5 phần */}
          <div
            data-testid="ticket-five-skills"
            className="flex flex-wrap items-center gap-1.5 text-[11px]"
          >
            <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-extrabold text-indigo-800">
              <Sparkles className="h-3 w-3 shrink-0" />
              <span>
                {activeSkillsCount === 5 ? "Đủ 5 phần" : `${activeSkillsCount}/5 phần`}
              </span>
            </span>

            {FIVE_SKILLS_META.map((sk) => {
              const cnt = exam.questionCountsByType?.[sk.key] ?? 0;
              const inSections = exam.sectionTypes?.includes(sk.key);
              const active = cnt > 0 || Boolean(inSections);
              return (
                <span
                  key={sk.key}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${
                    active ? sk.pillActiveCls : sk.pillMutedCls
                  }`}
                >
                  <span>{sk.shortLabel}</span>
                  {cnt > 0 && <strong className="tabular-nums">{cnt}</strong>}
                </span>
              );
            })}
          </div>
        </div>

        {/* Chân giữa: Số câu, phút, hạn, sĩ số lớp & chế độ đề */}
        <div className="relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-200/80 pt-2.5 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1 font-semibold">
            <BookOpenCheck className="h-3.5 w-3.5 shrink-0 text-blue-600" />
            <span>
              <strong>{exam.questionCount}</strong> câu
            </span>
          </span>

          <span className="inline-flex items-center gap-1 font-semibold">
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>
              <strong>{exam.durationMinutes}</strong> phút
            </span>
          </span>

          <span
            className={`inline-flex items-center gap-1 font-medium ${
              isExpiringSoon ? "font-bold text-orange-700" : "text-slate-600"
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
            <span>Hạn: {deadlineText}</span>
          </span>

          {typeof exam.classTotalStudents === "number" &&
            exam.classTotalStudents > 0 && (
              <span className="inline-flex items-center gap-1 text-slate-600">
                <Users className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                <span>
                  Lớp{" "}
                  <strong>
                    {exam.classCompletedCount ?? 0}/{exam.classTotalStudents}
                  </strong>
                </span>
              </span>
            )}

          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <ShieldAlert className="h-3 w-3 shrink-0" />
            <span>{getAntiCheatModeLabel(exam.antiCheatMode)}</span>
          </span>

          {(exam.shuffleQuestions || exam.shuffleChoices) && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700">
              <Shuffle className="h-3 w-3 shrink-0" />
              <span>Trộn câu/đáp án</span>
            </span>
          )}
        </div>
      </div>

      {/* 3 & 4. ĐƯỜNG XÉ RĂNG CƯA + CUỐNG PHẢI XANH TÍM (trên mobile xuống đáy!) */}
      <div
        data-testid="ticket-right-stub"
        className="fbu-et-stub fbu-et-tear-seam relative z-20 flex shrink-0 flex-col justify-between gap-3.5 p-4 sm:p-5 md:w-[258px] lg:w-[274px]"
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

        {/* Khối Vòng điểm cao nhất + Lượt hôm nay */}
        <div className="flex items-center justify-between gap-3">
          {/* Vòng tròn điểm cao nhất */}
          <div className="flex items-center gap-2.5">
            <div
              data-testid="ticket-score-ring"
              className="relative flex h-[64px] w-[64px] shrink-0 items-center justify-center"
            >
              <svg
                width="64"
                height="64"
                viewBox="0 0 64 64"
                className="-rotate-90"
              >
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="5.5"
                />
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke={
                    exam.bestScore === null
                      ? "rgba(255,255,255,0.35)"
                      : exam.bestScore >= 5
                      ? "#4ade80"
                      : "#fbbf24"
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
                <span className="mt-0.5 text-[9px] font-bold text-indigo-200">
                  {exam.bestScore !== null ? "/10" : "ĐIỂM"}
                </span>
              </div>
            </div>

            <div className="min-w-0 space-y-1 text-xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-200">
                Điểm cao nhất
              </div>
              <div
                data-testid="ticket-attempts-today"
                className="font-bold text-white break-words"
              >
                Hôm nay: {usedToday}/{dailyMax} lượt
              </div>
              <div className="text-[11px] text-indigo-100">
                {isLocked
                  ? "Phiếu thi đang khóa"
                  : remainingToday === 0
                  ? "Hết lượt · Reset 00:00"
                  : `Còn ${remainingToday} lượt`}
                {exam.isPremiumAttemptBoost ? " · ★ Premium" : ""}
              </div>
            </div>
          </div>
        </div>

        {/* Các nút thao tác: Làm bài / Tiếp tục / Làm lại / Xem lời giải */}
        <div className="flex flex-col gap-2">
          {canAttemptNow ? (
            <Link
              href={`/student/exams/${exam.id}`}
              data-testid={`ticket-primary-btn-${exam.id}`}
              className="fbu-et-primary-cta inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold shadow-sm transition active:scale-[0.98]"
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
          ) : (
            <Link
              href={`/student/exams/${exam.id}`}
              data-testid={`ticket-primary-btn-${exam.id}`}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/35 bg-white/15 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/25"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isExhaustedToday ? "Hết lượt hôm nay" : "Xem chi tiết đề"}
              </span>
            </Link>
          )}

          {exam.latestSubmittedId && (
            <Link
              href={`/student/attempts/${exam.latestSubmittedId}/result`}
              data-testid={`ticket-solution-btn-${exam.id}`}
              className="fbu-et-solution-cta inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition"
            >
              <Eye className="h-3.5 w-3.5 shrink-0" />
              <span>Xem lời giải</span>
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
