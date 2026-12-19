import { type DailySubmissionPoint } from "@/lib/dashboard-analytics";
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

export interface TeacherDashboardAnalyticsData {
  todayKey: string;
  series30Days: DailySubmissionPoint[];
  topExams: TopActivityItem[];
  topClasses: TopActivityItem[];
  scoreDistribution: {
    bands: ScoreBandPoint[];
    totalGraded: number;
    averageScore: number | null;
    passRatePercent: number | null;
  };
  hourlyActivity: {
    slots: HourlyActivityPoint[];
    totalAttempts30d: number;
    peakSlot: string | null;
    peakCount: number;
  };
  classEnrollments: ClassEnrollmentPoint[];
  examAvgScores: ExamAvgScorePoint[];
  orders30d: {
    series: DailyOrderPoint[];
    totalConfirmedOrders30d: number;
    totalRevenue30d: number;
    pendingOrdersCount: number;
  };
  breakdowns: {
    exams: {
      total: number;
      slices: BreakdownSlice[];
    };
    feedback: {
      total: number;
      slices: BreakdownSlice[];
      unhandledCount: number;
    };
  };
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
