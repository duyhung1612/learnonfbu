"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Gender } from "@prisma/client";
import { motion } from "framer-motion";
import { Award, Crown, Flame, Loader2, Medal, Settings2, Trophy } from "lucide-react";
import { getInitials } from "@/lib/auth/password";
import { normalizeEquippedCharacter } from "@/lib/avatar-shop";
import { AvatarCharacter, StyledUserName } from "./AvatarCharacter";
import { PremiumBadge } from "./PremiumBadge";
import { StaggerRow, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";

type LeaderboardPeriod = "month" | "week" | "all";
type LeaderboardSortBy = "avg" | "diligence";

interface LeaderboardEntry {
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
  };
  isOfficiallyFinalized?: boolean;
  canFinalizeMonth?: boolean;
  canConfigure: boolean;
  currentUserId: string;
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
}

function formatScoreVi(val: number): string {
  return val.toLocaleString("vi-VN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function AvatarCircle({
  fullName,
  avatarUrl,
  size = "md",
  isPremium = false,
}: {
  fullName: string;
  avatarUrl: string | null;
  size?: "sm" | "md" | "lg";
  isPremium?: boolean;
}) {
  const cls =
    size === "lg"
      ? "h-14 w-14 text-base"
      : size === "sm"
      ? "h-8 w-8 text-xs"
      : "h-10 w-10 text-xs";
  const initials = getInitials(fullName);

  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={fullName}
        className={`${cls} shrink-0 rounded-full object-cover ${
          isPremium ? "fbu-premium-avatar-ring" : "ring-2 ring-amber-200"
        }`}
      />
    );
  }
  return (
    <span
      className={`${cls} inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${
        isPremium
          ? "fbu-premium-avatar-ring bg-gradient-to-br from-amber-600 to-amber-800"
          : "bg-blue-700"
      }`}
    >
      {initials || "F"}
    </span>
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
  const [isOfficiallyFinalized, setIsOfficiallyFinalized] = useState(
    Boolean(props.isOfficiallyFinalized)
  );
  const [canFinalizeMonth, setCanFinalizeMonth] = useState(
    Boolean(props.canFinalizeMonth)
  );
  const [loading, setLoading] = useState(false);
  const [awarding, setAwarding] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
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
    setIsOfficiallyFinalized(Boolean(props.isOfficiallyFinalized));
    setCanFinalizeMonth(Boolean(props.canFinalizeMonth));
  }, [
    props.initialPeriod,
    props.initialSortBy,
    props.initialClassId,
    props.page,
    props.totalPages,
    props.totalCount,
    props.topThree,
    props.ranked,
    props.mine,
    props.awards,
    props.isOfficiallyFinalized,
    props.canFinalizeMonth,
  ]);

  const [top1, setTop1] = useState(props.settings.top1BonusPoints);
  const [top2, setTop2] = useState(props.settings.top2BonusPoints);
  const [top3, setTop3] = useState(props.settings.top3BonusPoints);
  const [savingBonus, setSavingBonus] = useState(false);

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

  return (
    <div className="space-y-6">
      {/* Banner vinh danh */}
      <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50 to-orange-50 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/80 px-3 py-0.5 text-xs font-bold text-amber-950">
              <Crown className="h-3.5 w-3.5" />
              Dữ liệu trực tiếp từ điểm bài kiểm tra &amp; lịch sử rèn luyện
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Bảng Phong Thần — Kết quả Kiểm tra &amp; Điểm Chăm
            </h1>
            <p className="text-xs leading-relaxed text-slate-700 max-w-2xl">
              {sortBy === "diligence" ? (
                <>
                  Công thức xếp hạng hiện tại: <strong>Tổng Điểm Chăm</strong> (tối đa 100đ/ngày từ làm bài, ôn thẻ, đúng hạn &amp; báo lỗi); đồng hạng ưu tiên Điểm TB, số lần làm và tỷ lệ đúng. Bằng khen tháng chính thức chốt 1 lần/tháng theo Điểm TB Kiểm tra (+<strong>{top1}đ / +{top2}đ / +{top3}đ</strong>).
                </>
              ) : (
                <>
                  Công thức xếp hạng: <strong>Điểm TB (thang 10)</strong> = trung bình tất cả các lần làm đã chốt điểm; đồng hạng ưu tiên số lần làm nhiều hơn, tỷ lệ đúng, rồi Điểm Chăm (tối đa 100đ/ngày), chuỗi ngày và tên. Top 3 nhận Bằng khen online + điểm cộng học phần (<strong>+{top1}đ / +{top2}đ / +{top3}đ</strong>).
                </>
              )}
            </p>
          </div>

          {mine && (
            <div
              className={`w-full sm:w-auto rounded-2xl border px-5 py-3.5 text-left sm:text-right shadow-xs ${
                mine.isPremium
                  ? "fbu-premium-card fbu-premium-leaderboard-card border-amber-400"
                  : "border-amber-300 bg-white"
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5 sm:justify-end text-[11px] font-bold uppercase text-slate-500">
                {mine.isPremium && <PremiumBadge size="xs" />}
                <span>Thứ hạng của bạn ({periodLabel})</span>
              </div>
              <div className="mt-0.5 text-2xl font-extrabold text-amber-700">
                Hạng #{mine.rank}
              </div>
              <div className="text-xs font-bold text-blue-700">
                Điểm TB {formatScoreVi(mine.examAvgScore)} / 10 · {mine.completedExamsCount} bài
                {mine.completedExamsCount > 0 ? ` (Cao nhất ${formatScoreVi(mine.bestExamScore)}/10)` : ""}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-slate-600">
                {mine.diligencePoints.toLocaleString("vi-VN")} Điểm Chăm · 🔥 Chuỗi{" "}
                {mine.currentStreak.toLocaleString("vi-VN")} ngày
                {mine.activeDaysCount > 0
                  ? ` (${mine.activeDaysCount.toLocaleString("vi-VN")} ngày học)`
                  : ""}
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

      {/* Bục vinh danh Olympic 2 - 1 - 3 với Nhân vật hoạt họa */}
      {topThree.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3 md:items-end pt-2">
          {topThree.map((item, idx) => {
            const rank = idx + 1;
            const orderClass =
              rank === 1
                ? "order-1 md:order-2 md:pb-3"
                : rank === 2
                ? "order-2 md:order-1"
                : "order-3 md:order-3";
            const ringStyle =
              rank === 1
                ? "border-amber-400 bg-gradient-to-b from-amber-50 via-yellow-50/40 to-white shadow-md"
                : rank === 2
                ? "border-slate-300 bg-gradient-to-b from-slate-50 to-white"
                : "border-orange-300 bg-gradient-to-b from-orange-50 to-white";
            const badgeStyle =
              rank === 1
                ? "bg-amber-500 text-white"
                : rank === 2
                ? "bg-slate-600 text-white"
                : "bg-orange-600 text-white";
            const pedestalStyle =
              rank === 1
                ? "fbu-pedestal h-12 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-amber-950"
                : rank === 2
                ? "fbu-pedestal h-8 bg-gradient-to-r from-slate-400 via-slate-300 to-slate-400 text-slate-900"
                : "h-6 bg-gradient-to-r from-orange-500 via-orange-400 to-orange-500 text-white";

            const subMetric =
              sortBy === "diligence"
                ? `Điểm TB: ${formatScoreVi(item.examAvgScore)}/10 · ${item.completedExamsCount} bài (${item.submittedAttemptsCount} lượt)`
                : item.completedExamsCount > 0
                ? `Cao nhất ${formatScoreVi(item.bestExamScore)}/10 · ${item.completedExamsCount} bài (${item.submittedAttemptsCount} lượt) · ${item.accuracyPercent}% đúng`
                : "Chưa có bài kiểm tra";

            const podiumDelay = rank === 3 ? 0.04 : rank === 2 ? 0.12 : 0.2;

            return (
              <motion.div
                key={`${period}-${sortBy}-${classId}-${item.userId}`}
                initial={{ opacity: 0, y: 20, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.34, delay: podiumDelay, ease: UX_SPRING }}
                className={`flex flex-col ${orderClass}`}
              >
                <div
                  className={`rounded-t-2xl border-2 border-b-0 p-5 text-center space-y-2 ${ringStyle} ${
                    item.isPremium
                      ? "fbu-premium-leaderboard-card ring-2 ring-amber-400/80"
                      : ""
                  }`}
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <span
                      className={`inline-flex whitespace-nowrap items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${badgeStyle}`}
                    >
                      {rank === 1 ? (
                        <Crown className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Trophy className="h-3.5 w-3.5 shrink-0" />
                      )}
                      Hạng {rank} · +{item.bonusPoints}đ cộng
                    </span>
                  </div>

                  <div className="flex justify-center pt-1 pb-1.5">
                    <div className="relative inline-block">
                      <AvatarCharacter
                        gender={item.gender}
                        equipped={item.equippedCharacter}
                        size={rank === 1 ? "lg" : "md"}
                        isPremium={item.isPremium}
                      />
                      <div className="absolute -bottom-1 -right-1 z-10 rounded-full ring-2 ring-white">
                        <AvatarCircle
                          fullName={item.fullName}
                          avatarUrl={item.avatarUrl}
                          size="sm"
                          isPremium={item.isPremium}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="text-base font-bold pt-1">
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
                  {(item.username || item.classes.length > 0) && (
                    <div className="text-xs font-mono text-slate-500">
                      {[item.username, item.classes.join(", ")]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}
                  <div className="pt-1 whitespace-nowrap text-xl font-extrabold text-blue-700 tabular-nums">
                    {sortBy === "diligence"
                      ? `${item.diligencePoints.toLocaleString("vi-VN")} Điểm Chăm`
                      : `${formatScoreVi(item.examAvgScore)} / 10`}
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    {subMetric}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                    <span className="inline-flex whitespace-nowrap items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-orange-800">
                      <Flame className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                      Chuỗi {item.currentStreak.toLocaleString("vi-VN")} ngày
                    </span>
                    <span className="inline-flex whitespace-nowrap items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                      {item.diligencePoints.toLocaleString("vi-VN")} Điểm Chăm
                    </span>
                  </div>
                </div>

                {/* Bục bước Olympic */}
                <div
                  className={`flex items-center justify-center rounded-b-2xl text-sm font-black tracking-wide shadow-sm ${pedestalStyle}`}
                >
                  TOP {rank}
                </div>
              </motion.div>
            );
          })}
        </div>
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
                    {aw.diligencePoints.toLocaleString("vi-VN")} Điểm Chăm · Thưởng +{aw.bonusPoints} điểm kiểm tra học phần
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
                Bằng khen tháng áp dụng cho <strong className="text-slate-800">Toàn trường tháng {props.monthKey}</strong> theo Điểm TB kiểm tra (mỗi tháng chỉ chốt chính thức 1 lần, không ghi đè).
                {(classId !== "" || period !== "month") && (
                  <span className="ml-1 font-semibold text-amber-700">
                    (Hãy chọn &ldquo;Tháng này&rdquo; &amp; &ldquo;Toàn trường&rdquo; để xem đúng bảng Top 3.)
                  </span>
                )}
              </p>
            </div>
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

      {/* Bảng xếp hạng đầy đủ */}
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
        <div className="space-y-3 md:hidden">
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

            return (
              <div
                key={`mobile-${r.userId}`}
                className={`rounded-2xl border p-3.5 shadow-2xs transition ${
                  r.isPremium
                    ? "fbu-premium-card border-2 border-amber-400"
                    : isMe
                    ? "border-blue-300 bg-blue-50/50"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`inline-flex h-7 min-w-[2.25rem] shrink-0 items-center justify-center rounded-full px-2 text-xs font-extrabold tabular-nums ${rankBadgeCls}`}
                    >
                      #{r.rank}
                    </span>
                    {r.equippedCharacter ? (
                      <AvatarCharacter
                        gender={r.gender}
                        equipped={r.equippedCharacter}
                        size="xs"
                        isPremium={r.isPremium}
                      />
                    ) : (
                      <AvatarCircle
                        fullName={r.fullName}
                        avatarUrl={r.avatarUrl}
                        size="sm"
                        isPremium={r.isPremium}
                      />
                    )}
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
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        {r.username && <span className="font-mono">{r.username}</span>}
                        <span>Lớp: {r.classes.join(", ") || "—"}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  className={`mt-3 grid grid-cols-3 gap-2 rounded-xl p-2.5 text-center text-xs ${
                    r.isPremium
                      ? "border border-amber-200/80 bg-white/90"
                      : "bg-slate-50/90"
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Điểm TB
                    </div>
                    <div className="mt-0.5 font-extrabold tabular-nums text-blue-700">
                      {r.completedExamsCount > 0 ? `${formatScoreVi(r.examAvgScore)}/10` : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Cao nhất
                    </div>
                    <div className="mt-0.5 font-bold tabular-nums text-slate-800">
                      {r.completedExamsCount > 0 ? `${formatScoreVi(r.bestExamScore)}/10` : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Tỷ lệ đúng
                    </div>
                    <div className="mt-0.5 font-bold tabular-nums text-slate-800">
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

        {/* Bảng rộng rãi, căn đều cột số trên máy tính & tablet (>= 768px) */}
        <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200/90">
          <table className="w-full min-w-[960px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="w-[76px] px-4 py-3 text-center whitespace-nowrap">
                  Hạng
                </th>
                <th className="min-w-[240px] px-3.5 py-3 whitespace-nowrap">
                  Sinh viên
                </th>
                <th className="min-w-[120px] px-3.5 py-3 whitespace-nowrap">
                  Lớp
                </th>
                <th className="px-3.5 py-3 text-right whitespace-nowrap">
                  Bài đã làm
                </th>
                <th className="px-3.5 py-3 text-right whitespace-nowrap">
                  Tỷ lệ đúng
                </th>
                <th className="px-3.5 py-3 text-right whitespace-nowrap">
                  Cao nhất
                </th>
                <th className="px-3.5 py-3 text-right whitespace-nowrap">
                  Điểm TB (/10)
                </th>
                <th
                  className="px-3.5 py-3 text-right whitespace-nowrap"
                  title="Số ngày học liên tiếp hiện tại (kèm tổng số ngày có hoạt động học trong kỳ nếu khác chuỗi hiện tại)"
                >
                  Chuỗi học 🔥
                </th>
                <th className="px-4 py-3 text-right whitespace-nowrap">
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

                return (
                  <StaggerRow
                    key={r.userId}
                    index={rowIdx}
                    delayStepMs={22}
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
                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex min-w-[2.25rem] items-center justify-center rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ${rankBadgeCls}`}
                      >
                        #{r.rank}
                      </span>
                    </td>
                    <td className="px-3.5 py-3.5 min-w-[240px] max-w-[300px]">
                      <div className="flex items-center gap-3 min-w-0">
                        {r.equippedCharacter ? (
                          <div className="shrink-0">
                            <AvatarCharacter
                              gender={r.gender}
                              equipped={r.equippedCharacter}
                              size="xs"
                              isPremium={r.isPremium}
                            />
                          </div>
                        ) : (
                          <AvatarCircle
                            fullName={r.fullName}
                            avatarUrl={r.avatarUrl}
                            size="sm"
                            isPremium={r.isPremium}
                          />
                        )}
                        <div className="min-w-0">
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
                            {isMe && (
                              <span className="shrink-0 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                Bạn
                              </span>
                            )}
                          </div>
                          {r.username && (
                            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {r.username}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td
                      className="px-3.5 py-3.5 max-w-[165px] truncate text-xs font-medium text-slate-600 whitespace-nowrap"
                      title={r.classes.join(", ") || undefined}
                    >
                      {r.classes.join(", ") || "—"}
                    </td>
                    <td className="px-3.5 py-3.5 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {r.completedExamsCount > 0 ? (
                        <span>
                          <strong className="font-semibold text-slate-900">
                            {r.completedExamsCount} bài
                          </strong>
                          {r.submittedAttemptsCount > r.completedExamsCount
                            ? ` (${r.submittedAttemptsCount} lượt)`
                            : ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3.5 py-3.5 text-right font-semibold tabular-nums text-slate-700 whitespace-nowrap">
                      {r.submittedAttemptsCount > 0 ? `${r.accuracyPercent}%` : "—"}
                    </td>
                    <td className="px-3.5 py-3.5 text-right font-semibold tabular-nums text-slate-800 whitespace-nowrap">
                      {r.completedExamsCount > 0 ? `${formatScoreVi(r.bestExamScore)}/10` : "—"}
                    </td>
                    <td className="px-3.5 py-3.5 text-right tabular-nums whitespace-nowrap">
                      {r.completedExamsCount > 0 ? (
                        <span className="inline-flex items-center rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-extrabold text-blue-700 ring-1 ring-blue-200/70">
                          {formatScoreVi(r.examAvgScore)} / 10
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td
                      className="px-3.5 py-3.5 text-right font-bold tabular-nums text-orange-700 whitespace-nowrap"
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
                      className="px-4 py-3.5 text-right font-extrabold tabular-nums text-emerald-700 whitespace-nowrap"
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
