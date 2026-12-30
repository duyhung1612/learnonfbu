import { ChevronDown, FlaskConical } from "lucide-react";
import type { TestAccountStatsSummary } from "@/lib/test-account-stats";

export function TestAccountExclusionNotice({
  summary,
  scopeLabel = "thống kê",
  compact = false,
}: {
  summary: TestAccountStatsSummary;
  scopeLabel?: string;
  compact?: boolean;
}) {
  if (summary.testAccountCount <= 0) return null;

  return (
    <div
      data-testid="test-account-exclusion-notice"
      className={`rounded-2xl border border-amber-200/90 bg-amber-50/85 text-amber-950 shadow-2xs ${
        compact ? "p-3 text-[11px]" : "p-3.5 sm:p-4 text-xs"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-white/90 text-amber-700">
          <FlaskConical className="h-3.5 w-3.5" />
        </span>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold leading-snug text-amber-950">
              Đã tách {summary.testAccountCount} tài khoản Test khỏi{" "}
              {scopeLabel}
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full border border-amber-300/80 bg-white/90 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-800 tabular-nums">
              {summary.totalTestAttempts > 0
                ? `${summary.totalTestAttempts.toLocaleString("vi-VN")} lượt thử`
                : "Chỉ tính SV thật"}
            </span>
          </div>

          <p className="text-[11.5px] leading-relaxed text-amber-900/85">
            Sĩ số lớp, lượt làm bài và bảng điểm không cộng dữ liệu từ các tài
            khoản thử nghiệm.
          </p>

          <details className="group pt-0.5">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-lg border border-amber-200/90 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-white [&::-webkit-details-marker]:hidden">
              <span>
                Xem danh sách tài khoản Test ({summary.testAccountCount})
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-amber-700 transition-transform duration-150 group-open:rotate-180" />
            </summary>

            <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {summary.testAccounts.map((acc) => (
                <li
                  key={acc.username}
                  className="flex items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-white/90 px-2.5 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-amber-900">
                      {acc.username}
                    </span>
                    <span className="min-w-0 truncate text-[11.5px] font-medium text-slate-800">
                      {acc.fullName}
                    </span>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 tabular-nums">
                    {acc.attemptCount.toLocaleString("vi-VN")} lượt
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </div>
    </div>
  );
}
