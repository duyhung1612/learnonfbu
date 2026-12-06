"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { Role } from "@prisma/client";
import {
  BookOpenCheck,
  ChevronDown,
  FileText,
  FileUp,
  GraduationCap,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  ScrollText,
  Users,
} from "lucide-react";

export interface NavbarUser {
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

type NavIconName =
  | "dashboard"
  | "users"
  | "classes"
  | "exams"
  | "logs"
  | "upload"
  | "layers"
  | "guide"
  | "studentExams"
  | "history";

function renderNavIcon(name: NavIconName, className: string) {
  switch (name) {
    case "dashboard":
      return <LayoutDashboard className={className} />;
    case "users":
      return <Users className={className} />;
    case "classes":
      return <GraduationCap className={className} />;
    case "exams":
      return <FileText className={className} />;
    case "logs":
      return <ScrollText className={className} />;
    case "upload":
      return <FileUp className={className} />;
    case "layers":
      return <Layers className={className} />;
    case "guide":
      return <FileText className={className} />;
    case "studentExams":
      return <BookOpenCheck className={className} />;
    case "history":
      return <History className={className} />;
  }
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function NavbarClient({ user }: { user: NavbarUser | null }) {
  const prefersReduced = useReducedMotion();
  const pathname = usePathname();
  const router = useRouter();
  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingNav, setPendingNav] = useState<{
    href: string;
    fromPath: string;
  } | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const menuOpen = openForPath === pathname;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setOpenForPath(null);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenForPath(null);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const navLinks: Array<{ href: string; label: string; icon: NavIconName }> = user
    ? user.role === "ADMIN"
      ? [
          { href: "/admin", label: "Tổng quan", icon: "dashboard" },
          { href: "/admin/users", label: "Tài khoản", icon: "users" },
          { href: "/admin/classes", label: "Lớp học", icon: "classes" },
          { href: "/admin/exams", label: "Bài kiểm tra", icon: "exams" },
          { href: "/admin/logs", label: "Nhật ký", icon: "logs" },
        ]
      : user.role === "TEACHER"
      ? [
          { href: "/teacher", label: "Bảng điều khiển", icon: "dashboard" },
          { href: "/teacher/classes", label: "Lớp học phần", icon: "classes" },
          { href: "/teacher/upload", label: "Upload đề mới", icon: "upload" },
          { href: "/teacher/exams", label: "Bài của tôi", icon: "layers" },
          { href: "/teacher/students", label: "Học sinh", icon: "users" },
        ]
      : [
          { href: "/student", label: "Bài kiểm tra", icon: "studentExams" },
          { href: "/student/history", label: "Lịch sử làm bài", icon: "history" },
        ]
    : [];

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:gap-3">
        <div className="flex items-center gap-2.5 lg:gap-4 min-w-0">
          <Link href="/" className="flex items-center gap-2 shrink-0 lg:gap-2.5">
            <Image
              src="/images/learn-english-logo.jpg"
              alt="Logo Learn on FBU"
              width={40}
              height={40}
              priority
              className="h-9 w-9 rounded-full object-cover shadow-xs ring-1 ring-slate-200 shrink-0"
            />
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-slate-900 xl:text-lg whitespace-nowrap">
                Learn on FBU
              </span>
              <span className="hidden text-[11px] font-medium text-slate-500 xl:block whitespace-nowrap">
                Ôn tập & Kiểm tra Tiếng Anh
              </span>
            </div>
          </Link>

          {navLinks.length > 0 && (
            <nav className="hidden items-center gap-0.5 xl:gap-1 md:flex">
              {navLinks.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/teacher" &&
                    item.href !== "/admin" &&
                    item.href !== "/student" &&
                    pathname.startsWith(item.href));
                const isPending =
                  pendingNav?.fromPath === pathname &&
                  pendingNav?.href === item.href;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      if (pathname !== item.href) {
                        setPendingNav({ href: item.href, fromPath: pathname });
                      }
                    }}
                    className={`relative inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors duration-150 active:scale-[0.97] lg:gap-1.5 lg:px-2.5 lg:py-2 lg:text-[13px] xl:text-sm ${
                      isActive
                        ? "text-blue-700 font-semibold"
                        : isPending
                        ? "bg-slate-100 text-blue-700"
                        : "text-slate-600 hover:bg-blue-50/70 hover:text-blue-700"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="navbar-active-pill"
                        transition={
                          prefersReduced
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 420, damping: 32 }
                        }
                        className="absolute inset-0 rounded-lg bg-blue-50 -z-10"
                      />
                    )}
                    {renderNavIcon(item.icon, "h-4 w-4")}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        {/* Góc phải trên: Avatar dropdown khi đã đăng nhập, hoặc nút Đăng ký / Đăng nhập */}
        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() =>
                  setOpenForPath((prev) => (prev === pathname ? null : pathname))
                }
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2.5 rounded-full border border-slate-200 bg-white py-1 pl-1.5 pr-3 shadow-xs transition-all duration-150 hover:border-blue-300 hover:bg-slate-50 active:scale-[0.97]"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-700 text-xs font-bold text-white">
                  {getInitials(user.fullName)}
                </span>
                <div className="hidden min-w-0 max-w-[130px] text-left leading-tight sm:block xl:max-w-[200px]">
                  <div className="truncate text-xs font-semibold text-slate-900">
                    {user.fullName}
                  </div>
                  <div className="hidden truncate text-[11px] text-slate-500 xl:block">
                    {user.username} ·{" "}
                    <span className="font-medium text-blue-700">
                      {ROLE_LABELS[user.role]}
                    </span>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-slate-500 transition-transform ${
                    menuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    key="avatar-menu"
                    role="menu"
                    initial={prefersReduced ? false : { opacity: 0, scale: 0.9, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: -6 }}
                    transition={{ duration: 0.18, ease: UX_SPRING }}
                    className="origin-top-right absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg z-50"
                  >
                    <div className="border-b border-slate-100 px-3 py-2 sm:hidden">
                      <div className="text-xs font-semibold text-slate-900">
                        {user.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {user.username} · {ROLE_LABELS[user.role]}
                      </div>
                    </div>

                    <motion.div
                      initial={prefersReduced ? false : { opacity: 0, x: -4 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.16, delay: 0.03, ease: UX_EASE }}
                    >
                      <Link
                        href="/account/password"
                        role="menuitem"
                        onClick={() => setOpenForPath(null)}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <KeyRound className="h-4 w-4" />
                        <span>Đổi mật khẩu</span>
                      </Link>
                    </motion.div>

                    <motion.div
                      initial={prefersReduced ? false : { opacity: 0, x: -4 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.16, delay: 0.06, ease: UX_EASE }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={loggingOut}
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-600 transition-colors duration-150 hover:bg-red-50 disabled:opacity-50"
                      >
                        {loggingOut ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <LogOut className="h-4 w-4" />
                        )}
                        <span>{loggingOut ? "Đang xử lý..." : "Đăng xuất"}</span>
                      </button>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/register"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
              >
                Đăng ký
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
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
            const isActive =
              pathname === item.href ||
              (item.href !== "/teacher" &&
                item.href !== "/admin" &&
                item.href !== "/student" &&
                pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  isActive
                    ? "bg-blue-50 text-blue-700 font-semibold"
                    : "bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                }`}
              >
                {renderNavIcon(item.icon, "h-3.5 w-3.5")}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}
