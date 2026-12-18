"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gender } from "@prisma/client";
import { motion } from "framer-motion";
import {
  Award,
  Clock,
  Crown,
  Flame,
  Loader2,
  Medal,
  Palette,
  Settings2,
  Sparkles,
  Trophy,
} from "lucide-react";
import { getInitials } from "@/lib/auth/password";
import { normalizeEquippedCharacter } from "@/lib/avatar-shop";
import {
  resolveEffectiveLeaderboardTheme,
  type LeaderboardThemeConfig,
} from "@/lib/leaderboard-theme";
import type {
  LeaderboardBadgeItem,
  LeaderboardTitleInfo,
} from "@/lib/gamification";
import { AvatarCharacter, StyledUserName } from "./AvatarCharacter";
import {
  LeaderboardStageWrapper,
  formatLeaderboardScoreParts,
  resolveLeaderboardGearSummary,
} from "./LeaderboardThemeBackdrop";
import { StaggerRow, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";

type LeaderboardPeriod = "month" | "week" | "all";
type LeaderboardSortBy = "avg" | "diligence";

export interface LeaderboardEntry {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  isPremium?: boolean;
  gender?: Gender;
  equippedCharacter?: Record<string, string> | null;
  classes: string[];
  currentStreak: number;
  longestStreak: number;
  activeDaysCount: number;
  diligencePoints: number;
  allTimeDiligencePoints?: number;
  breakdown: {
    total: number;
    practice: number;
    exam: number;
    onTime: number;
    review: number;
    bug: number;
    streakBonus?: number;
  };
  examTotalScore: number;
  examAvgScore: number;
  bestExamScore: number;
  completedExamsCount: number;
  submittedAttemptsCount: number;
  accuracyPercent: number;
  rank: number;
  bonusPoints: number;
  badges?: LeaderboardBadgeItem[];
  title?: LeaderboardTitleInfo;
}

interface MonthlyAwardItem {
  id: string;
  monthKey: string;
  rank: number;
  diligencePoints: number;
  bonusPoints: number;
  isHonorPreview?: boolean;
  user: {
    id: string;
    fullName: string;
    username: string;
    avatarUrl: string | null;
    isPremium?: boolean;
    gender?: Gender;
    equippedCharacter?: unknown;
  };
}

interface Props {
  initialPeriod: LeaderboardPeriod;
  initialSortBy: LeaderboardSortBy;
  initialClassId: string;
  monthKey: string;
  topThree: LeaderboardEntry[];
  ranked: LeaderboardEntry[];
  mine: LeaderboardEntry | null;
  awards: MonthlyAwardItem[];
  classes: Array<{ id: string; code: string; name: string }>;
  settings: {
    top1BonusPoints: number;
    top2BonusPoints: number;
    top3BonusPoints: number;
    leaderboardTheme?: LeaderboardThemeConfig | null;
  };
  isOfficiallyFinalized?: boolean;
  canFinalizeMonth?: boolean;
  canConfigure: boolean;
  isAdmin?: boolean;
  currentUserId: string;
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
}

const BADGE_TONE_CLASSES: Record<LeaderboardBadgeItem["tone"], string> = {
  gold: "border-amber-300 bg-amber-100 text-amber-950",
  amber: "border-yellow-300 bg-yellow-100 text-amber-950",
  emerald: "border-emerald-300 bg-emerald-100 text-emerald-900",
  orange: "border-orange-300 bg-orange-100 text-orange-950",
  indigo: "border-indigo-300 bg-indigo-100 text-indigo-900",
  sky: "border-sky-300 bg-sky-100 text-sky-900",
};

const TITLE_TIER_CLASSES: Record<LeaderboardTitleInfo["tier"], string> = {
  gold: "border-amber-400 bg-gradient-to-r from-amber-100 via-yellow-100 to-amber-200 text-amber-950",
  silver: "border-slate-300 bg-gradient-to-r from-slate-100 to-slate-200 text-slate-900",
  bronze: "border-orange-300 bg-gradient-to-r from-orange-100 to-amber-100 text-orange-950",
  mythic: "border-purple-300 bg-gradient-to-r from-purple-100 via-fuchsia-100 to-amber-100 text-purple-950",
  elite: "border-blue-300 bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-950",
  rising: "border-emerald-300 bg-emerald-50 text-emerald-900",
};

function AvatarCircle({
  fullName,
  avatarUrl,
  size = "md",
  isPremium = false,
}: {
  fullName: string;
  avatarUrl: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  isPremium?: boolean;
}) {
  const cls =
    size === "lg"
      ? "h-14 w-14 text-base"
      : size === "xs"
      ? "h-7 w-7 text-[10px]"
      : size === "sm"
      ? "h-9 w-9 text-xs"
      : "h-10 w-10 text-xs";
  const initials = getInitials(fullName);

  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={fullName}
        className={`${cls} shrink-0 rounded-full object-cover ${
          isPremium
            ? "fbu-premium-avatar-ring ring-2 ring-amber-400"
            : "ring-2 ring-white shadow-xs"
        }`}
      />
    );
  }
  return (
    <span
      className={`${cls} inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white shadow-xs ring-2 ring-white ${
        isPremium
          ? "fbu-premium-avatar-ring bg-gradient-to-br from-amber-500 to-amber-700"
          : "bg-blue-700"
      }`}
    >
      {initials || "F"}
    </span>
  );
}

function TitlePill({ title }: { title?: LeaderboardTitleInfo }) {
  if (!title) return null;
  return (
    <span
      data-testid="leaderboard-title-pill"
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold shadow-2xs ${TITLE_TIER_CLASSES[title.tier]}`}
    >
      <span aria-hidden="true">{title.icon}</span>
      <span>{title.label}</span>
    </span>
  );
}

function BadgesStrip({
  badges,
  limit = 4,
  center = false,
}: {
  badges?: LeaderboardBadgeItem[];
  limit?: number;
  center?: boolean;
}) {
  if (!badges || badges.length === 0) return null;
  const shown = badges.slice(0, limit);
  const rest = badges.length - shown.length;
  return (
    <div
      data-testid="leaderboard-badges-strip"
      className={`flex flex-wrap items-center gap-1 ${center ? "justify-center" : ""}`}
    >
      {shown.map((b) => (
        <span
          key={b.key}
          className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${BADGE_TONE_CLASSES[b.tone]}`}
        >
          <span aria-hidden="true">{b.icon}</span>
          <span>{b.label}</span>
        </span>
      ))}
      {rest > 0 && (
        <span className="rounded-full border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
          +{rest}
        </span>
      )}
    </div>
  );
}

function GearSummaryGrid({
  equipped,
  gender,
  isPremium,
  compact = false,
}: {
  equipped?: Record<string, string> | null;
  gender?: Gender;
  isPremium?: boolean;
  compact?: boolean;
}) {
  const gear = resolveLeaderboardGearSummary({
    equipped,
    gender,
    isPremium,
  });

  if (compact) {
    return (
      <div
        data-testid="leaderboard-gear-strip"
        className="mt-1 flex flex-wrap items-center gap-1 text-[10px]"
      >
        {gear.gearChips.slice(0, 5).map((g) => (
          <span
            key={g.slot}
            title={`${g.shortLabel}: ${g.itemName}`}
            className={`fbu-lb-gear-chip inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold ${
              g.isCustomized ? "ring-1 ring-indigo-300/80" : "opacity-85"
            }`}
          >
            <span aria-hidden="true">{g.emoji}</span>
            <span className="max-w-[95px] truncate">{g.itemName}</span>
          </span>
        ))}
        {gear.frameItemName && (
          <span
            title={`Khung: ${gear.frameItemName}`}
            className="inline-flex items-center gap-0.5 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-bold text-amber-900"
          >
            <span aria-hidden="true">🖼️</span>
            <span className="max-w-[90px] truncate">{gear.frameItemName}</span>
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="leaderboard-podium-gear-grid"
      className="grid grid-cols-2 gap-1 text-left text-[10px]"
    >
      {gear.gearChips.map((g) => (
        <div
          key={g.slot}
          title={`${g.shortLabel}: ${g.itemName}`}
          className={`fbu-lb-gear-chip flex min-w-0 items-center gap-1 rounded-lg px-2 py-1 ${
            g.isCustomized ? "ring-1 ring-blue-300/75" : ""
          }`}
        >
          <span aria-hidden="true" className="shrink-0">
            {g.emoji}
          </span>
          <span className="shrink-0 font-bold text-slate-500">
            {g.shortLabel}:
          </span>
          <span className="min-w-0 truncate font-semibold">{g.itemName}</span>
        </div>
      ))}
    </div>
  );
}

export function LeaderboardClient(props: Props) {
  const router = useRouter();
  const { showToast } = useToast();
  const [period, setPeriod] = useState<LeaderboardPeriod>(props.initialPeriod);
  const [sortBy, setSortBy] = useState<LeaderboardSortBy>(props.initialSortBy);
  const [classId, setClassId] = useState(props.initialClassId || "");
  const [page, setPage] = useState(props.page || 1);
  const [totalPages, setTotalPages] = useState(props.totalPages || 1);
  const [totalCount, setTotalCount] = useState(props.totalCount || 0);
  const [topThree, setTopThree] = useState<LeaderboardEntry[]>(props.topThree);
  const [ranked, setRanked] = useState<LeaderboardEntry[]>(props.ranked);
  const [mine, setMine] = useState<LeaderboardEntry | null>(props.mine);
  const [awards, setAwards] = useState<MonthlyAwardItem[]>(props.awards);
  const [themeConfig, setThemeConfig] = useState<LeaderboardThemeConfig | null>(
    props.settings.leaderboardTheme ?? null
  );
  const [isOfficiallyFinalized, setIsOfficiallyFinalized] = useState(
    Boolean(props.isOfficiallyFinalized)
  );
  const [canFinalizeMonth, setCanFinalizeMonth] = useState(
    Boolean(props.canFinalizeMonth)
  );
  const [loading, setLoading] = useState(false);
  const [awarding, setAwarding] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  const [syncedProps, setSyncedProps] = useState({
    initialPeriod: props.initialPeriod,
    initialSortBy: props.initialSortBy,
    initialClassId: props.initialClassId,
    page: props.page,
    totalPages: props.totalPages,
    totalCount: props.totalCount,
    topThree: props.topThree,
    ranked: props.ranked,
    mine: props.mine,
    awards: props.awards,
    leaderboardTheme: props.settings.leaderboardTheme,
    isOfficiallyFinalized: props.isOfficiallyFinalized,
    canFinalizeMonth: props.canFinalizeMonth,
  });

  if (
    syncedProps.initialPeriod !== props.initialPeriod ||
    syncedProps.initialSortBy !== props.initialSortBy ||
    syncedProps.initialClassId !== props.initialClassId ||
    syncedProps.page !== props.page ||
    syncedProps.totalPages !== props.totalPages ||
    syncedProps.totalCount !== props.totalCount ||
    syncedProps.topThree !== props.topThree ||
    syncedProps.ranked !== props.ranked ||
    syncedProps.mine !== props.mine ||
    syncedProps.awards !== props.awards ||
    syncedProps.leaderboardTheme !== props.settings.leaderboardTheme ||
    syncedProps.isOfficiallyFinalized !== props.isOfficiallyFinalized ||
    syncedProps.canFinalizeMonth !== props.canFinalizeMonth
  ) {
    setSyncedProps({
      initialPeriod: props.initialPeriod,
      initialSortBy: props.initialSortBy,
      initialClassId: props.initialClassId,
      page: props.page,
      totalPages: props.totalPages,
      totalCount: props.totalCount,
      topThree: props.topThree,
      ranked: props.ranked,
      mine: props.mine,
      awards: props.awards,
      leaderboardTheme: props.settings.leaderboardTheme,
      isOfficiallyFinalized: props.isOfficiallyFinalized,
      canFinalizeMonth: props.canFinalizeMonth,
    });
    setPeriod(props.initialPeriod);
    setSortBy(props.initialSortBy);
    setClassId(props.initialClassId || "");
    setPage(props.page || 1);
    setTotalPages(props.totalPages || 1);
    setTotalCount(props.totalCount || 0);
    setTopThree(props.topThree);
    setRanked(props.ranked);
    setMine(props.mine);
    setAwards(props.awards);
    setThemeConfig(props.settings.leaderboardTheme ?? null);
    setIsOfficiallyFinalized(Boolean(props.isOfficiallyFinalized));
    setCanFinalizeMonth(Boolean(props.canFinalizeMonth));
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const motionQ = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => {
      setReducedMotion(
        motionQ.matches ||
          document.documentElement.dataset.reduceMotion === "true"
      );
    };
    syncMotion();
    motionQ.addEventListener("change", syncMotion);
    window.addEventListener("fbu-motion-change", syncMotion);
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => {
      motionQ.removeEventListener("change", syncMotion);
      window.removeEventListener("fbu-motion-change", syncMotion);
      window.clearInterval(id);
    };
  }, []);

  const [top1, setTop1] = useState(props.settings.top1BonusPoints);
  const [top2, setTop2] = useState(props.settings.top2BonusPoints);
  const [top3, setTop3] = useState(props.settings.top3BonusPoints);
  const [savingBonus, setSavingBonus] = useState(false);

  const resolvedTheme = useMemo(
    () => resolveEffectiveLeaderboardTheme({ config: themeConfig, nowMs }),
    [themeConfig, nowMs]
  );

  function syncLeaderboardUrl(
    nextPeriod: LeaderboardPeriod,
    nextSortBy: LeaderboardSortBy,
    nextClassId: string,
    nextPage: number
  ) {
    const sp = new URLSearchParams();
    if (nextPeriod !== "month") sp.set("period", nextPeriod);
    if (nextSortBy !== "avg") sp.set("sortBy", nextSortBy);
    if (nextClassId) sp.set("classId", nextClassId);
    if (nextPage > 1) sp.set("page", String(nextPage));
    const qs = sp.toString();
    router.replace(qs ? `/leaderboard?${qs}` : "/leaderboard", {
      scroll: false,
    });
  }

  async function refreshBoard(
    nextPeriod: LeaderboardPeriod,
    nextSortBy: LeaderboardSortBy,
    nextClassId: string,
    nextPage = 1
  ) {
    const seq = ++requestSeqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    syncLeaderboardUrl(nextPeriod, nextSortBy, nextClassId, nextPage);
    try {
      const sp = new URLSearchParams();
      sp.set("period", nextPeriod);
      sp.set("sortBy", nextSortBy);
      if (nextClassId) sp.set("classId", nextClassId);
      sp.set("page", String(nextPage));
      sp.set("pageSize", String(props.pageSize));
      const res = await fetch(`/api/leaderboard?${sp.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await res.json();
      if (seq !== requestSeqRef.current) return;
      if (res.ok) {
        setTopThree(data.topThree || (data.ranked || []).slice(0, 3));
        setRanked(data.ranked || []);
        setTotalCount(data.totalCount ?? (data.ranked || []).length);
        setTotalPages(data.totalPages ?? 1);
        setPage(data.page ?? nextPage);
        setMine(data.mine || null);
        setAwards(data.awards || []);
        if (data.settings && "leaderboardTheme" in data.settings) {
          setThemeConfig(data.settings.leaderboardTheme ?? null);
        }
        if (typeof data.isOfficiallyFinalized === "boolean") {
          setIsOfficiallyFinalized(data.isOfficiallyFinalized);
        }
        if (typeof data.canFinalizeMonth === "boolean") {
          setCanFinalizeMonth(data.canFinalizeMonth);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  async function handleSaveBonus() {
    if (savingBonus) return;
    setSavingBonus(true);
    try {
      const res = await fetch("/api/settings/app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          top1BonusPoints: top1,
          top2BonusPoints: top2,
          top3BonusPoints: top3,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể lưu mức điểm cộng.", "err");
        return;
      }
      showToast("Đã cập nhật mức điểm cộng Top 1/2/3!", "ok");
      await refreshBoard(period, sortBy, classId);
    } finally {
      setSavingBonus(false);
    }
  }

  async function handleAwardMonthly() {
    if (awarding) return;
    setAwarding(true);
    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể chốt bảng khen.", "err");
        return;
      }
      setAwards(data.awards || []);
      setIsOfficiallyFinalized(true);
      showToast(data.message || "Đã trao Bằng khen online!", "ok");
    } finally {
      setAwarding(false);
    }
  }

  const periodLabel =
    period === "month"
      ? "Tháng này"
      : period === "week"
      ? "7 ngày qua"
      : "Tất cả thời gian";

  const safeLeaderboardPage = Math.min(Math.max(1, page), Math.max(1, totalPages));
  const isHonorPreviewOnly =
    !isOfficiallyFinalized && awards.some((aw) => aw.isHonorPreview);

  const mineGear = useMemo(
    () =>
      mine
        ? resolveLeaderboardGearSummary({
            equipped: mine.equippedCharacter,
            gender: mine.gender,
            isPremium: mine.isPremium,
          })
        : null,
    [mine]
  );

  return (
    <div className="space-y-6">
      {/* Banner vinh danh & Thẻ cá nhân nổi bật */}
      <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50 to-sky-50 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/85 px-3 py-0.5 text-xs font-extrabold text-amber-950">
              <Crown className="h-3.5 w-3.5 shrink-0" />
              <span>Bảng Phong Thần Learn on FBU · Trực tiếp 100%</span>
            </div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Bảng Phong Thần — Kết quả Kiểm tra &amp; Điểm Chăm
            </h1>
            <p className="text-xs leading-relaxed text-slate-700 max-w-2xl">
              {sortBy === "diligence" ? (
                <>
                  Xếp hạng hiện tại theo <strong>Tổng Điểm Chăm</strong> (tối đa 100đ/ngày từ ôn tập, kiểm tra, ôn thẻ, đúng hạn &amp; báo lỗi); đồng hạng ưu tiên Điểm TB, số lần làm và tỷ lệ đúng. Bằng khen tháng chốt theo Điểm TB Kiểm tra (+<strong>{top1}đ / +{top2}đ / +{top3}đ</strong>).
                </>
              ) : (
                <>
                  Xếp hạng theo <strong>Điểm TB (thang 10)</strong> trên tất cả lần làm đã chốt điểm; đồng hạng ưu tiên số lần làm, tỷ lệ đúng, Điểm Chăm và chuỗi học. Top 3 nhận Bằng khen online + điểm cộng học phần (<strong>+{top1}đ / +{top2}đ / +{top3}đ</strong>).
                </>
              )}
            </p>
          </div>

          {mine && mineGear && (
            <div
              data-testid="leaderboard-mine-card"
              className={`relative w-full lg:w-auto lg:min-w-[340px] lg:max-w-[430px] overflow-hidden rounded-2xl border-2 p-3.5 shadow-sm ${
                mine.isPremium
                  ? "fbu-premium-card fbu-premium-leaderboard-card border-amber-400"
                  : mineGear.profileBgMeta.cardClass !== "border-slate-200 bg-white"
                  ? mineGear.profileBgMeta.cardClass
                  : "border-blue-300 bg-white"
              }`}
            >
              <div className="rounded-xl bg-white/94 p-3 text-slate-900 shadow-2xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase text-slate-500">
                    Thứ hạng của bạn ({periodLabel})
                  </span>
                  <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-black text-white shadow-2xs">
                    Hạng #{mine.rank}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative flex shrink-0 items-center gap-1.5">
                    <AvatarCircle
                      fullName={mine.fullName}
                      avatarUrl={mine.avatarUrl}
                      size="sm"
                      isPremium={mine.isPremium}
                    />
                    <AvatarCharacter
                      gender={mine.gender}
                      equipped={mine.equippedCharacter}
                      size="xs"
                      isPremium={mine.isPremium}
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <StyledUserName
                      name={mine.fullName}
                      effectKey={
                        normalizeEquippedCharacter(
                          mine.equippedCharacter,
                          mine.gender
                        ).nameEffect
                      }
                      isPremium={mine.isPremium}
                      showPremiumBadge={Boolean(mine.isPremium)}
                      badgeSize="xs"
                    />
                    <div className="flex flex-wrap items-center gap-1">
                      <TitlePill title={mine.title} />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(() => {
                    const sp = formatLeaderboardScoreParts(mine.examAvgScore);
                    return (
                      <span className="fbu-lb-score-box inline-flex items-baseline gap-1 rounded-lg px-2.5 py-1 font-extrabold text-blue-700 tabular-nums">
                        <span className="text-sm">{sp.valueText}</span>
                        <span className="text-[11px] text-slate-600">{sp.unitText}</span>
                      </span>
                    );
                  })()}
                  <span className="inline-flex items-center gap-1 rounded-lg bg-orange-100 px-2 py-1 font-bold text-orange-900 tabular-nums">
                    <Flame className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                    Chuỗi {mine.currentStreak.toLocaleString("vi-VN")} ngày
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-1 font-bold text-emerald-900 tabular-nums">
                    💎 {mine.diligencePoints.toLocaleString("vi-VN")} Điểm Chăm
                  </span>
                </div>

                <BadgesStrip badges={mine.badges} limit={4} />
                <GearSummaryGrid
                  equipped={mine.equippedCharacter}
                  gender={mine.gender}
                  isPremium={mine.isPremium}
                  compact
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Điều khiển lọc kỳ, tiêu chí xếp hạng & lớp */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPeriod("month");
              void refreshBoard("month", sortBy, classId);
            }}
            className={`relative isolate rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              period === "month"
                ? "text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {period === "month" && (
              <motion.span
                layoutId="leaderboard-period-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 -z-10 rounded-xl bg-blue-700 shadow-xs"
              />
            )}
            Tháng này ({props.monthKey})
          </button>
          <button
            type="button"
            onClick={() => {
              setPeriod("week");
              void refreshBoard("week", sortBy, classId);
            }}
            className={`relative isolate rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              period === "week"
                ? "text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {period === "week" && (
              <motion.span
                layoutId="leaderboard-period-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 -z-10 rounded-xl bg-blue-700 shadow-xs"
              />
            )}
            Tuần này (7 ngày qua)
          </button>
          <button
            type="button"
            onClick={() => {
              setPeriod("all");
              void refreshBoard("all", sortBy, classId);
            }}
            className={`relative isolate rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              period === "all"
                ? "text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {period === "all" && (
              <motion.span
                layoutId="leaderboard-period-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 -z-10 rounded-xl bg-blue-700 shadow-xs"
              />
            )}
            Tất cả thời gian
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <AnimatedSelect<LeaderboardSortBy>
            ariaLabel="Tiêu chí xếp hạng"
            value={sortBy}
            options={[
              { value: "avg", label: "Xếp theo Điểm TB (thang 10)" },
              { value: "diligence", label: "Xếp theo Điểm Chăm" },
            ]}
            onChange={(nextSort) => {
              setSortBy(nextSort);
              void refreshBoard(period, nextSort, classId);
            }}
            className="w-full sm:w-auto min-w-[215px]"
          />
          <AnimatedSelect<string>
            ariaLabel="Lọc theo lớp"
            value={classId}
            options={[
              { value: "", label: "Toàn trường (Tất cả lớp)" },
              ...props.classes.map((c) => ({
                value: c.id,
                label: `Lớp ${c.code}`,
              })),
            ]}
            onChange={(v) => {
              setClassId(v);
              void refreshBoard(period, sortBy, v);
            }}
            className="w-full sm:w-auto min-w-[190px]"
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-blue-700" />}
        </div>
      </div>

      {/* SÂN KHẤU BỤC VINH DANH TOP 3 (Hạng 1 giữa cao vương miện bục vàng · Hạng 2 xám · Hạng 3 cam · Nền sinh viên / Theme Admin) */}
      {topThree.length > 0 && (
        <LeaderboardStageWrapper
          config={resolvedTheme.config}
          reducedMotion={reducedMotion}
          bannerBadgeSlot={<Crown className="h-3.5 w-3.5 shrink-0" />}
          headerRightSlot={
            <div className="flex flex-wrap items-center gap-1.5">
              {resolvedTheme.effectiveEndsAt && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/60 bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-slate-800 shadow-2xs">
                  <Clock className="h-3 w-3 shrink-0 text-amber-600" />
                  <span>
                    Hết hạn:{" "}
                    {new Date(resolvedTheme.effectiveEndsAt).toLocaleDateString(
                      "vi-VN",
                      { timeZone: "Asia/Ho_Chi_Minh" }
                    )}
                  </span>
                </span>
              )}
              {props.isAdmin && (
                <Link
                  href="/admin/settings#leaderboard-theme-manager"
                  data-testid="leaderboard-edit-theme-link"
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white/95 px-3 py-1 text-[11px] font-extrabold text-indigo-800 shadow-xs transition hover:bg-indigo-50"
                >
                  <Palette className="h-3.5 w-3.5 shrink-0" />
                  <span>Chỉnh theme Bảng Phong Thần</span>
                </Link>
              )}
            </div>
          }
        >
          <div className="grid gap-4 md:grid-cols-3 md:items-end pt-2">
            {topThree.map((item, idx) => {
              const rank = idx + 1;
              const isFirst = rank === 1;
              const isSecond = rank === 2;
              const orderClass = isFirst
                ? "order-1 md:order-2"
                : isSecond
                ? "order-2 md:order-1"
                : "order-3 md:order-3";

              const cardFrameStyle = isFirst
                ? "border-amber-400 shadow-[0_14px_32px_-12px_rgba(245,158,11,0.5)]"
                : isSecond
                ? "border-slate-300 shadow-md"
                : "border-orange-300 shadow-md";

              const rankBadgeCls = isFirst
                ? "bg-gradient-to-r from-amber-600 to-amber-500 text-white ring-1 ring-amber-200"
                : isSecond
                ? "bg-gradient-to-r from-slate-600 to-slate-500 text-white ring-1 ring-slate-200"
                : "bg-gradient-to-r from-orange-600 to-orange-500 text-white ring-1 ring-orange-200";

              const pedestalCls = isFirst
                ? "fbu-pedestal fbu-lb-pedestal-1 fbu-gold-shine h-16 sm:h-20"
                : isSecond
                ? "fbu-pedestal fbu-lb-pedestal-2 h-11 sm:h-12"
                : "fbu-pedestal fbu-lb-pedestal-3 h-8 sm:h-9";

              const gear = resolveLeaderboardGearSummary({
                equipped: item.equippedCharacter,
                gender: item.gender,
                isPremium: item.isPremium,
              });

              const primaryScore = formatLeaderboardScoreParts(item.examAvgScore);
              const bestScore = formatLeaderboardScoreParts(item.bestExamScore);

              const subMetric =
                sortBy === "diligence"
                  ? `Điểm TB: ${primaryScore.valueText} ${primaryScore.unitText} · ${item.completedExamsCount} bài (${item.submittedAttemptsCount} lượt)`
                  : item.completedExamsCount > 0
                  ? `Cao nhất ${bestScore.valueText} ${bestScore.unitText} · ${item.completedExamsCount} bài (${item.submittedAttemptsCount} lượt) · ${item.accuracyPercent}% đúng`
                  : "Chưa có bài kiểm tra";

              const podiumDelay = rank === 3 ? 0.04 : rank === 2 ? 0.12 : 0.2;

              return (
                <motion.div
                  key={`${period}-${sortBy}-${classId}-${item.userId}`}
                  data-testid={`leaderboard-top-card-${rank}`}
                  initial={{ opacity: 0, y: 20, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.34, delay: podiumDelay, ease: UX_SPRING }}
                  className={`flex flex-col ${orderClass}`}
                >
                  {/* Vương miện nổi riêng trên Hạng 1 */}
                  {isFirst && (
                    <div className="mb-1 flex justify-center">
                      <span
                        data-testid="leaderboard-rank1-crown"
                        className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 px-3 py-0.5 text-[11px] font-black text-amber-950 shadow-md"
                      >
                        <Crown className="h-4 w-4 fill-amber-100 text-amber-900" />
                        <span>QUÁN QUÂN TOP 1</span>
                      </span>
                    </div>
                  )}

                  <div
                    className={`fbu-lb-card-surface rounded-t-2xl border-2 border-b-0 bg-white/95 p-3.5 sm:p-4 text-center space-y-2.5 backdrop-blur-xs ${cardFrameStyle} ${
                      item.isPremium
                        ? "fbu-premium-leaderboard-card ring-2 ring-amber-400/85"
                        : ""
                    }`}
                  >
                    {/* Sân khấu nhân vật mang NỀN TRANG CÁ NHÂN của từng sinh viên + Ảnh đại diện tách khỏi Thú cưng */}
                    <div
                      data-testid={`leaderboard-top-profile-bg-${rank}`}
                      className={`relative overflow-hidden rounded-2xl border px-3 pt-9 pb-2 ${gear.profileBgMeta.cardClass}`}
                    >
                      {/* Ảnh đại diện thật ở góc trên trái (không bao giờ che Pet ở góc dưới phải) */}
                      <div className="absolute top-2 left-2 z-20 flex items-center gap-1.5">
                        <AvatarCircle
                          fullName={item.fullName}
                          avatarUrl={item.avatarUrl}
                          size="sm"
                          isPremium={item.isPremium}
                        />
                        {gear.profileBgMeta.decorEmoji && (
                          <span
                            aria-hidden="true"
                            className="rounded-full bg-white/85 px-1.5 py-0.5 text-[11px] shadow-2xs"
                          >
                            {gear.profileBgMeta.decorEmoji}
                          </span>
                        )}
                      </div>

                      {/* Huy hiệu Hạng & Điểm cộng góc trên phải */}
                      <div className="absolute top-2 right-2 z-20">
                        <span
                          className={`inline-flex whitespace-nowrap items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold shadow-xs ${rankBadgeCls}`}
                        >
                          {isFirst ? (
                            <Crown className="h-3 w-3 shrink-0" />
                          ) : (
                            <Trophy className="h-3 w-3 shrink-0" />
                          )}
                          <span>
                            Hạng {rank} · +{item.bonusPoints}đ
                          </span>
                        </span>
                      </div>

                      {/* Nhân vật đủ mũ, tóc, kính, áo, giày, thú cưng & khung Premium */}
                      <div className="relative z-10 flex justify-center pt-1">
                        <AvatarCharacter
                          gender={item.gender}
                          equipped={item.equippedCharacter}
                          size={isFirst ? "lg" : "md"}
                          isPremium={item.isPremium}
                          showFrame
                        />
                      </div>
                    </div>

                    {/* Tên & Danh hiệu */}
                    <div className="space-y-1">
                      <div className="text-base font-extrabold leading-snug">
                        <StyledUserName
                          name={item.fullName}
                          effectKey={
                            normalizeEquippedCharacter(
                              item.equippedCharacter,
                              item.gender
                            ).nameEffect
                          }
                          isPremium={item.isPremium}
                          showPremiumBadge={Boolean(item.isPremium)}
                          badgeSize="xs"
                          className="justify-center"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <TitlePill title={item.title} />
                        {(item.username || item.classes.length > 0) && (
                          <span className="font-mono text-[11px] font-semibold text-slate-600">
                            {[item.username, item.classes.join(", ")]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Chữ điểm rõ ràng, nổi bật & giữ ngoại lệ 999 */}
                    <div className="fbu-lb-score-box rounded-xl px-3 py-2 space-y-0.5">
                      <div
                        data-testid={`leaderboard-top-score-${rank}`}
                        className="fbu-lb-score-value flex items-baseline justify-center gap-1.5 whitespace-nowrap text-xl font-black text-blue-700 tabular-nums"
                      >
                        {sortBy === "diligence" ? (
                          <>
                            <span>
                              {item.diligencePoints.toLocaleString("vi-VN")}
                            </span>
                            <span className="text-xs font-extrabold text-emerald-700">
                              Điểm Chăm
                            </span>
                          </>
                        ) : (
                          <>
                            <span>{primaryScore.valueText}</span>
                            <span className="text-xs font-bold text-slate-600">
                              {primaryScore.unitText}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-600">
                        {subMetric}
                      </div>
                    </div>

                    {/* Chuỗi học & Điểm Chăm */}
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <span className="inline-flex whitespace-nowrap items-center gap-1 rounded-full border border-orange-200 bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-orange-900 tabular-nums">
                        <Flame className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                        Chuỗi {item.currentStreak.toLocaleString("vi-VN")} ngày
                      </span>
                      <span className="inline-flex whitespace-nowrap items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-900 tabular-nums">
                        💎 {item.diligencePoints.toLocaleString("vi-VN")} Điểm Chăm
                      </span>
                    </div>

                    {/* Huy hiệu đạt được */}
                    <BadgesStrip badges={item.badges} limit={4} center />

                    {/* Đủ đồ trang cá nhân: Mũ · Tóc · Kính · Áo · Thú cưng · Nền */}
                    <GearSummaryGrid
                      equipped={item.equippedCharacter}
                      gender={item.gender}
                      isPremium={item.isPremium}
                    />
                  </div>

                  {/* Bục bước Olympic: Hạng 1 Vàng cao hơn, Hạng 2 Xám, Hạng 3 Cam */}
                  <div
                    data-testid={`leaderboard-pedestal-${rank}`}
                    className={`flex items-center justify-center gap-1.5 rounded-b-2xl text-sm font-black tracking-wide ${pedestalCls}`}
                  >
                    {isFirst && <Crown className="h-4 w-4 shrink-0" />}
                    <span>
                      {isFirst ? "TOP 1 · QUÁN QUÂN" : `TOP ${rank}`}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </LeaderboardStageWrapper>
      )}

      {/* Bằng khen online đã chốt trong tháng */}
      {awards.length > 0 && (
        <section className="rounded-2xl border border-emerald-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-center gap-2 text-center">
            <Award className="h-5 w-5 shrink-0 text-emerald-700" />
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              {isHonorPreviewOnly
                ? `Bằng khen Vinh danh (Tạm tính trong tháng ${props.monthKey})`
                : `Bằng khen Online Bảng Phong Thần — Tháng ${props.monthKey}`}
            </h2>
          </div>
          <div className="mx-auto flex flex-wrap items-stretch justify-center gap-4">
            {awards.map((aw) => {
              const cardWidthCls =
                awards.length === 1
                  ? "w-full max-w-md"
                  : awards.length === 2
                  ? "w-full max-w-md sm:w-[calc(50%-0.5rem)]"
                  : "w-full max-w-sm sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.7rem)]";

              return (
                <div
                  key={aw.id}
                  className={`${cardWidthCls} flex flex-col items-center justify-center rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-white to-yellow-50 px-5 py-5 text-center shadow-xs space-y-1.5 ${
                    aw.user.isPremium ? "fbu-premium-leaderboard-card" : ""
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                    {aw.isHonorPreview
                      ? `Vinh danh tháng ${aw.monthKey}`
                      : `Bằng khen Online · Tháng ${aw.monthKey}`}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    Hạng {aw.rank} Bảng Phong Thần
                  </div>
                  <div className="w-full text-base font-bold text-blue-800">
                    <StyledUserName
                      name={aw.user.fullName}
                      effectKey={
                        aw.user.equippedCharacter
                          ? normalizeEquippedCharacter(
                              aw.user.equippedCharacter,
                              aw.user.gender
                            ).nameEffect
                          : undefined
                      }
                      isPremium={aw.user.isPremium}
                      showPremiumBadge={Boolean(aw.user.isPremium)}
                      badgeSize="xs"
                      className="justify-center"
                    />
                  </div>
                  {aw.user.username && (
                    <div className="text-xs font-mono text-slate-500">
                      MSSV: {aw.user.username}
                    </div>
                  )}
                  <div className="pt-1 text-xs font-bold leading-relaxed text-emerald-700">
                    {aw.diligencePoints.toLocaleString("vi-VN")} Điểm Chăm · Thưởng +
                    {aw.bonusPoints} điểm kiểm tra học phần
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bảng cấu hình Điểm cộng Top 1/2/3 & nút chốt tháng dành cho Giáo viên / Admin */}
      {props.canConfigure && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Settings2 className="h-5 w-5 shrink-0 text-blue-700" />
                <h2 className="text-base font-bold text-slate-900">
                  Cấu hình Điểm cộng Top 3 &amp; Chốt Bằng khen tháng
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Bằng khen tháng áp dụng cho{" "}
                <strong className="text-slate-800">
                  Toàn trường tháng {props.monthKey}
                </strong>{" "}
                theo Điểm TB kiểm tra (mỗi tháng chỉ chốt chính thức 1 lần, không ghi đè).
                {(classId !== "" || period !== "month") && (
                  <span className="ml-1 font-semibold text-amber-700">
                    (Hãy chọn &ldquo;Tháng này&rdquo; &amp; &ldquo;Toàn trường&rdquo; để xem đúng bảng Top 3.)
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {props.isAdmin && (
                <Link
                  href="/admin/settings#leaderboard-theme-manager"
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Tùy chỉnh Theme Phong Thần</span>
                </Link>
              )}
              <button
                type="button"
                disabled={
                  awarding ||
                  isOfficiallyFinalized ||
                  !canFinalizeMonth ||
                  classId !== "" ||
                  period !== "month"
                }
                title={
                  isOfficiallyFinalized
                    ? `Tháng ${props.monthKey} đã chốt Bằng khen chính thức`
                    : !canFinalizeMonth
                    ? `Chưa hết tháng ${props.monthKey} — chỉ có thể chốt vào ngày cuối tháng hoặc sau khi sang tháng mới`
                    : classId !== "" || period !== "month"
                    ? "Chuyển bộ lọc về Toàn trường · Tháng này để chốt Bằng khen"
                    : undefined
                }
                onClick={() => void handleAwardMonthly()}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {awarding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Medal className="h-3.5 w-3.5" />
                )}
                <span>
                  {isOfficiallyFinalized
                    ? `Đã chốt tháng ${props.monthKey}`
                    : !canFinalizeMonth
                    ? `Chờ cuối tháng để chốt (${props.monthKey})`
                    : `Chốt & Trao Bằng khen tháng ${props.monthKey}`}
                </span>
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 items-end">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Điểm cộng Top 1
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={top1}
                onChange={(e) => setTop1(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Điểm cộng Top 2
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={top2}
                onChange={(e) => setTop2(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Điểm cộng Top 3
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={top3}
                onChange={(e) => setTop3(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              disabled={savingBonus}
              onClick={() => void handleSaveBonus()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {savingBonus && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Lưu mức điểm cộng</span>
            </button>
          </div>
        </section>
      )}

      {/* Bảng xếp hạng đầy đủ: Hiện đủ đồ trang cá nhân, nhân vật, mũ, tóc, kính, áo, thú cưng, khung Premium, huy hiệu, danh hiệu, chuỗi học, Điểm Chăm */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">
            Bảng xếp hạng ({totalCount} sinh viên)
          </h2>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">
            {sortBy === "diligence"
              ? "Xếp theo Điểm Chăm"
              : "Xếp theo Điểm TB kiểm tra"}
          </span>
        </div>

        {/* Giao diện thẻ gọn gàng trên điện thoại (< 768px) */}
        <div className="space-y-3 md:hidden" data-testid="leaderboard-mobile-list">
          {ranked.map((r) => {
            const isMe = r.userId === props.currentUserId;
            const rankBadgeCls =
              r.rank === 1
                ? "bg-amber-400 text-amber-950 ring-1 ring-amber-500/60"
                : r.rank === 2
                ? "bg-slate-200 text-slate-800 ring-1 ring-slate-300"
                : r.rank === 3
                ? "bg-orange-200 text-orange-950 ring-1 ring-orange-300"
                : "bg-slate-100 text-slate-700";

            const avgParts = formatLeaderboardScoreParts(r.examAvgScore);
            const bestParts = formatLeaderboardScoreParts(r.bestExamScore);

            return (
              <div
                key={`mobile-${r.userId}`}
                data-testid={`leaderboard-mobile-row-${r.userId}`}
                className={`rounded-2xl border p-3.5 shadow-2xs transition space-y-2.5 ${
                  r.isPremium
                    ? "fbu-premium-card border-2 border-amber-400"
                    : isMe
                    ? "border-blue-300 bg-blue-50/50"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`inline-flex h-7 min-w-[2.1rem] shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-extrabold tabular-nums ${rankBadgeCls}`}
                    >
                      #{r.rank}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <AvatarCircle
                        fullName={r.fullName}
                        avatarUrl={r.avatarUrl}
                        size="xs"
                        isPremium={r.isPremium}
                      />
                      <AvatarCharacter
                        gender={r.gender}
                        equipped={r.equippedCharacter}
                        size="xs"
                        isPremium={r.isPremium}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1 font-semibold text-slate-900">
                        <StyledUserName
                          name={r.fullName}
                          effectKey={
                            normalizeEquippedCharacter(
                              r.equippedCharacter,
                              r.gender
                            ).nameEffect
                          }
                          isPremium={r.isPremium}
                          showPremiumBadge={Boolean(r.isPremium)}
                          badgeSize="xs"
                        />
                        {isMe && (
                          <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                            Bạn
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                        <TitlePill title={r.title} />
                        {r.username && <span className="font-mono">{r.username}</span>}
                        <span>Lớp: {r.classes.join(", ") || "—"}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <BadgesStrip badges={r.badges} limit={4} />
                <GearSummaryGrid
                  equipped={r.equippedCharacter}
                  gender={r.gender}
                  isPremium={r.isPremium}
                  compact
                />

                <div
                  className={`grid grid-cols-3 gap-2 rounded-xl p-2.5 text-center text-xs ${
                    r.isPremium
                      ? "border border-amber-200/80 bg-white/95"
                      : "bg-slate-50/95"
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Điểm TB
                    </div>
                    <div className="mt-0.5 font-extrabold tabular-nums text-blue-700">
                      {r.completedExamsCount > 0
                        ? `${avgParts.valueText} ${avgParts.unitText}`
                        : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Cao nhất
                    </div>
                    <div className="mt-0.5 font-bold tabular-nums text-slate-900">
                      {r.completedExamsCount > 0
                        ? `${bestParts.valueText} ${bestParts.unitText}`
                        : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Tỷ lệ đúng
                    </div>
                    <div className="mt-0.5 font-bold tabular-nums text-slate-900">
                      {r.submittedAttemptsCount > 0 ? `${r.accuracyPercent}%` : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Bài đã làm
                    </div>
                    <div className="mt-0.5 font-semibold tabular-nums text-slate-700">
                      {r.completedExamsCount > 0
                        ? `${r.completedExamsCount} bài`
                        : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Chuỗi học
                    </div>
                    <div className="mt-0.5 font-bold tabular-nums text-orange-700">
                      🔥 {r.currentStreak.toLocaleString("vi-VN")} ngày
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Điểm Chăm
                    </div>
                    <div className="mt-0.5 font-extrabold tabular-nums text-emerald-700">
                      {r.diligencePoints.toLocaleString("vi-VN")}đ
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bảng rộng rãi trên máy tính & tablet (>= 768px) */}
        <div
          data-testid="leaderboard-desktop-table"
          className="hidden md:block overflow-x-auto rounded-xl border border-slate-200/90"
        >
          <table className="w-full min-w-[820px] lg:min-w-full border-collapse text-left text-[13px]">
            <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-[62px] px-2.5 py-3 text-center whitespace-nowrap">
                  Hạng
                </th>
                <th className="min-w-[250px] max-w-[340px] px-2.5 py-3 whitespace-nowrap">
                  Sinh viên · Đồ cá nhân · Danh hiệu
                </th>
                <th className="w-[105px] px-2 py-3 whitespace-nowrap">
                  Lớp
                </th>
                <th className="px-2 py-3 text-right whitespace-nowrap">
                  Bài làm
                </th>
                <th className="px-2 py-3 text-right whitespace-nowrap">
                  Đúng
                </th>
                <th className="px-2 py-3 text-right whitespace-nowrap">
                  Cao nhất
                </th>
                <th className="px-2.5 py-3 text-right whitespace-nowrap">
                  Điểm TB
                </th>
                <th
                  className="px-2.5 py-3 text-right whitespace-nowrap"
                  title="Số ngày học liên tiếp hiện tại (kèm tổng số ngày có hoạt động học trong kỳ nếu khác chuỗi hiện tại)"
                >
                  Chuỗi 🔥
                </th>
                <th className="pl-2 pr-3.5 py-3 text-right whitespace-nowrap">
                  Điểm Chăm
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ranked.map((r, rowIdx) => {
                const isMe = r.userId === props.currentUserId;
                const rankBadgeCls =
                  r.rank === 1
                    ? "bg-amber-400 text-amber-950 ring-1 ring-amber-500/60 shadow-2xs"
                    : r.rank === 2
                    ? "bg-slate-200 text-slate-800 ring-1 ring-slate-300"
                    : r.rank === 3
                    ? "bg-orange-200 text-orange-950 ring-1 ring-orange-300"
                    : "bg-slate-100 text-slate-700";

                const avgParts = formatLeaderboardScoreParts(r.examAvgScore);
                const bestParts = formatLeaderboardScoreParts(r.bestExamScore);

                return (
                  <StaggerRow
                    key={r.userId}
                    index={rowIdx}
                    delayStepMs={18}
                    className={
                      r.isPremium && isMe
                        ? "fbu-premium-leaderboard-row font-semibold"
                        : r.isPremium
                        ? "fbu-premium-leaderboard-row"
                        : isMe
                        ? "bg-blue-50/70 font-semibold"
                        : "hover:bg-slate-50/90"
                    }
                  >
                    <td className="px-2.5 py-3 text-center whitespace-nowrap align-top">
                      <span
                        className={`inline-flex min-w-[2.1rem] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-extrabold tabular-nums ${rankBadgeCls}`}
                      >
                        #{r.rank}
                      </span>
                    </td>
                    <td className="px-2.5 py-3 min-w-[250px] max-w-[340px]">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                          <AvatarCircle
                            fullName={r.fullName}
                            avatarUrl={r.avatarUrl}
                            size="sm"
                            isPremium={r.isPremium}
                          />
                          <AvatarCharacter
                            gender={r.gender}
                            equipped={r.equippedCharacter}
                            size="xs"
                            isPremium={r.isPremium}
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold leading-snug text-slate-900">
                            <StyledUserName
                              name={r.fullName}
                              effectKey={
                                normalizeEquippedCharacter(
                                  r.equippedCharacter,
                                  r.gender
                                ).nameEffect
                              }
                              isPremium={r.isPremium}
                              showPremiumBadge={Boolean(r.isPremium)}
                              badgeSize="xs"
                            />
                            <TitlePill title={r.title} />
                            {isMe && (
                              <span className="shrink-0 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                Bạn
                              </span>
                            )}
                          </div>
                          {r.username && (
                            <div className="font-mono text-[11px] text-slate-500">
                              {r.username}
                            </div>
                          )}
                          <BadgesStrip badges={r.badges} limit={4} />
                          <GearSummaryGrid
                            equipped={r.equippedCharacter}
                            gender={r.gender}
                            isPremium={r.isPremium}
                            compact
                          />
                        </div>
                      </div>
                    </td>
                    <td
                      className="px-2 py-3 max-w-[110px] truncate text-xs font-medium text-slate-600 whitespace-nowrap align-top"
                      title={r.classes.join(", ") || undefined}
                    >
                      {r.classes.join(", ") || "—"}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap align-top">
                      {r.completedExamsCount > 0 ? (
                        <span>
                          <strong className="font-semibold text-slate-900">
                            {r.completedExamsCount} bài
                          </strong>
                          {r.submittedAttemptsCount > r.completedExamsCount
                            ? ` (${r.submittedAttemptsCount}l)`
                            : ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2 py-3 text-right font-semibold tabular-nums text-slate-700 whitespace-nowrap align-top">
                      {r.submittedAttemptsCount > 0 ? `${r.accuracyPercent}%` : "—"}
                    </td>
                    <td className="px-2 py-3 text-right font-bold tabular-nums text-slate-900 whitespace-nowrap align-top">
                      {r.completedExamsCount > 0
                        ? `${bestParts.valueText} ${bestParts.unitText}`
                        : "—"}
                    </td>
                    <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap align-top">
                      {r.completedExamsCount > 0 ? (
                        <span className="fbu-lb-score-box inline-flex items-baseline gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold text-blue-700">
                          <span className="text-sm font-black">{avgParts.valueText}</span>
                          <span className="text-[11px] font-bold text-slate-600">
                            {avgParts.unitText}
                          </span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td
                      className="px-2.5 py-3 text-right font-bold tabular-nums text-orange-700 whitespace-nowrap align-top"
                      title={`Chuỗi học liên tiếp hiện tại: ${r.currentStreak.toLocaleString("vi-VN")} ngày · Tổng số ngày có hoạt động học trong kỳ: ${r.activeDaysCount.toLocaleString("vi-VN")} ngày`}
                    >
                      <span>🔥 {r.currentStreak.toLocaleString("vi-VN")} ngày</span>
                      {r.activeDaysCount > r.currentStreak && (
                        <span className="block font-normal text-[11px] text-slate-500">
                          Tổng {r.activeDaysCount.toLocaleString("vi-VN")} ngày
                        </span>
                      )}
                    </td>
                    <td
                      className="pl-2 pr-3.5 py-3 text-right font-extrabold tabular-nums text-emerald-700 whitespace-nowrap align-top"
                      title={`Cộng dồn trong kỳ (học tập tối đa 100đ/ngày + thưởng riêng): Ôn tập ${r.breakdown.practice.toLocaleString("vi-VN")} | Kiểm tra ${r.breakdown.exam.toLocaleString("vi-VN")} | Ôn thẻ ${r.breakdown.review.toLocaleString("vi-VN")} | Đúng hạn ${r.breakdown.onTime.toLocaleString("vi-VN")} | Báo lỗi ${r.breakdown.bug.toLocaleString("vi-VN")}${(r.breakdown.streakBonus ?? 0) > 0 ? ` | Thưởng/Quà: +${(r.breakdown.streakBonus ?? 0).toLocaleString("vi-VN")}` : ""}`}
                    >
                      <span>{r.diligencePoints.toLocaleString("vi-VN")}đ</span>
                      {(r.breakdown.streakBonus ?? 0) > 0 && (
                        <span className="block text-[10px] font-semibold text-amber-700">
                          (gồm +{(r.breakdown.streakBonus ?? 0).toLocaleString("vi-VN")}đ thưởng)
                        </span>
                      )}
                    </td>
                  </StaggerRow>
                );
              })}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={safeLeaderboardPage}
          totalPages={totalPages}
          totalItems={totalCount}
          pageSize={props.pageSize}
          itemLabel="sinh viên"
          className="pr-24 sm:pr-28"
          onPageChange={(nextPage) => {
            void refreshBoard(period, sortBy, classId, nextPage);
          }}
        />
      </section>
    </div>
  );
}
