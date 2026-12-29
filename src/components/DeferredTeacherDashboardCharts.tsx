"use client";

import dynamic from "next/dynamic";
import type { TeacherDashboardAnalyticsData } from "@/lib/teacher-dashboard-analytics";

const LazyTeacherDashboardCharts = dynamic(
  () =>
    import("./TeacherDashboardCharts").then((mod) => ({
      default: mod.TeacherDashboardCharts,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-5 sm:space-y-6" aria-hidden="true">
        <div className="h-[360px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xs fbu-shimmer" />
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="grid gap-5 sm:gap-6 lg:grid-cols-2">
            <div className="h-[330px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xs fbu-shimmer" />
            <div className="h-[330px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xs fbu-shimmer" />
          </div>
        ))}
      </div>
    ),
  }
);

export function DeferredTeacherDashboardCharts(props: {
  data: TeacherDashboardAnalyticsData;
  currentNewFeedbackCount?: number;
}) {
  return <LazyTeacherDashboardCharts {...props} />;
}
