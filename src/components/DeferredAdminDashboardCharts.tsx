"use client";

import dynamic from "next/dynamic";
import type { AdminDashboardAnalyticsData } from "@/lib/admin-dashboard-analytics";

const LazyAdminDashboardCharts = dynamic(
  () =>
    import("./AdminDashboardCharts").then((mod) => ({
      default: mod.AdminDashboardCharts,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-6" aria-hidden="true">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="grid gap-6 lg:grid-cols-2">
            <div className="h-[340px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xs fbu-shimmer" />
            <div className="h-[340px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xs fbu-shimmer" />
          </div>
        ))}
      </div>
    ),
  }
);

export function DeferredAdminDashboardCharts(props: {
  data: AdminDashboardAnalyticsData;
}) {
  return <LazyAdminDashboardCharts {...props} />;
}
