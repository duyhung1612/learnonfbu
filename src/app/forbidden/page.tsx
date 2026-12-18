import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Không có quyền truy cập",
  description: "Tài khoản của bạn chưa được cấp quyền truy cập trang này.",
  canonicalPath: "/forbidden",
  noIndex: true,
});

export default async function ForbiddenPage() {
  const user = await getCurrentUser();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            Không có quyền truy cập
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Bạn không có quyền truy cập trang hoặc bài kiểm tra này, hoặc tài
            khoản của bạn chưa được gán vào lớp học tương ứng.
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {user ? (
              <Link
                href={getHomePathForRole(user.role)}
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Về trang chính của tôi
              </Link>
            ) : (
              <Link
                href="/login"
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Đăng nhập lại
              </Link>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
