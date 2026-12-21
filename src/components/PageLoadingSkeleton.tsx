"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";

export function PageLoadingSkeleton({
  mode = "public",
}: {
  mode?: "public" | "admin" | "teacher" | "student";
}) {
  const maxWidthClass = mode === "public" ? "max-w-6xl" : "max-w-7xl";
  const [slowLoading, setSlowLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSlowLoading(true);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="flex-1 bg-[var(--background)]">
      <div className="h-0.5 w-full overflow-hidden bg-blue-100/70">
        <div className="h-full w-1/2 fbu-shimmer rounded-r bg-blue-600" />
      </div>

      {slowLoading && (
        <div className={`mx-auto w-full ${maxWidthClass} px-4 pt-4 sm:px-6`}>
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 shadow-2xs">
            <span className="font-semibold">
              Trang đang tải lâu hơn dự kiến do mạng chậm hoặc kết nối gián đoạn.
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-amber-700 active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Tải lại ngay</span>
            </button>
          </div>
        </div>
      )}

      {mode === "public" ? (
        <main className={`fbu-skeleton-reveal mx-auto w-full ${maxWidthClass} px-4 py-6 sm:px-6 sm:py-8 space-y-6`}>
          <div className="grid gap-6 rounded-3xl border border-slate-200/70 bg-white/80 p-5 sm:p-8 lg:grid-cols-[1.08fr_0.92fr]">
            <div className="space-y-4">
              <div className="h-9 w-56 max-w-full fbu-shimmer rounded-xl" />
              <div className="h-4 w-full max-w-lg fbu-shimmer rounded-lg" />
              <div className="h-4 w-3/4 max-w-md fbu-shimmer rounded-lg" />
              <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-14 fbu-shimmer rounded-xl" />
                ))}
              </div>
            </div>
            <div className="h-52 sm:h-60 fbu-shimmer rounded-2xl border border-slate-200/70" />
          </div>
          <div className="space-y-3">
            <div className="h-6 w-60 max-w-full fbu-shimmer rounded-lg" />
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="h-52 fbu-shimmer rounded-2xl border border-slate-200/70"
                />
              ))}
            </div>
          </div>
        </main>
      ) : (
        <main className={`fbu-skeleton-reveal mx-auto w-full ${maxWidthClass} px-4 py-6 sm:px-6 sm:py-8 space-y-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-2 max-w-full">
              <div className="h-6 w-52 max-w-full fbu-shimmer rounded-lg" />
              <div className="h-4 w-64 max-w-full fbu-shimmer rounded-lg" />
            </div>
            <div className="h-9 w-32 fbu-shimmer rounded-xl" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 fbu-shimmer rounded-2xl border border-slate-200/70"
              />
            ))}
          </div>
          <div className="h-56 fbu-shimmer rounded-2xl border border-slate-200/70" />
        </main>
      )}
    </div>
  );
}
