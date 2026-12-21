"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Award,
  BarChart3,
  Clock,
  GraduationCap,
  PieChart as PieChartIcon,
  ShoppingBag,
  Target,
  TrendingUp,
} from "lucide-react";
import { CustomDatePicker } from "./CustomDatePicker";
import { useColorTheme } from "./ColorThemeProvider";
import {
  WrappedYAxisTick,
  computeWrappedBarChartHeight,
} from "./ChartWrappedYAxisTick";
import {
  type DailySubmissionPoint,
  diffInclusiveDays,
  formatDisplayDateFromKey,
  getTodayVietnamDateKey,
  isValidDateKey,
  MAX_CUSTOM_RANGE_DAYS,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";
import {
  type BreakdownSlice,
  type ClassEnrollmentPoint,
  type DailyOrderPoint,
  formatCompactVnd,
  formatFullVnd,
  type HourlyActivityPoint,
  type ScoreBandPoint,
  type TopActivityItem,
} from "@/lib/admin-dashboard-analytics";
import {
  type ExamAvgScorePoint,
  type TeacherDashboardAnalyticsData,
} from "@/lib/teacher-dashboard-analytics";

const emptySubscribe = () => () => {};
function useIsMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function buildXAxisTicks(points: Array<{ label: string }>): string[] {
  if (points.length <= 10) return points.map((pt) => pt.label);
  const step =
    points.length <= 16
      ? 3
      : points.length <= 35
      ? 5
      : points.length <= 65
      ? 8
      : 12;
  const ticks: string[] = [];
  for (let i = 0; i < points.length; i += step) {
    ticks.push(points[i].label);
  }
  const lastIdx = points.length - 1;
  const lastLabel = points[lastIdx]?.label;
  if (lastLabel && ticks[ticks.length - 1] !== lastLabel) {
    const prevTickIdx = (ticks.length - 1) * step;
    if (lastIdx - prevTickIdx < Math.max(2, Math.floor(step * 0.7))) {
      ticks[ticks.length - 1] = lastLabel;
    } else {
      ticks.push(lastLabel);
    }
  }
  return ticks;
}

function SubmissionTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: DailySubmissionPoint }>;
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

function TopActivityTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: TopActivityItem }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-bold text-slate-900">{item.name}</div>
      <div className="mt-0.5 text-[11px] text-slate-500">
        {item.secondaryLabel}
      </div>
      <div className="mt-1.5 space-y-0.5">
        <div className="flex items-center justify-between gap-4 font-semibold text-blue-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-blue-600" />
            Lượt làm bài
          </span>
          <span className="tabular-nums">{item.attemptCount}</span>
        </div>
        <div className="flex items-center justify-between gap-4 font-semibold text-emerald-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Lượt đã nộp
          </span>
          <span className="tabular-nums">{item.submittedCount}</span>
        </div>
        {typeof item.testAttemptCount === "number" && item.testAttemptCount > 0 && (
          <div className="pt-0.5 text-[10px] text-amber-700">
            (Đã tách {item.testAttemptCount} lượt TK test)
          </div>
        )}
      </div>
    </div>
  );
}

function ScoreBandTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: ScoreBandPoint }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-bold text-slate-900">{item.fullLabel}</div>
      <div className="mt-1 font-semibold text-slate-700">
        <span className="tabular-nums">{item.count}</span> bài ({item.percent}%)
      </div>
    </div>
  );
}

function HourlyTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: HourlyActivityPoint }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold text-slate-900">
        Khung {item.fullSlot} (giờ VN)
      </div>
      <div className="mt-0.5 font-bold text-indigo-700">
        {item.count} lượt bắt đầu làm
      </div>
    </div>
  );
}

function ClassEnrollmentTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: ClassEnrollmentPoint }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-bold text-slate-900">
        {item.code} - {item.name}
      </div>
      <div className="mt-1 font-semibold text-amber-700">
        Sĩ số: {item.studentCount} học sinh hoạt động
      </div>
      <div className="text-slate-600">Số bài kiểm tra: {item.examCount} bài</div>
    </div>
  );
}

function ExamAvgScoreTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: ExamAvgScorePoint }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-bold text-slate-900">{item.title}</div>
      <div className="mt-0.5 text-[11px] text-slate-500">
        Mã đề: {item.shareCode}
      </div>
      <div className="mt-1.5 space-y-0.5">
        <div className="font-bold" style={{ color: item.color }}>
          Điểm TB: {item.avgScore}/10
        </div>
        <div className="text-slate-600">
          Đã chấm: <strong className="tabular-nums">{item.gradedCount}</strong>{" "}
          bài · Đạt (≥5):{" "}
          <strong className="tabular-nums">{item.passRate}%</strong>
        </div>
      </div>
    </div>
  );
}

function OrderTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: DailyOrderPoint }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold text-slate-900">Ngày {item.fullDate}</div>
      <div className="mt-1 font-semibold text-violet-700">
        Doanh thu: {formatFullVnd(item.revenueVnd)}
      </div>
      <div className="text-slate-600">Số đơn đã duyệt: {item.orderCount} đơn</div>
    </div>
  );
}

function BreakdownTooltip(props: {
  active?: boolean;
  total: number;
  payload?: Array<{ payload: BreakdownSlice }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  const pct =
    props.total > 0 ? Math.round((item.count / props.total) * 1000) / 10 : 0;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="inline-flex items-center gap-1.5 font-bold text-slate-900">
        <span
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: item.color }}
        />
        {item.label}
      </div>
      <div className="mt-0.5 text-slate-600">
        <strong className="tabular-nums text-slate-900">{item.count}</strong> (
        {pct}%)
      </div>
    </div>
  );
}

export function TeacherDashboardCharts({
  data,
}: {
  data: TeacherDashboardAnalyticsData;
}) {
  const { theme } = useColorTheme();
  const isDarkTheme = theme === "DARK";
  const isEyeCareTheme = theme === "EYE_CARE";
  const chartColors = {
    grid: isDarkTheme ? "#1e293b" : isEyeCareTheme ? "#dfd2b5" : "#e2e8f0",
    tick: isDarkTheme ? "#94a3b8" : isEyeCareTheme ? "#6e5d44" : "#64748b",
    categoryTick: isDarkTheme
      ? "#e2e8f0"
      : isEyeCareTheme
      ? "#2b2318"
      : "#334155",
    axis: isDarkTheme ? "#334155" : isEyeCareTheme ? "#c8b691" : "#cbd5e1",
    blue: isDarkTheme ? "#60a5fa" : "#2563eb",
    blueStrong: isDarkTheme ? "#93c5fd" : "#1d4ed8",
    emerald: isDarkTheme ? "#34d399" : "#10b981",
    indigo: isDarkTheme ? "#818cf8" : "#6366f1",
    indigoSoft: isDarkTheme ? "#4f46e5" : "#a5b4fc",
    amber: isDarkTheme ? "#fbbf24" : "#f59e0b",
    violet: isDarkTheme ? "#a78bfa" : "#7c3aed",
    cursorFill: isDarkTheme
      ? "rgba(96, 165, 250, 0.1)"
      : "rgba(59, 130, 246, 0.08)",
  };

  const router = useRouter();
  const mounted = useIsMounted();
  const [isNarrow, setIsNarrow] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // --- Biểu đồ 1: Lượt làm bài gần đây (mặc định 7 ngày, tùy chọn khoảng ngày) ---
  const effectiveTodayKey =
    data.todayKey ||
    data.series30Days[data.series30Days.length - 1]?.dateKey ||
    getTodayVietnamDateKey();
  const default7dFrom = shiftVietnamDateKey(effectiveTodayKey, -6);

  const [fromInput, setFromInput] = useState(default7dFrom);
  const [toInput, setToInput] = useState(effectiveTodayKey);
  const [dateError, setDateError] = useState("");
  const [loadingRange, setLoadingRange] = useState(false);
  const [chartVersion, setChartVersion] = useState(0);
  const [appliedRange, setAppliedRange] = useState({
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

  async function fetchSubmissionsRange(fromKey: string, toKey: string) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingRange(true);

    try {
      const params = new URLSearchParams({ from: fromKey, to: toKey });
      const res = await fetch(
        `/api/teacher/analytics/submissions?${params.toString()}`,
        { signal: controller.signal }
      );
      const json = await res.json();
      if (!res.ok) {
        setDateError(json.error || "Không thể tải dữ liệu biểu đồ.");
        setLoadingRange(false);
        return;
      }
      setFetchedSeries(json.series as DailySubmissionPoint[]);
      setAppliedRange({ fromKey, toKey });
      setChartVersion((v) => v + 1);
      setLoadingRange(false);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      const earliest = data.series30Days[0]?.dateKey;
      if (earliest && fromKey >= earliest) {
        const sliced = data.series30Days.filter(
          (pt) => pt.dateKey >= fromKey && pt.dateKey <= toKey
        );
        setFetchedSeries(sliced);
        setAppliedRange({ fromKey, toKey });
        setChartVersion((v) => v + 1);
      } else {
        setDateError("Lỗi kết nối máy chủ khi tải dữ liệu biểu đồ.");
      }
      setLoadingRange(false);
    }
  }

  function handleDateInputChange(which: "from" | "to", rawValue: string) {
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
    if (which === "from") setFromInput(normalized);
    else setToInput(normalized);

    if (!nextFrom || !nextTo) {
      setDateError("");
      return;
    }
    if (!isValidDateKey(nextFrom) || !isValidDateKey(nextTo)) return;
    if (nextFrom > nextTo) {
      setDateError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
      return;
    }
    if (diffInclusiveDays(nextFrom, nextTo) > MAX_CUSTOM_RANGE_DAYS) {
      setDateError("Vui lòng chọn khoảng thời gian tối đa 90 ngày.");
      return;
    }

    setDateError("");
    void fetchSubmissionsRange(nextFrom, nextTo);
  }

  const visibleSubmissions = fetchedSeries ?? data.series30Days.slice(-7);
  const hasAnySubmissions = visibleSubmissions.some((pt) => pt.count > 0);
  const totalSubmissionsInRange = visibleSubmissions.reduce(
    (sum, pt) => sum + pt.count,
    0
  );

  // --- Tabs cho các biểu đồ ---
  const [topTab, setTopTab] = useState<"exams" | "classes">("exams");
  const [orderMetric, setOrderMetric] = useState<"revenue" | "count">(
    "revenue"
  );
  const [breakdownTab, setBreakdownTab] = useState<"exams" | "feedback">(
    "exams"
  );

  const activeTopItems = topTab === "exams" ? data.topExams : data.topClasses;
  const activeTopChartData = activeTopItems.map((item) => ({
    ...item,
    displayLabel:
      item.isDuplicateName && item.code
        ? `${item.name} (${item.code})`
        : item.name,
  }));
  const topLabelChars = isNarrow ? 18 : 28;
  const topChartHeight = computeWrappedBarChartHeight(
    activeTopChartData.map((item) => item.displayLabel),
    topLabelChars,
    250,
    42
  );
  const classEnrollmentChartData = data.classEnrollments.map((item) => ({
    ...item,
    displayLabel: `${item.code} - ${item.name}`,
  }));
  const classLabelChars = isNarrow ? 18 : 28;
  const classChartHeight = computeWrappedBarChartHeight(
    classEnrollmentChartData.map((item) => item.displayLabel),
    classLabelChars,
    240,
    40
  );
  const examAvgChartData = (() => {
    const titleCounts = new Map<string, number>();
    for (const item of data.examAvgScores) {
      const k = item.title.trim().toLowerCase();
      titleCounts.set(k, (titleCounts.get(k) || 0) + 1);
    }
    return data.examAvgScores.map((item) => {
      const dup = (titleCounts.get(item.title.trim().toLowerCase()) || 0) > 1;
      return {
        ...item,
        displayLabel: dup ? `${item.title} (${item.shareCode})` : item.title,
      };
    });
  })();
  const examAvgChartHeight = computeWrappedBarChartHeight(
    examAvgChartData.map((item) => item.displayLabel),
    topLabelChars,
    240,
    40
  );
  const activeTopViewAllHref =
    topTab === "exams" ? "/teacher/exams" : "/teacher/classes/summary";
  const activeTopViewAllLabel =
    topTab === "exams" ? "Xem tất cả bài kiểm tra" : "Xem tổng hợp lớp học";

  const hasAnyOrders30d = data.orders30d.series.some(
    (pt) => pt.orderCount > 0 || pt.revenueVnd > 0
  );
  const hasAnyHourly30d = data.hourlyActivity.totalAttempts30d > 0;

  const activeBreakdown =
    breakdownTab === "exams"
      ? {
          total: data.breakdowns.exams.total,
          centerLabel: "bài kiểm tra",
          slices: data.breakdowns.exams.slices,
          href: "/teacher/exams",
          linkLabel: "Quản lý bài kiểm tra",
          note: "Không tính bài đã chuyển vào thùng rác",
        }
      : {
          total: data.breakdowns.feedback.total,
          centerLabel: "góp ý",
          slices: data.breakdowns.feedback.slices,
          href: "/teacher/feedback",
          linkLabel: "Duyệt Góp ý & Báo lỗi",
          note:
            data.breakdowns.feedback.unhandledCount > 0
              ? `${data.breakdowns.feedback.unhandledCount} góp ý mới chờ phản hồi`
              : "Tất cả góp ý mới đã được xử lý",
        };

  const nonZeroBreakdownSlices = activeBreakdown.slices.filter(
    (s) => s.count > 0
  );

  return (
    <div className="space-y-6">
      {/* HÀNG 1: Lượt làm bài gần đây + Top bài kiểm tra / lớp học sôi nổi nhất */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Lượt làm bài gần đây (tùy chọn thời gian, mặc định 7 ngày) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.12, ease: "easeOut" }}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
        >
          <div className="mb-4 flex flex-col gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Lượt làm bài gần đây
              </h2>
              <p className="text-xs text-slate-500">
                {totalSubmissionsInRange} lượt nộp từ{" "}
                {formatDisplayDateFromKey(appliedRange.fromKey)} đến{" "}
                {formatDisplayDateFromKey(appliedRange.toKey)}
              </p>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <CustomDatePicker
                  label="Từ ngày"
                  ariaLabel="Từ ngày"
                  value={fromInput}
                  maxDateKey={effectiveTodayKey}
                  hasError={Boolean(dateError)}
                  onChange={(val) => handleDateInputChange("from", val)}
                />
                <CustomDatePicker
                  label="Đến ngày"
                  ariaLabel="Đến ngày"
                  value={toInput}
                  maxDateKey={effectiveTodayKey}
                  hasError={Boolean(dateError)}
                  onChange={(val) => handleDateInputChange("to", val)}
                />
              </div>

              <AnimatePresence initial={false}>
                {dateError && (
                  <motion.p
                    role="alert"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                    className="mt-1.5 text-xs font-medium text-red-600"
                  >
                    {dateError}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex-1">
            {!mounted || loadingRange ? (
              <div className="h-[250px] w-full rounded-xl fbu-shimmer" />
            ) : !hasAnySubmissions ? (
              <div className="flex h-[250px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                <TrendingUp className="mb-2 h-8 w-8 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  Chưa có lượt nộp bài nào
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Không có lượt nộp nào từ{" "}
                  {formatDisplayDateFromKey(appliedRange.fromKey)} đến{" "}
                  {formatDisplayDateFromKey(appliedRange.toKey)}.
                </p>
              </div>
            ) : (
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    key={`teacher-sub-chart-${chartVersion}`}
                    data={visibleSubmissions}
                    margin={{ top: 10, right: 16, left: 2, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient
                        id="fbuTeacherSubGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor={chartColors.blue}
                          stopOpacity={0.28}
                        />
                        <stop
                          offset="95%"
                          stopColor={chartColors.blue}
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      dataKey="label"
                      ticks={buildXAxisTicks(visibleSubmissions)}
                      interval={0}
                      padding={{ left: 10, right: 14 }}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={{ stroke: chartColors.axis }}
                    />
                    <YAxis
                      allowDecimals={false}
                      domain={[
                        0,
                        (dataMax: number) =>
                          Math.max(4, Math.ceil(dataMax * 1.15)),
                      ]}
                      width={isNarrow ? 34 : 42}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<SubmissionTooltip />} />
                    <Area
                      type="monotone"
                      baseValue={0}
                      dataKey="count"
                      stroke={chartColors.blue}
                      strokeWidth={2.5}
                      fill="url(#fbuTeacherSubGrad)"
                      dot={
                        visibleSubmissions.length <= 10
                          ? { r: 3.5, strokeWidth: 0, fill: chartColors.blue }
                          : false
                      }
                      activeDot={{
                        r: 5,
                        strokeWidth: 0,
                        fill: chartColors.blueStrong,
                      }}
                      isAnimationActive
                      animationDuration={650}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
            <Link
              href="/teacher/submissions"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:underline"
            >
              <span>Xem tất cả</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.section>

        {/* 2. Top lượt làm & nộp bài cao nhất (Bài kiểm tra / Lớp học) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.16, ease: "easeOut" }}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
        >
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {topTab === "exams"
                  ? "Top bài kiểm tra sôi nổi nhất"
                  : "Top lớp học phần sôi nổi nhất"}
              </h2>
              <p className="text-xs text-slate-500">
                Top 5 có lượt làm &amp; nộp bài cao nhất · Bấm cột để xem chi
                tiết
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
              {(
                [
                  { id: "exams", label: "Bài kiểm tra" },
                  { id: "classes", label: "Lớp học" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTopTab(tab.id)}
                  className={`relative rounded-lg px-2.5 py-1 transition-colors duration-150 ${
                    topTab === tab.id
                      ? "text-blue-700"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {topTab === tab.id && (
                    <motion.span
                      layoutId="teacher-top-activity-pill"
                      transition={{
                        type: "spring",
                        stiffness: 450,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-lg bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: chartColors.blue }}
              />
              Lượt làm bài
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: chartColors.emerald }}
              />
              Lượt đã nộp
            </span>
          </div>

          <div className="flex-1">
            {!mounted ? (
              <div className="h-[250px] w-full rounded-xl fbu-shimmer" />
            ) : activeTopItems.length === 0 ? (
              <div className="flex h-[250px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                <BarChart3 className="mb-2 h-8 w-8 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  Chưa có dữ liệu
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Khi học sinh bắt đầu làm và nộp bài, bảng xếp hạng sẽ hiển thị
                  tại đây.
                </p>
              </div>
            ) : (
              <div className="w-full" style={{ height: `${topChartHeight}px` }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    key={`teacher-top-${topTab}`}
                    layout="vertical"
                    data={activeTopChartData}
                    margin={{ top: 6, right: 16, left: 4, bottom: 4 }}
                    barGap={3}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      domain={[0, "auto"]}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={{ stroke: chartColors.axis }}
                    />
                    <YAxis
                      type="category"
                      dataKey="displayLabel"
                      width={isNarrow ? 132 : 202}
                      interval={0}
                      tick={
                        <WrappedYAxisTick
                          fill={chartColors.categoryTick}
                          fontSize={10.5}
                          maxCharsPerLine={topLabelChars}
                          lineHeight={12.5}
                        />
                      }
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: chartColors.cursorFill }}
                      content={<TopActivityTooltip />}
                    />
                    <Bar
                      dataKey="attemptCount"
                      name="Lượt làm bài"
                      barSize={12}
                      minPointSize={4}
                      radius={[0, 6, 6, 0]}
                      fill={chartColors.blue}
                      cursor="pointer"
                      isAnimationActive
                      animationDuration={650}
                      onClick={(entry) => {
                        const target = entry?.payload as
                          | TopActivityItem
                          | undefined;
                        if (target?.href) router.push(target.href);
                      }}
                    />
                    <Bar
                      dataKey="submittedCount"
                      name="Lượt đã nộp"
                      barSize={12}
                      minPointSize={4}
                      radius={[0, 6, 6, 0]}
                      fill={chartColors.emerald}
                      cursor="pointer"
                      isAnimationActive
                      animationDuration={650}
                      onClick={(entry) => {
                        const target = entry?.payload as
                          | TopActivityItem
                          | undefined;
                        if (target?.href) router.push(target.href);
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
            <Link
              href={activeTopViewAllHref}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:underline"
            >
              <span>{activeTopViewAllLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.section>
      </div>

      {/* HÀNG 2: Phổ điểm + Khung giờ làm bài */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 3. Phổ điểm bài kiểm tra */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.2, ease: "easeOut" }}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Phổ điểm bài kiểm tra
              </h2>
              <p className="text-xs text-slate-500">
                {data.scoreDistribution.totalGraded > 0
                  ? `${data.scoreDistribution.totalGraded} bài đã chấm · ĐTB ${data.scoreDistribution.averageScore ?? "—"} · Đạt (≥5): ${data.scoreDistribution.passRatePercent ?? 0}%`
                  : "Chưa có bài kiểm tra đã chấm điểm"}
              </p>
            </div>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Award className="h-4 w-4" />
            </span>
          </div>

          <div className="flex-1">
            {!mounted ? (
              <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
            ) : data.scoreDistribution.totalGraded === 0 ? (
              <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                <Award className="mb-2 h-8 w-8 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  Chưa có dữ liệu điểm
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Phổ điểm sẽ tự động tổng hợp khi có học sinh nộp bài.
                </p>
              </div>
            ) : (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.scoreDistribution.bands}
                    margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: chartColors.categoryTick }}
                      tickLine={false}
                      axisLine={{ stroke: chartColors.axis }}
                    />
                    <YAxis
                      allowDecimals={false}
                      width={isNarrow ? 32 : 40}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: chartColors.cursorFill }}
                      content={<ScoreBandTooltip />}
                    />
                    <Bar
                      dataKey="count"
                      barSize={isNarrow ? 28 : 40}
                      radius={[8, 8, 0, 0]}
                      isAnimationActive
                      animationDuration={650}
                    >
                      {data.scoreDistribution.bands.map((band) => (
                        <Cell key={band.band} fill={band.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </motion.section>

        {/* 4. Khung giờ học sinh làm bài 30 ngày qua */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.22, ease: "easeOut" }}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Khung giờ học sinh làm bài (30 ngày qua)
              </h2>
              <p className="text-xs text-slate-500">
                {data.hourlyActivity.peakSlot
                  ? `Cao điểm: ${data.hourlyActivity.peakSlot} (${data.hourlyActivity.peakCount} lượt) · Giờ Việt Nam`
                  : "Theo dõi giờ học sinh làm bài nhiều nhất (giờ VN)"}
              </p>
            </div>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <Clock className="h-4 w-4" />
            </span>
          </div>

          <div className="flex-1">
            {!mounted ? (
              <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
            ) : !hasAnyHourly30d ? (
              <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                <Clock className="mb-2 h-8 w-8 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  Chưa có lượt làm bài trong 30 ngày qua
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Biểu đồ khung giờ sẽ cập nhật khi có học sinh làm bài.
                </p>
              </div>
            ) : (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.hourlyActivity.slots}
                    margin={{ top: 10, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      dataKey="slot"
                      interval={isNarrow ? 1 : 0}
                      tick={{ fontSize: 10, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={{ stroke: chartColors.axis }}
                    />
                    <YAxis
                      allowDecimals={false}
                      width={isNarrow ? 32 : 40}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: chartColors.cursorFill }}
                      content={<HourlyTooltip />}
                    />
                    <Bar
                      dataKey="count"
                      barSize={isNarrow ? 14 : 22}
                      radius={[6, 6, 0, 0]}
                      isAnimationActive
                      animationDuration={650}
                    >
                      {data.hourlyActivity.slots.map((slot) => (
                        <Cell
                          key={slot.slot}
                          fill={
                            slot.fullSlot === data.hourlyActivity.peakSlot
                              ? chartColors.indigo
                              : chartColors.indigoSoft
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </motion.section>
      </div>

      {/* HÀNG 3: Sĩ số theo lớp + Điểm trung bình theo bài kiểm tra */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 5. Sĩ số học sinh theo lớp học phần */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.24, ease: "easeOut" }}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Sĩ số học sinh theo lớp học phần
              </h2>
              <p className="text-xs text-slate-500">
                Top 8 lớp có nhiều học sinh đang hoạt động nhất · Bấm cột để mở
                quản lý lớp
              </p>
            </div>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <GraduationCap className="h-4 w-4" />
            </span>
          </div>

          <div className="flex-1">
            {!mounted ? (
              <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
            ) : data.classEnrollments.length === 0 ? (
              <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                <GraduationCap className="mb-2 h-8 w-8 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  Chưa có lớp học phần nào
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Tạo lớp và thêm học sinh để theo dõi sĩ số tại đây.
                </p>
              </div>
            ) : (
              <div className="w-full" style={{ height: `${classChartHeight}px` }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={classEnrollmentChartData}
                    margin={{ top: 6, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={{ stroke: chartColors.axis }}
                    />
                    <YAxis
                      type="category"
                      dataKey="displayLabel"
                      width={isNarrow ? 132 : 202}
                      interval={0}
                      tick={
                        <WrappedYAxisTick
                          fill={chartColors.categoryTick}
                          fontSize={10.5}
                          maxCharsPerLine={classLabelChars}
                          lineHeight={12.5}
                        />
                      }
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: chartColors.cursorFill }}
                      content={<ClassEnrollmentTooltip />}
                    />
                    <Bar
                      dataKey="studentCount"
                      barSize={18}
                      minPointSize={4}
                      radius={[0, 6, 6, 0]}
                      fill={chartColors.amber}
                      cursor="pointer"
                      isAnimationActive
                      animationDuration={650}
                      onClick={(entry) => {
                        const target = entry?.payload as
                          | ClassEnrollmentPoint
                          | undefined;
                        if (target?.href) router.push(target.href);
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
            <Link
              href="/teacher/classes"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:underline"
            >
              <span>Quản lý lớp học</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.section>

        {/* 6. Điểm trung bình theo bài kiểm tra */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.26, ease: "easeOut" }}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Điểm trung bình theo bài kiểm tra
              </h2>
              <p className="text-xs text-slate-500">
                Top 6 đề có nhiều bài đã chấm nhất · Bấm cột để xem kết quả
              </p>
            </div>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Target className="h-4 w-4" />
            </span>
          </div>

          <div className="flex-1">
            {!mounted ? (
              <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
            ) : data.examAvgScores.length === 0 ? (
              <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                <Target className="mb-2 h-8 w-8 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  Chưa có bài kiểm tra đã chấm
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Điểm trung bình từng đề sẽ hiển thị khi có học sinh hoàn thành
                  bài.
                </p>
              </div>
            ) : (
              <div className="w-full" style={{ height: `${examAvgChartHeight}px` }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={examAvgChartData}
                    margin={{ top: 6, right: 18, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      type="number"
                      domain={[0, 10]}
                      ticks={[0, 2, 4, 5, 6.5, 8, 10]}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={{ stroke: chartColors.axis }}
                    />
                    <YAxis
                      type="category"
                      dataKey="displayLabel"
                      width={isNarrow ? 132 : 202}
                      interval={0}
                      tick={
                        <WrappedYAxisTick
                          fill={chartColors.categoryTick}
                          fontSize={10.5}
                          maxCharsPerLine={topLabelChars}
                          lineHeight={12.5}
                        />
                      }
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: chartColors.cursorFill }}
                      content={<ExamAvgScoreTooltip />}
                    />
                    <Bar
                      dataKey="avgScore"
                      barSize={18}
                      minPointSize={6}
                      radius={[0, 6, 6, 0]}
                      cursor="pointer"
                      isAnimationActive
                      animationDuration={650}
                      onClick={(entry) => {
                        const target = entry?.payload as
                          | ExamAvgScorePoint
                          | undefined;
                        if (target?.href) router.push(target.href);
                      }}
                    >
                      {data.examAvgScores.map((item) => (
                        <Cell key={item.id} fill={item.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
            <Link
              href="/teacher/exams"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:underline"
            >
              <span>Xem tất cả bài kiểm tra</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.section>
      </div>

      {/* HÀNG 4: Đơn mua học phần + Cơ cấu bài kiểm tra & Góp ý (Donut) */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 7. Đơn mua học phần (30 ngày qua) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.28, ease: "easeOut" }}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Đơn mua học phần (30 ngày qua)
                </h2>
                {data.orders30d.pendingOrdersCount > 0 && (
                  <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    {data.orders30d.pendingOrdersCount} chờ duyệt
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {data.orders30d.totalConfirmedOrders30d} đơn đã duyệt ·{" "}
                {formatFullVnd(data.orders30d.totalRevenue30d)}
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
              {(
                [
                  { id: "revenue", label: "Doanh thu" },
                  { id: "count", label: "Số đơn" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setOrderMetric(m.id)}
                  className={`relative rounded-lg px-2.5 py-1 transition-colors duration-150 ${
                    orderMetric === m.id
                      ? "text-blue-700"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {orderMetric === m.id && (
                    <motion.span
                      layoutId="teacher-order-metric-pill"
                      transition={{
                        type: "spring",
                        stiffness: 450,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-lg bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1">
            {!mounted ? (
              <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
            ) : !hasAnyOrders30d ? (
              <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                <ShoppingBag className="mb-2 h-8 w-8 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  Chưa có đơn mua đã duyệt trong 30 ngày qua
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Khi duyệt đơn mua lớp hoặc thêm lượt, biểu đồ sẽ tự cập nhật.
                </p>
              </div>
            ) : (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    key={`teacher-orders-${orderMetric}`}
                    data={data.orders30d.series}
                    margin={{ top: 10, right: 12, left: 2, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      dataKey="label"
                      ticks={buildXAxisTicks(data.orders30d.series)}
                      interval={0}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={{ stroke: chartColors.axis }}
                    />
                    <YAxis
                      allowDecimals={false}
                      width={orderMetric === "revenue" ? 52 : 36}
                      domain={[
                        0,
                        (dataMax: number) =>
                          dataMax > 0 ? Math.ceil(dataMax * 1.15) : 1,
                      ]}
                      tick={{ fontSize: 11, fill: chartColors.tick }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(val) =>
                        orderMetric === "revenue"
                          ? formatCompactVnd(Number(val))
                          : String(val)
                      }
                    />
                    <Tooltip
                      cursor={{ fill: chartColors.cursorFill }}
                      content={<OrderTooltip />}
                    />
                    <Bar
                      dataKey={
                        orderMetric === "revenue" ? "revenueVnd" : "orderCount"
                      }
                      barSize={10}
                      radius={[4, 4, 0, 0]}
                      fill={chartColors.violet}
                      isAnimationActive
                      animationDuration={650}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
            <Link
              href="/teacher/classes"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:underline"
            >
              <span>Quản lý lớp &amp; đơn mua</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.section>

        {/* 8. Cơ cấu bài kiểm tra & Góp ý (Donut PieChart) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.3, ease: "easeOut" }}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Cơ cấu bài kiểm tra &amp; Góp ý
              </h2>
              <p className="text-xs text-slate-500">{activeBreakdown.note}</p>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
              {(
                [
                  { id: "exams", label: "Bài kiểm tra" },
                  { id: "feedback", label: "Góp ý & Báo lỗi" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBreakdownTab(tab.id)}
                  className={`relative whitespace-nowrap rounded-lg px-2.5 py-1 transition-colors duration-150 ${
                    breakdownTab === tab.id
                      ? "text-blue-700"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {breakdownTab === tab.id && (
                    <motion.span
                      layoutId="teacher-breakdown-pill"
                      transition={{
                        type: "spring",
                        stiffness: 450,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-lg bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1">
            {!mounted ? (
              <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
            ) : activeBreakdown.total === 0 ||
              nonZeroBreakdownSlices.length === 0 ? (
              <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                <PieChartIcon className="mb-2 h-8 w-8 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  Chưa có dữ liệu
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Biểu đồ cơ cấu sẽ hiển thị khi có bản ghi.
                </p>
              </div>
            ) : (
              <div className="grid h-full min-h-[240px] grid-cols-1 items-center gap-4 sm:grid-cols-[200px_1fr]">
                <div className="relative mx-auto h-[200px] w-[200px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        key={`teacher-pie-${breakdownTab}`}
                        data={nonZeroBreakdownSlices}
                        dataKey="count"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={84}
                        paddingAngle={2}
                        strokeWidth={0}
                        isAnimationActive
                        animationDuration={650}
                      >
                        {nonZeroBreakdownSlices.map((slice) => (
                          <Cell key={slice.key} fill={slice.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={
                          <BreakdownTooltip total={activeBreakdown.total} />
                        }
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-extrabold tabular-nums text-slate-900">
                      {activeBreakdown.total}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      {activeBreakdown.centerLabel}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {activeBreakdown.slices.map((slice) => {
                    const pct =
                      activeBreakdown.total > 0
                        ? Math.round(
                            (slice.count / activeBreakdown.total) * 1000
                          ) / 10
                        : 0;
                    return (
                      <div
                        key={slice.key}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2 font-medium text-slate-700">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="break-words leading-snug">{slice.label}</span>
                        </span>
                        <span className="shrink-0 whitespace-nowrap tabular-nums">
                          <strong className="text-slate-900">
                            {slice.count}
                          </strong>{" "}
                          <span className="text-slate-500">({pct}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
            <Link
              href={activeBreakdown.href}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:underline"
            >
              <span>{activeBreakdown.linkLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
