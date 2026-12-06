"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, PlayCircle } from "lucide-react";

export function StudentExamStartButton(props: {
  examId: string;
  hasActiveAttempt: boolean;
  canStart: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleStart() {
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
      router.push(`/student/attempts/${data.attemptId}`);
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
        <button
          type="button"
          onClick={handleStart}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 disabled:opacity-60"
        >
          <PlayCircle className="h-5 w-5" />
          <span>
            {loading
              ? "Đang chuẩn bị đề..."
              : props.hasActiveAttempt
              ? "Tiếp tục làm bài đang dở"
              : "Bắt đầu làm bài ngay"}
          </span>
        </button>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-600">
          {props.disabledReason || "Hiện chưa thể bắt đầu làm bài này."}
        </div>
      )}
    </div>
  );
}
