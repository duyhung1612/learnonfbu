"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { Role } from "@prisma/client";
import { getInitials } from "@/lib/auth/password";
import {
  BookOpen,
  BookOpenCheck,
  ChevronDown,
  Crown,
  FileText,
  FileUp,
  Film,
  Flame,
  GraduationCap,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageSquare,
  RotateCcw,
  ScrollText,
  Settings,
  Sprout,
  UserCircle2,
  Users,
} from "lucide-react";
import { FeedbackNavButton } from "./FeedbackModal";
import { AccountDropdownButton } from "./AccountDropdownButton";
import { ThemeModeSwitcher } from "./ColorThemeProvider";

export interface NavbarUser {
  id?: string;
  fullName: string;
  username: string;
  role: Role;
  isDefaultPassword?: boolean;
  avatarUrl?: string | null;
  currentStreak?: number;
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
  | "history"
  | "progress"
  | "review"
  | "media"
  | "study"
  | "leaderboard"
  | "feedback"
  | "settings";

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
    case "progress":
      return <Sprout className={className} />;
    case "review":
      return <RotateCcw className={className} />;
    case "media":
      return <Film className={className} />;
    case "study":
      return <BookOpen className={className} />;
    case "leaderboard":
      return <Crown className={className} />;
    case "feedback":
      return <MessageSquare className={className} />;
    case "settings":
      return <Settings className={className} />;
  }
}

function resolveActiveNavHref(
  pathname: string,
  links: Array<{ href: string }>
): string | null {
  let bestHref: string | null = null;
  let bestLen = -1;
  for (const item of links) {
    const isRoleRoot =
      item.href === "/teacher" ||
      item.href === "/admin" ||
      item.href === "/student";
    const matched =
      pathname === item.href ||
      (!isRoleRoot && pathname.startsWith(`${item.href}/`));
    if (matched && item.href.length > bestLen) {
      bestLen = item.href.length;
      bestHref = item.href;
    }
  }
  return bestHref;
}

export function NavbarClient({
  user,
  dueReviewCount = 0,
}: {
  user: NavbarUser | null;
  dueReviewCount?: number;
}) {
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

  const navLinks: Array<{
    href: string;
    label: string;
    icon: NavIconName;
    badge?: number;
  }> = user
    ? user.role === "ADMIN"
      ? [
          { href: "/admin", label: "Tổng quan", icon: "dashboard" },
          { href: "/admin/users", label: "Tài khoản", icon: "users" },
          { href: "/admin/classes", label: "Lớp học", icon: "classes" },
          { href: "/admin/exams", label: "Bài kiểm tra", icon: "exams" },
          { href: "/admin/feedback", label: "Góp ý", icon: "feedback" },
          { href: "/admin/settings", label: "Cài đặt", icon: "settings" },
          { href: "/admin/logs", label: "Nhật ký", icon: "logs" },
        ]
      : user.role === "TEACHER"
      ? [
          { href: "/teacher", label: "Tổng quan", icon: "dashboard" },
          { href: "/teacher/classes", label: "Lớp học", icon: "classes" },
          { href: "/teacher/classes/summary", label: "Tổng hợp lớp", icon: "layers" },
          { href: "/teacher/upload", label: "Upload đề", icon: "upload" },
          { href: "/teacher/exams", label: "Bài của tôi", icon: "exams" },
          { href: "/leaderboard", label: "Phong Thần", icon: "leaderboard" },
        ]
      : [
          { href: "/student", label: "Bài kiểm tra", icon: "studentExams" },
          {
            href: "/student/review",
            label: "Ôn tập",
            icon: "review",
            badge: dueReviewCount > 0 ? dueReviewCount : undefined,
          },
          { href: "/student/progress", label: "Tiến độ", icon: "progress" },
          { href: "/media", label: "Nhạc & Phim", icon: "media" },
          { href: "/study-method", label: "Cách học", icon: "study" },
          { href: "/leaderboard", label: "Phong Thần", icon: "leaderboard" },
        ]
    : [{ href: "/study-method", label: "Cách học tiếng Anh", icon: "study" }];

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      router.refresh();
      // Hard navigation xóa hoàn toàn Next.js Router Cache và đưa thẳng về trang chủ
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:gap-3">
        <div className="flex flex-1 items-center gap-2 lg:gap-3 min-w-0">
          <Link href="/" className="flex items-center gap-2 shrink-0">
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

          {navLinks.length > 0 && (() => {
            const activeHref = resolveActiveNavHref(pathname, navLinks);
            return (
            <nav className="hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-auto overflow-y-hidden pr-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex">
              {navLinks.map((item) => {
                const isActive = item.href === activeHref;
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
                    className={`relative isolate inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors duration-150 active:scale-[0.97] xl:gap-1.5 xl:px-2.5 xl:text-[13px] 2xl:px-3 2xl:text-sm ${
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
                    {item.badge !== undefined && (
                      <span className="ml-0.5 rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
            );
          })()}
        </div>

        {/* Góc phải trên: Nút đổi màu nền 3 chế độ + Góp ý + Avatar dropdown hoặc nút Tài khoản */}
        <div className="flex items-center gap-2 shrink-0 pl-1">
          <ThemeModeSwitcher compact />
          {user && <FeedbackNavButton />}
          {user && user.role === "STUDENT" && (user.currentStreak ?? 0) > 0 && (
            <Link
              href="/student/progress"
              title="Chuỗi ngày học liên tiếp"
              className="hidden sm:inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700 ring-1 ring-orange-200 hover:bg-orange-100"
            >
              <Flame className="h-3.5 w-3.5 text-orange-600" />
              <span>{user.currentStreak}</span>
            </Link>
          )}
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
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-blue-200"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-700 text-xs font-bold text-white">
                    {getInitials(user.fullName)}
                  </span>
                )}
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
                  className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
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

                    {user.role === "STUDENT" && (
                      <>
                        <Link
                          href="/student/profile"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <UserCircle2 className="h-4 w-4" />
                          <span>Trang cá nhân</span>
                        </Link>
                        <Link
                          href="/student/history"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <History className="h-4 w-4" />
                          <span>Lịch sử làm bài</span>
                        </Link>
                      </>
                    )}

                    {user.role !== "STUDENT" && (
                      <Link
                        href="/profile"
                        role="menuitem"
                        onClick={() => setOpenForPath(null)}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        <UserCircle2 className="h-4 w-4" />
                        <span>Trang cá nhân &amp; Nhân vật</span>
                      </Link>
                    )}

                    {user.role === "TEACHER" && (
                      <>
                        <Link
                          href="/teacher/students"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Users className="h-4 w-4" />
                          <span>Học sinh</span>
                        </Link>
                        <Link
                          href="/teacher/feedback"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <MessageSquare className="h-4 w-4" />
                          <span>Duyệt góp ý &amp; báo lỗi</span>
                        </Link>
                        <Link
                          href="/media"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Film className="h-4 w-4" />
                          <span>Kho nhạc &amp; phim</span>
                        </Link>
                        <Link
                          href="/study-method"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <BookOpen className="h-4 w-4" />
                          <span>Cách học &amp; Lời cô</span>
                        </Link>
                        <Link
                          href="/teacher/settings"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Settings className="h-4 w-4" />
                          <span>Cài đặt &amp; Premium</span>
                        </Link>
                      </>
                    )}

                    <Link
                      href="/feedback"
                      role="menuitem"
                      onClick={() => setOpenForPath(null)}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>Góp ý của tôi</span>
                    </Link>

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
            <AccountDropdownButton variant="navbar" />
          )}
        </div>
      </div>

      {/* Menu di động */}
      {navLinks.length > 0 && (() => {
        const mobileActiveHref = resolveActiveNavHref(pathname, navLinks);
        return (
        <nav className="flex gap-1 overflow-x-auto overflow-y-hidden border-t border-slate-100 px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:hidden">
          {navLinks.map((item) => {
            const isActive = item.href === mobileActiveHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative isolate inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  isActive
                    ? "text-blue-700 font-semibold"
                    : "bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="navbar-mobile-active-pill"
                    transition={
                      prefersReduced
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 420, damping: 32 }
                    }
                    className="absolute inset-0 rounded-lg bg-blue-50 -z-10"
                  />
                )}
                {renderNavIcon(item.icon, "h-3.5 w-3.5")}
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        );
      })()}
    </header>
  );
}
