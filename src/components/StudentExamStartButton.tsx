"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarClock, Loader2, Lock, PlayCircle } from "lucide-react";
import { prefetchRouteOnce, scheduleIdlePrefetch } from "@/lib/route-prefetch";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
  formatDailyRemainingText,
  formatVietnamResetLabel,
} from "@/lib/daily-attempts";
import type { QuestionKind } from "@/lib/parsers/types";

export function StudentExamStartButton(props: {
  examId: string;
  hasActiveAttempt: boolean;
  activeAttemptId?: string | null;
  canStart: boolean;
  disabledReason?: string;
  exhausted?: boolean;
  expiredByBatch?: boolean;
  dailyMaxAttempts?: number;
  attemptsUsedToday?: number;
  remainingAttemptsToday?: number;
  resetAtIso?: string | null;
  submittedCount?: number;
  isPremium?: boolean;
  initialSection?: QuestionKind | null;
  initialUnit?: string | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [serverExhaustedState, setServerExhaustedState] = useState<{
    dailyMax: number;
    usedToday: number;
    resetAtIso: string | null;
    reason: string;
  } | null>(null);

  const dailyMax =
    serverExhaustedState?.dailyMax ??
    props.dailyMaxAttempts ??
    (props.isPremium
      ? PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS
      : STANDARD_STUDENT_DAILY_MAX_ATTEMPTS);
  const usedToday = serverExhaustedState?.usedToday ?? props.attemptsUsedToday ?? 0;
  const remainingToday = serverExhaustedState
    ? 0
    : props.remainingAttemptsToday ?? Math.max(0, dailyMax - usedToday);
  const effectiveExhausted = Boolean(props.exhausted || serverExhaustedState);
  const effectiveCanStart = props.canStart && !serverExhaustedState;
  const effectiveResetAt = serverExhaustedState?.resetAtIso ?? props.resetAtIso ?? null;
  const resetLabel = effectiveResetAt
    ? formatVietnamResetLabel(effectiveResetAt)
    : "00:00 ngày mai (giờ Việt Nam)";
  const effectiveDisabledReason =
    serverExhaustedState?.reason || props.disabledReason || "";

  const activeAttemptHref = useMemo(() => {
    if (!props.activeAttemptId) return null;
    const params = new URLSearchParams();
    if (props.initialSection) {
      params.set("section", props.initialSection);
    }
    if (props.initialUnit) {
      params.set("unit", props.initialUnit);
    }
    const qs = params.toString();
    return `/student/attempts/${props.activeAttemptId}${qs ? `?${qs}` : ""}`;
  }, [props.activeAttemptId, props.initialSection, props.initialUnit]);

  useEffect(() => {
    if (!activeAttemptHref || !effectiveCanStart) return;
    return scheduleIdlePrefetch(router, [activeAttemptHref], 260);
  }, [router, activeAttemptHref, effectiveCanStart]);

  async function handleStart() {
    if (loading || !effectiveCanStart) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/student/exams/${props.examId}/start`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.exhausted) {
          setServerExhaustedState({
            dailyMax:
              typeof data.dailyLimit === "number" ? data.dailyLimit : dailyMax,
            usedToday:
              typeof data.usedToday === "number" ? data.usedToday : usedToday,
            resetAtIso:
              typeof data.resetAt === "string" ? data.resetAt : effectiveResetAt,
            reason: data.error || "Bạn đã hết lượt làm bài hôm nay.",
          });
        } else {
          setError(data.error || "Không thể bắt đầu làm bài.");
        }
        setLoading(false);
        return;
      }
      const params = new URLSearchParams();
      if (props.initialSection) {
        params.set("section", props.initialSection);
      }
      if (props.initialUnit) {
        params.set("unit", props.initialUnit);
      }
      const qs = params.toString();
      router.push(`/student/attempts/${data.attemptId}${qs ? `?${qs}` : ""}`);
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {effectiveCanStart ? (
        <div className="space-y-2.5">
          <div
            className={`inline-flex flex-wrap items-center gap-2 rounded-xl border bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-700 ${
              props.isPremium ? "border-amber-300/90 shadow-2xs" : "border-blue-200/80"
            }`}
          >
            <span
              data-testid="exam-detail-daily-attempts-badge"
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                remainingToday === 0
                  ? "bg-amber-100 text-amber-800"
                  : remainingToday === 1
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {props.hasActiveAttempt && remainingToday === 0
                ? `${formatDailyRemainingText(remainingToday, dailyMax)} (đang làm lượt cuối)`
                : formatDailyRemainingText(remainingToday, dailyMax)}
            </span>
            {props.isPremium && (
              <span className="fbu-premium-badge rounded-full px-2 py-0.5 text-[10px] font-extrabold">
                ★ Premium
              </span>
            )}
            <span className="text-slate-500">
              Reset lúc {resetLabel} · không cộng dồn
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleStart}
              onMouseEnter={() => prefetchRouteOnce(router, activeAttemptHref)}
              onFocus={() => prefetchRouteOnce(router, activeAttemptHref)}
              onTouchStart={() => prefetchRouteOnce(router, activeAttemptHref)}
              disabled={loading}
              data-testid="exam-start-button"
              className={`inline-flex w-full items-center justify-center gap-2.5 rounded-2xl px-10 py-4 text-lg font-extrabold shadow-md transition-all duration-150 active:scale-[0.98] disabled:opacity-60 sm:w-auto sm:min-w-[320px] ${
                props.isPremium
                  ? "fbu-premium-btn"
                  : "bg-blue-700 text-white hover:bg-blue-800"
              }`}
            >
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <PlayCircle className="h-6 w-6" />
              )}
              <span>
                {loading
                  ? "Đang chuẩn bị đề..."
                  : props.hasActiveAttempt
                  ? "Tiếp tục làm bài đang dở"
                  : (props.submittedCount ?? 0) > 0
                  ? "Làm lại bài"
                  : "Bắt đầu làm bài ngay"}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {effectiveExhausted && !props.expiredByBatch ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  data-testid="exam-start-button-locked"
                  className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-slate-200 px-8 py-3.5 text-base font-extrabold text-slate-500 sm:w-auto sm:min-w-[280px]"
                >
                  <Lock className="h-5 w-5 shrink-0" />
                  <span>
                    {(props.submittedCount ?? 0) > 0
                      ? "Đã khóa làm lại (hết lượt hôm nay)"
                      : "Đã hết lượt làm bài hôm nay"}
                  </span>
                </button>
                <span
                  data-testid="exam-detail-daily-attempts-badge"
                  className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-800"
                >
                  {formatDailyRemainingText(0, dailyMax)}
                </span>
              </div>
              <div
                data-testid="daily-attempts-exhausted-notice"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm font-semibold text-rose-900"
              >
                <div className="flex items-start gap-2.5">
                  <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                  <div className="space-y-0.5">
                    <p>
                      {effectiveDisabledReason ||
                        `Bạn đã dùng hết ${usedToday}/${dailyMax} lượt làm bài hôm nay.`}
                    </p>
                    <p className="text-xs font-medium text-rose-800">
                      Thời gian reset: <strong>{resetLabel}</strong> (không cộng dồn lượt chưa dùng). Bạn vẫn có thể làm các bài khác nếu còn lượt.
                    </p>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-700">
              {effectiveDisabledReason || "Hiện chưa thể bắt đầu làm bài này."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
