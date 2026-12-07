"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import {
  type DailySubmissionPoint,
  diffInclusiveDays,
  formatDisplayDateFromKey,
  getTodayVietnamDateKey,
  isValidDateKey,
  type LatestExamChartItem,
  MAX_CUSTOM_RANGE_DAYS,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";

export type StatCardTone = "blue" | "emerald" | "purple" | "amber";
export type StatCardIcon =
  | "book"
  | "users"
  | "check"
  | "clock"
  | "teacher"
  | "class";

const TONE_CLASSES: Record<
  StatCardTone,
  { card: string; iconBox: string; badgeText: string }
> = {
  blue: {
    card: "border-blue-200/80 bg-gradient-to-br from-white via-white to-blue-50/70 hover:border-blue-300",
    iconBox: "bg-blue-100 text-blue-700",
    badgeText: "text-blue-700",
  },
  emerald: {
    card: "border-emerald-200/80 bg-gradient-to-br from-white via-white to-emerald-50/70 hover:border-emerald-300",
    iconBox: "bg-emerald-100 text-emerald-700",
    badgeText: "text-emerald-700",
  },
  purple: {
    card: "border-purple-200/80 bg-gradient-to-br from-white via-white to-purple-50/70 hover:border-purple-300",
    iconBox: "bg-purple-100 text-purple-700",
    badgeText: "text-purple-700",
  },
  amber: {
    card: "border-amber-200/80 bg-gradient-to-br from-white via-white to-amber-50/70 hover:border-amber-300",
    iconBox: "bg-amber-100 text-amber-700",
    badgeText: "text-amber-700",
  },
};

function renderStatIcon(icon: StatCardIcon) {
  switch (icon) {
    case "book":
      return <BookOpen className="h-5 w-5" />;
    case "users":
      return <Users className="h-5 w-5" />;
    case "check":
      return <CheckCircle2 className="h-5 w-5" />;
    case "clock":
      return <Clock className="h-5 w-5" />;
    case "teacher":
      return <UserCheck className="h-5 w-5" />;
    case "class":
      return <GraduationCap className="h-5 w-5" />;
  }
}

export function DashboardStatCard(props: {
  index: number;
  href: string;
  title: string;
  value: number;
  sublabel: string;
  tone: StatCardTone;
  icon: StatCardIcon;
}) {
  const prefersReduced = useReducedMotion();
  const toneStyle = TONE_CLASSES[props.tone];

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.25,
        delay: props.index * 0.07,
        ease: UX_EASE,
      }}
    >
      <Link
        href={props.href}
        className={`group block h-full cursor-pointer rounded-2xl border p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md active:scale-[0.98] ${toneStyle.card}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {props.title}
            </span>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {props.value}
            </div>
          </div>
          <motion.span
            initial={prefersReduced ? false : { scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{
              duration: 0.28,
              delay: props.index * 0.07 + 0.08,
              ease: UX_SPRING,
            }}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 ${toneStyle.iconBox}`}
          >
            {renderStatIcon(props.icon)}
          </motion.span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">{props.sublabel}</span>
          <span
            className={`inline-flex items-center gap-0.5 font-semibold opacity-0 transition-all duration-200 group-hover:translate-x-1 group-hover:opacity-100 ${toneStyle.badgeText}`}
          >
            Xem <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </Link>
    </motion.div>
  );
}

const emptySubscribe = () => () => {};
function useIsMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function SubmissionChartTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: DailySubmissionPoint; value?: number }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold text-slate-900">Ngày {item.fullDate}</div>
      <div className="mt-0.5 font-bold text-blue-700">
        {item.count} lượt nộp bài
      </div>
    </div>
  );
}

function ExamBarTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: LatestExamChartItem }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-bold text-slate-900">{item.title}</div>
      <div className="mt-1 text-slate-600">
        Số câu hỏi: <strong>{item.questionCount} câu</strong>
      </div>
      <div className="font-semibold text-blue-700">
        Số lượt làm: {item.attemptCount} lượt
      </div>
    </div>
  );
}

function buildXAxisTicks(series: DailySubmissionPoint[]): string[] {
  if (series.length <= 10) return series.map((pt) => pt.label);
  const step =
    series.length <= 18
      ? 2
      : series.length <= 35
      ? 4
      : series.length <= 65
      ? 7
      : 10;
  const ticks: string[] = [];
  for (let i = 0; i < series.length; i += step) {
    ticks.push(series[i].label);
  }
  const lastLabel = series[series.length - 1]?.label;
  if (lastLabel && ticks[ticks.length - 1] !== lastLabel) {
    if (ticks.length >= 2 && (series.length - 1) % step < Math.ceil(step / 2)) {
      ticks[ticks.length - 1] = lastLabel;
    } else {
      ticks.push(lastLabel);
    }
  }
  return ticks;
}

const BAR_COLORS = ["#1d4ed8", "#2563eb", "#3b82f6", "#60a5fa", "#93c5fd"];

type RangeMeta =
  | {
      mode: "preset";
      presetDays: 7 | 14 | 30;
      fromKey: string;
      toKey: string;
    }
  | {
      mode: "custom";
      presetDays: null;
      fromKey: string;
      toKey: string;
    };

export function DashboardAnalyticsCharts(props: {
  series30Days: DailySubmissionPoint[];
  latestExams: LatestExamChartItem[];
  viewAllHref: string;
  enableCustomDateRange?: boolean;
  todayKey?: string;
}) {
  const router = useRouter();
  const mounted = useIsMounted();
  const prefersReduced = useReducedMotion();
  const [isNarrow, setIsNarrow] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const effectiveTodayKey =
    props.todayKey ||
    props.series30Days[props.series30Days.length - 1]?.dateKey ||
    getTodayVietnamDateKey();
  const default7dFrom = shiftVietnamDateKey(effectiveTodayKey, -6);

  // Chế độ mặc định cho trang khác (/admin) giữ nguyên 7/14/30 ngày
  const [simpleRangeDays, setSimpleRangeDays] = useState<7 | 14 | 30>(7);

  // Chế độ nâng cao cho bảng điều khiển giáo viên (/teacher)
  const [activePreset, setActivePreset] = useState<7 | 14 | 30 | null>(7);
  const [fromInput, setFromInput] = useState(default7dFrom);
  const [toInput, setToInput] = useState(effectiveTodayKey);
  const [dateError, setDateError] = useState("");
  const [loadingRange, setLoadingRange] = useState(false);
  const [chartVersion, setChartVersion] = useState(0);
  const [appliedMeta, setAppliedMeta] = useState<RangeMeta>({
    mode: "preset",
    presetDays: 7,
    fromKey: default7dFrom,
    toKey: effectiveTodayKey,
  });
  const [fetchedSeries, setFetchedSeries] = useState<
    DailySubmissionPoint[] | null
  >(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function fetchAndApplyRange(targetMeta: RangeMeta) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingRange(true);

    try {
      const params = new URLSearchParams({
        from: targetMeta.fromKey,
        to: targetMeta.toKey,
      });
      const res = await fetch(
        `/api/teacher/analytics/submissions?${params.toString()}`,
        { signal: controller.signal }
      );
      const data = await res.json();
      if (!res.ok) {
        setDateError(data.error || "Không thể tải dữ liệu biểu đồ.");
        setLoadingRange(false);
        return;
      }
      setFetchedSeries(data.series as DailySubmissionPoint[]);
      setAppliedMeta(targetMeta);
      setChartVersion((v) => v + 1);
      setLoadingRange(false);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      // Dự phòng nếu mất mạng nhưng nằm trong dữ liệu 30 ngày sẵn có
      const earliest = props.series30Days[0]?.dateKey;
      if (earliest && targetMeta.fromKey >= earliest) {
        const sliced = props.series30Days.filter(
          (pt) =>
            pt.dateKey >= targetMeta.fromKey && pt.dateKey <= targetMeta.toKey
        );
        setFetchedSeries(sliced);
        setAppliedMeta(targetMeta);
        setChartVersion((v) => v + 1);
      } else {
        setDateError("Lỗi kết nối máy chủ khi tải dữ liệu biểu đồ.");
      }
      setLoadingRange(false);
    }
  }

  function handlePresetSelect(days: 7 | 14 | 30) {
    if (!props.enableCustomDateRange) {
      setSimpleRangeDays(days);
      setChartVersion((v) => v + 1);
      return;
    }

    const nextFrom = shiftVietnamDateKey(effectiveTodayKey, -(days - 1));
    const nextTo = effectiveTodayKey;
    setActivePreset(days);
    setFromInput(nextFrom);
    setToInput(nextTo);
    setDateError("");
    void fetchAndApplyRange({
      mode: "preset",
      presetDays: days,
      fromKey: nextFrom,
      toKey: nextTo,
    });
  }

  function handleDateInputChange(which: "from" | "to", rawValue: string) {
    setActivePreset(null);

    let normalized = rawValue;
    if (
      normalized &&
      isValidDateKey(normalized) &&
      normalized > effectiveTodayKey
    ) {
      normalized = effectiveTodayKey;
    }

    const nextFrom = which === "from" ? normalized : fromInput;
    const nextTo = which === "to" ? normalized : toInput;

    if (which === "from") {
      setFromInput(normalized);
    } else {
      setToInput(normalized);
    }

    if (!nextFrom || !nextTo) {
      setDateError("");
      return;
    }

    if (!isValidDateKey(nextFrom) || !isValidDateKey(nextTo)) {
      return;
    }

    if (nextFrom > nextTo) {
      setDateError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
      return;
    }

    const inclusiveDays = diffInclusiveDays(nextFrom, nextTo);
    if (inclusiveDays > MAX_CUSTOM_RANGE_DAYS) {
      setDateError("Vui lòng chọn khoảng thời gian tối đa 90 ngày.");
      return;
    }

    setDateError("");
    void fetchAndApplyRange({
      mode: "custom",
      presetDays: null,
      fromKey: nextFrom,
      toKey: nextTo,
    });
  }

  const visibleSeries = props.enableCustomDateRange
    ? fetchedSeries ?? props.series30Days.slice(-7)
    : props.series30Days.slice(-simpleRangeDays);

  const hasAnySubmissions = visibleSeries.some((pt) => pt.count > 0);
  const totalInRange = visibleSeries.reduce((sum, pt) => sum + pt.count, 0);

  const subtitleText = props.enableCustomDateRange
    ? appliedMeta.mode === "preset"
      ? `${totalInRange} lượt nộp trong ${appliedMeta.presetDays} ngày qua`
      : `${totalInRange} lượt nộp từ ${formatDisplayDateFromKey(
          appliedMeta.fromKey
        )} đến ${formatDisplayDateFromKey(appliedMeta.toKey)}`
    : hasAnySubmissions
    ? `${totalInRange} lượt nộp trong ${simpleRangeDays} ngày qua`
    : `Theo dõi số lượt nộp mỗi ngày (${simpleRangeDays} ngày)`;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Biểu đồ 1: Lượt làm bài gần đây */}
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.16, ease: "easeOut" }}
        className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div
          className={`mb-4 flex flex-col gap-3 ${
            props.enableCustomDateRange
              ? ""
              : "sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Lượt làm bài gần đây
              </h2>
              <p className="text-xs text-slate-500">{subtitleText}</p>
            </div>

            {!props.enableCustomDateRange && (
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
                {([7, 14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => handlePresetSelect(days)}
                    className={`relative rounded-lg px-2.5 py-1 transition-colors duration-150 active:scale-[0.97] ${
                      simpleRangeDays === days
                        ? "text-blue-700"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {simpleRangeDays === days && (
                      <motion.span
                        layoutId="chart-preset-pill-admin"
                        transition={
                          prefersReduced
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 450, damping: 32 }
                        }
                        className="absolute inset-0 rounded-lg bg-white shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{days} ngày</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {props.enableCustomDateRange && (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
                  {([7, 14, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => handlePresetSelect(days)}
                      className={`relative rounded-lg px-2.5 py-1 transition-colors duration-150 active:scale-[0.97] ${
                        activePreset === days
                          ? "text-blue-700"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {activePreset === days && (
                        <motion.span
                          layoutId="chart-preset-pill-teacher"
                          transition={
                            prefersReduced
                              ? { duration: 0 }
                              : { type: "spring", stiffness: 450, damping: 32 }
                          }
                          className="absolute inset-0 rounded-lg bg-white shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{days} ngày</span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="whitespace-nowrap font-medium">
                      Từ ngày
                    </span>
                    <input
                      type="date"
                      aria-label="Từ ngày"
                      max={effectiveTodayKey}
                      value={fromInput}
                      onChange={(e) =>
                        handleDateInputChange("from", e.target.value)
                      }
                      className={`rounded-lg border px-2 py-1 text-xs font-medium text-slate-800 outline-none transition-colors ${
                        dateError
                          ? "border-red-400 bg-red-50/40 focus:border-red-600"
                          : "border-slate-200 bg-slate-50 focus:border-blue-600 focus:bg-white"
                      }`}
                    />
                  </label>

                  <label className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="whitespace-nowrap font-medium">
                      Đến ngày
                    </span>
                    <input
                      type="date"
                      aria-label="Đến ngày"
                      max={effectiveTodayKey}
                      value={toInput}
                      onChange={(e) =>
                        handleDateInputChange("to", e.target.value)
                      }
                      className={`rounded-lg border px-2 py-1 text-xs font-medium text-slate-800 outline-none transition-colors ${
                        dateError
                          ? "border-red-400 bg-red-50/40 focus:border-red-600"
                          : "border-slate-200 bg-slate-50 focus:border-blue-600 focus:bg-white"
                      }`}
                    />
                  </label>
                </div>
              </div>

              <AnimatePresence initial={false}>
                {dateError && (
                  <motion.p
                    role="alert"
                    initial={prefersReduced ? false : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                    className="mt-1.5 text-xs font-medium text-red-600"
                  >
                    {dateError}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        <div className="flex-1">
          {!mounted || loadingRange ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : !hasAnySubmissions ? (
            <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
              <TrendingUp className="mb-2 h-8 w-8 text-slate-300" />
              <div className="text-sm font-semibold text-slate-700">
                Chưa có lượt nộp bài nào
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {props.enableCustomDateRange && appliedMeta.mode === "custom"
                  ? `Không có lượt nộp nào từ ${formatDisplayDateFromKey(
                      appliedMeta.fromKey
                    )} đến ${formatDisplayDateFromKey(appliedMeta.toKey)}.`
                  : `Khi học sinh hoàn thành bài trong ${
                      props.enableCustomDateRange
                        ? appliedMeta.presetDays
                        : simpleRangeDays
                    } ngày gần đây, biểu đồ sẽ tự động cập nhật số liệu thực tế.`}
              </p>
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  key={`sub-chart-${chartVersion}`}
                  data={visibleSeries}
                  margin={{ top: 10, right: 18, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id="fbuSubGrad"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="label"
                    ticks={buildXAxisTicks(visibleSeries)}
                    interval={0}
                    padding={{ left: 8, right: 14 }}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickLine={false}
                    axisLine={{ stroke: "#cbd5e1" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    width={isNarrow ? 28 : 36}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<SubmissionChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                    fill="url(#fbuSubGrad)"
                    dot={
                      visibleSeries.length <= 7
                        ? { r: 3.5, strokeWidth: 0, fill: "#1d4ed8" }
                        : false
                    }
                    activeDot={{ r: 5, strokeWidth: 0, fill: "#1e40af" }}
                    isAnimationActive={!prefersReduced}
                    animationDuration={700}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
          <Link
            href={props.viewAllHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:underline"
          >
            <span>Xem tất cả</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </motion.section>

      {/* Biểu đồ 2: Bài kiểm tra mới nhất */}
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.22, ease: "easeOut" }}
        className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Bài kiểm tra mới nhất
            </h2>
            <p className="text-xs text-slate-500">
              Số lượt làm của 5 bài gần nhất · Bấm cột để xem kết quả
            </p>
          </div>
        </div>

        <div className="flex-1">
          {!mounted ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : props.latestExams.length === 0 ? (
            <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
              <BarChart3 className="mb-2 h-8 w-8 text-slate-300" />
              <div className="text-sm font-semibold text-slate-700">
                Chưa có bài kiểm tra nào
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Hãy upload tài liệu để tạo bài kiểm tra đầu tiên.
              </p>
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={props.latestExams}
                  margin={{ top: 6, right: 16, left: 4, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickLine={false}
                    axisLine={{ stroke: "#cbd5e1" }}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortTitle"
                    width={isNarrow ? 115 : 165}
                    tick={{ fontSize: 11, fill: "#334155", fontWeight: 500 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(59, 130, 246, 0.08)" }}
                    content={<ExamBarTooltip />}
                  />
                  <Bar
                    dataKey="attemptCount"
                    barSize={22}
                    minPointSize={8}
                    radius={[0, 8, 8, 0]}
                    cursor="pointer"
                    isAnimationActive={!prefersReduced}
                    animationDuration={750}
                    onClick={(entry) => {
                      const target = entry?.payload as
                        | LatestExamChartItem
                        | undefined;
                      if (target?.resultsHref) {
                        router.push(target.resultsHref);
                      }
                    }}
                  >
                    {props.latestExams.map((ex, idx) => (
                      <Cell
                        key={ex.id}
                        fill={BAR_COLORS[idx % BAR_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {props.latestExams.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
            {props.latestExams.map((ex) => (
              <Link
                key={ex.id}
                href={ex.resultsHref}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                title={`Xem kết quả: ${ex.title}`}
              >
                <span className="max-w-[130px] truncate">{ex.title}</span>
                <span className="font-bold text-blue-700">
                  ({ex.attemptCount})
                </span>
              </Link>
            ))}
          </div>
        )}
      </motion.section>
    </div>
  );
}
