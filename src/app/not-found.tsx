import Link from "next/link";
import { BookOpen, ClipboardCheck, Home, LogIn, SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-slate-50 px-4 py-14">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
          <SearchX className="h-6 w-6" />
        </div>
        <div className="mt-3 text-xs font-bold uppercase tracking-wider text-blue-700">
          Lỗi 404 · Learn on FBU
        </div>
        <h1 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-slate-900">
          Không tìm thấy trang bạn yêu cầu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Đường dẫn có thể đã thay đổi hoặc không còn tồn tại. Bạn có thể quay về
          Trang chủ hoặc chọn nhanh một mục bên dưới để tiếp tục ôn tập.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition hover:bg-blue-800"
          >
            <Home className="h-4 w-4" />
            <span>Về Trang chủ</span>
          </Link>
          <Link
            href="/kho-de"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <BookOpen className="h-4 w-4 text-blue-700" />
            <span>Kho đề</span>
          </Link>
          <Link
            href="/thi-thu"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <span>Thi thử</span>
          </Link>
          <Link
            href="/ket-qua"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ClipboardCheck className="h-4 w-4 text-emerald-700" />
            <span>Kết quả</span>
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-blue-800 transition hover:bg-blue-100"
          >
            <LogIn className="h-4 w-4" />
            <span>Đăng nhập</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
