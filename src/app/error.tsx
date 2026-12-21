"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import {
  hardReloadCurrentPage,
  isChunkLoadError,
  tryAutoRecoverChunkError,
} from "@/lib/chunk-error";

export default function AppErrorBoundary({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const isChunkErr = isChunkLoadError(error);
  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;

  useEffect(() => {
    console.error("[AppErrorBoundary]", error);
    tryAutoRecoverChunkError(error);
  }, [error]);

  return (
    <div className="flex flex-1 flex-col bg-slate-50">
      <main className="mx-auto flex w-full max-w-xl flex-1 items-center justify-center px-4 py-14">
        <div className="w-full space-y-4 rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm sm:p-7">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
            {isChunkErr ? "Phiên bản web vừa được cập nhật" : "Trang tạm thời gián đoạn"}
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            {isChunkErr
              ? "Trình duyệt đang giữ tệp giao diện của bản cũ. Bấm nút bên dưới để cập nhật bản mới ngay (dữ liệu và đăng nhập vẫn giữ nguyên)."
              : "Hệ thống vừa gặp lỗi tạm thời khi tải nội dung. Phiên đăng nhập và dữ liệu của bạn vẫn được giữ nguyên — bạn hãy bấm tải lại ngay."}
          </p>
          {digest && (
            <p className="font-mono text-[11px] text-slate-500">
              Mã lỗi: {digest}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => (isChunkErr ? hardReloadCurrentPage() : retry())}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 sm:text-sm"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Tải lại trang</span>
            </button>
            <Link
              href="/"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
            >
              <Home className="h-4 w-4" />
              <span>Về trang chủ</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
