"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function AdminErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-700 text-xs font-bold text-white">
              FBU
            </div>
            <span className="text-base font-bold text-slate-900">
              Learn on FBU
            </span>
          </Link>
          <nav className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
            <Link href="/admin" className="rounded-lg px-2.5 py-1.5 hover:bg-slate-100">
              Bảng Admin
            </Link>
            <Link href="/admin/users" className="rounded-lg px-2.5 py-1.5 hover:bg-slate-100">
              Tài khoản
            </Link>
            <Link href="/admin/online" className="rounded-lg px-2.5 py-1.5 hover:bg-slate-100">
              Trực tuyến
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-4 py-12">
        <div className="w-full rounded-2xl border border-red-200 bg-white p-6 shadow-sm space-y-4 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            Không thể tải trang quản trị
          </h1>
          <p className="text-xs leading-relaxed text-slate-600">
            {error?.message ||
              "Kết nối máy chủ bị gián đoạn hoặc phản hồi chậm. Bạn có thể bấm thử lại hoặc chuyển sang trang quản trị khác."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Tải lại trang này</span>
            </button>
            <Link
              href="/admin"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Về Tổng quan Admin
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
