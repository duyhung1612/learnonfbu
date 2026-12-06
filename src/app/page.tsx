import Link from "next/link";
import {
  BookOpenCheck,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  UploadCloud,
} from "lucide-react";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="flex-1 flex flex-col justify-between">
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                <Lock className="h-3.5 w-3.5" />
                <span>Hệ thống nội bộ FBU · Tài khoản theo mã sinh viên</span>
              </div>

              <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                Learn on FBU
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
                Website ôn tập và kiểm tra tiếng Anh dành riêng cho giảng viên và
                sinh viên FBU. Giảng viên chỉ cần tải lên file đề có sẵn (Word,
                PDF, PowerPoint hoặc Excel) — hệ thống tự động tạo bài kiểm tra,
                chấm điểm và hiển thị giải thích chi tiết cho từng câu.
              </p>

              <div className="mt-5 flex flex-wrap gap-3">
                {user ? (
                  <Link
                    href={getHomePathForRole(user.role)}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
                  >
                    <BookOpenCheck className="h-4 w-4" />
                    <span>Vào khu vực làm việc của tôi</span>
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
                    >
                      <span>Đăng nhập</span>
                    </Link>
                    <Link
                      href="/register"
                      className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-5 py-2.5 text-sm font-semibold text-blue-800 hover:bg-blue-100"
                    >
                      <span>Đăng ký tài khoản</span>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-7">
          <h2 className="text-lg font-bold text-slate-900">
            Quy trình hoạt động chính
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <UploadCloud className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 sm:text-base">
                1. Giáo viên upload tài liệu
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                Tải file Word (.docx), PDF (.pdf), PowerPoint (.pptx) hoặc Excel
                (.xlsx/.csv) — hệ thống tự tách câu hỏi, đáp án và giải thích mà
                không cần gõ lại từng câu.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 sm:text-base">
                2. Học sinh làm bài tập trung
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                Đăng nhập bằng mã sinh viên, làm bài theo chế độ Ôn tập (xem
                giải thích ngay) hoặc Kiểm tra (có đồng hồ đếm ngược, tự lưu đáp
                án và tự nộp khi hết giờ).
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 sm:text-base">
                3. Thống kê điểm & thời gian
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                Chấm điểm tự động ngay khi nộp. Giáo viên và Quản trị viên xem
                chi tiết điểm, thời gian làm bài, tỉ lệ đúng sai từng câu của
                từng sinh viên.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-3 text-center text-xs text-slate-500">
        Learn on FBU · Nền tảng ôn tập và kiểm tra tiếng Anh nội bộ
      </footer>
    </div>
  );
}
