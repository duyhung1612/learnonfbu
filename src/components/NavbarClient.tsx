"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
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
  Menu,
  MessageSquare,
  RotateCcw,
  ScrollText,
  Settings,
  Sprout,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { FeedbackNavButton } from "./FeedbackModal";
import { AccountDropdownButton } from "./AccountDropdownButton";
import { ThemeModeSwitcher } from "./ColorThemeProvider";
import { clearSavedPendingOrderStorage } from "@/lib/pending-order-storage";
import { PremiumBadge } from "./PremiumBadge";

export interface NavbarUser {
  id?: string;
  fullName: string;
  username: string;
  role: Role;
  isDefaultPassword?: boolean;
  isPremium?: boolean;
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
  adminInboxCount = 0,
  teacherOrderCount = 0,
}: {
  user: NavbarUser | null;
  dueReviewCount?: number;
  adminInboxCount?: number;
  teacherOrderCount?: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const [moreOpenForPath, setMoreOpenForPath] = useState<string | null>(null);
  const [mobileOpenForPath, setMobileOpenForPath] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingNav, setPendingNav] = useState<{
    href: string;
    fromPath: string;
  } | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const moreDropdownRef = useRef<HTMLDivElement>(null);
  const navAreaRef = useRef<HTMLDivElement>(null);
  const measureRowRef = useRef<HTMLDivElement>(null);
  const moreMeasureRef = useRef<HTMLSpanElement>(null);
  const menuOpen = openForPath === pathname;
  const moreOpen = moreOpenForPath === pathname;
  const mobileMenuOpen = mobileOpenForPath === pathname;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setOpenForPath(null);
      }
      if (
        moreDropdownRef.current &&
        !moreDropdownRef.current.contains(target)
      ) {
        setMoreOpenForPath(null);
      }
      if (headerRef.current && !headerRef.current.contains(target)) {
        setMobileOpenForPath(null);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenForPath(null);
        setMoreOpenForPath(null);
        setMobileOpenForPath(null);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const navLinks = useMemo<
    Array<{
      href: string;
      label: string;
      icon: NavIconName;
      badge?: number;
    }>
  >(
    () =>
      user
        ? user.role === "ADMIN"
          ? [
              { href: "/admin", label: "Tổng quan", icon: "dashboard" },
              { href: "/admin/users", label: "Tài khoản", icon: "users" },
              { href: "/admin/classes", label: "Lớp học", icon: "classes" },
              { href: "/admin/exams", label: "Bài kiểm tra", icon: "exams" },
              {
                href: "/admin/feedback",
                label: "Góp ý & CSKH",
                icon: "feedback",
                badge: adminInboxCount > 0 ? adminInboxCount : undefined,
              },
              { href: "/admin/settings", label: "Cài đặt", icon: "settings" },
              { href: "/admin/logs", label: "Nhật ký", icon: "logs" },
            ]
          : user.role === "TEACHER"
          ? [
              { href: "/teacher", label: "Tổng quan", icon: "dashboard" },
              {
                href: "/teacher/classes",
                label: "Lớp học",
                icon: "classes",
                badge: teacherOrderCount > 0 ? teacherOrderCount : undefined,
              },
              {
                href: "/teacher/classes/summary",
                label: "Tổng hợp lớp",
                icon: "layers",
              },
              { href: "/teacher/upload", label: "Upload đề", icon: "upload" },
              { href: "/teacher/exams", label: "Bài của tôi", icon: "exams" },
              { href: "/leaderboard", label: "Phong Thần", icon: "leaderboard" },
            ]
          : [
              { href: "/student", label: "Bài kiểm tra", icon: "studentExams" },
              { href: "/student/classes", label: "Lớp", icon: "classes" },
              {
                href: "/student/review",
                label: "Ôn tập",
                icon: "review",
                badge: dueReviewCount > 0 ? dueReviewCount : undefined,
              },
              { href: "/student/progress", label: "Tiến độ", icon: "progress" },
              { href: "/media", label: "Link giải trí", icon: "media" },
              { href: "/study-method", label: "Cách học", icon: "study" },
              { href: "/leaderboard", label: "Phong Thần", icon: "leaderboard" },
            ]
        : [{ href: "/study-method", label: "Cách học tiếng Anh", icon: "study" }],
    [user, dueReviewCount, adminInboxCount, teacherOrderCount]
  );

  const activeHref = useMemo(
    () => resolveActiveNavHref(pathname, navLinks),
    [pathname, navLinks]
  );

  const recomputeVisibleCount = useCallback(() => {
    const area = navAreaRef.current;
    const row = measureRowRef.current;
    const moreEl = moreMeasureRef.current;
    if (!area || !row || !moreEl) return;

    const avail = area.clientWidth - 4;
    if (avail <= 0) return;

    const children = Array.from(row.children) as HTMLElement[];
    if (children.length === 0) return;

    const last = children[children.length - 1];
    if (last.offsetLeft + last.offsetWidth <= avail) {
      setVisibleCount((prev) =>
        prev === children.length ? prev : children.length
      );
      return;
    }

    const computedGap = parseFloat(window.getComputedStyle(row).columnGap || "");
    const gapPx = Number.isFinite(computedGap)
      ? computedGap
      : window.innerWidth >= 1536
      ? 6
      : window.innerWidth >= 1280
      ? 4
      : 2;
    const reservedForMore = (moreEl.offsetWidth || 72) + gapPx;

    let nextCount = 0;
    for (let i = 0; i < children.length; i++) {
      const itemRight = children[i].offsetLeft + children[i].offsetWidth;
      if (itemRight + reservedForMore <= avail) {
        nextCount = i + 1;
      } else {
        break;
      }
    }

    setVisibleCount((prev) => (prev === nextCount ? prev : nextCount));
  }, []);

  useLayoutEffect(() => {
    const area = navAreaRef.current;
    if (!area) return;

    let cancelled = false;
    const run = () => {
      if (!cancelled) recomputeVisibleCount();
    };

    const rafId = window.requestAnimationFrame(run);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
    observer?.observe(area);
    window.addEventListener("resize", run);
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(run);
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("resize", run);
    };
  }, [recomputeVisibleCount, navLinks, activeHref]);

  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el || typeof document === "undefined") return;

    const syncHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty("--fbu-header-h", `${h}px`);
      }
    };

    syncHeight();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(syncHeight)
        : null;
    observer?.observe(el);
    window.addEventListener("resize", syncHeight);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", syncHeight);
    };
  }, [navLinks.length]);

  const getNavItemClasses = (isActive: boolean, isPending: boolean) =>
    `inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 active:scale-[0.97] xl:px-2 xl:text-[13px] 2xl:gap-1.5 2xl:px-2.5 2xl:text-sm ${
      isActive
        ? "bg-blue-50 text-blue-700 font-semibold shadow-2xs ring-1 ring-blue-200/70"
        : isPending
        ? "bg-slate-100 text-slate-800"
        : "text-slate-600 hover:bg-blue-50/70 hover:text-blue-700"
    }`;

  const renderDesktopNavContent = (item: (typeof navLinks)[number]) => (
    <>
      {renderNavIcon(
        item.icon,
        "hidden h-3.5 w-3.5 shrink-0 xl:inline-block 2xl:h-4 2xl:w-4"
      )}
      <span>{item.label}</span>
      {item.badge !== undefined && (
        <span className="ml-1 rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
          {item.badge}
        </span>
      )}
    </>
  );

  const effectiveVisibleCount =
    visibleCount === null
      ? navLinks.length
      : Math.min(visibleCount, navLinks.length);
  const visibleNavLinks = navLinks.slice(0, effectiveVisibleCount);
  const overflowNavLinks = navLinks.slice(effectiveVisibleCount);
  const hasActiveOverflow = overflowNavLinks.some(
    (item) => item.href === activeHref
  );
  const hasOverflowBadge = overflowNavLinks.some(
    (item) => item.badge !== undefined
  );
  const hasMobileNavBadge = navLinks.some((item) => item.badge !== undefined);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      clearSavedPendingOrderStorage();
      if (typeof document !== "undefined") {
        delete document.documentElement.dataset.reduceMotion;
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-motion-change", {
            detail: { reduceMotion: false },
          })
        );
      }
      router.refresh();
      // Hard navigation xóa hoàn toàn Next.js Router Cache và đưa thẳng về trang chủ
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="mx-auto flex max-w-[1560px] items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-2.5 lg:gap-3 xl:gap-4">
        <div className="flex flex-1 items-center gap-2 lg:gap-3 xl:gap-4 min-w-0">
          <Link href="/" className="flex items-center gap-2 shrink-0 pr-1">
            <Image
              src="/images/learn-english-logo.jpg"
              alt="Logo Learn on FBU"
              width={40}
              height={40}
              priority
              className="h-8 w-8 xl:h-9 xl:w-9 rounded-full object-cover shadow-xs ring-1 ring-slate-200 shrink-0 transition-transform duration-200 hover:scale-105"
            />
            <div className="leading-tight">
              <span className="block text-[15px] font-bold tracking-tight text-slate-900 xl:text-base 2xl:text-lg whitespace-nowrap">
                Learn on FBU
              </span>
              <span className="hidden text-[11px] font-medium text-slate-500 2xl:block whitespace-nowrap">
                Ôn tập &amp; Kiểm tra Tiếng Anh
              </span>
            </div>
          </Link>

          {navLinks.length > 0 && (
            <div
              ref={navAreaRef}
              className="relative hidden min-w-0 flex-1 items-center lg:flex"
            >
              {/* Lớp đo ẩn: luôn đo toàn bộ mục để tách các mục tràn sang menu Thêm */}
              <div
                aria-hidden="true"
                className="pointer-events-none invisible absolute inset-0 overflow-hidden"
              >
                <div
                  ref={measureRowRef}
                  className="flex w-max items-center gap-0.5 xl:gap-1 2xl:gap-1.5"
                >
                  {navLinks.map((item) => {
                    const isActive = item.href === activeHref;
                    const isPending =
                      !isActive &&
                      pendingNav?.fromPath === pathname &&
                      pendingNav?.href === item.href;

                    return (
                      <span
                        key={item.href}
                        className={getNavItemClasses(isActive, isPending)}
                      >
                        {renderDesktopNavContent(item)}
                      </span>
                    );
                  })}
                </div>
                <span
                  ref={moreMeasureRef}
                  className={getNavItemClasses(true, false)}
                >
                  <span>Thêm</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                </span>
              </div>

              <nav
                aria-label="Điều hướng chính"
                className={`flex min-w-0 items-center gap-0.5 xl:gap-1 2xl:gap-1.5 ${
                  visibleCount === null ? "overflow-hidden" : "overflow-visible"
                }`}
              >
                {visibleNavLinks.map((item) => {
                  const isActive = item.href === activeHref;
                  const isPending =
                    !isActive &&
                    pendingNav?.fromPath === pathname &&
                    pendingNav?.href === item.href;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        setMoreOpenForPath(null);
                        if (pathname !== item.href) {
                          setPendingNav({ href: item.href, fromPath: pathname });
                        }
                      }}
                      className={getNavItemClasses(isActive, isPending)}
                    >
                      {renderDesktopNavContent(item)}
                    </Link>
                  );
                })}

                {overflowNavLinks.length > 0 && (
                  <div className="relative shrink-0" ref={moreDropdownRef}>
                    <button
                      type="button"
                      onClick={() =>
                        setMoreOpenForPath((prev) =>
                          prev === pathname ? null : pathname
                        )
                      }
                      aria-expanded={moreOpen}
                      aria-haspopup="menu"
                      className={getNavItemClasses(
                        hasActiveOverflow || moreOpen,
                        false
                      )}
                    >
                      <span>Thêm</span>
                      {hasOverflowBadge && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-amber-600"
                          aria-hidden="true"
                        />
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                          moreOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    <AnimatePresence>
                      {moreOpen && (
                        <motion.div
                          key="nav-overflow-menu"
                          role="menu"
                          initial={{ opacity: 0, scale: 0.94, y: -6 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.95, y: -6 }}
                          transition={{ duration: 0.16, ease: UX_SPRING }}
                          className="origin-top-right absolute right-0 mt-2 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg z-50"
                        >
                          {overflowNavLinks.map((item) => {
                            const isActive = item.href === activeHref;
                            return (
                              <Link
                                key={item.href}
                                href={item.href}
                                role="menuitem"
                                onClick={() => {
                                  setMoreOpenForPath(null);
                                  if (pathname !== item.href) {
                                    setPendingNav({
                                      href: item.href,
                                      fromPath: pathname,
                                    });
                                  }
                                }}
                                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                                  isActive
                                    ? "bg-blue-50 text-blue-700 font-semibold"
                                    : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  {renderNavIcon(
                                    item.icon,
                                    "h-4 w-4 shrink-0"
                                  )}
                                  <span className="truncate">{item.label}</span>
                                </span>
                                {item.badge !== undefined && (
                                  <span className="rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
                                    {item.badge}
                                  </span>
                                )}
                              </Link>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </nav>
            </div>
          )}
        </div>

        {/* Góc phải trên: Nút đổi màu nền 3 chế độ + Góp ý + Avatar dropdown hoặc nút Tài khoản */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pl-1 lg:border-l lg:border-slate-200 lg:pl-3">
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
                onClick={() => {
                  setMoreOpenForPath(null);
                  setMobileOpenForPath(null);
                  setOpenForPath((prev) =>
                    prev === pathname ? null : pathname
                  );
                }}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-2 xl:gap-2 xl:pl-1.5 xl:pr-2.5 2xl:gap-2.5 2xl:pr-3 shadow-xs transition-all duration-150 active:scale-[0.97] ${
                  user.isPremium
                    ? "border-amber-300 bg-gradient-to-r from-amber-50/90 to-white hover:border-amber-400"
                    : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                }`}
              >
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className={`h-8 w-8 shrink-0 rounded-full object-cover ${
                      user.isPremium
                        ? "ring-2 ring-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.38)]"
                        : "ring-1 ring-blue-200"
                    }`}
                  />
                ) : (
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                      user.isPremium
                        ? "ring-2 ring-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.38)] bg-gradient-to-br from-amber-600 to-amber-800"
                        : "bg-blue-700"
                    }`}
                  >
                    {getInitials(user.fullName)}
                  </span>
                )}
                <div className="hidden min-w-0 max-w-[116px] text-left leading-tight sm:block md:max-w-[150px] lg:max-w-[110px] xl:max-w-[150px] 2xl:max-w-[200px]">
                  <div className="flex items-center gap-1 min-w-0">
                    <span
                      className={`truncate text-xs font-semibold ${
                        user.isPremium
                          ? "fbu-premium-name font-extrabold"
                          : "text-slate-900"
                      }`}
                    >
                      {user.fullName}
                    </span>
                    {user.isPremium && <PremiumBadge size="xs" />}
                  </div>
                  <div className="hidden truncate text-[11px] text-slate-500 xl:block">
                    <span className="hidden 2xl:inline">{user.username} · </span>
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
                    initial={{ opacity: 0, scale: 0.9, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.92, y: -6 }}
                    transition={{ duration: 0.18, ease: UX_SPRING }}
                    className="origin-top-right absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg z-50"
                  >
                    <div className="border-b border-slate-100 px-3 py-2 2xl:hidden">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`truncate text-xs font-semibold ${
                            user.isPremium
                              ? "fbu-premium-name font-extrabold"
                              : "text-slate-900"
                          }`}
                        >
                          {user.fullName}
                        </span>
                        {user.isPremium && <PremiumBadge size="xs" />}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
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
                          <span>Link nhạc &amp; phim / File nghe</span>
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
                      initial={{ opacity: 0, x: -4 }}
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
                      initial={{ opacity: 0, x: -4 }}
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

          {navLinks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setOpenForPath(null);
                setMoreOpenForPath(null);
                setMobileOpenForPath((prev) =>
                  prev === pathname ? null : pathname
                );
              }}
              aria-expanded={mobileMenuOpen}
              aria-controls="fbu-mobile-nav-menu"
              aria-label={mobileMenuOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
              className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors lg:hidden ${
                mobileMenuOpen
                  ? "border-blue-300 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {mobileMenuOpen ? (
                <X className="h-4.5 w-4.5" />
              ) : (
                <Menu className="h-4.5 w-4.5" />
              )}
              {hasMobileNavBadge && !mobileMenuOpen && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-600 ring-2 ring-white"
                />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Menu di động & tablet (< 1024px) — mở gọn khi bấm nút, không ghim tốn chiều cao màn hình */}
      <AnimatePresence>
        {navLinks.length > 0 && mobileMenuOpen && (
          <motion.nav
            id="fbu-mobile-nav-menu"
            aria-label="Điều hướng di động"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: UX_SPRING }}
            className="fbu-popover absolute inset-x-0 top-full z-50 border-b border-slate-200 bg-white px-4 py-3 shadow-lg sm:px-6 lg:hidden"
          >
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {navLinks.map((item) => {
                const isActive = item.href === activeHref;
                const isPending =
                  !isActive &&
                  pendingNav?.fromPath === pathname &&
                  pendingNav?.href === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      setMobileOpenForPath(null);
                      if (pathname !== item.href) {
                        setPendingNav({ href: item.href, fromPath: pathname });
                      }
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                      isActive
                        ? "border-blue-200 bg-blue-50 text-blue-700"
                        : isPending
                        ? "border-slate-200 bg-slate-100 text-slate-800"
                        : "border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {renderNavIcon(item.icon, "h-4 w-4 shrink-0")}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span className="shrink-0 rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
