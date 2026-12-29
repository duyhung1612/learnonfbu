"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
  MessageSquare,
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
  getTodayVietnamDateKey,
  isValidDateKey,
} from "@/lib/dashboard-analytics";
import {
  type BreakdownSlice,
  type DailyOrderPoint,
  formatCompactVnd,
  formatFullVnd,
  type HourlyActivityPoint,
  type ScoreBandPoint,
  type TopActivityItem,
} from "@/lib/admin-dashboard-analytics";
import {
  type ExamAvgScorePoint,
  type TeacherClassEnrollmentItem,
  type TeacherDashboardAnalyticsData,
  type TeacherDashboardRangeData,
  validateTeacherAnalyticsRange,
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

function makeRangeKey(fromKey: string, toKey: string): string {
  return `${fromKey}:${toKey}`;
}

interface RangeState {
  fromInput: string;
  toInput: string;
  error: string;
  loading: boolean;
  version: number;
  data: TeacherDashboardRangeData;
  handleChange: (which: "from" | "to", rawValue: string) => void;
}

function useSectionRange(
  initialData: TeacherDashboardRangeData,
  todayKey: string,
  fetchRange: (
    fromKey: string,
    toKey: string
  ) => Promise<TeacherDashboardRangeData>,
  getCachedRange: (
    fromKey: string,
    toKey: string
  ) => TeacherDashboardRangeData | undefined
): RangeState {
  const [fromInput, setFromInput] = useState(initialData.fromKey);
  const [toInput, setToInput] = useState(initialData.toKey);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<TeacherDashboardRangeData>(initialData);
  const requestSeqRef = useRef(0);

  const handleChange = useCallback(
    (which: "from" | "to", rawValue: string) => {
      let normalized = rawValue;
      if (normalized && isValidDateKey(normalized) && normalized > todayKey) {
        normalized = todayKey;
      }

      const nextFrom = which === "from" ? normalized : fromInput;
      const nextTo = which === "to" ? normalized : toInput;
      if (which === "from") setFromInput(normalized);
      else setToInput(normalized);

      if (!nextFrom || !nextTo) {
        setError("");
        return;
      }
      if (!isValidDateKey(nextFrom) || !isValidDateKey(nextTo)) {
        return;
      }

      const check = validateTeacherAnalyticsRange(nextFrom, nextTo, todayKey);
      if (!check.ok) {
        setError(check.error);
        return;
      }

      setError("");

      const cached = getCachedRange(check.fromKey, check.toKey);
      if (cached) {
        requestSeqRef.current += 1;
        setLoading(false);
        setData(cached);
        setVersion((v) => v + 1);
        return;
      }

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setLoading(true);

      fetchRange(check.fromKey, check.toKey)
        .then((nextData) => {
          if (requestSeqRef.current !== seq) return;
          setData(nextData);
          setVersion((v) => v + 1);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (requestSeqRef.current !== seq) return;
          setError(
            err instanceof Error
              ? err.message
              : "Không thể tải dữ liệu thống kê."
          );
          setLoading(false);
        });
    },
    [fromInput, toInput, todayKey, fetchRange, getCachedRange]
  );

  return {
    fromInput,
    toInput,
    error,
    loading,
    version,
    data,
    handleChange,
  };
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
        {typeof item.testAttemptCount === "number" &&
          item.testAttemptCount > 0 && (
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
  payload?: Array<{ payload: TeacherClassEnrollmentItem }>;
}) {
  if (!props.active || !props.payload?.length) return null;
  const item = props.payload[0].payload;
  return (
    <div className="max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="font-bold text-slate-900">
        {item.code} - {item.name}
      </div>
      <div className="mt-1 font-semibold text-amber-700">
        Vào lớp trong kỳ: {item.studentCount} sinh viên
      </div>
      <div className="text-slate-600">
        Sĩ số hiện tại: {item.totalStudentCount} sinh viên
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
          TB mọi lượt: {item.avgScore}/10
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

function EmptyChartState({
  icon,
  title,
  heightClass = "h-[240px]",
}: {
  icon: ReactNode;
  title: string;
  heightClass?: string;
}) {
  return (
    <div
      className={`flex ${heightClass} flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center`}
    >
      <div className="mb-2 text-slate-300">{icon}</div>
      <div className="text-sm font-semibold text-slate-600">{title}</div>
    </div>
  );
}

function AnalyticsCard({
  title,
  metric,
  range,
  maxDateKey,
  delay = 0,
  className = "",
  toolbar,
  footerHref,
  footerLabel = "Xem tất cả",
  children,
}: {
  title: string;
  metric: string;
  range: RangeState;
  maxDateKey: string;
  delay?: number;
  className?: string;
  toolbar?: ReactNode;
  footerHref?: string;
  footerLabel?: string;
  children: ReactNode;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay, ease: "easeOut" }}
      className={`flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}
    >
      <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-bold leading-snug text-slate-900">
            {title}
          </h2>
          <p className="mt-1 text-xs font-semibold tabular-nums text-slate-500">
            {metric}
          </p>
        </div>

        <div className="shrink-0">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end sm:gap-1.5">
            <CustomDatePicker
              compact
              align="start-compact"
              label="Từ ngày"
              ariaLabel={`${title} - Từ ngày`}
              value={range.fromInput}
              maxDateKey={maxDateKey}
              hasError={Boolean(range.error)}
              onChange={(val) => range.handleChange("from", val)}
            />
            <CustomDatePicker
              compact
              align="right"
              label="Đến ngày"
              ariaLabel={`${title} - Đến ngày`}
              value={range.toInput}
              maxDateKey={maxDateKey}
              hasError={Boolean(range.error)}
              onChange={(val) => range.handleChange("to", val)}
            />
          </div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {range.error && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="mb-2.5 text-xs font-medium text-red-600"
          >
            {range.error}
          </motion.p>
        )}
      </AnimatePresence>

      {toolbar && <div className="mb-2.5">{toolbar}</div>}

      <div className="min-w-0 flex-1">{children}</div>

      {footerHref && (
        <div className="mt-3 flex justify-end border-t border-slate-100 pt-2.5">
          <Link
            href={footerHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:underline"
          >
            <span>{footerLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
    </motion.section>
  );
}

function SegmentedPill<T extends string>({
  layoutId,
  options,
  value,
  onChange,
}: {
  layoutId: string;
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`relative whitespace-nowrap rounded-lg px-2.5 py-1 transition-colors duration-150 ${
            value === opt.id
              ? "text-blue-700"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {value === opt.id && (
            <motion.span
              layoutId={layoutId}
              transition={{ type: "spring", stiffness: 450, damping: 32 }}
              className="absolute inset-0 rounded-lg bg-white shadow-xs"
            />
          )}
          <span className="relative z-10">{opt.label}</span>
        </button>
      ))}
    </div>
  );
}

function DonutBreakdownBody({
  mounted,
  loading,
  total,
  centerValue,
  centerLabel,
  slices,
  pieKey,
  emptyIcon,
  emptyTitle,
}: {
  mounted: boolean;
  loading: boolean;
  total: number;
  centerValue: string;
  centerLabel: string;
  slices: BreakdownSlice[];
  pieKey: string;
  emptyIcon: ReactNode;
  emptyTitle: string;
}) {
  const nonZeroSlices = slices.filter((s) => s.count > 0);
  if (!mounted || loading) {
    return <div className="h-[220px] w-full rounded-xl fbu-shimmer" />;
  }
  if (total === 0 || nonZeroSlices.length === 0) {
    return (
      <EmptyChartState
        icon={emptyIcon}
        title={emptyTitle}
        heightClass="h-[220px]"
      />
    );
  }
  return (
    <div className="grid h-full min-h-[220px] grid-cols-1 items-center gap-4 sm:grid-cols-[176px_1fr]">
      <div className="relative mx-auto h-[176px] w-[176px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              key={pieKey}
              data={nonZeroSlices}
              dataKey="count"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={52}
              outerRadius={76}
              paddingAngle={2}
              strokeWidth={0}
              isAnimationActive
              animationDuration={600}
            >
              {nonZeroSlices.map((slice) => (
                <Cell key={slice.key} fill={slice.color} />
              ))}
            </Pie>
            <Tooltip content={<BreakdownTooltip total={total} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-extrabold tabular-nums text-slate-900">
            {centerValue}
          </span>
          <span className="text-[11px] font-medium text-slate-500">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="min-w-0 space-y-2">
        {slices.map((slice) => {
          const pct =
            total > 0 ? Math.round((slice.count / total) * 1000) / 10 : 0;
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
                <span className="truncate">{slice.label}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap tabular-nums">
                <strong className="text-slate-900">{slice.count}</strong>{" "}
                <span className="text-slate-500">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TeacherDashboardCharts({
  data,
  currentNewFeedbackCount,
}: {
  data: TeacherDashboardAnalyticsData;
  currentNewFeedbackCount?: number;
}) {
  const { theme } = useColorTheme();
  const [syncedNewFeedbackProp, setSyncedNewFeedbackProp] = useState<
    number | undefined
  >(currentNewFeedbackCount);
  const [liveNewFeedbackCount, setLiveNewFeedbackCount] = useState<
    number | undefined
  >(currentNewFeedbackCount);

  if (syncedNewFeedbackProp !== currentNewFeedbackCount) {
    setSyncedNewFeedbackProp(currentNewFeedbackCount);
    setLiveNewFeedbackCount(currentNewFeedbackCount);
  }

  useEffect(() => {
    const onNotifUpdated = (event: Event) => {
      const wc = (
        event as CustomEvent<{ workCounts?: { newFeedback?: number } }>
      )?.detail?.workCounts;
      if (typeof wc?.newFeedback === "number") {
        setLiveNewFeedbackCount(wc.newFeedback);
      }
    };
    window.addEventListener("fbu-notifications-updated", onNotifUpdated);
    return () => {
      window.removeEventListener("fbu-notifications-updated", onNotifUpdated);
    };
  }, []);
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

  const effectiveTodayKey =
    data.todayKey || data.defaultRange.toKey || getTodayVietnamDateKey();

  // Bộ nhớ tạm + gộp yêu cầu trùng khoảng ngày để tránh gọi API thừa
  const cacheRef = useRef<Map<string, TeacherDashboardRangeData> | null>(null);
  if (cacheRef.current === null) {
    cacheRef.current = new Map([
      [
        makeRangeKey(data.defaultRange.fromKey, data.defaultRange.toKey),
        data.defaultRange,
      ],
    ]);
  }
  const inFlightRef = useRef<Map<string, Promise<TeacherDashboardRangeData>>>(
    new Map()
  );

  const getCachedRange = useCallback((fromKey: string, toKey: string) => {
    return cacheRef.current?.get(makeRangeKey(fromKey, toKey));
  }, []);

  const fetchRange = useCallback(
    (fromKey: string, toKey: string): Promise<TeacherDashboardRangeData> => {
      const key = makeRangeKey(fromKey, toKey);
      const cached = cacheRef.current?.get(key);
      if (cached) return Promise.resolve(cached);

      const existing = inFlightRef.current.get(key);
      if (existing) return existing;

      const promise = (async () => {
        const params = new URLSearchParams({ from: fromKey, to: toKey });
        const res = await fetch(
          `/api/teacher/analytics/range?${params.toString()}`
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || "Không thể tải dữ liệu thống kê.");
        }
        const payload = json as TeacherDashboardRangeData;
        cacheRef.current?.set(key, payload);
        return payload;
      })().finally(() => {
        inFlightRef.current.delete(key);
      });

      inFlightRef.current.set(key, promise);
      return promise;
    },
    []
  );

  // Mỗi khối tự giữ khoảng ngày riêng, mặc định 7 ngày gần nhất từ dữ liệu SSR (0 API khi mới mở trang)
  const submissionsRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );
  const topRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );
  const scoreRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );
  const hourlyRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );
  const examAvgRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );
  const enrollmentRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );
  const orderRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );
  const examBreakdownRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );
  const feedbackRange = useSectionRange(
    data.defaultRange,
    effectiveTodayKey,
    fetchRange,
    getCachedRange
  );

  const [topTab, setTopTab] = useState<"exams" | "classes">("exams");
  const [orderMetric, setOrderMetric] = useState<"revenue" | "count">(
    "revenue"
  );

  const yAxisWidth = isNarrow ? 124 : 196;
  const labelMaxChars = isNarrow ? 17 : 27;

  // 1. Lượt làm bài gần đây
  const visibleSubmissions = submissionsRange.data.submissions.series;
  const hasAnySubmissions = visibleSubmissions.some((pt) => pt.count > 0);
  const totalSubmissionsInRange = submissionsRange.data.submissions.total;

  // 2. Top sôi nổi nhất
  const activeTopItems =
    topTab === "exams"
      ? topRange.data.topActivity.exams
      : topRange.data.topActivity.classes;
  const activeTopChartData = activeTopItems.map((item) => ({
    ...item,
    displayLabel:
      item.isDuplicateName && item.code
        ? `${item.name} (${item.code})`
        : item.name,
  }));
  const topChartHeight = computeWrappedBarChartHeight(
    activeTopChartData.map((item) => item.displayLabel),
    labelMaxChars,
    240,
    40
  );
  const topMetricText =
    topTab === "exams"
      ? `${topRange.data.topActivity.totalExamAttempts} lượt làm · ${topRange.data.topActivity.totalExamSubmitted} lượt nộp`
      : `${topRange.data.topActivity.totalClassAttempts} lượt làm · ${topRange.data.topActivity.totalClassSubmitted} lượt nộp`;

  // 3. Phổ điểm
  const scoreDist = scoreRange.data.scoreDistribution;
  const scoreMetricText =
    scoreDist.totalGraded > 0
      ? `${scoreDist.totalGraded} bài · TB mọi lượt ${scoreDist.averageScore ?? "—"} · Đạt ${scoreDist.passRatePercent ?? 0}%`
      : "0 bài đã chấm";

  // 4. Khung giờ
  const hourly = hourlyRange.data.hourlyActivity;
  const hourlyMetricText =
    hourly.totalAttempts > 0 && hourly.peakSlot
      ? `${hourly.totalAttempts} lượt · Cao điểm ${hourly.peakSlot}`
      : "0 lượt bắt đầu";

  // 5. Điểm trung bình theo bài
  const examAvg = examAvgRange.data.examAvgScores;
  const examAvgChartData = (() => {
    const titleCounts = new Map<string, number>();
    for (const item of examAvg.items) {
      const k = item.title.trim().toLowerCase();
      titleCounts.set(k, (titleCounts.get(k) || 0) + 1);
    }
    return examAvg.items.map((item) => {
      const dup = (titleCounts.get(item.title.trim().toLowerCase()) || 0) > 1;
      return {
        ...item,
        displayLabel: dup ? `${item.title} (${item.shareCode})` : item.title,
      };
    });
  })();
  const examAvgChartHeight = computeWrappedBarChartHeight(
    examAvgChartData.map((item) => item.displayLabel),
    labelMaxChars,
    240,
    40
  );

  // 6. Sinh viên mới theo lớp
  const enrollment = enrollmentRange.data.classEnrollments;
  const classEnrollmentChartData = enrollment.items.map((item) => ({
    ...item,
    displayLabel: `${item.code} - ${item.name}`,
  }));
  const classChartHeight = computeWrappedBarChartHeight(
    classEnrollmentChartData.map((item) => item.displayLabel),
    labelMaxChars,
    240,
    40
  );

  // 7. Đơn mua học phần
  const orders = orderRange.data.orders;
  const hasAnyOrders = orders.series.some(
    (pt) => pt.orderCount > 0 || pt.revenueVnd > 0
  );
  const orderBarSize =
    orders.series.length <= 10 ? 24 : orders.series.length <= 35 ? 10 : 6;

  // 8. Cơ cấu bài kiểm tra
  const examBreakdown = examBreakdownRange.data.examBreakdown;

  // 9. Góp ý & Báo lỗi
  const feedbackBreakdown = feedbackRange.data.feedbackBreakdown;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* HÀNG 1 (TOÀN CHIỀU RỘNG): Lượt làm bài gần đây */}
      <AnalyticsCard
        title="Lượt làm bài gần đây"
        metric={`${totalSubmissionsInRange} lượt nộp`}
        range={submissionsRange}
        maxDateKey={effectiveTodayKey}
        delay={0.08}
        footerHref="/teacher/submissions"
        footerLabel="Xem tất cả"
      >
        {!mounted || submissionsRange.loading ? (
          <div className="h-[260px] w-full rounded-xl fbu-shimmer" />
        ) : !hasAnySubmissions ? (
          <EmptyChartState
            icon={<TrendingUp className="h-8 w-8" />}
            title="Chưa có lượt nộp"
            heightClass="h-[260px]"
          />
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                key={`teacher-sub-chart-${submissionsRange.version}`}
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
                    (dataMax: number) => Math.max(4, Math.ceil(dataMax * 1.15)),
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
                  animationDuration={600}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </AnalyticsCard>

      {/* HÀNG 2: Top sôi nổi nhất + Phổ điểm */}
      <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
        <AnalyticsCard
          title={
            topTab === "exams"
              ? "Top bài kiểm tra sôi nổi nhất"
              : "Top lớp học phần sôi nổi nhất"
          }
          metric={topMetricText}
          range={topRange}
          maxDateKey={effectiveTodayKey}
          delay={0.12}
          toolbar={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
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
              <SegmentedPill
                layoutId="teacher-top-activity-pill"
                value={topTab}
                onChange={setTopTab}
                options={[
                  { id: "exams", label: "Bài kiểm tra" },
                  { id: "classes", label: "Lớp học" },
                ]}
              />
            </div>
          }
          footerHref={
            topTab === "exams" ? "/teacher/exams" : "/teacher/classes/summary"
          }
          footerLabel={
            topTab === "exams" ? "Xem tất cả" : "Xem tổng hợp lớp"
          }
        >
          {!mounted || topRange.loading ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : activeTopItems.length === 0 ? (
            <EmptyChartState
              icon={<BarChart3 className="h-8 w-8" />}
              title="Chưa có dữ liệu"
            />
          ) : (
            <div className="w-full" style={{ height: `${topChartHeight}px` }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  key={`teacher-top-${topTab}-${topRange.version}`}
                  layout="vertical"
                  data={activeTopChartData}
                  margin={{ top: 6, right: 14, left: 2, bottom: 4 }}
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
                    width={yAxisWidth}
                    interval={0}
                    tick={
                      <WrappedYAxisTick
                        fill={chartColors.categoryTick}
                        fontSize={10.5}
                        maxCharsPerLine={labelMaxChars}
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
                    animationDuration={600}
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
                    animationDuration={600}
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
        </AnalyticsCard>

        <AnalyticsCard
          title="Phổ điểm bài kiểm tra"
          metric={scoreMetricText}
          range={scoreRange}
          maxDateKey={effectiveTodayKey}
          delay={0.14}
        >
          {!mounted || scoreRange.loading ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : scoreDist.totalGraded === 0 ? (
            <EmptyChartState
              icon={<Award className="h-8 w-8" />}
              title="Chưa có dữ liệu điểm"
            />
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  key={`teacher-score-${scoreRange.version}`}
                  data={scoreDist.bands}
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
                    animationDuration={600}
                  >
                    {scoreDist.bands.map((band) => (
                      <Cell key={band.band} fill={band.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalyticsCard>
      </div>

      {/* HÀNG 3: Khung giờ làm bài + Điểm trung bình theo bài kiểm tra */}
      <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
        <AnalyticsCard
          title="Khung giờ làm bài"
          metric={hourlyMetricText}
          range={hourlyRange}
          maxDateKey={effectiveTodayKey}
          delay={0.16}
        >
          {!mounted || hourlyRange.loading ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : hourly.totalAttempts === 0 ? (
            <EmptyChartState
              icon={<Clock className="h-8 w-8" />}
              title="Chưa có lượt làm bài"
            />
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  key={`teacher-hourly-${hourlyRange.version}`}
                  data={hourly.slots}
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
                    animationDuration={600}
                  >
                    {hourly.slots.map((slot) => (
                      <Cell
                        key={slot.slot}
                        fill={
                          slot.fullSlot === hourly.peakSlot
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
        </AnalyticsCard>

        <AnalyticsCard
          title="TB mọi lượt theo bài kiểm tra"
          metric={`${examAvg.totalGradedExams} đề đã chấm`}
          range={examAvgRange}
          maxDateKey={effectiveTodayKey}
          delay={0.18}
          footerHref="/teacher/exams"
          footerLabel="Xem tất cả"
        >
          {!mounted || examAvgRange.loading ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : examAvg.items.length === 0 ? (
            <EmptyChartState
              icon={<Target className="h-8 w-8" />}
              title="Chưa có bài đã chấm"
            />
          ) : (
            <div
              className="w-full"
              style={{ height: `${examAvgChartHeight}px` }}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  key={`teacher-exam-avg-${examAvgRange.version}`}
                  layout="vertical"
                  data={examAvgChartData}
                  margin={{ top: 6, right: 16, left: 2, bottom: 4 }}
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
                    width={yAxisWidth}
                    interval={0}
                    tick={
                      <WrappedYAxisTick
                        fill={chartColors.categoryTick}
                        fontSize={10.5}
                        maxCharsPerLine={labelMaxChars}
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
                    animationDuration={600}
                    onClick={(entry) => {
                      const target = entry?.payload as
                        | ExamAvgScorePoint
                        | undefined;
                      if (target?.href) router.push(target.href);
                    }}
                  >
                    {examAvg.items.map((item) => (
                      <Cell key={item.id} fill={item.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalyticsCard>
      </div>

      {/* HÀNG 4: Sinh viên mới theo lớp + Đơn mua học phần */}
      <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
        <AnalyticsCard
          title="Sinh viên mới theo lớp"
          metric={`${enrollment.totalNewStudents} sinh viên mới`}
          range={enrollmentRange}
          maxDateKey={effectiveTodayKey}
          delay={0.2}
          footerHref="/teacher/classes"
          footerLabel="Quản lý lớp học"
        >
          {!mounted || enrollmentRange.loading ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : enrollment.items.length === 0 ? (
            <EmptyChartState
              icon={<GraduationCap className="h-8 w-8" />}
              title="Chưa có sinh viên mới"
            />
          ) : (
            <div className="w-full" style={{ height: `${classChartHeight}px` }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  key={`teacher-enroll-${enrollmentRange.version}`}
                  layout="vertical"
                  data={classEnrollmentChartData}
                  margin={{ top: 6, right: 14, left: 2, bottom: 4 }}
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
                    width={yAxisWidth}
                    interval={0}
                    tick={
                      <WrappedYAxisTick
                        fill={chartColors.categoryTick}
                        fontSize={10.5}
                        maxCharsPerLine={labelMaxChars}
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
                    animationDuration={600}
                    onClick={(entry) => {
                      const target = entry?.payload as
                        | TeacherClassEnrollmentItem
                        | undefined;
                      if (target?.href) router.push(target.href);
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalyticsCard>

        <AnalyticsCard
          title="Đơn mua học phần"
          metric={`${orders.totalConfirmedOrders} đơn · ${formatFullVnd(orders.totalRevenue)}`}
          range={orderRange}
          maxDateKey={effectiveTodayKey}
          delay={0.22}
          toolbar={
            <div className="flex justify-end">
              <SegmentedPill
                layoutId="teacher-order-metric-pill"
                value={orderMetric}
                onChange={setOrderMetric}
                options={[
                  { id: "revenue", label: "Doanh thu" },
                  { id: "count", label: "Số đơn" },
                ]}
              />
            </div>
          }
          footerHref="/teacher/classes"
          footerLabel="Quản lý đơn mua"
        >
          {!mounted || orderRange.loading ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : !hasAnyOrders ? (
            <EmptyChartState
              icon={<ShoppingBag className="h-8 w-8" />}
              title="Chưa có đơn đã duyệt"
            />
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  key={`teacher-orders-${orderMetric}-${orderRange.version}`}
                  data={orders.series}
                  margin={{ top: 10, right: 12, left: 2, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={chartColors.grid}
                  />
                  <XAxis
                    dataKey="label"
                    ticks={buildXAxisTicks(orders.series)}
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
                    barSize={orderBarSize}
                    radius={[6, 6, 0, 0]}
                    fill={chartColors.violet}
                    isAnimationActive
                    animationDuration={600}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalyticsCard>
      </div>

      {/* HÀNG 5: Cơ cấu bài kiểm tra + Góp ý & Báo lỗi */}
      <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
        <AnalyticsCard
          title="Cơ cấu bài kiểm tra"
          metric={`${examBreakdown.total} bài tạo mới`}
          range={examBreakdownRange}
          maxDateKey={effectiveTodayKey}
          delay={0.24}
          footerHref="/teacher/exams"
          footerLabel="Quản lý bài kiểm tra"
        >
          <DonutBreakdownBody
            mounted={mounted}
            loading={examBreakdownRange.loading}
            total={examBreakdown.total}
            centerValue={`${examBreakdown.publishedPercent}%`}
            centerLabel="đang mở"
            slices={examBreakdown.slices}
            pieKey={`teacher-exam-pie-${examBreakdownRange.version}`}
            emptyIcon={<PieChartIcon className="h-8 w-8" />}
            emptyTitle="Chưa có bài kiểm tra"
          />
        </AnalyticsCard>

        <AnalyticsCard
          title="Góp ý & Báo lỗi"
          metric={
            typeof liveNewFeedbackCount === "number"
              ? `${liveNewFeedbackCount} chưa xử lý · ${feedbackBreakdown.total} trong kỳ`
              : `${feedbackBreakdown.total} góp ý`
          }
          range={feedbackRange}
          maxDateKey={effectiveTodayKey}
          delay={0.26}
          footerHref="/teacher/feedback?status=NEW"
          footerLabel={
            typeof liveNewFeedbackCount === "number" && liveNewFeedbackCount > 0
              ? `Duyệt góp ý (${liveNewFeedbackCount})`
              : "Duyệt góp ý"
          }
        >
          <DonutBreakdownBody
            mounted={mounted}
            loading={feedbackRange.loading}
            total={feedbackBreakdown.total}
            centerValue={`${feedbackBreakdown.resolvedPercent}%`}
            centerLabel="đã xử lý"
            slices={feedbackBreakdown.slices}
            pieKey={`teacher-feedback-pie-${feedbackRange.version}`}
            emptyIcon={<MessageSquare className="h-8 w-8" />}
            emptyTitle="Chưa có góp ý"
          />
        </AnalyticsCard>
      </div>
    </div>
  );
}
