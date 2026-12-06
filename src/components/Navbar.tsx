import Link from "next/link";
import { Role } from "@prisma/client";
import {
  BookOpenCheck,
  FileUp,
  History,
  KeyRound,
  LayoutDashboard,
  ScrollText,
  Users,
  GraduationCap,
  FileText,
  Layers,
} from "lucide-react";
import { LogoutButton } from "./LogoutButton";

interface NavbarUser {
  fullName: string;
  username: string;
  role: Role;
  isDefaultPassword?: boolean;
}

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Quản trị viên",
  TEACHER: "Giáo viên",
  STUDENT: "Học sinh",
};

export function Navbar({ user }: { user: NavbarUser | null }) {
  const navLinks = user
    ? user.role === "ADMIN"
      ? [
          { href: "/admin", label: "Tổng quan", icon: LayoutDashboard },
          { href: "/admin/users", label: "Tài khoản", icon: Users },
          { href: "/admin/classes", label: "Lớp học", icon: GraduationCap },
          { href: "/admin/exams", label: "Bài kiểm tra", icon: FileText },
          { href: "/admin/logs", label: "Nhật ký", icon: ScrollText },
        ]
      : user.role === "TEACHER"
      ? [
          { href: "/teacher", label: "Bảng điều khiển", icon: LayoutDashboard },
          { href: "/teacher/upload", label: "Upload đề mới", icon: FileUp },
          { href: "/teacher/exams", label: "Bài của tôi", icon: Layers },
          { href: "/teacher/students", label: "Học sinh", icon: Users },
          { href: "/guide", label: "File mẫu", icon: FileText },
        ]
      : [
          { href: "/student", label: "Bài kiểm tra", icon: BookOpenCheck },
          { href: "/student/history", label: "Lịch sử làm bài", icon: History },
        ]
    : [
        { href: "/guide", label: "Hướng dẫn file mẫu", icon: FileText },
      ];

  const homeHref = user
    ? user.role === "ADMIN"
      ? "/admin"
      : user.role === "TEACHER"
      ? "/teacher"
      : "/student"
    : "/";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href={homeHref} className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-700 font-bold text-white shadow-sm">
              FBU
            </span>
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                Learn on FBU
              </span>
              <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
                Ôn tập & Kiểm tra Tiếng Anh
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-blue-50 hover:text-blue-700"
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {user ? (
            <>
              <div className="hidden text-right sm:block">
                <div className="text-sm font-semibold text-slate-900">
                  {user.fullName}
                </div>
                <div className="text-xs text-slate-500">
                  {user.username} ·{" "}
                  <span className="font-medium text-blue-700">
                    {ROLE_LABELS[user.role]}
                  </span>
                </div>
              </div>
              <Link
                href="/account/password"
                title="Đổi mật khẩu"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <KeyRound className="h-4 w-4" />
                <span className="hidden sm:inline">Đổi mật khẩu</span>
              </Link>
              <LogoutButton />
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/register"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Đăng ký
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
              >
                Đăng nhập
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Menu di động */}
      {navLinks.length > 0 && (
        <nav className="flex gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}
