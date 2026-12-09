import { FlaskConical } from "lucide-react";
import type { TestAccountStatsSummary } from "@/lib/test-account-stats";

export function TestAccountExclusionNotice({
  summary,
  scopeLabel = "số liệu thống kê",
  compact = false,
}: {
  summary: TestAccountStatsSummary;
  scopeLabel?: string;
  compact?: boolean;
}) {
  if (summary.testAccountCount <= 0) return null;

  const accountDetails = summary.testAccounts
    .map((a) => `${a.username} (${a.fullName}): ${a.attemptCount} lượt`)
    .join("; ");

  return (
    <div
      data-testid="test-account-exclusion-notice"
      className={`flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 text-amber-950 ${
        compact ? "px-3 py-2 text-[11px]" : "px-3.5 py-2.5 text-xs"
      }`}
    >
      <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
      <div className="leading-relaxed">
        <strong>Đã tách tài khoản Test khỏi {scopeLabel}:</strong> Hệ thống chỉ tính sinh viên thật, không cộng{" "}
        <strong>{summary.testAccountCount} tài khoản Test</strong>{" "}
        {summary.totalTestAttempts > 0 ? (
          <>
            (gồm <strong>{summary.totalTestAttempts} lượt làm thử</strong>:{" "}
            <span className="font-mono">{accountDetails}</span>)
          </>
        ) : (
          <>(<span className="font-mono">{accountDetails}</span>)</>
        )}{" "}
        vào sĩ số lớp, tổng lượt làm và bảng điểm.
      </div>
    </div>
  );
}
