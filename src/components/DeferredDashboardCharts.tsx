"use client";

import dynamic from "next/dynamic";
import type {
  DailySubmissionPoint,
  LatestExamChartItem,
} from "@/lib/dashboard-analytics";

const LazyDashboardAnalyticsCharts = dynamic(
  () =>
    import("./DashboardWidgets").then((mod) => ({
      default: mod.DashboardAnalyticsCharts,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-5 lg:grid-cols-2" aria-hidden="true">
        <div className="h-[340px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xs fbu-shimmer" />
        <div className="h-[340px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xs fbu-shimmer" />
      </div>
    ),
  }
);

export function DeferredDashboardCharts(props: {
  series30Days: DailySubmissionPoint[];
  latestExams: LatestExamChartItem[];
  viewAllHref: string;
  enableCustomDateRange?: boolean;
  examPanelMode?: "bar" | "table";
  todayKey?: string;
}) {
  return <LazyDashboardAnalyticsCharts {...props} />;
}
