"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarClock, Loader2, PlayCircle } from "lucide-react";
import type { QuestionKind } from "@/lib/parsers/types";

export function StudentExamStartButton(props: {
  examId: string;
  hasActiveAttempt: boolean;
  canStart: boolean;
  disabledReason?: string;
  exhausted?: boolean;
  expiredByBatch?: boolean;
  dailyMaxAttempts?: number;
  attemptsUsedToday?: number;
  remainingAttemptsToday?: number;
  isPremium?: boolean;
  initialSection?: QuestionKind | null;
  initialUnit?: string | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const dailyMax = props.dailyMaxAttempts ?? (props.isPremium ? 20 : 5);
  const usedToday = props.attemptsUsedToday ?? 0;
  const remainingToday =
    props.remainingAttemptsToday ?? Math.max(0, dailyMax - usedToday);

  async function handleStart() {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/student/exams/${props.examId}/start`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể bắt đầu làm bài.");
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

      {props.canStart ? (
        <div className="space-y-2.5">
          <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-blue-200/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-700">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                remainingToday === 0
                  ? "bg-amber-100 text-amber-800"
                  : remainingToday === 1
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {props.hasActiveAttempt && remainingToday === 0
                ? `Đang làm lượt cuối hôm nay (${usedToday}/${dailyMax})`
                : `Hôm nay còn ${remainingToday}/${dailyMax} lượt làm bài`}
            </span>
            {props.isPremium && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                ★ Premium
              </span>
            )}
            <span className="text-slate-500">
              Tự reset vào 00:00 ngày mai (giờ Việt Nam), không cộng dồn
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleStart}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-blue-700 px-10 py-4 text-lg font-extrabold text-white shadow-md transition-all duration-150 hover:bg-blue-800 active:scale-[0.98] disabled:opacity-60 sm:w-auto sm:min-w-[320px]"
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
                  : "Bắt đầu làm bài ngay"}
              </span>
            </button>
            <Link
              href="/student"
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline"
            >
              ← Quay lại danh sách
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {props.exhausted && !props.expiredByBatch ? (
            <div
              data-testid="daily-attempts-exhausted-notice"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm font-semibold text-rose-900"
            >
              <div className="flex items-start gap-2.5">
                <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div>
                  <p>
                    {props.disabledReason ||
                      `Bạn đã dùng hết ${usedToday}/${dailyMax} lượt làm bài hôm nay. Hẹn bạn mai làm tiếp nhé!`}
                  </p>
                </div>
              </div>
              <Link
                href="/student"
                className="shrink-0 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100"
              >
                ← Quay lại danh sách
              </Link>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-700">
              {props.disabledReason || "Hiện chưa thể bắt đầu làm bài này."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
