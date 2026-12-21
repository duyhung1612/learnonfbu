"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import {
  hardReloadCurrentPage,
  isChunkLoadError,
  tryAutoRecoverChunkError,
} from "@/lib/chunk-error";

export default function StudentErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunkErr = isChunkLoadError(error);

  useEffect(() => {
    tryAutoRecoverChunkError(error);
  }, [error]);

  return (
    <div className="flex-1 bg-slate-50 flex flex-col">
      <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-4 py-12">
        <div className="w-full rounded-2xl border border-red-200 bg-white p-6 shadow-sm space-y-4 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {isChunkErr ? "Trang vừa có bản cập nhật mới" : "Không thể tải trang học tập"}
          </h1>
          <p className="text-xs leading-relaxed text-slate-600">
            {isChunkErr
              ? "Trình duyệt đang giữ tệp của phiên bản cũ nên chưa mở được phần vừa bấm. Bấm Tải lại trang này để cập nhật ngay, dữ liệu học vẫn giữ nguyên."
              : error?.message ||
                "Kết nối máy chủ bị gián đoạn hoặc phản hồi chậm. Bạn có thể bấm thử lại ngay."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => (isChunkErr ? hardReloadCurrentPage() : reset())}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Tải lại trang này</span>
            </button>
            <Link
              href="/student"
              onClick={(e) => {
                if (isChunkErr) {
                  e.preventDefault();
                  window.location.assign("/student");
                }
              }}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Về Bài học của tôi
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
