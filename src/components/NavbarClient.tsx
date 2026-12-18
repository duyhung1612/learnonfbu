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
  Eye,
  FileText,
  FileUp,
  Film,
  Flame,
  GraduationCap,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  RotateCcw,
  ScrollText,
  Settings,
  Sprout,
  Sun,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { FeedbackComposerModal } from "./FeedbackModal";
import { AccountDropdownButton } from "./AccountDropdownButton";
import { useColorTheme } from "./ColorThemeProvider";
import { clearSavedPendingOrderStorage } from "@/lib/pending-order-storage";
import { PremiumBadge } from "./PremiumBadge";
import { COLOR_THEME_META, type ColorThemeMode } from "@/lib/color-theme";

export interface NavbarUser {
  id?: string;
  fullName: string;
  username: string;
  role: Role;
  isDefaultPassword?: boolean;
  isPremium?: boolean;
  avatarUrl?: string | null;
  currentStreak?: number;
  lastStudyDate?: string | null;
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

function formatCornerBadgeCount(count?: number): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) {
    return null;
  }
  const safe = Math.floor(count);
  return safe > 99 ? "99+" : String(safe);
}

export function NavbarClient({
  user,
  dueReviewCount = 0,
  adminInboxCount = 0,
  teacherOrderCount = 0,
  unreadFeedbackReplyCount = 0,
}: {
  user: NavbarUser | null;
  dueReviewCount?: number;
  adminInboxCount?: number;
  teacherOrderCount?: number;
  unreadFeedbackReplyCount?: number;
}) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const hideNavbar =
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    /^\/student\/attempts\/[^/]+$/.test(pathname);
  const { theme, colorThemeEnabled, setTheme } = useColorTheme();
  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const [toolsOpenForPath, setToolsOpenForPath] = useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [liveUnreadFeedbackCount, setLiveUnreadFeedbackCount] = useState<number>(
    unreadFeedbackReplyCount
  );
  const [liveAdminInboxCount, setLiveAdminInboxCount] = useState<number>(
    adminInboxCount
  );
  const [inboxBounceSeq, setInboxBounceSeq] = useState<number>(() =>
    adminInboxCount > 0 ? 1 : 0
  );
  const prevAdminInboxRef = useRef<number>(adminInboxCount);
  const [visibleCount, setVisibleCount] = useState<number | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingNav, setPendingNav] = useState<{
    href: string;
    fromPath: string;
  } | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const toolsDropdownRef = useRef<HTMLDivElement>(null);
  const navAreaRef = useRef<HTMLDivElement>(null);
  const measureRowRef = useRef<HTMLDivElement>(null);
  const menuOpen = openForPath === pathname;
  const toolsOpen = toolsOpenForPath === pathname;

  const [syncedCounts, setSyncedCounts] = useState({
    unread: unreadFeedbackReplyCount,
    inbox: adminInboxCount,
  });

  if (
    syncedCounts.unread !== unreadFeedbackReplyCount ||
    syncedCounts.inbox !== adminInboxCount
  ) {
    setSyncedCounts({
      unread: unreadFeedbackReplyCount,
      inbox: adminInboxCount,
    });
    setLiveUnreadFeedbackCount(unreadFeedbackReplyCount);
    setLiveAdminInboxCount(adminInboxCount);
  }

  useEffect(() => {
    const prev = prevAdminInboxRef.current;
    if (liveAdminInboxCount > prev && liveAdminInboxCount > 0) {
      setInboxBounceSeq((seq) => seq + 1);
    }
    prevAdminInboxRef.current = liveAdminInboxCount;
  }, [liveAdminInboxCount]);

  useEffect(() => {
    const handleNotifUpdate = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          unreadFeedbackReplyCount?: number;
          adminInboxCount?: number;
        }>
      )?.detail;
      if (typeof detail?.unreadFeedbackReplyCount === "number") {
        setLiveUnreadFeedbackCount(detail.unreadFeedbackReplyCount);
      }
      if (typeof detail?.adminInboxCount === "number") {
        setLiveAdminInboxCount(detail.adminInboxCount);
      }
    };
    window.addEventListener("fbu-notifications-updated", handleNotifUpdate);
    return () => {
      window.removeEventListener("fbu-notifications-updated", handleNotifUpdate);
    };
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setOpenForPath(null);
      }
      if (
        toolsDropdownRef.current &&
        !toolsDropdownRef.current.contains(target)
      ) {
        setToolsOpenForPath(null);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenForPath(null);
        setToolsOpenForPath(null);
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
      cornerBadge?: boolean;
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
                badge: liveAdminInboxCount > 0 ? liveAdminInboxCount : undefined,
                cornerBadge: true,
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
        : [
            { href: "/study-method", label: "Cách học tiếng Anh", icon: "study" },
          ],
    [user, dueReviewCount, liveAdminInboxCount, teacherOrderCount]
  );

  const activeHref = useMemo(
    () => resolveActiveNavHref(pathname, navLinks),
    [pathname, navLinks]
  );

  const recomputeVisibleCount = useCallback(() => {
    const area = navAreaRef.current;
    const row = measureRowRef.current;
    if (!area || !row) return;

    const avail = Math.floor(area.getBoundingClientRect().width) - 4;
    if (avail <= 0) return;

    const areaLeft = area.getBoundingClientRect().left;
    const children = Array.from(row.children) as HTMLElement[];
    if (children.length === 0) return;

    const lastRect = children[children.length - 1].getBoundingClientRect();
    const rowLeft = row.getBoundingClientRect().left;
    if (Math.ceil(lastRect.right - rowLeft) <= avail) {
      setVisibleCount((prev) =>
        prev === children.length ? prev : children.length
      );
      return;
    }

    let nextCount = 0;
    for (let i = 0; i < children.length; i++) {
      const itemRight = Math.ceil(children[i].getBoundingClientRect().right - rowLeft);
      if (itemRight <= avail && areaLeft >= 0) {
        nextCount = i + 1;
      } else {
        break;
      }
    }

    setVisibleCount((prev) => (prev === nextCount ? prev : nextCount));
  }, []);

  useLayoutEffect(() => {
    if (hideNavbar) return;
    const area = navAreaRef.current;
    if (!area) return;

    let cancelled = false;
    const run = () => {
      if (!cancelled) recomputeVisibleCount();
    };

    run();
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
    observer?.observe(area);
    window.addEventListener("resize", run);
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(run);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener("resize", run);
    };
  }, [hideNavbar, recomputeVisibleCount, navLinks, activeHref]);

  const isDenseAdminNav = navLinks.length >= 8;
  const getCornerClearanceClasses = (
    item?: (typeof navLinks)[number],
    variant: "desktop" | "mobile" | "overflow" = "desktop"
  ) => {
    const text = item?.cornerBadge ? formatCornerBadgeCount(item.badge) : null;
    if (!text) {
      return variant === "mobile"
        ? "px-2.5"
        : variant === "overflow"
        ? "px-3"
        : isDenseAdminNav
        ? "px-2 xl:px-2 2xl:px-2"
        : "px-2 xl:px-2 2xl:px-2.5";
    }
    if (variant === "mobile") {
      return text.length >= 3
        ? "pl-2.5 pr-6"
        : text.length === 2
        ? "pl-2.5 pr-[18px]"
        : "pl-2.5 pr-3.5";
    }
    if (variant === "overflow") {
      return text.length >= 3
        ? "pl-3 pr-6"
        : text.length === 2
        ? "pl-3 pr-[18px]"
        : "pl-3 pr-3.5";
    }
    return text.length >= 3
      ? "pl-2 xl:pl-2 pr-7 mr-3"
      : text.length === 2
      ? "pl-2 xl:pl-2 pr-5 mr-2.5"
      : "pl-2 xl:pl-2 pr-3.5 mr-2";
  };

  const getNavItemClasses = (
    isActive: boolean,
    isPending: boolean,
    item?: (typeof navLinks)[number]
  ) =>
    `relative inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 active:scale-[0.97] xl:text-[13px] ${
      isDenseAdminNav
        ? "2xl:gap-1 2xl:text-[13.5px]"
        : "2xl:gap-1.5 2xl:text-sm"
    } ${getCornerClearanceClasses(item, "desktop")} ${
      isActive
        ? "bg-blue-50 text-blue-700 font-semibold shadow-2xs ring-1 ring-blue-200/70"
        : isPending
        ? "bg-slate-100 text-slate-800"
        : "text-slate-600 hover:bg-blue-50/70 hover:text-blue-700"
    }`;

  const renderCornerCountBadge = (
    item: (typeof navLinks)[number],
    scope: "desktop" | "mobile" | "overflow"
  ) => {
    if (!item.cornerBadge) return null;
    const badgeText = formatCornerBadgeCount(item.badge);
    if (!badgeText) return null;
    const isMultiChar = badgeText.length >= 2;
    return (
      <span
        key={`${scope}-inbox-${inboxBounceSeq}`}
        data-testid={
          scope === "mobile"
            ? "admin-inbox-badge-mobile"
            : scope === "overflow"
            ? "admin-inbox-badge-overflow"
            : "admin-inbox-badge"
        }
        aria-label={`${item.badge} mục Góp ý & CSKH chưa xử lý`}
        className={`fbu-inbox-badge-pop pointer-events-none select-none absolute z-20 inline-flex h-5 min-h-[20px] min-w-[20px] items-center justify-center rounded-full bg-red-600 text-[11px] font-bold leading-none text-white tabular-nums ring-2 ring-[var(--fbu-card-bg,#ffffff)] shadow-sm ${
          scope === "mobile" ? "-top-2 -right-2" : "-top-2 -right-2.5"
        } ${isMultiChar ? "px-1.5" : "w-5 px-1"}`}
      >
        {badgeText}
      </span>
    );
  };

  const renderDesktopNavContent = (
    item: (typeof navLinks)[number],
    isMeasure = false
  ) => (
    <>
      {renderNavIcon(
        item.icon,
        "hidden h-3.5 w-3.5 shrink-0 xl:inline-block 2xl:h-4 2xl:w-4"
      )}
      <span data-nav-label={isMeasure ? undefined : "true"}>{item.label}</span>
      {item.cornerBadge
        ? !isMeasure
          ? renderCornerCountBadge(item, "desktop")
          : null
        : item.badge !== undefined && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white shadow-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
              <span>{item.badge}</span>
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
  const hasMobileInboxDot =
    user?.role === "ADMIN" && liveAdminInboxCount > 0;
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

  if (hideNavbar) {
    return null;
  }

  return (
    <>
    <header
      ref={headerRef}
      className="sticky top-0 z-40 min-h-[56px] sm:min-h-[62px] border-b border-slate-200/90 bg-white/95 backdrop-blur-md shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 py-2 sm:px-5 sm:py-2.5 lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-3 xl:gap-4 xl:px-6">
        {/* Trái: Logo Learn on FBU */}
        <div className="flex shrink-0 items-center justify-start lg:min-w-[180px] xl:min-w-[220px]">
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Image
              src="/images/learn-english-logo.jpg"
              alt="Logo Learn on FBU"
              width={44}
              height={44}
              priority
              className="fbu-brand-logo-ring h-9 w-9 sm:h-10 sm:w-10 rounded-full object-cover shrink-0 transition-transform duration-200 hover:scale-105"
            />
            <span className="fbu-brand-title font-display block text-base sm:text-lg lg:text-[19px] font-extrabold tracking-tight whitespace-nowrap">
              Learn on FBU
            </span>
          </Link>
        </div>

        {/* Giữa: Menu điều hướng căn giữa cân đối trên desktop */}
        {navLinks.length > 0 ? (
          <div
            ref={navAreaRef}
            className="relative hidden min-w-0 w-full items-center justify-center lg:flex"
          >
            {/* Lớp đo ẩn: luôn đo toàn bộ mục để đẩy mục tràn vào nút mở rộng bên phải */}
            <div
              aria-hidden="true"
              className="pointer-events-none invisible absolute left-0 top-0 -z-10 h-0 overflow-hidden opacity-0 select-none"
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
                      className={getNavItemClasses(isActive, isPending, item)}
                    >
                      {renderDesktopNavContent(item, true)}
                    </span>
                  );
                })}
              </div>
            </div>

            <nav
              aria-label="Điều hướng chính"
              className="flex min-w-0 max-w-full items-center justify-center gap-0.5 overflow-x-clip overflow-y-visible py-2.5 -my-2.5 px-3 -mx-3 xl:gap-1 2xl:gap-1.5"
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
                      setToolsOpenForPath(null);
                      if (pathname !== item.href) {
                        setPendingNav({ href: item.href, fromPath: pathname });
                      }
                    }}
                    className={getNavItemClasses(isActive, isPending, item)}
                  >
                    {renderDesktopNavContent(item)}
                  </Link>
                );
              })}
            </nav>
          </div>
        ) : (
          <div className="hidden lg:block" aria-hidden="true" />
        )}

        {/* Phải: Nút tiện ích & thẻ Tài khoản căn sát phải, cân bằng chiều rộng với logo */}
        <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2 lg:min-w-[180px] xl:min-w-[220px]">
          {/* Nút mở rộng gọn (Chế độ sáng/tối/bảo vệ mắt, Góp ý, Chuỗi ngày & Menu phụ) */}
          <div className="relative shrink-0" ref={toolsDropdownRef}>
            <button
              type="button"
              onClick={() => {
                setOpenForPath(null);
                setToolsOpenForPath((prev) =>
                  prev === pathname ? null : pathname
                );
              }}
              aria-expanded={toolsOpen}
              aria-haspopup="menu"
              aria-controls="fbu-header-expand-menu"
              aria-label={
                toolsOpen ? "Đóng tiện ích & menu phụ" : "Mở tiện ích & menu phụ"
              }
              title="Tiện ích, giao diện & menu"
              className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all duration-150 active:scale-[0.95] ${
                toolsOpen || hasActiveOverflow
                  ? "border-blue-300 bg-blue-50 text-blue-700 shadow-2xs"
                  : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50"
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={toolsOpen ? "close" : "open"}
                  initial={{ rotate: toolsOpen ? -45 : 45, scale: 0.72, opacity: 0 }}
                  animate={{ rotate: 0, scale: 1, opacity: 1 }}
                  exit={{ rotate: toolsOpen ? 45 : -45, scale: 0.72, opacity: 0 }}
                  transition={{ duration: 0.16, ease: UX_SPRING }}
                  className="flex items-center justify-center"
                >
                  {toolsOpen ? (
                    <X className="h-4.5 w-4.5" />
                  ) : (
                    <LayoutGrid className="h-4.5 w-4.5" />
                  )}
                </motion.span>
              </AnimatePresence>
              {(user && liveUnreadFeedbackCount > 0 && !toolsOpen) ||
              (hasMobileInboxDot && !toolsOpen) ? (
                <span
                  data-testid={
                    liveUnreadFeedbackCount > 0
                      ? "unread-feedback-badge"
                      : "admin-mobile-inbox-dot"
                  }
                  aria-label={
                    liveUnreadFeedbackCount > 0
                      ? `${liveUnreadFeedbackCount} phản hồi góp ý chưa đọc`
                      : "Có mục Góp ý & CSKH chưa xử lý"
                  }
                  className={`absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-[var(--fbu-card-bg,#ffffff)] shadow-xs ${
                    liveUnreadFeedbackCount > 0 ? "" : "lg:hidden"
                  }`}
                />
              ) : (
                !toolsOpen &&
                (hasOverflowBadge ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-600 ring-2 ring-white"
                  />
                ) : hasMobileNavBadge ? (
                  <span
                    aria-hidden="true"
                    className="lg:hidden absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-600 ring-2 ring-white"
                  />
                ) : null)
              )}
            </button>

            <AnimatePresence>
              {toolsOpen && (
                <motion.div
                  id="fbu-header-expand-menu"
                  key="header-expand-popover"
                  role="menu"
                  initial={{ opacity: 0, scale: 0.94, y: -8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -6 }}
                  transition={{ duration: 0.18, ease: UX_SPRING }}
                  className="fbu-popover origin-top-right absolute right-[-3.25rem] sm:right-0 top-full mt-2 z-[70] w-[min(21.5rem,calc(100vw-1.25rem))] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl space-y-3"
                >
                  {colorThemeEnabled && (
                    <div>
                      <div className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Giao diện hiển thị
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { mode: "LIGHT" as ColorThemeMode, label: "Sáng", Icon: Sun },
                            { mode: "DARK" as ColorThemeMode, label: "Tối", Icon: Moon },
                            { mode: "EYE_CARE" as ColorThemeMode, label: "Bảo vệ mắt", Icon: Eye },
                          ] as const
                        ).map(({ mode, label, Icon }) => {
                          const active = theme === mode;
                          const meta = COLOR_THEME_META[mode];
                          return (
                            <button
                              key={mode}
                              type="button"
                              role="menuitem"
                              title={meta.label}
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setTheme(mode, {
                                  x: e.clientX > 0 ? e.clientX : rect.left + rect.width / 2,
                                  y: e.clientY > 0 ? e.clientY : rect.top + rect.height / 2,
                                });
                                setToolsOpenForPath(null);
                              }}
                              className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition-colors ${
                                active
                                  ? "border-blue-300 bg-blue-50 text-blue-700"
                                  : "border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-blue-50/70 hover:text-blue-700"
                              }`}
                            >
                              <Icon className="h-4 w-4 shrink-0" />
                              <span className="truncate">{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {user && (
                    <div>
                      <div className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Tiện ích nhanh
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="nav-quick-feedback-btn"
                          onClick={() => {
                            setToolsOpenForPath(null);
                            setFeedbackOpen(true);
                          }}
                          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-2.5 py-2 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100"
                        >
                          <MessageSquarePlus className="h-4 w-4 shrink-0" />
                          <span className="truncate">Góp ý</span>
                        </button>

                        <Link
                          href="/feedback"
                          role="menuitem"
                          data-testid="nav-my-feedback-tools-link"
                          onClick={() => {
                            setToolsOpenForPath(null);
                            if (pathname !== "/feedback") {
                              setPendingNav({
                                href: "/feedback",
                                fromPath: pathname,
                              });
                            }
                            if (liveUnreadFeedbackCount > 0) {
                              router.refresh();
                            }
                          }}
                          className={`relative flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition-colors ${
                            liveUnreadFeedbackCount > 0
                              ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <MessageSquare className="h-4 w-4 shrink-0" />
                          <span className="truncate">Góp ý của bạn</span>
                          {liveUnreadFeedbackCount > 0 && (
                            <span
                              data-testid="unread-feedback-menu-dot"
                              aria-label={`${liveUnreadFeedbackCount} phản hồi chưa đọc`}
                              className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-600"
                            />
                          )}
                        </Link>
                      </div>

                      {user.role === "STUDENT" && (
                        <Link
                          href="/student/progress"
                          role="menuitem"
                          onClick={() => {
                            setToolsOpenForPath(null);
                            if (pathname !== "/student/progress") {
                              setPendingNav({
                                href: "/student/progress",
                                fromPath: pathname,
                              });
                            }
                          }}
                          className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-800 transition-colors hover:bg-orange-100"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <Flame className="h-4 w-4 shrink-0 text-orange-600" />
                            <span className="truncate">
                              Chuỗi học hiện tại: {user.currentStreak ?? 0} ngày
                            </span>
                          </span>
                          <span className="shrink-0 text-[11px] font-semibold text-orange-700">
                            Xem →
                          </span>
                        </Link>
                      )}
                    </div>
                  )}

                  {navLinks.length > 0 && (
                    <div className="lg:hidden">
                      <div className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Điều hướng
                      </div>
                      <nav
                        aria-label="Điều hướng di động"
                        className="grid grid-cols-2 gap-x-2.5 gap-y-3 pt-1"
                      >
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
                              role="menuitem"
                              onClick={() => {
                                setToolsOpenForPath(null);
                                if (pathname !== item.href) {
                                  setPendingNav({
                                    href: item.href,
                                    fromPath: pathname,
                                  });
                                }
                              }}
                              className={`relative flex min-h-[38px] items-center justify-between gap-2 rounded-xl border py-2 text-xs font-semibold transition-colors ${getCornerClearanceClasses(
                                item,
                                "mobile"
                              )} ${
                                isActive
                                  ? "border-blue-200 bg-blue-50 text-blue-700"
                                  : isPending
                                  ? "border-slate-200 bg-slate-100 text-slate-800"
                                  : "border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                {renderNavIcon(item.icon, "h-3.5 w-3.5 shrink-0")}
                                <span data-nav-label="true" className="min-w-0 truncate">
                                  {item.label}
                                </span>
                              </span>
                              {item.cornerBadge
                                ? renderCornerCountBadge(item, "mobile")
                                : item.badge !== undefined && (
                                    <span className="shrink-0 rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                                      {item.badge}
                                    </span>
                                  )}
                            </Link>
                          );
                        })}
                      </nav>
                    </div>
                  )}

                  {overflowNavLinks.length > 0 && (
                    <div className="hidden lg:block">
                      <div className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Menu phụ
                      </div>
                      <div className="space-y-2 pt-1">
                        {overflowNavLinks.map((item) => {
                          const isActive = item.href === activeHref;
                          return (
                            <Link
                              key={item.href}
                              href={item.href}
                              role="menuitem"
                              onClick={() => {
                                setToolsOpenForPath(null);
                                if (pathname !== item.href) {
                                  setPendingNav({
                                    href: item.href,
                                    fromPath: pathname,
                                  });
                                }
                              }}
                              className={`relative flex w-full items-center justify-between gap-2 rounded-xl py-2 text-xs font-semibold transition-colors ${getCornerClearanceClasses(
                                item,
                                "overflow"
                              )} ${
                                isActive
                                  ? "bg-blue-50 text-blue-700"
                                  : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                {renderNavIcon(item.icon, "h-4 w-4 shrink-0")}
                                <span data-nav-label="true" className="truncate">
                                  {item.label}
                                </span>
                              </span>
                              {item.cornerBadge
                                ? renderCornerCountBadge(item, "overflow")
                                : item.badge !== undefined && (
                                    <span className="rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
                                      {item.badge}
                                    </span>
                                  )}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {user ? (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setToolsOpenForPath(null);
                  setOpenForPath((prev) =>
                    prev === pathname ? null : pathname
                  );
                }}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className={`relative flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-1.5 sm:gap-2 sm:py-1 sm:pl-1 sm:pr-2 xl:pl-1.5 xl:pr-2.5 2xl:gap-2.5 2xl:pr-3 shadow-xs transition-all duration-150 active:scale-[0.97] ${
                  user.isPremium
                    ? "border-amber-300 bg-gradient-to-r from-amber-50/90 to-white hover:border-amber-400"
                    : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                }`}
              >
                {liveUnreadFeedbackCount > 0 && !menuOpen && (
                  <span
                    data-testid="unread-feedback-avatar-dot"
                    aria-label={`${liveUnreadFeedbackCount} phản hồi góp ý chưa đọc`}
                    className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white shadow-xs"
                  />
                )}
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
                <div className="hidden min-w-0 max-w-[155px] text-left leading-tight sm:block md:max-w-[175px] lg:max-w-[165px] xl:max-w-[195px] 2xl:max-w-[230px]">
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
                  <div className="hidden items-center gap-1 text-[11px] text-slate-500 sm:flex">
                    {!isDenseAdminNav && (
                      <>
                        <span className="hidden truncate 2xl:inline">
                          {user.username}
                        </span>
                        <span className="hidden shrink-0 2xl:inline">·</span>
                      </>
                    )}
                    <span className="shrink-0 whitespace-nowrap font-medium text-blue-700">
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
                    className="fbu-popover origin-top-right absolute right-0 mt-2 w-max min-w-[16.5rem] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl z-[70]"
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
                      <div className="flex items-center gap-1 text-[11px] text-slate-500">
                        <span className="truncate">{user.username}</span>
                        <span className="shrink-0">·</span>
                        <span className="shrink-0 whitespace-nowrap font-medium text-blue-700">
                          {ROLE_LABELS[user.role]}
                        </span>
                      </div>
                    </div>

                    {user.role === "STUDENT" && (
                      <>
                        <Link
                          href="/student/profile"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <UserCircle2 className="h-4 w-4 shrink-0" />
                          <span>Trang cá nhân</span>
                        </Link>
                        <Link
                          href="/student/history"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <History className="h-4 w-4 shrink-0" />
                          <span>Lịch sử làm bài</span>
                        </Link>
                        <Link
                          href="/feedback"
                          role="menuitem"
                          data-testid="nav-my-feedback-dropdown-link"
                          onClick={() => {
                            setOpenForPath(null);
                            if (liveUnreadFeedbackCount > 0) {
                              router.refresh();
                            }
                          }}
                          className={`flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] transition-colors ${
                            liveUnreadFeedbackCount > 0
                              ? "font-semibold text-red-700 hover:bg-red-50"
                              : "font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <MessageSquare className="h-4 w-4 shrink-0" />
                            <span>Góp ý của bạn</span>
                          </span>
                          {liveUnreadFeedbackCount > 0 && (
                            <span
                              data-testid="unread-feedback-dropdown-dot"
                              aria-label={`${liveUnreadFeedbackCount} phản hồi chưa đọc`}
                              className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-600"
                            />
                          )}
                        </Link>
                      </>
                    )}

                    {user.role !== "STUDENT" && (
                      <Link
                        href="/profile"
                        role="menuitem"
                        onClick={() => setOpenForPath(null)}
                        className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        <UserCircle2 className="h-4 w-4 shrink-0" />
                        <span>Trang cá nhân &amp; Nhân vật</span>
                      </Link>
                    )}

                    {user.role === "TEACHER" && (
                      <>
                        <Link
                          href="/teacher/students"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Users className="h-4 w-4 shrink-0" />
                          <span>Học sinh</span>
                        </Link>
                        <Link
                          href="/teacher/feedback"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <MessageSquare className="h-4 w-4 shrink-0" />
                          <span>Duyệt góp ý &amp; báo lỗi</span>
                        </Link>
                        <Link
                          href="/media"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Film className="h-4 w-4 shrink-0" />
                          <span>Link nhạc &amp; phim / File nghe</span>
                        </Link>
                        <Link
                          href="/study-method"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <BookOpen className="h-4 w-4 shrink-0" />
                          <span>Cách học &amp; Lời cô</span>
                        </Link>
                        <Link
                          href="/teacher/settings"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Settings className="h-4 w-4 shrink-0" />
                          <span>Cài đặt &amp; Premium</span>
                        </Link>
                      </>
                    )}

                    {user.role !== "STUDENT" && (
                      <Link
                        href="/feedback"
                        role="menuitem"
                        data-testid="nav-my-feedback-dropdown-link"
                        onClick={() => {
                          setOpenForPath(null);
                          if (liveUnreadFeedbackCount > 0) {
                            router.refresh();
                          }
                        }}
                        className={`flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] transition-colors ${
                          liveUnreadFeedbackCount > 0
                            ? "font-semibold text-red-700 hover:bg-red-50"
                            : "font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <MessageSquare className="h-4 w-4 shrink-0" />
                          <span>Góp ý của bạn</span>
                        </span>
                        {liveUnreadFeedbackCount > 0 && (
                          <span
                            data-testid="unread-feedback-dropdown-dot"
                            aria-label={`${liveUnreadFeedbackCount} phản hồi chưa đọc`}
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-600"
                          />
                        )}
                      </Link>
                    )}

                    <motion.div
                      initial={{ opacity: 0, x: -4 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.16, delay: 0.03, ease: UX_EASE }}
                    >
                      <Link
                        href="/account/password"
                        role="menuitem"
                        onClick={() => setOpenForPath(null)}
                        className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors duration-150 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <KeyRound className="h-4 w-4 shrink-0" />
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
                        className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-[13px] font-medium text-red-600 transition-colors duration-150 hover:bg-red-50 disabled:opacity-50"
                      >
                        {loggingOut ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                        ) : (
                          <LogOut className="h-4 w-4 shrink-0" />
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
    </header>

    {user && (
      <FeedbackComposerModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        unreadFeedbackCount={liveUnreadFeedbackCount}
      />
    )}
    </>
  );
}
