"use client";

import { useEffect } from "react";
import "./globals.css";
import {
  hardReloadCurrentPage,
  isChunkLoadError,
  tryAutoRecoverChunkError,
} from "@/lib/chunk-error";

export default function GlobalError({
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
    console.error("[GlobalError]", error);
    tryAutoRecoverChunkError(error);
  }, [error]);

  return (
    <html lang="vi">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <title>Learn on FBU — Trang tạm thời gián đoạn</title>
        <main className="mx-auto flex min-h-screen w-full max-w-xl items-center justify-center px-4 py-14">
          <div className="w-full space-y-4 rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm sm:p-7">
            <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
              {isChunkErr ? "Phiên bản web vừa được cập nhật" : "Trang tạm thời gián đoạn"}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              {isChunkErr
                ? "Trình duyệt đang giữ tệp giao diện cũ. Bấm nút bên dưới để tải bản mới ngay — đăng nhập và dữ liệu vẫn được giữ nguyên."
                : "Hệ thống vừa gặp sự cố tạm thời khi hiển thị trang. Phiên đăng nhập và dữ liệu của bạn vẫn được giữ nguyên — vui lòng bấm thử lại."}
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
                className="inline-flex min-h-[40px] items-center rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 sm:text-sm"
              >
                Tải lại trang
              </button>
              <button
                type="button"
                onClick={() => window.location.assign("/")}
                className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
              >
                Về trang chủ
              </button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
