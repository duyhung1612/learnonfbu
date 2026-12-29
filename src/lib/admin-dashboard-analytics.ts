import {
  type DailySubmissionPoint,
  diffInclusiveDays,
  MAX_CUSTOM_RANGE_DAYS,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";

export interface TopActivityItem {
  id: string;
  name: string;
  shortName: string;
  code?: string;
  isDuplicateName?: boolean;
  attemptCount: number;
  submittedCount: number;
  secondaryLabel: string;
  testAttemptCount?: number;
  href: string;
}

export interface ScoreBandPoint {
  band: string;
  label: string;
  fullLabel: string;
  count: number;
  percent: number;
  color: string;
}

export interface HourlyActivityPoint {
  slot: string;
  fullSlot: string;
  count: number;
}

export interface DailyCountPoint {
  dateKey: string;
  label: string;
  fullDate: string;
  count: number;
}

export interface ClassEnrollmentPoint {
  id: string;
  code: string;
  name: string;
  shortName: string;
  studentCount: number;
  examCount: number;
  href: string;
}

export interface DailyOrderPoint {
  dateKey: string;
  label: string;
  fullDate: string;
  orderCount: number;
  revenueVnd: number;
}

export interface BreakdownSlice {
  key: string;
  label: string;
  count: number;
  color: string;
}

export interface ScoreDistributionSummary {
  bands: ScoreBandPoint[];
  totalGraded: number;
  averageScore: number | null;
  passRatePercent: number | null;
}

export interface HourlyActivitySummary {
  slots: HourlyActivityPoint[];
  totalAttempts30d: number;
  peakSlot: string | null;
  peakCount: number;
}

export interface AdminClassEnrollmentItem extends ClassEnrollmentPoint {
  totalStudentCount: number;
}

export interface AdminDashboardRangeData {
  fromKey: string;
  toKey: string;
  submissions: {
    series: DailySubmissionPoint[];
    total: number;
  };
  studentGrowth: {
    series: DailyCountPoint[];
    total: number;
  };
  topActivity: {
    exams: TopActivityItem[];
    classes: TopActivityItem[];
    totalExamAttempts: number;
    totalExamSubmitted: number;
    totalClassAttempts: number;
    totalClassSubmitted: number;
  };
  scoreDistribution: ScoreDistributionSummary;
  hourlyActivity: {
    slots: HourlyActivityPoint[];
    totalAttempts: number;
    peakSlot: string | null;
    peakCount: number;
  };
  classEnrollments: {
    items: AdminClassEnrollmentItem[];
    totalNewStudents: number;
  };
  orders: {
    series: DailyOrderPoint[];
    totalConfirmedOrders: number;
    totalRevenue: number;
  };
  userBreakdown: {
    total: number;
    activePercent: number;
    premiumCount: number;
    slices: BreakdownSlice[];
  };
  examBreakdown: {
    total: number;
    publishedPercent: number;
    slices: BreakdownSlice[];
  };
  supportBreakdown: {
    total: number;
    resolvedPercent: number;
    unhandledCount: number;
    slices: BreakdownSlice[];
  };
}

export interface AdminDashboardAnalyticsData {
  todayKey: string;
  defaultRange: AdminDashboardRangeData;
}

export function truncateChartLabel(text: string, maxLen = 30): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function buildTopExamItems(
  rows: Array<{
    id: string;
    title: string;
    shareCode: string;
    questionCount: number;
    attemptCount: number;
    submittedCount: number;
  }>,
  testAttemptsByExamId: Record<string, number> = {}
): TopActivityItem[] {
  const titleCounts = new Map<string, number>();
  for (const r of rows) {
    const key = r.title.trim().toLowerCase();
    titleCounts.set(key, (titleCounts.get(key) || 0) + 1);
  }

  return rows.map((r) => {
    const cleanTitle = r.title.trim();
    const isDuplicateName = (titleCounts.get(cleanTitle.toLowerCase()) || 0) > 1;
    const shortName = isDuplicateName
      ? `${truncateChartLabel(cleanTitle, 22)} (${r.shareCode})`
      : truncateChartLabel(cleanTitle, 28);
    const questionCount = Number(r.questionCount) || 0;
    return {
      id: r.id,
      name: cleanTitle,
      shortName,
      code: r.shareCode,
      isDuplicateName,
      attemptCount: Number(r.attemptCount) || 0,
      submittedCount: Number(r.submittedCount) || 0,
      secondaryLabel: `${questionCount} câu hỏi · Mã ${r.shareCode}`,
      testAttemptCount: testAttemptsByExamId[r.id] ?? 0,
      href: `/teacher/exams/${r.id}/results`,
    };
  });
}

export function buildTopClassItems(
  rows: Array<{
    id: string;
    code: string;
    name: string;
    studentCount: number;
    attemptCount: number;
    submittedCount: number;
  }>
): TopActivityItem[] {
  return rows.map((r) => {
    const cleanCode = r.code.trim();
    const cleanName = r.name.trim();
    const combined = `${cleanCode} - ${cleanName}`;
    return {
      id: r.id,
      name: combined,
      shortName: truncateChartLabel(combined, 28),
      code: cleanCode,
      attemptCount: Number(r.attemptCount) || 0,
      submittedCount: Number(r.submittedCount) || 0,
      secondaryLabel: `${Number(r.studentCount) || 0} sinh viên hoạt động`,
      href: `/teacher/classes/summary?classId=${r.id}`,
    };
  });
}

const SCORE_BAND_DEFS: Array<{
  band: string;
  label: string;
  fullLabel: string;
  color: string;
}> = [
  { band: "below5", label: "< 5", fullLabel: "Dưới 5 (Yếu)", color: "#ef4444" },
  {
    band: "5to6_5",
    label: "5 - <6.5",
    fullLabel: "5 đến dưới 6.5 (Trung bình)",
    color: "#f59e0b",
  },
  {
    band: "6_5to8",
    label: "6.5 - <8",
    fullLabel: "6.5 đến dưới 8 (Khá)",
    color: "#3b82f6",
  },
  {
    band: "8to9",
    label: "8 - <9",
    fullLabel: "8 đến dưới 9 (Giỏi)",
    color: "#6366f1",
  },
  {
    band: "9to10",
    label: "9 - 10",
    fullLabel: "9 đến 10 (Xuất sắc)",
    color: "#10b981",
  },
];

export function buildScoreDistribution(
  bandRows: Array<{ band: string; cnt: number }>,
  avgScoreRaw: number | null
): ScoreDistributionSummary {
  const countMap = new Map<string, number>();
  for (const r of bandRows) {
    countMap.set(r.band, (countMap.get(r.band) || 0) + (Number(r.cnt) || 0));
  }

  let totalGraded = 0;
  for (const def of SCORE_BAND_DEFS) {
    totalGraded += countMap.get(def.band) || 0;
  }

  const passedCount = totalGraded - (countMap.get("below5") || 0);
  const bands: ScoreBandPoint[] = SCORE_BAND_DEFS.map((def) => {
    const count = countMap.get(def.band) || 0;
    const percent =
      totalGraded > 0 ? Math.round((count / totalGraded) * 1000) / 10 : 0;
    return {
      ...def,
      count,
      percent,
    };
  });

  const averageScore =
    totalGraded > 0 && avgScoreRaw !== null && Number.isFinite(avgScoreRaw)
      ? Math.round(avgScoreRaw * 100) / 100
      : null;

  const passRatePercent =
    totalGraded > 0 ? Math.round((passedCount / totalGraded) * 1000) / 10 : null;

  return {
    bands,
    totalGraded,
    averageScore,
    passRatePercent,
  };
}

export function buildHourlyActivity(
  hourRows: Array<{ hourVn: number; cnt: number }>
): HourlyActivitySummary {
  const bucketCounts = new Array<number>(12).fill(0);
  for (const r of hourRows) {
    const h = Math.floor(Number(r.hourVn));
    if (!Number.isFinite(h) || h < 0 || h > 23) continue;
    const bucketIdx = Math.floor(h / 2);
    bucketCounts[bucketIdx] += Number(r.cnt) || 0;
  }

  let totalAttempts30d = 0;
  let peakSlot: string | null = null;
  let peakCount = 0;

  const slots: HourlyActivityPoint[] = bucketCounts.map((count, idx) => {
    const startH = idx * 2;
    const endH = startH + 2;
    const slot = `${startH}-${endH}h`;
    const fullSlot = `${String(startH).padStart(2, "0")}:00 - ${String(endH).padStart(2, "0")}:00`;
    totalAttempts30d += count;
    if (count > peakCount) {
      peakCount = count;
      peakSlot = fullSlot;
    }
    return { slot, fullSlot, count };
  });

  return {
    slots,
    totalAttempts30d,
    peakSlot,
    peakCount,
  };
}

export function buildDailyCountSeriesForRange(
  countMap: Map<string, number>,
  fromKey: string,
  toKey: string
): DailyCountPoint[] {
  const totalDays = Math.min(
    Math.max(diffInclusiveDays(fromKey, toKey), 1),
    MAX_CUSTOM_RANGE_DAYS
  );
  const series: DailyCountPoint[] = [];

  for (let i = 0; i < totalDays; i++) {
    const key = shiftVietnamDateKey(fromKey, i);
    const [yyyy, mm, dd] = key.split("-");
    series.push({
      dateKey: key,
      label: `${dd}/${mm}`,
      fullDate: `${dd}/${mm}/${yyyy}`,
      count: Number(countMap.get(key)) || 0,
    });
  }

  return series;
}

export function buildDailyCountSeries(
  countMap: Map<string, number>,
  days: number,
  todayKey: string
): DailyCountPoint[] {
  const totalDays = Math.max(1, days);
  const fromKey = shiftVietnamDateKey(todayKey, -(totalDays - 1));
  const series: DailyCountPoint[] = [];

  for (let i = 0; i < totalDays; i++) {
    const key = shiftVietnamDateKey(fromKey, i);
    const [yyyy, mm, dd] = key.split("-");
    series.push({
      dateKey: key,
      label: `${dd}/${mm}`,
      fullDate: `${dd}/${mm}/${yyyy}`,
      count: Number(countMap.get(key)) || 0,
    });
  }

  return series;
}

export function buildDailyOrderSeries(
  orderMap: Map<string, { orderCount: number; revenueVnd: number }>,
  days: number,
  todayKey: string
): DailyOrderPoint[] {
  const totalDays = Math.max(1, days);
  const fromKey = shiftVietnamDateKey(todayKey, -(totalDays - 1));
  const series: DailyOrderPoint[] = [];

  for (let i = 0; i < totalDays; i++) {
    const key = shiftVietnamDateKey(fromKey, i);
    const [yyyy, mm, dd] = key.split("-");
    const entry = orderMap.get(key);
    series.push({
      dateKey: key,
      label: `${dd}/${mm}`,
      fullDate: `${dd}/${mm}/${yyyy}`,
      orderCount: Number(entry?.orderCount) || 0,
      revenueVnd: Number(entry?.revenueVnd) || 0,
    });
  }

  return series;
}

const VND_FORMATTER = new Intl.NumberFormat("vi-VN");

export function formatFullVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${VND_FORMATTER.format(safe)}đ`;
}

export function formatCompactVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe === 0) return "0đ";
  if (Math.abs(safe) >= 1_000_000) {
    const val = Math.round((safe / 1_000_000) * 10) / 10;
    return `${val}tr`;
  }
  if (Math.abs(safe) >= 1_000) {
    const val = Math.round(safe / 1_000);
    return `${val}k`;
  }
  return `${Math.round(safe)}đ`;
}
