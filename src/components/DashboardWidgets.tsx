"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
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
import { CountUpNumber } from "./MotionPrimitives";
import type {
  DailySubmissionPoint,
  LatestExamChartItem,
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
        duration: 0.24,
        delay: props.index * 0.08,
        ease: "easeOut",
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
              <CountUpNumber value={props.value} durationMs={600} />
            </div>
          </div>
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${toneStyle.iconBox}`}
          >
            {renderStatIcon(props.icon)}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">{props.sublabel}</span>
          <span
            className={`inline-flex items-center gap-0.5 font-semibold opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100 ${toneStyle.badgeText}`}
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

const BAR_COLORS = ["#1d4ed8", "#2563eb", "#3b82f6", "#60a5fa", "#93c5fd"];

export function DashboardAnalyticsCharts(props: {
  series30Days: DailySubmissionPoint[];
  latestExams: LatestExamChartItem[];
  viewAllHref: string;
}) {
  const router = useRouter();
  const mounted = useIsMounted();
  const prefersReduced = useReducedMotion();
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(7);

  const visibleSeries = props.series30Days.slice(-rangeDays);
  const hasAnySubmissions = visibleSeries.some((pt) => pt.count > 0);
  const totalInRange = visibleSeries.reduce((sum, pt) => sum + pt.count, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Biểu đồ 1: Lượt làm bài gần đây */}
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.16, ease: "easeOut" }}
        className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Lượt làm bài gần đây
            </h2>
            <p className="text-xs text-slate-500">
              {hasAnySubmissions
                ? `${totalInRange} lượt nộp trong ${rangeDays} ngày qua`
                : `Theo dõi số lượt nộp mỗi ngày (${rangeDays} ngày)`}
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRangeDays(days)}
                className={`rounded-lg px-2.5 py-1 transition-all duration-150 active:scale-[0.97] ${
                  rangeDays === days
                    ? "bg-white text-blue-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {days} ngày
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1">
          {!mounted ? (
            <div className="h-[240px] w-full rounded-xl fbu-shimmer" />
          ) : !hasAnySubmissions ? (
            <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
              <TrendingUp className="h-8 w-8 text-slate-300 mb-2" />
              <div className="text-sm font-semibold text-slate-700">
                Chưa có lượt nộp bài nào
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Khi học sinh hoàn thành bài trong {rangeDays} ngày gần đây, biểu
                đồ sẽ tự động cập nhật số liệu thực tế.
              </p>
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={visibleSeries}
                  margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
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
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickLine={false}
                    axisLine={{ stroke: "#cbd5e1" }}
                    interval={rangeDays === 30 ? 4 : rangeDays === 14 ? 1 : 0}
                  />
                  <YAxis
                    allowDecimals={false}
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
                    activeDot={{ r: 5, strokeWidth: 0, fill: "#1e40af" }}
                    isAnimationActive={!prefersReduced}
                    animationDuration={750}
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
              <BarChart3 className="h-8 w-8 text-slate-300 mb-2" />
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
                  margin={{ top: 6, right: 24, left: 8, bottom: 0 }}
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
                    width={135}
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
