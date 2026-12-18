import Link from "next/link";

const NAV_ITEMS_BY_MODE: Record<
  "public" | "admin" | "teacher" | "student",
  Array<{ href: string; label: string }>
> = {
  public: [
    { href: "/", label: "Trang chủ" },
    { href: "/leaderboard", label: "Bảng Phong Thần" },
    { href: "/study-method", label: "Cách học tiếng Anh" },
  ],
  admin: [
    { href: "/", label: "Trang chủ" },
    { href: "/admin", label: "Quản trị" },
    { href: "/admin/users", label: "Tài khoản" },
    { href: "/admin/classes", label: "Lớp học" },
    { href: "/admin/exams", label: "Bài thi" },
    { href: "/admin/online", label: "Trực tuyến" },
  ],
  teacher: [
    { href: "/", label: "Trang chủ" },
    { href: "/teacher", label: "Giảng viên" },
    { href: "/teacher/classes", label: "Lớp học" },
    { href: "/teacher/exams", label: "Bài thi" },
  ],
  student: [
    { href: "/", label: "Trang chủ" },
    { href: "/student", label: "Học tập" },
    { href: "/student/classes", label: "Lớp học" },
    { href: "/student/history", label: "Lịch sử" },
  ],
};

export function PageLoadingSkeleton({
  mode = "public",
}: {
  mode?: "public" | "admin" | "teacher" | "student";
}) {
  const navItems = NAV_ITEMS_BY_MODE[mode];
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="h-1 w-full bg-blue-100 overflow-hidden">
        <div className="h-full w-1/2 fbu-shimmer bg-blue-700 rounded-r" />
      </div>
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-blue-700 flex items-center justify-center text-white font-bold text-xs">
                FBU
              </div>
              <span className="text-base font-bold text-slate-900">
                Learn on FBU
              </span>
            </Link>
            <nav
              aria-label="Điều hướng nhanh khi đang tải"
              className="hidden sm:flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-600"
            >
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg px-2.5 py-1.5 hover:bg-slate-100"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="h-8 w-28 fbu-shimmer rounded-xl" />
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
        <div className="space-y-2">
          <div className="h-7 w-64 fbu-shimmer rounded-lg" />
          <div className="h-4 w-80 fbu-shimmer rounded-lg" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 fbu-shimmer rounded-2xl border border-slate-200 p-5"
            />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-72 fbu-shimmer rounded-2xl border border-slate-200" />
          <div className="h-72 fbu-shimmer rounded-2xl border border-slate-200" />
        </div>
      </main>
    </div>
  );
}
