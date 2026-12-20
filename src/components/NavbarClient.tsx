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
import { useScrollLock } from "@/lib/scroll-lock";
import { Role } from "@prisma/client";
import { getInitials } from "@/lib/auth/password";
import {
  Award,
  BookOpen,
  BookOpenCheck,
  ChevronDown,
  ChevronRight,
  Coins,
  Crown,
  Eye,
  FileText,
  FileUp,
  Film,
  Flame,
  GraduationCap,
  Headset,
  History,
  Home,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  LogIn,
  LogOut,
  Megaphone,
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
import { NotificationBellButton } from "./AnnouncementCenter";
import { useColorTheme } from "./ColorThemeProvider";
import { clearSavedPendingOrderStorage } from "@/lib/pending-order-storage";
import { PremiumBadge } from "./PremiumBadge";
import { COLOR_THEME_META, type ColorThemeMode } from "@/lib/color-theme";
import { isCskhVisibleOnPath } from "@/lib/cskh";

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
  averageScore?: number | null;
  diligencePoints?: number;
  availableCoins?: number;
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
  | "announcements"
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
    case "announcements":
      return <Megaphone className={className} />;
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

export function shouldHidePrimaryNavbar(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    /^\/student\/attempts\/[^/]+$/.test(pathname)
  );
}

export function MobileBottomNavSpacer({
  hasUser = false,
}: {
  hasUser?: boolean;
}) {
  const pathname = usePathname() || "";
  if (!hasUser || shouldHidePrimaryNavbar(pathname)) {
    return null;
  }
  return (
    <div
      aria-hidden="true"
      className="no-print h-[calc(6.75rem+env(safe-area-inset-bottom,0px))] w-full shrink-0 lg:hidden"
    />
  );
}

interface MobileBottomTabItem {
  key: string;
  label: string;
  href?: string;
  icon: NavIconName | "home" | "account";
  badge?: number;
  isAccountTrigger?: boolean;
  isCenterHighlight?: boolean;
  activeMatchPrefixes?: string[];
}

type MobileAccountIconTone =
  | "indigo"
  | "amber"
  | "blue"
  | "rose"
  | "emerald"
  | "violet"
  | "pink"
  | "cyan"
  | "teal"
  | "sky";

const MOBILE_ICON_TONE_CLASSES: Record<MobileAccountIconTone, string> = {
  indigo: "bg-indigo-100 text-indigo-700 ring-1 ring-indigo-200/80",
  amber: "bg-amber-100 text-amber-700 ring-1 ring-amber-200/80",
  blue: "bg-blue-100 text-blue-700 ring-1 ring-blue-200/80",
  rose: "bg-rose-100 text-rose-700 ring-1 ring-rose-200/80",
  emerald: "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200/80",
  violet: "bg-violet-100 text-violet-700 ring-1 ring-violet-200/80",
  pink: "bg-pink-100 text-pink-700 ring-1 ring-pink-200/80",
  cyan: "bg-cyan-100 text-cyan-700 ring-1 ring-cyan-200/80",
  teal: "bg-teal-100 text-teal-700 ring-1 ring-teal-200/80",
  sky: "bg-sky-100 text-sky-700 ring-1 ring-sky-200/80",
};

interface MobileAccountActionItem {
  key: string;
  label: string;
  icon: NavIconName | "feedbackCompose" | "home" | "password" | "profile";
  href?: string;
  onClick?: () => void;
  badgeCount?: number;
  subBadge?: string;
  iconTone: MobileAccountIconTone;
}

function renderMobileBottomIcon(
  icon: MobileBottomTabItem["icon"],
  className: string
) {
  if (icon === "home") return <Home className={className} />;
  if (icon === "account") return <UserCircle2 className={className} />;
  return renderNavIcon(icon, className);
}

function renderMobileAccountIcon(
  icon: MobileAccountActionItem["icon"],
  className: string
) {
  if (icon === "home") return <Home className={className} />;
  if (icon === "profile") return <UserCircle2 className={className} />;
  if (icon === "feedbackCompose") return <MessageSquarePlus className={className} />;
  if (icon === "password") return <KeyRound className={className} />;
  return renderNavIcon(icon, className);
}

function isMobileBottomTabActive(
  pathname: string,
  tab: MobileBottomTabItem,
  mobileAccountOpen: boolean,
  allTabs: MobileBottomTabItem[]
): boolean {
  if (tab.isAccountTrigger) {
    if (mobileAccountOpen) return true;
    const anyHrefTabMatches = allTabs.some(
      (t) =>
        !t.isAccountTrigger &&
        t.href &&
        isMobileBottomTabActive(pathname, t, false, allTabs)
    );
    return !anyHrefTabMatches;
  }
  if (!tab.href) return false;
  if (tab.activeMatchPrefixes && tab.activeMatchPrefixes.length > 0) {
    if (
      tab.activeMatchPrefixes.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      )
    ) {
      return true;
    }
  }
  if (tab.href === "/") {
    return pathname === "/";
  }
  if (tab.href === "/student") {
    return (
      pathname === "/student" ||
      pathname.startsWith("/student/exams/") ||
      pathname.startsWith("/student/attempts/")
    );
  }
  if (tab.href === "/admin" || tab.href === "/teacher") {
    return pathname === tab.href;
  }
  if (tab.href === "/teacher/classes") {
    return (
      pathname === "/teacher/classes" ||
      (pathname.startsWith("/teacher/classes/") &&
        !pathname.startsWith("/teacher/classes/summary"))
    );
  }
  return pathname === tab.href || pathname.startsWith(`${tab.href}/`);
}

export function NavbarClient({
  user: initialUser,
  dueReviewCount = 0,
  adminInboxCount = 0,
  teacherOrderCount = 0,
  unreadFeedbackReplyCount = 0,
  supportEnabled = true,
}: {
  user: NavbarUser | null;
  dueReviewCount?: number;
  adminInboxCount?: number;
  teacherOrderCount?: number;
  unreadFeedbackReplyCount?: number;
  supportEnabled?: boolean;
}) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const hideNavbar = shouldHidePrimaryNavbar(pathname);
  const showMobileCskhBtn = supportEnabled && isCskhVisibleOnPath(pathname);
  const { theme, colorThemeEnabled, cycleTheme, setTheme } = useColorTheme();
  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const [toolsOpenForPath, setToolsOpenForPath] = useState<string | null>(null);
  const [mobileAccountForPath, setMobileAccountForPath] = useState<string | null>(null);
  const [cskhOpen, setCskhOpen] = useState(false);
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
  const [loggedOutUserKey, setLoggedOutUserKey] = useState<string | null>(null);
  const initialUserKey = initialUser?.id ?? initialUser?.username ?? null;
  const user =
    initialUser && loggedOutUserKey === initialUserKey ? null : initialUser;
  const [pendingNav, setPendingNav] = useState<{
    href: string;
    fromPath: string;
  } | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const toolsDropdownRef = useRef<HTMLDivElement>(null);
  const navAreaRef = useRef<HTMLDivElement>(null);
  const measureRowRef = useRef<HTMLDivElement>(null);
  const mobileAccountSheetRef = useRef<HTMLDivElement>(null);
  const menuOpen = openForPath === pathname;
  const toolsOpen = toolsOpenForPath === pathname;
  const mobileAccountOpen = mobileAccountForPath === pathname;

  useScrollLock(Boolean(mobileAccountOpen && user), {
    containerRef: mobileAccountSheetRef,
    onEscape: () => setMobileAccountForPath(null),
  });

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
    const handleCskhState = (event: Event) => {
      const open = Boolean((event as CustomEvent<{ open?: boolean }>)?.detail?.open);
      setCskhOpen(open);
    };
    window.addEventListener("fbu-cskh-state", handleCskhState);
    return () => {
      window.removeEventListener("fbu-notifications-updated", handleNotifUpdate);
      window.removeEventListener("fbu-cskh-state", handleCskhState);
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
        setMobileAccountForPath(null);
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
              {
                href: "/admin/announcements",
                label: "Thông báo",
                icon: "announcements",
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
              { href: "/student/classes", label: "Lớp", icon: "classes" },
              { href: "/student", label: "Bài kiểm tra", icon: "studentExams" },
              {
                href: "/student/review",
                label: "Ôn tập",
                icon: "review",
                badge: dueReviewCount > 0 ? dueReviewCount : undefined,
              },
              { href: "/student/progress", label: "Tiến độ", icon: "progress" },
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
        className={`fbu-inbox-badge-pop pointer-events-none select-none absolute z-20 inline-flex h-5 min-h-[20px] items-center justify-center rounded-full bg-red-600 text-[11px] font-extrabold leading-none text-white tabular-nums ring-2 ring-[var(--fbu-card-bg,#ffffff)] shadow-sm whitespace-nowrap ${
          scope === "mobile" ? "-top-2 -right-2" : "-top-2 -right-2.5"
        } ${isMultiChar ? "min-w-[22px] px-1.5" : "w-5 min-w-[20px] px-1"}`}
      >
        {badgeText}
      </span>
    );
  };

  const renderDesktopNavContent = (
    item: (typeof navLinks)[number],
    isMeasure = false
  ) => {
    const inlineBadgeText = formatCornerBadgeCount(item.badge);
    return (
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
          : inlineBadgeText && (
              <span className="ml-1 inline-flex h-[18px] min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-extrabold leading-none text-white tabular-nums shadow-xs whitespace-nowrap">
                <span>{inlineBadgeText}</span>
              </span>
            )}
      </>
    );
  };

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

  const mobileBottomTabs = useMemo<MobileBottomTabItem[]>(() => {
    if (!user) {
      return [];
    }
    if (user.role === "ADMIN") {
      return [
        { key: "home", href: "/admin", label: "Tổng quan", icon: "dashboard" },
        { key: "users", href: "/admin/users", label: "Tài khoản", icon: "users" },
        { key: "classes", href: "/admin/classes", label: "Lớp học", icon: "classes" },
        { key: "exams", href: "/admin/exams", label: "Bài kiểm tra", icon: "exams" },
        {
          key: "inbox",
          href: "/admin/feedback",
          label: "Góp ý CSKH",
          icon: "feedback",
          badge: liveAdminInboxCount > 0 ? liveAdminInboxCount : undefined,
        },
      ];
    }
    if (user.role === "TEACHER") {
      return [
        { key: "home", href: "/teacher", label: "Tổng quan", icon: "dashboard" },
        {
          key: "classes",
          href: "/teacher/classes",
          label: "Lớp học",
          icon: "classes",
          badge: teacherOrderCount > 0 ? teacherOrderCount : undefined,
        },
        { key: "exams", href: "/teacher/exams", label: "Bài kiểm tra", icon: "exams" },
        { key: "feedback", href: "/teacher/feedback", label: "Góp ý", icon: "feedback" },
        {
          key: "account",
          href: "/profile",
          label: "Tài khoản",
          icon: "account",
          badge:
            liveUnreadFeedbackCount > 0 ? liveUnreadFeedbackCount : undefined,
          activeMatchPrefixes: [
            "/profile",
            "/leaderboard",
            "/teacher/upload",
            "/teacher/classes/summary",
            "/teacher/students",
            "/teacher/settings",
            "/feedback",
            "/study-method",
            "/media",
            "/account/password",
          ],
        },
      ];
    }
    return [
      { key: "classes", href: "/student/classes", label: "Lớp", icon: "classes" },
      {
        key: "review",
        href: "/student/review",
        label: "Ôn tập",
        icon: "review",
        badge: dueReviewCount > 0 ? dueReviewCount : undefined,
      },
      {
        key: "lessons",
        href: "/student",
        label: "Bài học",
        icon: "studentExams",
        isCenterHighlight: true,
      },
      { key: "progress", href: "/student/progress", label: "Tiến độ", icon: "progress" },
      {
        key: "account",
        href: "/student/profile",
        label: "Tài khoản",
        icon: "account",
        badge:
          liveUnreadFeedbackCount > 0 ? liveUnreadFeedbackCount : undefined,
        activeMatchPrefixes: [
          "/student/profile",
          "/profile",
          "/leaderboard",
          "/study-method",
          "/media",
          "/feedback",
          "/student/history",
          "/account/password",
        ],
      },
    ];
  }, [
    user,
    dueReviewCount,
    liveAdminInboxCount,
    teacherOrderCount,
    liveUnreadFeedbackCount,
  ]);

  const mobileAccountActions = useMemo<MobileAccountActionItem[]>(() => {
    if (!user) return [];
    const openFeedbackModal = () => {
      setMobileAccountForPath(null);
      setFeedbackOpen(true);
    };

    if (user.role === "ADMIN") {
      return [
        {
          key: "profile",
          label: "Hồ sơ",
          href: "/profile",
          icon: "profile",
          iconTone: "indigo",
        },
        {
          key: "leaderboard",
          label: "Phong Thần",
          href: "/leaderboard",
          icon: "leaderboard",
          iconTone: "amber",
        },
        {
          key: "feedback-compose",
          label: "Góp ý",
          onClick: openFeedbackModal,
          icon: "feedbackCompose",
          iconTone: "blue",
        },
        {
          key: "announcements",
          label: "Thông báo",
          href: "/admin/announcements",
          icon: "announcements",
          iconTone: "blue",
        },
        {
          key: "settings",
          label: "Cài đặt",
          href: "/admin/settings",
          icon: "settings",
          iconTone: "cyan",
        },
        {
          key: "admin-inbox",
          label: "Góp ý CSKH",
          href: "/admin/feedback",
          icon: "feedback",
          badgeCount: liveAdminInboxCount > 0 ? liveAdminInboxCount : undefined,
          iconTone: "amber",
        },
        {
          key: "my-feedback",
          label: "Góp ý của bạn",
          href: "/feedback",
          icon: "feedback",
          badgeCount:
            liveUnreadFeedbackCount > 0 ? liveUnreadFeedbackCount : undefined,
          iconTone: "rose",
        },
        {
          key: "logs",
          label: "Nhật ký",
          href: "/admin/logs",
          icon: "logs",
          iconTone: "teal",
        },
        {
          key: "password",
          label: "Đổi mật khẩu",
          href: "/account/password",
          icon: "password",
          iconTone: "sky",
        },
      ];
    }

    if (user.role === "TEACHER") {
      return [
        {
          key: "profile",
          label: "Hồ sơ",
          href: "/profile",
          icon: "profile",
          iconTone: "indigo",
        },
        {
          key: "leaderboard",
          label: "Phong Thần",
          href: "/leaderboard",
          icon: "leaderboard",
          iconTone: "amber",
        },
        {
          key: "upload",
          label: "Upload đề",
          href: "/teacher/upload",
          icon: "upload",
          iconTone: "blue",
        },
        {
          key: "summary",
          label: "Tổng hợp lớp",
          href: "/teacher/classes/summary",
          icon: "layers",
          iconTone: "emerald",
        },
        {
          key: "students",
          label: "Học sinh",
          href: "/teacher/students",
          icon: "users",
          iconTone: "sky",
        },
        {
          key: "feedback-compose",
          label: "Góp ý",
          onClick: openFeedbackModal,
          icon: "feedbackCompose",
          iconTone: "blue",
        },
        {
          key: "my-feedback",
          label: "Góp ý của bạn",
          href: "/feedback",
          icon: "feedback",
          badgeCount:
            liveUnreadFeedbackCount > 0 ? liveUnreadFeedbackCount : undefined,
          iconTone: "rose",
        },
        {
          key: "study-method",
          label: "Cách học",
          href: "/study-method",
          icon: "study",
          iconTone: "violet",
        },
        {
          key: "media",
          label: "Link giải trí",
          href: "/media",
          icon: "media",
          iconTone: "pink",
        },
        {
          key: "settings",
          label: "Cài đặt",
          href: "/teacher/settings",
          icon: "settings",
          iconTone: "cyan",
        },
        {
          key: "password",
          label: "Đổi mật khẩu",
          href: "/account/password",
          icon: "password",
          iconTone: "teal",
        },
      ];
    }

    // Học sinh dùng danh sách phân nhóm riêng (Học tập / Hỗ trợ / Đăng xuất) đồng nhất giữa laptop & điện thoại
    return [];
  }, [user, liveAdminInboxCount, liveUnreadFeedbackCount]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (initialUserKey) {
        setLoggedOutUserKey(initialUserKey);
      }
      setOpenForPath(null);
      setToolsOpenForPath(null);
      setMobileAccountForPath(null);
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
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-1.5 px-2.5 py-2 sm:gap-2 sm:px-5 sm:py-2.5 lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-3 xl:gap-4 xl:px-6">
        {/* Trái: Logo Learn on FBU */}
        <div className="flex shrink-0 items-center justify-start lg:min-w-[180px] xl:min-w-[220px]">
          <Link href="/" className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <Image
              src="/images/learn-english-logo.jpg"
              alt="Logo Learn on FBU"
              width={44}
              height={44}
              priority
              className="fbu-brand-logo-ring h-8 w-8 sm:h-10 sm:w-10 rounded-full object-cover shrink-0 transition-transform duration-200 hover:scale-105"
            />
            <span className="fbu-brand-title font-display block text-[14.5px] sm:text-lg lg:text-[19px] font-extrabold tracking-tight whitespace-nowrap">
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
                    prefetch={true}
                    onMouseEnter={() => router.prefetch(item.href)}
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

        {/* Phải: Chuông thông báo, Icon đổi giao diện (học sinh) / Nút tiện ích (GV/Admin/khách), CSKH điện thoại & thẻ Tài khoản căn sát phải */}
        <div className="flex shrink-0 items-center justify-end gap-1 sm:gap-2 lg:min-w-[180px] xl:min-w-[220px]">
          {user && <NotificationBellButton />}

          {/* Học sinh: bấm 1 lần xoay vòng Sáng → Tối → Bảo vệ mắt → Sáng */}
          {user?.role === "STUDENT" && colorThemeEnabled && (
            <motion.button
              type="button"
              data-testid="student-theme-cycle-btn"
              onClick={(e) => {
                setOpenForPath(null);
                setMobileAccountForPath(null);
                setToolsOpenForPath(null);
                const rect = e.currentTarget.getBoundingClientRect();
                const x =
                  e.clientX > 0 ? e.clientX : rect.left + rect.width / 2;
                const y =
                  e.clientY > 0 ? e.clientY : rect.top + rect.height / 2;
                cycleTheme({ x, y });
              }}
              aria-label={`Giao diện: ${COLOR_THEME_META[theme].shortLabel}. ${COLOR_THEME_META[theme].nextHint}`}
              title={`${COLOR_THEME_META[theme].label} — ${COLOR_THEME_META[theme].nextHint}`}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              className={`fbu-theme-btn relative inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border shadow-2xs transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                theme === "DARK"
                  ? "border-slate-700 bg-slate-800/90 text-amber-300 hover:border-blue-500 hover:bg-slate-800"
                  : theme === "EYE_CARE"
                  ? "border-amber-300/80 bg-[#f6ecd2] text-amber-900 hover:border-amber-500 hover:bg-[#efe1bf]"
                  : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/70"
              }`}
            >
              <span className="relative flex h-4 w-4 items-center justify-center overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={theme}
                    initial={{ rotate: -70, scale: 0.55, opacity: 0 }}
                    animate={{ rotate: 0, scale: 1, opacity: 1 }}
                    exit={{ rotate: 70, scale: 0.55, opacity: 0 }}
                    transition={{ duration: 0.2, ease: UX_SPRING }}
                    className="flex items-center justify-center"
                  >
                    {theme === "DARK" ? (
                      <Moon className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    ) : theme === "EYE_CARE" ? (
                      <Eye className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    ) : (
                      <Sun className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                    )}
                  </motion.span>
                </AnimatePresence>
              </span>
            </motion.button>
          )}

          {showMobileCskhBtn && (
            <button
              type="button"
              data-testid="cskh-mobile-toggle-btn"
              onClick={() => {
                setMobileAccountForPath(null);
                setOpenForPath(null);
                setToolsOpenForPath(null);
                window.dispatchEvent(new CustomEvent("fbu-cskh-toggle"));
              }}
              aria-expanded={cskhOpen}
              aria-label={cskhOpen ? "Đóng menu CSKH" : "Mở hỗ trợ CSKH: Messenger, Zalo, Nhắn tin"}
              title="Hỗ trợ CSKH"
              className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border text-white shadow-sm transition active:scale-[0.95] lg:hidden ${
                cskhOpen
                  ? "border-slate-700 bg-slate-800 hover:bg-slate-900"
                  : "border-blue-500/40 bg-gradient-to-br from-blue-700 via-blue-600 to-indigo-600 hover:from-blue-800 hover:to-indigo-700"
              }`}
            >
              {cskhOpen ? (
                <X className="h-4 w-4 shrink-0" />
              ) : (
                <Headset className="h-4 w-4 shrink-0" />
              )}
            </button>
          )}
          {/* Nút mở rộng gọn trên Laptop/Desktop chỉ dành cho GV/Admin/Khách (học sinh đã dùng icon giao diện riêng & menu tài khoản) */}
          {user?.role !== "STUDENT" && (
          <div className="relative hidden shrink-0 lg:block" ref={toolsDropdownRef}>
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
                          prefetch={true}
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
                              prefetch={true}
                              onMouseEnter={() => router.prefetch(item.href)}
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
                              prefetch={true}
                              onMouseEnter={() => router.prefetch(item.href)}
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
          )}

          {user ? (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setToolsOpenForPath(null);
                  if (typeof window !== "undefined" && window.innerWidth < 1024) {
                    setOpenForPath(null);
                    setMobileAccountForPath((prev) =>
                      prev === pathname ? null : pathname
                    );
                  } else {
                    setOpenForPath((prev) =>
                      prev === pathname ? null : pathname
                    );
                  }
                }}
                aria-expanded={menuOpen || mobileAccountOpen}
                aria-haspopup="menu"
                aria-label="Mở menu tài khoản, cài đặt và tiện ích"
                data-testid="navbar-account-trigger"
                className={`relative flex min-h-[38px] sm:min-h-[40px] items-center gap-1 rounded-full border py-0.5 pl-0.5 pr-1 sm:gap-2 sm:py-1 sm:pl-1 sm:pr-2 xl:pl-1.5 xl:pr-2.5 2xl:gap-2.5 2xl:pr-3 shadow-xs transition-all duration-150 active:scale-[0.97] ${
                  mobileAccountOpen
                    ? "border-blue-400 bg-blue-50/90 ring-2 ring-blue-200/80 lg:ring-0 lg:bg-white lg:border-slate-200"
                    : user.isPremium
                    ? "border-amber-300 bg-gradient-to-r from-amber-50/90 to-white hover:border-amber-400"
                    : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                }`}
              >
                {liveUnreadFeedbackCount > 0 && !menuOpen && !mobileAccountOpen && (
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
                  className={`h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-slate-500 transition-transform ${
                    menuOpen || mobileAccountOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    key="avatar-menu"
                    role="menu"
                    initial={{ opacity: 0, scale: 0.92, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: -6 }}
                    transition={{ duration: 0.18, ease: UX_SPRING }}
                    className="fbu-popover hidden lg:block origin-top-right absolute right-0 mt-2 w-[19.75rem] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-2xl z-[70]"
                  >
                    {/* Header thẻ tài khoản đẹp trên Laptop */}
                    <div
                      className={`border-b border-slate-100 p-3.5 ${
                        user.isPremium
                          ? "bg-gradient-to-br from-amber-50 via-yellow-50/70 to-white"
                          : "bg-gradient-to-br from-blue-50/90 via-indigo-50/50 to-white"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {user.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={user.avatarUrl}
                            alt={user.fullName}
                            className={`h-11 w-11 shrink-0 rounded-full object-cover shadow-xs ${
                              user.isPremium
                                ? "ring-2 ring-amber-400"
                                : "ring-2 ring-blue-200"
                            }`}
                          />
                        ) : (
                          <span
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white shadow-xs ${
                              user.isPremium
                                ? "bg-gradient-to-br from-amber-500 to-orange-600 ring-2 ring-amber-300"
                                : "bg-gradient-to-br from-blue-600 to-indigo-700 ring-2 ring-blue-200"
                            }`}
                          >
                            {getInitials(user.fullName)}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`truncate text-sm font-extrabold leading-snug ${
                                user.isPremium
                                  ? "fbu-premium-name"
                                  : "text-slate-900"
                              }`}
                            >
                              {user.fullName}
                            </span>
                            {user.isPremium && <PremiumBadge size="xs" />}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="rounded bg-white/90 px-1.5 py-0.5 font-mono font-semibold text-slate-700 ring-1 ring-slate-200/80">
                              {user.username}
                            </span>
                            <span className="font-semibold text-blue-700">
                              {ROLE_LABELS[user.role]}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 3 chỉ số nhanh: Điểm TB, Chuỗi học, Xu Chăm */}
                      <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center">
                        <div className="min-w-0 rounded-xl border border-blue-200/70 bg-white/90 px-1.5 py-1.5">
                          <div className="whitespace-nowrap text-[10px] font-semibold text-slate-500">
                            {user.role === "STUDENT" ? "Điểm TB" : "Điểm Chăm"}
                          </div>
                          <div className="mt-0.5 whitespace-nowrap text-xs font-extrabold tabular-nums text-blue-700">
                            {user.role === "STUDENT"
                              ? user.averageScore !== null &&
                                user.averageScore !== undefined
                                ? `${user.averageScore.toLocaleString("vi-VN")}/10`
                                : "—"
                              : (user.diligencePoints ?? 0).toLocaleString("vi-VN")}
                          </div>
                        </div>
                        <div className="min-w-0 rounded-xl border border-orange-200/70 bg-white/90 px-1.5 py-1.5">
                          <div className="whitespace-nowrap text-[10px] font-semibold text-slate-500">
                            Chuỗi học
                          </div>
                          <div className="mt-0.5 whitespace-nowrap text-xs font-extrabold tabular-nums text-orange-700">
                            {(user.currentStreak ?? 0).toLocaleString("vi-VN")} ngày
                          </div>
                        </div>
                        <div className="min-w-0 rounded-xl border border-amber-200/70 bg-white/90 px-1.5 py-1.5">
                          <div className="whitespace-nowrap text-[10px] font-semibold text-slate-500">
                            Xu Chăm
                          </div>
                          <div className="mt-0.5 whitespace-nowrap text-xs font-extrabold tabular-nums text-amber-700">
                            {(user.availableCoins ?? 0).toLocaleString("vi-VN")}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-1.5 space-y-0.5">
                    {user.role === "STUDENT" && (
                      <div className="space-y-1.5 py-0.5">
                        <div>
                          <div className="px-2.5 pt-1 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                            Học tập
                          </div>
                          <div className="space-y-0.5">
                            <Link
                              href="/student/profile"
                              role="menuitem"
                              data-testid="student-menu-profile-settings"
                              onClick={() => setOpenForPath(null)}
                              className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                                <UserCircle2 className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span>Trang cá nhân &amp; cài đặt</span>
                            </Link>
                            <Link
                              href="/student/history"
                              role="menuitem"
                              data-testid="student-menu-history"
                              onClick={() => setOpenForPath(null)}
                              className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                                <History className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span>Nhật ký bài làm</span>
                            </Link>
                            <Link
                              href="/leaderboard"
                              role="menuitem"
                              data-testid="student-menu-leaderboard"
                              onClick={() => setOpenForPath(null)}
                              className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-amber-50 hover:text-amber-800"
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                                <Crown className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span>Bảng Phong Thần</span>
                            </Link>
                          </div>
                        </div>

                        <div className="border-t border-slate-100 pt-1">
                          <div className="px-2.5 pt-1 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                            Hỗ trợ
                          </div>
                          <div className="space-y-0.5">
                            <Link
                              href="/feedback"
                              role="menuitem"
                              data-testid="nav-my-feedback-dropdown-link"
                              onClick={() => setOpenForPath(null)}
                              className={`flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                                liveUnreadFeedbackCount > 0
                                  ? "text-red-700 hover:bg-red-50"
                                  : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <span>Góp ý &amp; phản hồi</span>
                              </span>
                              {liveUnreadFeedbackCount > 0 && (
                                <span
                                  data-testid="unread-feedback-dropdown-dot"
                                  aria-label={`${liveUnreadFeedbackCount} phản hồi chưa đọc`}
                                  className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-extrabold text-white tabular-nums"
                                >
                                  {formatCornerBadgeCount(liveUnreadFeedbackCount)}
                                </span>
                              )}
                            </Link>
                            <Link
                              href="/study-method"
                              role="menuitem"
                              data-testid="student-menu-study-method"
                              onClick={() => setOpenForPath(null)}
                              className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
                                <BookOpen className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span>Cách học</span>
                            </Link>
                            <Link
                              href="/media"
                              role="menuitem"
                              data-testid="student-menu-media"
                              onClick={() => setOpenForPath(null)}
                              className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pink-100 text-pink-700">
                                <Film className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span>Link giải trí</span>
                            </Link>
                          </div>
                        </div>
                      </div>
                    )}

                    {user.role !== "STUDENT" && (
                      <>
                        <Link
                          href="/profile"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                            <UserCircle2 className="h-4 w-4" />
                          </span>
                          <span>Hồ sơ &amp; Nhân vật</span>
                        </Link>
                        {user.role === "ADMIN" && (
                          <>
                            <Link
                              href="/leaderboard"
                              role="menuitem"
                              onClick={() => setOpenForPath(null)}
                              className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-amber-50 hover:text-amber-800"
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                                <Crown className="h-4 w-4" />
                              </span>
                              <span>Phong Thần</span>
                            </Link>
                            <Link
                              href="/admin/settings"
                              role="menuitem"
                              onClick={() => setOpenForPath(null)}
                              className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-100 text-cyan-700">
                                <Settings className="h-4 w-4" />
                              </span>
                              <span>Cài đặt hệ thống</span>
                            </Link>
                          </>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenForPath(null);
                            setFeedbackOpen(true);
                          }}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-left text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                            <MessageSquarePlus className="h-4 w-4" />
                          </span>
                          <span>Góp ý</span>
                        </button>
                      </>
                    )}

                    {user.role === "TEACHER" && (
                      <>
                        <Link
                          href="/leaderboard"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-amber-50 hover:text-amber-800"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                            <Crown className="h-4 w-4" />
                          </span>
                          <span>Bảng Phong Thần</span>
                        </Link>
                        <Link
                          href="/teacher/students"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                            <Users className="h-4 w-4" />
                          </span>
                          <span>Học sinh</span>
                        </Link>
                        <Link
                          href="/teacher/feedback"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                            <MessageSquare className="h-4 w-4" />
                          </span>
                          <span>Duyệt góp ý &amp; báo lỗi</span>
                        </Link>
                        <Link
                          href="/media"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pink-100 text-pink-700">
                            <Film className="h-4 w-4" />
                          </span>
                          <span>Link giải trí &amp; File nghe</span>
                        </Link>
                        <Link
                          href="/study-method"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
                            <BookOpen className="h-4 w-4" />
                          </span>
                          <span>Cách học &amp; Lời cô</span>
                        </Link>
                        <Link
                          href="/teacher/settings"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-100 text-cyan-700">
                            <Settings className="h-4 w-4" />
                          </span>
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
                        }}
                        className={`flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                          liveUnreadFeedbackCount > 0
                            ? "font-semibold text-red-700 hover:bg-red-50"
                            : "font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                            <MessageSquare className="h-4 w-4" />
                          </span>
                          <span>Góp ý của bạn</span>
                        </span>
                        {liveUnreadFeedbackCount > 0 && (
                          <span
                            data-testid="unread-feedback-dropdown-dot"
                            aria-label={`${liveUnreadFeedbackCount} phản hồi chưa đọc`}
                            className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-extrabold text-white tabular-nums"
                          >
                            {formatCornerBadgeCount(liveUnreadFeedbackCount)}
                          </span>
                        )}
                      </Link>
                    )}

                    {colorThemeEnabled && user.role !== "STUDENT" && (
                      <div className="my-1 border-t border-slate-100 px-1.5 pt-2 pb-1">
                        <div className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Giao diện
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { mode: "LIGHT" as ColorThemeMode, label: "Sáng", Icon: Sun },
                              { mode: "DARK" as ColorThemeMode, label: "Tối", Icon: Moon },
                              { mode: "EYE_CARE" as ColorThemeMode, label: "Bảo vệ mắt", Icon: Eye },
                            ] as const
                          ).map(({ mode, label, Icon }) => {
                            const active = theme === mode;
                            return (
                              <button
                                key={mode}
                                type="button"
                                role="menuitem"
                                onClick={(e) => {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setTheme(mode, {
                                    x: e.clientX > 0 ? e.clientX : rect.left + rect.width / 2,
                                    y: e.clientY > 0 ? e.clientY : rect.top + rect.height / 2,
                                  });
                                }}
                                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1.5 text-[10.5px] font-bold leading-tight transition-colors ${
                                  active
                                    ? "border-blue-400 bg-blue-50 text-blue-700"
                                    : "border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-blue-50/60"
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate max-w-full">{label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="my-1 border-t border-slate-100" />

                    {user.role !== "STUDENT" && (
                      <motion.div
                        initial={{ opacity: 0, x: -4 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.16, delay: 0.03, ease: UX_EASE }}
                      >
                        <Link
                          href="/account/password"
                          role="menuitem"
                          onClick={() => setOpenForPath(null)}
                          className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-700 transition-colors duration-150 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                            <KeyRound className="h-4 w-4" />
                          </span>
                          <span>Đổi mật khẩu</span>
                        </Link>
                      </motion.div>
                    )}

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
                        className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-left text-[13px] font-semibold text-red-600 transition-colors duration-150 hover:bg-red-50 disabled:opacity-50"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-600">
                          {loggingOut ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <LogOut className="h-4 w-4" />
                          )}
                        </span>
                        <span>{loggingOut ? "Đang xử lý..." : "Đăng xuất"}</span>
                      </button>
                    </motion.div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <Link
              href="/login"
              prefetch={true}
              data-testid="navbar-login-link"
              className="ux-sheen-btn inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-blue-700 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-md shadow-blue-700/20 transition-all duration-150 hover:from-blue-800 hover:to-indigo-700 hover:shadow-lg active:scale-[0.97] sm:gap-2 sm:px-4 sm:py-2 sm:text-sm"
            >
              <LogIn className="h-4 w-4 shrink-0" />
              <span>Đăng nhập</span>
            </Link>
          )}
        </div>
      </div>
    </header>

    {/* Menu tài khoản thả xuống ngay dưới biểu tượng ảnh đại diện góc trên phải trên điện thoại (< lg), không che thanh dưới */}
    <AnimatePresence>
      {mobileAccountOpen && user && (
        <>
          <motion.button
            key="mobile-account-backdrop"
            type="button"
            aria-label="Đóng menu tài khoản"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setMobileAccountForPath(null)}
            className="no-print fixed inset-0 z-[39] bg-slate-900/35 backdrop-blur-[1px] lg:hidden"
          />

          <motion.div
            ref={mobileAccountSheetRef}
            key="mobile-account-sheet"
            id="fbu-mobile-account-sheet"
            data-testid="mobile-account-sheet"
            data-scroll-lock-surface="true"
            role="menu"
            aria-label="Menu tài khoản"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.18, ease: UX_SPRING }}
            className="fbu-popover no-print fixed right-2.5 top-[calc(3.85rem+env(safe-area-inset-top,0px))] z-50 max-h-[calc(100dvh-9.35rem-env(safe-area-inset-bottom,0px))] w-[min(22rem,calc(100vw-1.25rem))] origin-top-right overflow-y-auto overflow-x-hidden overscroll-contain rounded-3xl border border-slate-200 bg-white shadow-2xl lg:hidden"
          >
            {user ? (
              <div>
                {/* 1. Thẻ cá nhân nổi bật: Ảnh lớn + Tên + Mã + Điểm + Chuỗi + Xu Chăm */}
                <div
                  className={`relative overflow-hidden px-4 pt-4 pb-3.5 ${
                    user.isPremium
                      ? "bg-gradient-to-br from-amber-500 via-orange-500 to-amber-600 text-white"
                      : "bg-gradient-to-br from-blue-700 via-indigo-600 to-violet-600 text-white"
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-12 -right-10 h-36 w-36 rounded-full bg-white/15"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-14 -left-10 h-32 w-32 rounded-full bg-white/10"
                  />

                  <button
                    type="button"
                    onClick={() => setMobileAccountForPath(null)}
                    aria-label="Đóng bảng tài khoản"
                    className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-xs transition hover:bg-white/25 active:scale-95"
                  >
                    <X className="h-4.5 w-4.5" />
                  </button>

                  <Link
                    href={user.role === "STUDENT" ? "/student/profile" : "/profile"}
                    prefetch={true}
                    onClick={() => setMobileAccountForPath(null)}
                    className="relative z-10 flex items-center gap-3.5 pr-10"
                  >
                    <div className="relative shrink-0">
                      {user.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={user.avatarUrl}
                          alt={user.fullName}
                          className={`h-16 w-16 rounded-full object-cover shadow-lg ${
                            user.isPremium
                              ? "ring-3 ring-amber-200"
                              : "ring-3 ring-white/85"
                          }`}
                        />
                      ) : (
                        <span
                          className={`flex h-16 w-16 items-center justify-center rounded-full text-xl font-black text-white shadow-lg ${
                            user.isPremium
                              ? "bg-gradient-to-br from-amber-600 to-orange-700 ring-3 ring-amber-200"
                              : "bg-white/20 ring-3 ring-white/80 backdrop-blur-xs"
                          }`}
                        >
                          {getInitials(user.fullName)}
                        </span>
                      )}
                      {user.isPremium && (
                        <span
                          aria-hidden="true"
                          className="absolute -right-1 -bottom-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-amber-400 text-amber-950 shadow-sm"
                        >
                          <Crown className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-base font-extrabold leading-tight text-white break-words drop-shadow-2xs">
                          {user.fullName}
                        </span>
                        {user.isPremium && <PremiumBadge size="xs" />}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex items-center rounded-lg bg-white/20 px-2 py-0.5 font-mono font-bold text-white backdrop-blur-xs">
                          {user.username}
                        </span>
                        <span className="inline-flex items-center rounded-lg bg-slate-950/20 px-2 py-0.5 text-[11px] font-bold text-white/95">
                          {ROLE_LABELS[user.role]}
                        </span>
                      </div>
                    </div>
                  </Link>

                  {/* 3 ô chỉ số nổi bật: Điểm · Chuỗi · Xu Chăm */}
                  <div
                    data-testid="mobile-account-stats"
                    className="relative z-10 mt-3.5 grid grid-cols-3 gap-2"
                  >
                    <div className="rounded-2xl border border-white/25 bg-white/15 px-2 py-2 text-center backdrop-blur-xs">
                      <div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wide text-white/90">
                        <Award className="h-3 w-3 shrink-0 text-sky-200" />
                        <span>{user.role === "STUDENT" ? "Điểm TB" : "Điểm"}</span>
                      </div>
                      <div className="mt-0.5 text-sm font-black tabular-nums text-white">
                        {user.role === "STUDENT"
                          ? user.averageScore !== null &&
                            user.averageScore !== undefined
                            ? `${user.averageScore.toLocaleString("vi-VN")}/10`
                            : "—"
                          : (user.diligencePoints ?? 0).toLocaleString("vi-VN")}
                      </div>
                    </div>

                    <div className="min-w-0 rounded-2xl border border-white/25 bg-white/15 px-1.5 py-2 text-center backdrop-blur-xs">
                      <div className="inline-flex items-center justify-center gap-1 whitespace-nowrap text-[10px] font-bold uppercase tracking-wide text-white/90">
                        <Flame className="h-3 w-3 shrink-0 text-amber-200" />
                        <span>Chuỗi học</span>
                      </div>
                      <div className="mt-0.5 whitespace-nowrap text-xs font-black tabular-nums text-white sm:text-sm">
                        {(user.currentStreak ?? 0).toLocaleString("vi-VN")} ngày
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/25 bg-white/15 px-2 py-2 text-center backdrop-blur-xs">
                      <div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wide text-white/90">
                        <Coins className="h-3 w-3 shrink-0 text-yellow-200" />
                        <span>Xu Chăm</span>
                      </div>
                      <div className="mt-0.5 text-sm font-black tabular-nums text-white">
                        {(user.availableCoins ?? 0).toLocaleString("vi-VN")}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Danh sách mục chức năng */}
                <div className="p-3 space-y-2.5">
                  {user.role === "STUDENT" ? (
                    <div className="space-y-2">
                      <div>
                        <div className="px-2 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                          Học tập
                        </div>
                        <div className="space-y-0.5">
                          <Link
                            href="/student/profile"
                            prefetch={true}
                            role="menuitem"
                            onPointerDown={() => router.prefetch("/student/profile")}
                            onClick={() => setMobileAccountForPath(null)}
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                              pathname === "/student/profile"
                                ? "bg-blue-50 text-blue-700"
                                : "text-slate-700 hover:bg-blue-50 hover:text-blue-700 active:bg-blue-50"
                            }`}
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                              <UserCircle2 className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 truncate">Trang cá nhân &amp; cài đặt</span>
                          </Link>
                          <Link
                            href="/student/history"
                            prefetch={true}
                            role="menuitem"
                            onPointerDown={() => router.prefetch("/student/history")}
                            onClick={() => setMobileAccountForPath(null)}
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                              pathname === "/student/history"
                                ? "bg-blue-50 text-blue-700"
                                : "text-slate-700 hover:bg-blue-50 hover:text-blue-700 active:bg-blue-50"
                            }`}
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                              <History className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 truncate">Nhật ký bài làm</span>
                          </Link>
                          <Link
                            href="/leaderboard"
                            prefetch={true}
                            role="menuitem"
                            onPointerDown={() => router.prefetch("/leaderboard")}
                            onClick={() => setMobileAccountForPath(null)}
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                              pathname === "/leaderboard"
                                ? "bg-amber-50 text-amber-800"
                                : "text-slate-700 hover:bg-amber-50 hover:text-amber-800 active:bg-amber-50"
                            }`}
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                              <Crown className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 truncate">Bảng Phong Thần</span>
                          </Link>
                        </div>
                      </div>

                      <div className="border-t border-slate-100 pt-2">
                        <div className="px-2 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                          Hỗ trợ
                        </div>
                        <div className="space-y-0.5">
                          <Link
                            href="/feedback"
                            prefetch={true}
                            role="menuitem"
                            onPointerDown={() => router.prefetch("/feedback")}
                            onClick={() => setMobileAccountForPath(null)}
                            className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                              liveUnreadFeedbackCount > 0
                                ? "text-red-700 hover:bg-red-50 active:bg-red-50"
                                : pathname === "/feedback"
                                ? "bg-blue-50 text-blue-700"
                                : "text-slate-700 hover:bg-blue-50 hover:text-blue-700 active:bg-blue-50"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 truncate">Góp ý &amp; phản hồi</span>
                            </span>
                            {liveUnreadFeedbackCount > 0 && (
                              <span
                                data-testid="mobile-account-badge-feedback"
                                aria-label={`${liveUnreadFeedbackCount} phản hồi chưa đọc`}
                                className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[10.5px] font-extrabold leading-none text-white tabular-nums whitespace-nowrap"
                              >
                                {formatCornerBadgeCount(liveUnreadFeedbackCount)}
                              </span>
                            )}
                          </Link>
                          <Link
                            href="/study-method"
                            prefetch={true}
                            role="menuitem"
                            onPointerDown={() => router.prefetch("/study-method")}
                            onClick={() => setMobileAccountForPath(null)}
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                              pathname === "/study-method"
                                ? "bg-blue-50 text-blue-700"
                                : "text-slate-700 hover:bg-blue-50 hover:text-blue-700 active:bg-blue-50"
                            }`}
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
                              <BookOpen className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 truncate">Cách học</span>
                          </Link>
                          <Link
                            href="/media"
                            prefetch={true}
                            role="menuitem"
                            onPointerDown={() => router.prefetch("/media")}
                            onClick={() => setMobileAccountForPath(null)}
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                              pathname === "/media"
                                ? "bg-blue-50 text-blue-700"
                                : "text-slate-700 hover:bg-blue-50 hover:text-blue-700 active:bg-blue-50"
                            }`}
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pink-100 text-pink-700">
                              <Film className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 truncate">Link giải trí</span>
                          </Link>
                        </div>
                      </div>
                    </div>
                  ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {mobileAccountActions.map((item) => {
                      const countText = formatCornerBadgeCount(item.badgeCount);
                      const isItemActive =
                        item.href &&
                        (pathname === item.href.split("#")[0] ||
                          (item.href !== "/" &&
                            pathname.startsWith(`${item.href.split("#")[0]}/`)));

                      const iconBadgeCls = MOBILE_ICON_TONE_CLASSES[item.iconTone];

                      const content = (
                        <>
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconBadgeCls}`}
                            >
                              {renderMobileAccountIcon(item.icon, "h-4 w-4")}
                            </span>
                            <span className="min-w-0 break-words text-left text-xs font-bold leading-snug text-slate-800">
                              {item.label}
                            </span>
                          </span>
                          {countText ? (
                            <span
                              data-testid={`mobile-account-badge-${item.key}`}
                              aria-label={`${item.badgeCount} mục chưa đọc`}
                              className="inline-flex h-5 min-w-[22px] shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-extrabold leading-none text-white tabular-nums shadow-xs whitespace-nowrap"
                            >
                              {countText}
                            </span>
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                          )}
                        </>
                      );

                      const baseClass = `flex min-h-[48px] w-full items-center justify-between gap-1.5 rounded-2xl border px-2.5 py-2 transition-all active:scale-[0.98] ${
                        item.badgeCount && item.badgeCount > 0
                          ? "border-red-200 bg-red-50/70 hover:bg-red-50"
                          : isItemActive
                          ? "border-blue-300 bg-blue-50/80 ring-1 ring-blue-200"
                          : "border-slate-200/90 bg-slate-50/75 hover:border-blue-200 hover:bg-blue-50/40"
                      }`;

                      if (item.href) {
                        return (
                          <Link
                            key={item.key}
                            href={item.href}
                            prefetch={true}
                            onPointerDown={() => router.prefetch(item.href!.split("#")[0])}
                            onClick={() => {
                              setMobileAccountForPath(null);
                            }}
                            className={baseClass}
                          >
                            {content}
                          </Link>
                        );
                      }

                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={item.onClick}
                          className={baseClass}
                        >
                          {content}
                        </button>
                      );
                    })}
                  </div>
                  )}
                </div>
              </div>
            ) : null}

            <div className="px-3.5 pb-3.5 space-y-3">
            {/* Giao diện Sáng / Tối / Bảo vệ mắt (chỉ GV/Admin; học sinh đổi trực tiếp qua icon giao diện trên header) */}
            {colorThemeEnabled && user.role !== "STUDENT" && (
              <div className="border-t border-slate-100 pt-2.5">
                <div className="mb-1.5 px-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Giao diện
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      {
                        mode: "LIGHT" as ColorThemeMode,
                        label: "Sáng",
                        Icon: Sun,
                        iconCls: "bg-amber-100 text-amber-600",
                      },
                      {
                        mode: "DARK" as ColorThemeMode,
                        label: "Tối",
                        Icon: Moon,
                        iconCls: "bg-indigo-100 text-indigo-700",
                      },
                      {
                        mode: "EYE_CARE" as ColorThemeMode,
                        label: "Bảo vệ mắt",
                        Icon: Eye,
                        iconCls: "bg-emerald-100 text-emerald-700",
                      },
                    ] as const
                  ).map(({ mode, label, Icon, iconCls }) => {
                    const active = theme === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setTheme(mode, {
                            x:
                              e.clientX > 0
                                ? e.clientX
                                : rect.left + rect.width / 2,
                            y:
                              e.clientY > 0
                                ? e.clientY
                                : rect.top + rect.height / 2,
                          });
                        }}
                        className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border px-1.5 py-2 text-center text-[11px] font-bold leading-tight transition-all active:scale-[0.97] ${
                          active
                            ? "border-blue-400 bg-blue-50 text-blue-700 ring-1 ring-blue-300 shadow-2xs"
                            : "border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-blue-50/60"
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-lg ${iconCls}`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                        </span>
                        <span className="break-words">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Đăng xuất */}
            {user && (
              <div className="border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={handleLogout}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-extrabold text-red-600 transition-colors hover:bg-red-100 active:scale-[0.98] disabled:opacity-50"
                >
                  {loggingOut ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  ) : (
                    <LogOut className="h-4 w-4 shrink-0" />
                  )}
                  <span>{loggingOut ? "Đang xử lý..." : "Đăng xuất"}</span>
                </button>
              </div>
            )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>

    {/* Thanh điều hướng cố định phía dưới trên điện thoại (< lg), chỉ hiện khi đã đăng nhập, ẩn trên laptop */}
    {user && mobileBottomTabs.length > 0 && (
    <nav
      aria-label="Thanh điều hướng điện thoại"
      data-testid="mobile-bottom-nav"
      data-pet-avoid="true"
      className="fbu-bottom-nav no-print fixed inset-x-0 bottom-0 z-40 w-full max-w-[100vw] border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-4px_20px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 items-stretch">
        {mobileBottomTabs.map((tab) => {
          const isActive = isMobileBottomTabActive(
            pathname,
            tab,
            mobileAccountOpen,
            mobileBottomTabs
          );
          const isPending =
            !isActive &&
            Boolean(tab.href) &&
            pendingNav?.fromPath === pathname &&
            pendingNav?.href === tab.href;
          const badgeText = formatCornerBadgeCount(tab.badge);
          const isCenter = Boolean(tab.isCenterHighlight);
          const itemClasses = `relative flex min-h-[62px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 transition-colors active:scale-[0.96] overflow-visible focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            isActive
              ? "text-blue-700 font-bold"
              : isPending
              ? "text-blue-600 font-semibold opacity-80"
              : "text-slate-600 font-semibold hover:text-blue-700"
          }`;

          const iconBlock = isCenter ? (
            <span
              className={`relative -mt-3.5 inline-flex h-11 w-11 items-center justify-center rounded-2xl shadow-md ring-2 transition-all duration-150 ${
                isActive
                  ? "bg-blue-700 bg-gradient-to-br from-blue-600 to-indigo-700 text-white ring-[var(--fbu-card-bg,#ffffff)] shadow-blue-600/35 scale-[1.04]"
                  : "bg-blue-100 text-blue-700 ring-[var(--fbu-card-bg,#ffffff)] outline outline-1 outline-blue-300/80 shadow-blue-200/60"
              }`}
            >
              {renderMobileBottomIcon(tab.icon, "h-[21px] w-[21px] shrink-0")}
            </span>
          ) : (
            <span
              className={`relative inline-flex h-7 w-10 items-center justify-center rounded-full overflow-visible transition-colors ${
                isActive ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200/70" : ""
              }`}
            >
              {renderMobileBottomIcon(tab.icon, "h-[19px] w-[19px] shrink-0")}
            </span>
          );

          const cornerBadge = badgeText ? (
            <span
              data-testid={`mobile-bottom-badge-${tab.key}`}
              aria-label={`${tab.badge} mục cần chú ý`}
              className={`fbu-inbox-badge-pop pointer-events-none select-none absolute top-1 right-0.5 z-20 inline-flex h-[16px] min-h-[16px] items-center justify-center rounded-full bg-red-600 text-[10px] font-extrabold leading-none text-white tabular-nums ring-1.5 ring-[var(--fbu-card-bg,#ffffff)] shadow-sm whitespace-nowrap ${
                badgeText.length >= 3
                  ? "min-w-[22px] px-1"
                  : badgeText.length === 2
                  ? "min-w-[19px] px-1"
                  : "w-[16px] min-w-[16px] px-0.5"
              }`}
            >
              {badgeText}
            </span>
          ) : null;

          const labelBlock = (
            <span
              className={`max-w-full px-0.5 text-center leading-[1.15] break-words ${
                isCenter
                  ? "text-[11px] font-extrabold min-[390px]:text-[11.5px] sm:text-xs"
                  : "text-[10.5px] min-[390px]:text-[11px] sm:text-xs"
              }`}
            >
              {tab.label}
            </span>
          );

          if (tab.isAccountTrigger || !tab.href) {
            return (
              <button
                key={tab.key}
                type="button"
                data-testid={`mobile-bottom-tab-${tab.key}`}
                aria-expanded={mobileAccountOpen}
                aria-controls="fbu-mobile-account-sheet"
                onClick={() => {
                  setOpenForPath(null);
                  setToolsOpenForPath(null);
                  setMobileAccountForPath((prev) =>
                    prev === pathname ? null : pathname
                  );
                }}
                className={itemClasses}
              >
                {cornerBadge}
                {iconBlock}
                {labelBlock}
              </button>
            );
          }

          return (
            <Link
              key={tab.key}
              href={tab.href}
              prefetch={true}
              data-testid={`mobile-bottom-tab-${tab.key}`}
              onPointerDown={() => router.prefetch(tab.href!)}
              onClick={() => {
                setMobileAccountForPath(null);
                setOpenForPath(null);
                setToolsOpenForPath(null);
                if (pathname !== tab.href) {
                  setPendingNav({ href: tab.href!, fromPath: pathname });
                }
              }}
              className={itemClasses}
            >
              {cornerBadge}
              {iconBlock}
              {labelBlock}
            </Link>
          );
        })}
      </div>
    </nav>
    )}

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
