import {
  type DailySubmissionPoint,
  diffInclusiveDays,
  isValidDateKey,
  MAX_CUSTOM_RANGE_DAYS,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";
import {
  type BreakdownSlice,
  type ClassEnrollmentPoint,
  type DailyOrderPoint,
  type HourlyActivityPoint,
  type ScoreBandPoint,
  type TopActivityItem,
  truncateChartLabel,
} from "@/lib/admin-dashboard-analytics";

export interface ExamAvgScorePoint {
  id: string;
  title: string;
  shortTitle: string;
  shareCode: string;
  avgScore: number;
  gradedCount: number;
  passRate: number;
  color: string;
  href: string;
}

export interface TeacherClassEnrollmentItem extends ClassEnrollmentPoint {
  totalStudentCount: number;
}

export interface TeacherDashboardRangeData {
  fromKey: string;
  toKey: string;
  submissions: {
    series: DailySubmissionPoint[];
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
  scoreDistribution: {
    bands: ScoreBandPoint[];
    totalGraded: number;
    averageScore: number | null;
    passRatePercent: number | null;
  };
  hourlyActivity: {
    slots: HourlyActivityPoint[];
    totalAttempts: number;
    peakSlot: string | null;
    peakCount: number;
  };
  classEnrollments: {
    items: TeacherClassEnrollmentItem[];
    totalNewStudents: number;
  };
  examAvgScores: {
    items: ExamAvgScorePoint[];
    totalGradedExams: number;
  };
  orders: {
    series: DailyOrderPoint[];
    totalConfirmedOrders: number;
    totalRevenue: number;
  };
  examBreakdown: {
    total: number;
    publishedPercent: number;
    slices: BreakdownSlice[];
  };
  feedbackBreakdown: {
    total: number;
    resolvedPercent: number;
    unhandledCount: number;
    slices: BreakdownSlice[];
  };
}

export interface TeacherDashboardAnalyticsData {
  todayKey: string;
  defaultRange: TeacherDashboardRangeData;
}

export function validateTeacherAnalyticsRange(
  fromKey: string,
  rawToKey: string,
  todayKey: string
): { ok: true; fromKey: string; toKey: string } | { ok: false; error: string } {
  const cleanFrom = fromKey.trim();
  const cleanRawTo = rawToKey.trim();

  if (!isValidDateKey(cleanFrom) || !isValidDateKey(cleanRawTo)) {
    return { ok: false, error: "Định dạng ngày không hợp lệ." };
  }

  const toKey = cleanRawTo > todayKey ? todayKey : cleanRawTo;
  if (cleanFrom > toKey) {
    return {
      ok: false,
      error: "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.",
    };
  }

  if (diffInclusiveDays(cleanFrom, toKey) > MAX_CUSTOM_RANGE_DAYS) {
    return {
      ok: false,
      error: `Vui lòng chọn khoảng thời gian tối đa ${MAX_CUSTOM_RANGE_DAYS} ngày.`,
    };
  }

  return { ok: true, fromKey: cleanFrom, toKey };
}

export function buildDailySubmissionSeriesFromCountsForRange(
  countMap: Map<string, number>,
  fromKey: string,
  toKey: string
): DailySubmissionPoint[] {
  const totalDays = Math.min(
    Math.max(diffInclusiveDays(fromKey, toKey), 1),
    MAX_CUSTOM_RANGE_DAYS
  );
  const series: DailySubmissionPoint[] = [];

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

export function buildDailyOrderSeriesForRange(
  orderMap: Map<string, { orderCount: number; revenueVnd: number }>,
  fromKey: string,
  toKey: string
): DailyOrderPoint[] {
  const totalDays = Math.min(
    Math.max(diffInclusiveDays(fromKey, toKey), 1),
    MAX_CUSTOM_RANGE_DAYS
  );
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

function getAvgScoreColor(avgScore: number): string {
  if (avgScore >= 8) return "#10b981";
  if (avgScore >= 6.5) return "#3b82f6";
  if (avgScore >= 5) return "#f59e0b";
  return "#ef4444";
}

export function buildExamAvgScoreItems(
  rows: Array<{
    id: string;
    title: string;
    shareCode: string;
    avgScore: number;
    gradedCount: number;
    passCount: number;
  }>
): ExamAvgScorePoint[] {
  const titleCounts = new Map<string, number>();
  for (const r of rows) {
    const key = r.title.trim().toLowerCase();
    titleCounts.set(key, (titleCounts.get(key) || 0) + 1);
  }

  return rows.map((r) => {
    const cleanTitle = r.title.trim();
    const isDuplicate = (titleCounts.get(cleanTitle.toLowerCase()) || 0) > 1;
    const shortTitle = isDuplicate
      ? `${truncateChartLabel(cleanTitle, 22)} (${r.shareCode})`
      : truncateChartLabel(cleanTitle, 28);
    const gradedCount = Number(r.gradedCount) || 0;
    const passCount = Number(r.passCount) || 0;
    const avgScoreRaw = Number(r.avgScore) || 0;
    const avgScore = Math.round(avgScoreRaw * 100) / 100;
    const passRate =
      gradedCount > 0 ? Math.round((passCount / gradedCount) * 1000) / 10 : 0;

    return {
      id: r.id,
      title: cleanTitle,
      shortTitle,
      shareCode: r.shareCode,
      avgScore,
      gradedCount,
      passRate,
      color: getAvgScoreColor(avgScore),
      href: `/teacher/exams/${r.id}/results`,
    };
  });
}
