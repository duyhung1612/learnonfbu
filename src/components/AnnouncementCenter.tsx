"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  ExternalLink,
  Headphones,
  KeyRound,
  Lock,
  Megaphone,
  MessageSquare,
  Pin,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  getAnnouncementPriorityLabel,
  getAnnouncementTargetBadgeLabel,
  LOGIN_EPOCH_COOKIE,
  shouldAutoDisplayAnnouncement,
  type UserAnnouncementItem,
} from "@/lib/announcements";
import {
  computeUnifiedNavBadges,
  filterBellUserNotifications,
  type BellActionItem,
  type BellUserNotificationItem,
  type UnifiedNavBadgeSummary,
} from "@/lib/bell-notifications";
import { shouldHidePrimaryNavbar } from "./NavbarClient";
import { useScrollLock } from "@/lib/scroll-lock";
import { normalizeRoleTerminologyForDisplay } from "@/lib/role-terminology";
import { resolveNotificationTargetUrl } from "@/lib/notification-links";

interface AnnouncementContextValue {
  userId: string | null;
  items: UserAnnouncementItem[];
  actionItems: BellActionItem[];
  userNotifications: BellUserNotificationItem[];
  unreadCount: number;
  unreadAnnouncementCount: number;
  unreadFeedbackReplyCount: number;
  needsProfileCheck: boolean;
  userRole: string | null;
  badges: UnifiedNavBadgeSummary;
  bellOpen: boolean;
  setBellOpen: (open: boolean) => void;
  openAnnouncement: (item: UserAnnouncementItem) => void;
  markAsRead: (id: string, ack?: boolean) => Promise<void>;
  dismissUserNotification: (id: string) => Promise<void>;
  dismissAllUserNotifications: () => Promise<void>;
  dismissSessionItem: (id: string) => void;
  dismissedSessionIds: Set<string>;
}

const AnnouncementContext = createContext<AnnouncementContextValue | null>(null);

export function useAnnouncementBadges(): UnifiedNavBadgeSummary | null {
  const ctx = useContext(AnnouncementContext);
  return ctx?.badges ?? null;
}

export function useAnnouncementBellOpen(): boolean {
  const ctx = useContext(AnnouncementContext);
  return ctx?.bellOpen ?? false;
}

function readCookieValue(name: string): string {
  if (typeof document === "undefined") return "default";
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("=")) || "default";
  }
  return "default";
}

function getSessionDismissKey(userId: string, epoch: string): string {
  return `fbu_ann_dismissed:${userId}:${epoch}`;
}

function isActiveExamPath(pathname: string): boolean {
  return /^\/student\/attempts\/[^/]+$/.test(pathname);
}

function isAttemptResultPath(pathname: string): boolean {
  return /^\/student\/attempts\/[^/]+\/result\/?$/.test(pathname);
}

function isBypassModalPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/account/password" ||
    pathname === "/forbidden"
  );
}

function formatShortTimeVi(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function AnnouncementCtaLink({
  label,
  url,
  onClick,
  className,
}: {
  label: string;
  url: string;
  onClick?: () => void;
  className: string;
}) {
  if (isExternalUrl(url)) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        className={className}
      >
        <span>{label}</span>
        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
      </a>
    );
  }
  return (
    <Link href={url} onClick={onClick} className={className}>
      <span>{label}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
    </Link>
  );
}

export function AnnouncementProvider({
  userId,
  userRole,
  initialItems,
  initialUnreadFeedbackCount = 0,
  initialActionItems = [],
  initialUserNotifications = [],
  initialUnreadUserNotificationCount,
  needsProfileCheck = false,
  hasInProgressAttempt = false,
  children,
}: {
  userId: string | null;
  userRole: string | null;
  initialItems: UserAnnouncementItem[];
  initialUnreadFeedbackCount?: number;
  initialActionItems?: BellActionItem[];
  initialUserNotifications?: BellUserNotificationItem[];
  initialUnreadUserNotificationCount?: number;
  needsProfileCheck?: boolean;
  hasInProgressAttempt?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "";
  const [syncedUserId, setSyncedUserId] = useState<string | null>(userId);
  const initialFilteredUserNotifs = useMemo(
    () => filterBellUserNotifications(initialUserNotifications),
    [initialUserNotifications]
  );
  const resolvedInitialUnreadUserNotifCount =
    typeof initialUnreadUserNotificationCount === "number" &&
    Number.isFinite(initialUnreadUserNotificationCount) &&
    initialUnreadUserNotificationCount >= 0
      ? Math.max(
          Math.floor(initialUnreadUserNotificationCount),
          initialFilteredUserNotifs.length
        )
      : initialFilteredUserNotifs.length;
  const initialActionItemsKey = useMemo(
    () =>
      initialActionItems
        .map((a) => `${a.id}:${a.count}`)
        .join("|"),
    [initialActionItems]
  );
  const [syncedInitialItems, setSyncedInitialItems] =
    useState<UserAnnouncementItem[]>(initialItems);
  const [syncedActionItemsKey, setSyncedActionItemsKey] = useState<string>(
    initialActionItemsKey
  );
  const [syncedUserNotifsProp, setSyncedUserNotifsProp] = useState<
    BellUserNotificationItem[]
  >(initialUserNotifications);
  const [syncedUnreadUserNotifCountProp, setSyncedUnreadUserNotifCountProp] =
    useState<number>(resolvedInitialUnreadUserNotifCount);
  const [syncedFeedbackProp, setSyncedFeedbackProp] = useState(
    initialUnreadFeedbackCount
  );
  const [items, setItems] = useState<UserAnnouncementItem[]>(initialItems);
  const [actionItems, setActionItems] =
    useState<BellActionItem[]>(initialActionItems);
  const [userNotifications, setUserNotifications] = useState<
    BellUserNotificationItem[]
  >(() => initialFilteredUserNotifs);
  const [unreadUserNotificationCount, setUnreadUserNotificationCount] =
    useState<number>(resolvedInitialUnreadUserNotifCount);
  const [unreadFeedbackCount, setUnreadFeedbackCount] = useState(
    initialUnreadFeedbackCount
  );
  const [bellOpenForPath, setBellOpenForPath] = useState<string | null>(null);
  const [manualModalItem, setManualModalItem] =
    useState<UserAnnouncementItem | null>(null);
  const [closedAutoModalIds, setClosedAutoModalIds] = useState<Set<string>>(
    () => new Set()
  );
  const [dismissedSessionIds, setDismissedSessionIds] = useState<Set<string>>(
    () => new Set()
  );
  const [attemptClearedForUser, setAttemptClearedForUser] = useState<
    string | null
  >(null);
  const [profileCheckCleared, setProfileCheckCleared] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const readingInFlightRef = useRef<Set<string>>(new Set());
  const autoMarkedReadRef = useRef<Set<string>>(new Set());
  const dismissedBellIdsRef = useRef<Set<string>>(new Set());
  const lastLiveActionSyncAtRef = useRef<number>(0);

  const bellOpen = bellOpenForPath === pathname;
  const setBellOpen = useCallback(
    (open: boolean) => {
      setBellOpenForPath(open ? pathname : null);
    },
    [pathname]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("fbu-bell-open-changed", { detail: { open: bellOpen } })
    );
  }, [bellOpen]);

  // Đồng bộ prop từ SSR khi đổi tài khoản hoặc tải lại trang (chỉ ghi đè khi giá trị thực sự đổi để tránh nhảy số)
  if (syncedFeedbackProp !== initialUnreadFeedbackCount) {
    setSyncedFeedbackProp(initialUnreadFeedbackCount);
    setUnreadFeedbackCount(initialUnreadFeedbackCount);
  }
  if (syncedUserId !== userId) {
    setSyncedUserId(userId);
    setSyncedInitialItems(initialItems);
    setSyncedActionItemsKey(initialActionItemsKey);
    setSyncedUserNotifsProp(initialUserNotifications);
    setSyncedUnreadUserNotifCountProp(resolvedInitialUnreadUserNotifCount);
    setItems(initialItems);
    setActionItems(initialActionItems);
    setUserNotifications(initialFilteredUserNotifs);
    setUnreadUserNotificationCount(resolvedInitialUnreadUserNotifCount);
    setBellOpenForPath(null);
    setManualModalItem(null);
    setClosedAutoModalIds(new Set());
    setDismissedSessionIds(new Set());
    setProfileCheckCleared(false);
  } else {
    if (syncedInitialItems !== initialItems) {
      setSyncedInitialItems(initialItems);
      setItems(initialItems);
    }
    if (syncedActionItemsKey !== initialActionItemsKey) {
      setSyncedActionItemsKey(initialActionItemsKey);
      setActionItems(initialActionItems);
    }
    if (syncedUserNotifsProp !== initialUserNotifications) {
      setSyncedUserNotifsProp(initialUserNotifications);
      setUserNotifications(initialFilteredUserNotifs);
    }
    if (syncedUnreadUserNotifCountProp !== resolvedInitialUnreadUserNotifCount) {
      setSyncedUnreadUserNotifCountProp(resolvedInitialUnreadUserNotifCount);
      setUnreadUserNotificationCount(resolvedInitialUnreadUserNotifCount);
    }
  }

  // Nạp danh sách thông báo đã tạm ẩn trong phiên đăng nhập hiện tại
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (!userId || typeof window === "undefined") {
        setDismissedSessionIds(new Set());
        return;
      }
      try {
        const epoch = readCookieValue(LOGIN_EPOCH_COOKIE);
        const raw = window.sessionStorage.getItem(
          getSessionDismissKey(userId, epoch)
        );
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            setDismissedSessionIds(
              new Set(arr.filter((v): v is string => typeof v === "string"))
            );
            return;
          }
        }
      } catch {
        // ignore storage errors
      }
      setDismissedSessionIds(new Set());
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const dismissSessionItem = useCallback(
    (id: string) => {
      setDismissedSessionIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        if (userId && typeof window !== "undefined") {
          try {
            const epoch = readCookieValue(LOGIN_EPOCH_COOKIE);
            window.sessionStorage.setItem(
              getSessionDismissKey(userId, epoch),
              JSON.stringify(Array.from(next))
            );
          } catch {
            // ignore storage errors
          }
        }
        return next;
      });
    },
    [userId]
  );

  // Làm sạch bộ đệm ID đã đánh dấu đọc khi đổi user hoặc nhận tổng mới từ server
  useEffect(() => {
    dismissedBellIdsRef.current = new Set();
  }, [userId, resolvedInitialUnreadUserNotifCount]);

  // Nhận cập nhật thụ động từ lần gọi /api/notifications sẵn có hoặc BellSummarySync sau SSR/mutation (0 polling)
  useEffect(() => {
    const onNotifUpdated = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          issuedAt?: number;
          announcements?: UserAnnouncementItem[];
          unreadFeedbackReplyCount?: number;
          unreadPersonalNotificationCount?: number;
          bellActionItems?: BellActionItem[];
          notifications?: BellUserNotificationItem[];
        }>
      )?.detail;
      const incomingIssuedAt =
        typeof detail?.issuedAt === "number" && Number.isFinite(detail.issuedAt)
          ? detail.issuedAt
          : Date.now();
      if (incomingIssuedAt < lastLiveActionSyncAtRef.current) {
        return;
      }
      if (typeof detail?.unreadFeedbackReplyCount === "number") {
        setUnreadFeedbackCount(detail.unreadFeedbackReplyCount);
      }
      if (Array.isArray(detail?.announcements)) {
        setItems(detail.announcements);
      }
      if (Array.isArray(detail?.bellActionItems)) {
        lastLiveActionSyncAtRef.current = incomingIssuedAt;
        setActionItems(detail.bellActionItems);
      }
      if (Array.isArray(detail?.notifications)) {
        const filtered = filterBellUserNotifications(detail.notifications);
        setUserNotifications(filtered);
        if (typeof detail.unreadPersonalNotificationCount === "number") {
          dismissedBellIdsRef.current = new Set();
          setUnreadUserNotificationCount(
            Math.max(
              Math.floor(detail.unreadPersonalNotificationCount),
              filtered.length
            )
          );
        } else {
          dismissedBellIdsRef.current = new Set();
          setUnreadUserNotificationCount(filtered.length);
        }
      } else if (typeof detail?.unreadPersonalNotificationCount === "number") {
        dismissedBellIdsRef.current = new Set();
        setUnreadUserNotificationCount(
          Math.max(0, Math.floor(detail.unreadPersonalNotificationCount))
        );
      }
    };
    const onNotifDismissed = (event: Event) => {
      const detail = (
        event as CustomEvent<{ id?: string; countedInBell?: boolean }>
      )?.detail;
      const id = detail?.id;
      if (typeof id !== "string" || !id) return;
      setUserNotifications((prev) => prev.filter((item) => item.id !== id));
      if (detail?.countedInBell !== false && !dismissedBellIdsRef.current.has(id)) {
        dismissedBellIdsRef.current.add(id);
        setUnreadUserNotificationCount((prev) => Math.max(0, prev - 1));
      }
    };
    const onNotifReadAll = () => {
      dismissedBellIdsRef.current = new Set();
      setUserNotifications([]);
      setUnreadUserNotificationCount(0);
    };
    const onAnnouncementRead = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          id?: string;
          readAt?: string | null;
          ackedAt?: string | null;
          ack?: boolean;
        }>
      )?.detail;
      const id = detail?.id;
      if (!id) return;
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const nextReadAt = detail.readAt ?? item.readAt ?? nowIso;
          const nextAckedAt = detail.ack
            ? detail.ackedAt ?? item.ackedAt ?? nowIso
            : item.ackedAt;
          return {
            ...item,
            readAt: nextReadAt,
            ackedAt: nextAckedAt,
            isUnread: item.requireAck ? !nextAckedAt : !nextReadAt,
          };
        })
      );
    };
    const onAttemptSubmitted = () => {
      if (userId) setAttemptClearedForUser(userId);
    };
    const onProfileCompleted = () => {
      setProfileCheckCleared(true);
    };
    const onOpenBell = () => {
      setBellOpen(true);
    };
    window.addEventListener("fbu-notifications-updated", onNotifUpdated);
    window.addEventListener("fbu-notification-dismissed", onNotifDismissed);
    window.addEventListener("fbu-notification-read-all", onNotifReadAll);
    window.addEventListener("fbu-announcement-read", onAnnouncementRead);
    window.addEventListener("fbu-attempt-submitted", onAttemptSubmitted);
    window.addEventListener("fbu-profile-review-completed", onProfileCompleted);
    window.addEventListener("fbu-open-notification-bell", onOpenBell);
    return () => {
      window.removeEventListener("fbu-notifications-updated", onNotifUpdated);
      window.removeEventListener("fbu-notification-dismissed", onNotifDismissed);
      window.removeEventListener("fbu-notification-read-all", onNotifReadAll);
      window.removeEventListener("fbu-announcement-read", onAnnouncementRead);
      window.removeEventListener("fbu-attempt-submitted", onAttemptSubmitted);
      window.removeEventListener(
        "fbu-profile-review-completed",
        onProfileCompleted
      );
      window.removeEventListener("fbu-open-notification-bell", onOpenBell);
    };
  }, [userId, setBellOpen]);

  const dismissUserNotification = useCallback(
    async (id: string) => {
      if (!userId || !id) return;
      let removed: BellUserNotificationItem | undefined;
      setUserNotifications((prev) => {
        removed = prev.find((n) => n.id === id);
        return prev.filter((n) => n.id !== id);
      });
      const alreadyDismissed = dismissedBellIdsRef.current.has(id);
      if (!alreadyDismissed) {
        dismissedBellIdsRef.current.add(id);
        setUnreadUserNotificationCount((prev) => Math.max(0, prev - 1));
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-notification-dismissed", {
            detail: { id, countedInBell: true },
          })
        );
      }
      try {
        const res = await fetch(
          `/api/notifications/${encodeURIComponent(id)}/dismiss`,
          {
            method: "PATCH",
            credentials: "same-origin",
            keepalive: true,
          }
        );
        if (!res.ok) throw new Error("DISMISS_FAILED");
      } catch {
        if (!alreadyDismissed) {
          dismissedBellIdsRef.current.delete(id);
          setUnreadUserNotificationCount((prev) => prev + 1);
        }
        if (removed) {
          setUserNotifications((prev) =>
            prev.some((n) => n.id === id) ? prev : [removed!, ...prev]
          );
        }
      }
    },
    [userId]
  );

  const dismissAllUserNotifications = useCallback(async () => {
    if (!userId || unreadUserNotificationCount === 0) return;
    const targets = [...userNotifications];
    const prevCount = unreadUserNotificationCount;
    dismissedBellIdsRef.current = new Set();
    setUserNotifications([]);
    setUnreadUserNotificationCount(0);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("fbu-notification-read-all"));
    }
    try {
      const res = await fetch("/api/notifications/read-all", {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
      });
      if (!res.ok) throw new Error("READ_ALL_FAILED");
    } catch {
      setUserNotifications(targets);
      setUnreadUserNotificationCount(prevCount);
    }
  }, [userId, userNotifications, unreadUserNotificationCount]);

  const markAsRead = useCallback(
    async (id: string, ack = false) => {
      if (!userId) return;
      const key = `${id}:${ack ? "ack" : "read"}`;
      if (readingInFlightRef.current.has(key)) return;
      readingInFlightRef.current.add(key);
      if (ack) setBusyId(id);

      try {
        const res = await fetch(
          `/api/announcements/${encodeURIComponent(id)}/read`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ ack }),
          }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          readAt?: string | null;
          ackedAt?: string | null;
        };
        setItems((prev) =>
          prev.map((item) => {
            if (item.id !== id) return item;
            const nextReadAt = data.readAt ?? item.readAt ?? new Date().toISOString();
            const nextAckedAt = ack
              ? data.ackedAt ?? item.ackedAt ?? new Date().toISOString()
              : item.ackedAt;
            return {
              ...item,
              readAt: nextReadAt,
              ackedAt: nextAckedAt,
              isUnread: item.requireAck ? !nextAckedAt : !nextReadAt,
            };
          })
        );
        setManualModalItem((prev) => {
          if (!prev || prev.id !== id) return prev;
          const nextReadAt = data.readAt ?? prev.readAt ?? new Date().toISOString();
          const nextAckedAt = ack
            ? data.ackedAt ?? prev.ackedAt ?? new Date().toISOString()
            : prev.ackedAt;
          return {
            ...prev,
            readAt: nextReadAt,
            ackedAt: nextAckedAt,
            isUnread: prev.requireAck ? !nextAckedAt : !nextReadAt,
          };
        });
      } catch {
        // giữ nguyên trạng thái nếu mạng chập chờn
      } finally {
        readingInFlightRef.current.delete(key);
        if (ack) setBusyId(null);
      }
    },
    [userId]
  );

  const openAnnouncement = useCallback(
    (item: UserAnnouncementItem) => {
      setBellOpenForPath(null);
      setManualModalItem(item);
      if (!item.readAt) {
        void markAsRead(item.id, false);
      }
    },
    [markAsRead]
  );

  const effectiveNeedsProfileCheck =
    needsProfileCheck && !profileCheckCleared;
  const isStudentBlockingProfileCheck =
    userRole === "STUDENT" && effectiveNeedsProfileCheck;

  const isInProgressBlocked =
    isActiveExamPath(pathname) ||
    (userRole === "STUDENT" &&
      hasInProgressAttempt &&
      attemptClearedForUser !== userId &&
      !isAttemptResultPath(pathname));

  // Tự mở hộp nổi bật cho thông báo displayMode = MODAL (tránh chồng lên lúc làm bài hoặc kiểm tra thông tin bắt buộc)
  const autoModalCandidate = useMemo(() => {
    if (!userId || isInProgressBlocked || isBypassModalPath(pathname)) {
      return null;
    }
    if (isStudentBlockingProfileCheck) return null;
    return (
      items.find(
        (item) =>
          item.displayMode === "MODAL" &&
          !closedAutoModalIds.has(item.id) &&
          shouldAutoDisplayAnnouncement(item, dismissedSessionIds, item.id)
      ) ?? null
    );
  }, [
    userId,
    isInProgressBlocked,
    pathname,
    isStudentBlockingProfileCheck,
    items,
    closedAutoModalIds,
    dismissedSessionIds,
  ]);

  const activeModalItem = manualModalItem ?? autoModalCandidate;

  useEffect(() => {
    if (!autoModalCandidate || autoModalCandidate.readAt) return;
    if (autoMarkedReadRef.current.has(autoModalCandidate.id)) return;
    autoMarkedReadRef.current.add(autoModalCandidate.id);
    void markAsRead(autoModalCandidate.id, false);
  }, [autoModalCandidate, markAsRead]);

  const unreadAnnouncementCount = useMemo(() => {
    return items.filter((i) => i.isUnread).length;
  }, [items]);

  const unreadCount = useMemo(() => {
    return unreadAnnouncementCount + (effectiveNeedsProfileCheck ? 1 : 0);
  }, [unreadAnnouncementCount, effectiveNeedsProfileCheck]);

  const badges = useMemo<UnifiedNavBadgeSummary>(
    () =>
      computeUnifiedNavBadges({
        role: userRole,
        actionItems,
        unreadAnnouncementCount,
        userNotificationCount: unreadUserNotificationCount,
        unreadFeedbackReplyCount: unreadFeedbackCount,
        needsProfileCheck: effectiveNeedsProfileCheck,
      }),
    [
      userRole,
      actionItems,
      unreadAnnouncementCount,
      unreadUserNotificationCount,
      unreadFeedbackCount,
      effectiveNeedsProfileCheck,
    ]
  );

  const closeModal = useCallback(() => {
    if (!activeModalItem) return;
    // Bắt buộc bấm "Đã hiểu" mới tắt đối với thông báo requireAck chưa xác nhận
    if (activeModalItem.requireAck && !activeModalItem.ackedAt) {
      return;
    }
    setClosedAutoModalIds((prev) => {
      const next = new Set(prev);
      next.add(activeModalItem.id);
      return next;
    });
    if (activeModalItem.frequency !== "ONCE") {
      dismissSessionItem(activeModalItem.id);
    }
    setManualModalItem(null);
  }, [activeModalItem, dismissSessionItem]);

  useEffect(() => {
    if (!activeModalItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!activeModalItem.requireAck || activeModalItem.ackedAt) {
          closeModal();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeModalItem, closeModal]);

  const handleAckModal = useCallback(async () => {
    if (!activeModalItem) return;
    const targetId = activeModalItem.id;
    await markAsRead(targetId, true);
    setClosedAutoModalIds((prev) => {
      const next = new Set(prev);
      next.add(targetId);
      return next;
    });
    dismissSessionItem(targetId);
    setManualModalItem(null);
  }, [activeModalItem, markAsRead, dismissSessionItem]);

  const ctxValue = useMemo<AnnouncementContextValue>(
    () => ({
      userId,
      items,
      actionItems,
      userNotifications,
      unreadCount,
      unreadAnnouncementCount,
      unreadFeedbackReplyCount: unreadFeedbackCount,
      needsProfileCheck: effectiveNeedsProfileCheck,
      userRole,
      badges,
      bellOpen,
      setBellOpen,
      openAnnouncement,
      markAsRead,
      dismissUserNotification,
      dismissAllUserNotifications,
      dismissSessionItem,
      dismissedSessionIds,
    }),
    [
      userId,
      items,
      actionItems,
      userNotifications,
      unreadCount,
      unreadAnnouncementCount,
      unreadFeedbackCount,
      effectiveNeedsProfileCheck,
      userRole,
      badges,
      bellOpen,
      setBellOpen,
      openAnnouncement,
      markAsRead,
      dismissUserNotification,
      dismissAllUserNotifications,
      dismissSessionItem,
      dismissedSessionIds,
    ]
  );

  const modalLocked = Boolean(
    activeModalItem && activeModalItem.requireAck && !activeModalItem.ackedAt
  );
  const announcementModalOpen = Boolean(activeModalItem && !isInProgressBlocked);
  const announcementModalCardRef = useRef<HTMLDivElement | null>(null);

  useScrollLock(announcementModalOpen, {
    containerRef: announcementModalCardRef,
    onEscape: () => {
      if (!modalLocked) closeModal();
    },
  });

  return (
    <AnnouncementContext.Provider value={ctxValue}>
      {children}

      {announcementModalOpen && activeModalItem && (
        <div
          data-testid="announcement-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="announcement-modal-title"
          onClick={() => {
            if (!modalLocked) closeModal();
          }}
          className="fbu-modal-backdrop no-print fixed inset-0 z-[78] flex items-center justify-center overflow-hidden overscroll-contain bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs"
        >
          <div
            ref={announcementModalCardRef}
            data-testid="announcement-modal-card"
            data-scroll-lock-surface="true"
            onClick={(e) => e.stopPropagation()}
            className={`fbu-modal-panel w-full min-w-0 max-w-lg max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl border-2 bg-white p-5 sm:p-6 shadow-2xl space-y-4 ${
              activeModalItem.priority === "URGENT"
                ? "border-rose-300"
                : activeModalItem.priority === "IMPORTANT"
                ? "border-amber-300"
                : "border-blue-200"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    activeModalItem.priority === "URGENT"
                      ? "bg-rose-600 text-white"
                      : activeModalItem.priority === "IMPORTANT"
                      ? "bg-amber-500 text-white"
                      : "bg-blue-700 text-white"
                  }`}
                >
                  {activeModalItem.priority === "URGENT" ? (
                    <ShieldAlert className="h-5 w-5" />
                  ) : activeModalItem.priority === "IMPORTANT" ? (
                    <AlertTriangle className="h-5 w-5" />
                  ) : (
                    <Megaphone className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                        activeModalItem.priority === "URGENT"
                          ? "border-rose-300 bg-rose-50 text-rose-800"
                          : activeModalItem.priority === "IMPORTANT"
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-blue-200 bg-blue-50 text-blue-800"
                      }`}
                    >
                      {getAnnouncementPriorityLabel(activeModalItem.priority)}
                    </span>
                    {activeModalItem.isPinned && (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700">
                        <Pin className="h-2.5 w-2.5" />
                        Ghim
                      </span>
                    )}
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                      {getAnnouncementTargetBadgeLabel(activeModalItem)}
                    </span>
                  </div>
                  <h2
                    id="announcement-modal-title"
                    className="text-base font-extrabold leading-snug text-slate-900 break-words sm:text-lg"
                  >
                    {normalizeRoleTerminologyForDisplay(activeModalItem.title)}
                  </h2>
                </div>
              </div>

              {!modalLocked && (
                <button
                  type="button"
                  data-testid="announcement-modal-close-btn"
                  onClick={closeModal}
                  aria-label="Đóng thông báo"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="max-h-[45dvh] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm leading-relaxed text-slate-800 whitespace-pre-line break-words">
              {normalizeRoleTerminologyForDisplay(activeModalItem.content)}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>Đăng lúc: {formatShortTimeVi(activeModalItem.createdAt)}</span>
              {modalLocked && (
                <span className="font-semibold text-amber-800">
                  Vui lòng bấm “Đã hiểu” để đóng thông báo này
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {activeModalItem.ctaUrl && activeModalItem.ctaLabel && (
                <AnnouncementCtaLink
                  label={normalizeRoleTerminologyForDisplay(activeModalItem.ctaLabel)}
                  url={activeModalItem.ctaUrl}
                  onClick={() => {
                    void markAsRead(activeModalItem.id, activeModalItem.requireAck);
                    dismissSessionItem(activeModalItem.id);
                    setClosedAutoModalIds((prev) => {
                      const next = new Set(prev);
                      next.add(activeModalItem.id);
                      return next;
                    });
                    if (!modalLocked) closeModal();
                    else setManualModalItem(null);
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-800 sm:text-sm"
                />
              )}

              {(activeModalItem.requireAck ||
                (activeModalItem.frequency === "EVERY_LOGIN_UNTIL_ACK" &&
                  !activeModalItem.ackedAt)) && (
                <button
                  type="button"
                  disabled={busyId === activeModalItem.id}
                  data-testid="announcement-ack-btn"
                  onClick={() => void handleAckModal()}
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition disabled:opacity-60 sm:text-sm ${
                    activeModalItem.ctaUrl && activeModalItem.ctaLabel
                      ? "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    {busyId === activeModalItem.id ? "Đang lưu..." : "Đã hiểu"}
                  </span>
                </button>
              )}

              {!modalLocked &&
                activeModalItem.frequency !== "EVERY_LOGIN_UNTIL_ACK" && (
                  <button
                    type="button"
                    onClick={closeModal}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:text-sm"
                  >
                    Đóng
                  </button>
                )}
            </div>
          </div>
        </div>
      )}
    </AnnouncementContext.Provider>
  );
}

export function AnnouncementBannerStrip({
  hasInProgressAttempt = false,
  userRole = null,
}: {
  hasInProgressAttempt?: boolean;
  userRole?: string | null;
}) {
  const ctx = useContext(AnnouncementContext);
  const pathname = usePathname() || "";
  const [attemptCleared, setAttemptCleared] = useState(false);

  useEffect(() => {
    const onSubmitted = () => setAttemptCleared(true);
    window.addEventListener("fbu-attempt-submitted", onSubmitted);
    return () => window.removeEventListener("fbu-attempt-submitted", onSubmitted);
  }, []);

  if (!ctx || !ctx.userId || shouldHidePrimaryNavbar(pathname)) return null;
  if (
    isActiveExamPath(pathname) ||
    (userRole === "STUDENT" &&
      hasInProgressAttempt &&
      !attemptCleared &&
      !isAttemptResultPath(pathname))
  ) {
    return null;
  }

  const banners = ctx.items.filter(
    (item) =>
      item.displayMode === "BANNER" &&
      shouldAutoDisplayAnnouncement(item, ctx.dismissedSessionIds, item.id)
  );
  if (banners.length === 0) return null;

  const topBanner = banners[0];
  const canDismiss = !topBanner.requireAck || Boolean(topBanner.ackedAt);
  const toneCls =
    topBanner.priority === "URGENT"
      ? "border-rose-200 bg-rose-50 text-rose-950"
      : topBanner.priority === "IMPORTANT"
      ? "border-amber-200 bg-amber-50 text-amber-950"
      : "border-blue-200 bg-white text-slate-900";

  return (
    <div
      data-testid="announcement-banner-strip"
      role="status"
      className={`no-print border-b px-3 py-2 sm:px-5 ${toneCls}`}
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => ctx.openAnnouncement(topBanner)}
          className="flex min-w-0 flex-1 items-start gap-2 text-left sm:items-center"
        >
          <span
            className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full sm:mt-0 ${
              topBanner.priority === "URGENT"
                ? "bg-rose-600 text-white"
                : topBanner.priority === "IMPORTANT"
                ? "bg-amber-500 text-white"
                : "bg-blue-600 text-white"
            }`}
          >
            {topBanner.isPinned ? (
              <Pin className="h-3 w-3" />
            ) : (
              <Megaphone className="h-3 w-3" />
            )}
          </span>
          <span className="min-w-0 flex-1 text-xs leading-snug break-words sm:text-[13px]">
            <strong className="font-extrabold">
              {normalizeRoleTerminologyForDisplay(topBanner.title)}:{" "}
            </strong>
            <span className="opacity-90">
              {(() => {
                const normalizedBannerContent =
                  normalizeRoleTerminologyForDisplay(topBanner.content);
                return normalizedBannerContent.length > 140
                  ? `${normalizedBannerContent.slice(0, 140).trim()}…`
                  : normalizedBannerContent;
              })()}
            </span>
            {banners.length > 1 && (
              <span className="fbu-count-badge ml-1.5 inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-bold">
                +{banners.length - 1} thông báo
              </span>
            )}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {topBanner.ctaUrl && topBanner.ctaLabel ? (
            <AnnouncementCtaLink
              label={topBanner.ctaLabel}
              url={topBanner.ctaUrl}
              onClick={() =>
                void ctx.markAsRead(topBanner.id, topBanner.requireAck)
              }
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-bold text-white transition ${
                topBanner.priority === "URGENT"
                  ? "bg-rose-600 hover:bg-rose-700"
                  : topBanner.priority === "IMPORTANT"
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-blue-700 hover:bg-blue-800"
              }`}
            />
          ) : (
            <button
              type="button"
              onClick={() => ctx.openAnnouncement(topBanner)}
              className="rounded-lg border border-current/20 bg-white/80 px-2.5 py-1 text-[11.5px] font-bold transition hover:bg-white"
            >
              Xem chi tiết
            </button>
          )}

          {canDismiss ? (
            <button
              type="button"
              data-testid="announcement-banner-dismiss"
              onClick={() => {
                ctx.dismissSessionItem(topBanner.id);
                if (topBanner.frequency === "ONCE") {
                  void ctx.markAsRead(topBanner.id, false);
                }
              }}
              aria-label="Ẩn banner thông báo"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-current/15 bg-white/75 transition hover:bg-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void ctx.markAsRead(topBanner.id, true)}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11.5px] font-bold text-white hover:bg-emerald-700"
            >
              <Check className="h-3 w-3" />
              <span>Đã hiểu</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function NotificationBellButton() {
  const ctx = useContext(AnnouncementContext);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname() || "";
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobileViewport(mql.matches);
    sync();
    mql.addEventListener?.("change", sync);
    return () => mql.removeEventListener?.("change", sync);
  }, []);

  useScrollLock(Boolean(ctx?.bellOpen && isMobileViewport), {
    containerRef: panelRef,
    onEscape: () => ctx?.setBellOpen(false),
  });

  useEffect(() => {
    if (!ctx?.bellOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        ctx.setBellOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") ctx.setBellOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [ctx]);

  const totalBadge = ctx?.badges.bellTotal ?? 0;
  const prevTotalRef = useRef(totalBadge);
  const [bellShakeTick, setBellShakeTick] = useState(0);

  useEffect(() => {
    const prev = prevTotalRef.current;
    prevTotalRef.current = totalBadge;
    if (totalBadge > prev) {
      queueMicrotask(() => setBellShakeTick((t) => t + 1));
    }
  }, [totalBadge]);

  if (!ctx || !ctx.userId || shouldHidePrimaryNavbar(pathname)) {
    return null;
  }

  const badgeText = totalBadge > 99 ? "99+" : String(totalBadge);

  const renderActionIcon = (kind: BellActionItem["kind"]) => {
    switch (kind) {
      case "PENDING_ORDERS":
        return <ShoppingBag className="h-4 w-4" />;
      case "PENDING_ENROLLMENTS":
      case "STUDENT_PENDING_ENROLLMENTS":
        return <UserPlus className="h-4 w-4" />;
      case "NEW_FEEDBACK":
        return <MessageSquare className="h-4 w-4" />;
      case "NEW_SUPPORT":
        return <Headphones className="h-4 w-4" />;
      case "PENDING_USERS":
        return <Users className="h-4 w-4" />;
      case "PENDING_PASSWORD_RESETS":
        return <KeyRound className="h-4 w-4" />;
      case "TOEIC_ISSUES":
        return <Clock className="h-4 w-4" />;
      case "DUE_REVIEW":
        return <RotateCcw className="h-4 w-4" />;
    }
  };

  const getActionToneClasses = (tone: BellActionItem["tone"]) => {
    if (tone === "rose") {
      return {
        icon: "border-rose-200/80 bg-rose-50 text-rose-600",
        pill: "border-rose-200 bg-rose-50 text-rose-700",
      };
    }
    if (tone === "amber") {
      return {
        icon: "border-amber-200/80 bg-amber-50 text-amber-700",
        pill: "border-amber-200 bg-amber-50 text-amber-800",
      };
    }
    return {
      icon: "border-blue-200/80 bg-blue-50 text-blue-700",
      pill: "border-blue-200 bg-blue-50 text-blue-700",
    };
  };

  const renderUserNotifMeta = (type: string) => {
    if (type === "ADMIN_ANTI_CHEAT_LOCK") {
      return {
        icon: <ShieldAlert className="h-4 w-4" />,
        box: "border-rose-200/80 bg-rose-50 text-rose-600",
      };
    }
    if (type === "ACCOUNT_LOCKED") {
      return {
        icon: <Lock className="h-4 w-4" />,
        box: "border-rose-200/80 bg-rose-50 text-rose-600",
      };
    }
    if (type === "ACCOUNT_DELETED_TRASH" || type === "CLASS_REMOVED") {
      return {
        icon: <Trash2 className="h-4 w-4" />,
        box: "border-rose-200/80 bg-rose-50 text-rose-600",
      };
    }
    if (type === "PREMIUM_GRANTED") {
      return {
        icon: <Crown className="h-4 w-4" />,
        box: "border-amber-200/80 bg-amber-50 text-amber-600",
      };
    }
    if (type === "ADMIN_COIN_GIFT") {
      return {
        icon: <Bell className="h-4 w-4" />,
        box: "border-amber-200/80 bg-amber-50 text-amber-600",
      };
    }
    if (
      type === "ADMIN_PASSWORD_RESET_AUTO" ||
      type === "ADMIN_PASSWORD_RESET_MISMATCH"
    ) {
      return {
        icon: <KeyRound className="h-4 w-4" />,
        box: "border-blue-200/80 bg-blue-50 text-blue-700",
      };
    }
    if (type === "NEW_LEARNING_RESOURCE") {
      return {
        icon: <BookOpenCheck className="h-4 w-4" />,
        box: "border-amber-200/80 bg-amber-50 text-amber-700",
      };
    }
    if (
      type === "CLASS_ENROLLED" ||
      type === "ADMIN_GOOGLE_FORM_ADD_CLASS"
    ) {
      return {
        icon: <BookOpenCheck className="h-4 w-4" />,
        box: "border-emerald-200/80 bg-emerald-50 text-emerald-600",
      };
    }
    if (type === "TEACHER_STUDENT_STATUS_NOTICE") {
      return {
        icon: <Users className="h-4 w-4" />,
        box: "border-amber-200/80 bg-amber-50 text-amber-700",
      };
    }
    if (
      type === "ACCOUNT_UNLOCKED" ||
      type === "ACCOUNT_RESTORED" ||
      type === "ACCOUNT_APPROVED"
    ) {
      return {
        icon: <CheckCircle2 className="h-4 w-4" />,
        box: "border-emerald-200/80 bg-emerald-50 text-emerald-600",
      };
    }
    return {
      icon: <Bell className="h-4 w-4" />,
      box: "border-blue-200/80 bg-blue-50 text-blue-700",
    };
  };

  const hasActionGroup =
    ctx.actionItems.length > 0 ||
    ctx.needsProfileCheck ||
    ctx.unreadFeedbackReplyCount > 0;
  const hasUserGroup = ctx.userNotifications.length > 0;
  const hasAnnouncementGroup = ctx.items.length > 0;
  const groupCount =
    (hasActionGroup ? 1 : 0) +
    (hasUserGroup ? 1 : 0) +
    (hasAnnouncementGroup ? 1 : 0);
  const showSectionHeaders = groupCount > 1;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        data-testid="notification-bell-btn"
        onClick={() => ctx.setBellOpen(!ctx.bellOpen)}
        aria-expanded={ctx.bellOpen}
        aria-haspopup="dialog"
        aria-label={
          totalBadge > 0
            ? `Thông báo (${totalBadge} chưa đọc)`
            : "Mở hộp thông báo"
        }
        title="Thông báo"
        className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all duration-150 active:scale-[0.95] ${
          ctx.bellOpen
            ? "border-blue-300 bg-blue-50 text-blue-700 shadow-2xs"
            : totalBadge > 0
            ? "border-blue-200/90 bg-blue-50/70 text-blue-800 hover:bg-blue-100/70"
            : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50"
        }`}
      >
        <Bell
          key={bellShakeTick > 0 ? `bell-shake-${bellShakeTick}` : "bell-idle"}
          className={`h-4.5 w-4.5 ${bellShakeTick > 0 ? "fbu-bell-shake" : ""}`}
        />
        {totalBadge > 0 && (
          <span
            data-testid="notification-bell-badge"
            data-badge-total={totalBadge}
            className={`fbu-count-badge fbu-count-badge-corner pointer-events-none select-none absolute -top-1 -right-1.5 inline-flex h-[17px] items-center justify-center rounded-full text-[9.5px] font-bold leading-none tabular-nums ${
              badgeText.length >= 3
                ? "min-w-[22px] px-1"
                : badgeText.length === 2
                ? "min-w-[18px] px-1"
                : "w-[17px]"
            }`}
          >
            {badgeText}
          </span>
        )}
      </button>

      {ctx.bellOpen && (
        <div
          ref={panelRef}
          data-testid="notification-bell-panel"
          role="dialog"
          aria-label="Danh sách thông báo"
          className="fbu-popover fixed left-3 right-3 top-[4.15rem] z-[72] max-h-[min(75dvh,32rem)] overflow-hidden overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[24rem]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="h-4 w-4 shrink-0 text-blue-700" />
              <span className="truncate text-sm font-bold text-slate-900">
                Thông báo
              </span>
              {totalBadge > 0 && (
                <span className="fbu-count-badge inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
                  {totalBadge} mục
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {ctx.badges.unreadUserNotificationCount > 0 && (
                <button
                  type="button"
                  onClick={() => void ctx.dismissAllUserNotifications()}
                  className="rounded-lg px-2 py-1 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-50"
                >
                  Đọc hết tin ({ctx.badges.unreadUserNotificationCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => ctx.setBellOpen(false)}
                aria-label="Đóng danh sách thông báo"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="max-h-[calc(min(75dvh,32rem)-6.75rem)] overflow-y-auto divide-y divide-slate-100">
            {hasActionGroup && showSectionHeaders && (
              <div className="bg-slate-50/80 px-4 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                Cần xử lý
              </div>
            )}

            {ctx.actionItems.map((action) => {
              const tone = getActionToneClasses(action.tone);
              return (
                <Link
                  key={action.id}
                  href={action.href}
                  data-testid={`notification-bell-action-${action.id}`}
                  onClick={() => ctx.setBellOpen(false)}
                  className="flex items-start gap-3 bg-white px-4 py-3 transition-colors hover:bg-slate-50"
                >
                  <span
                    className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${tone.icon}`}
                  >
                    {renderActionIcon(action.kind)}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold leading-snug text-slate-900 break-words">
                        {normalizeRoleTerminologyForDisplay(action.title)}
                      </span>
                      <div className="flex shrink-0 items-center gap-1 pt-0.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-none tabular-nums ${tone.pill}`}
                        >
                          {action.count > 99 ? "99+" : action.count}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      </div>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-slate-600 break-words">
                      {normalizeRoleTerminologyForDisplay(action.description)}
                    </p>
                  </div>
                </Link>
              );
            })}

            {ctx.needsProfileCheck && (
              <Link
                href={
                  ctx.userRole === "STUDENT"
                    ? "/student/profile?review=1#personal-info-section"
                    : "/profile?review=1#personal-info-section"
                }
                onClick={() => ctx.setBellOpen(false)}
                className="flex items-start gap-3 bg-white px-4 py-3 transition-colors hover:bg-slate-50"
              >
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-blue-200/80 bg-blue-50 text-blue-700">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      Kiểm tra thông tin cá nhân
                    </span>
                    <span className="fbu-count-badge rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-none tabular-nums">
                      1
                    </span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-slate-600">
                    Vui lòng vào trang cá nhân để xác nhận họ tên, Gmail, ngành
                    học và SĐT Zalo.
                  </p>
                </div>
              </Link>
            )}

            {ctx.unreadFeedbackReplyCount > 0 && (
              <Link
                href="/feedback"
                onClick={() => ctx.setBellOpen(false)}
                className="flex items-start gap-3 bg-white px-4 py-3 transition-colors hover:bg-slate-50"
              >
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-rose-200/80 bg-rose-50 text-rose-600">
                  <MessageSquare className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      Có {ctx.unreadFeedbackReplyCount} phản hồi góp ý mới
                    </span>
                    <div className="flex shrink-0 items-center gap-1 pt-0.5">
                      <span className="fbu-count-badge rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-none tabular-nums">
                        {ctx.unreadFeedbackReplyCount > 99
                          ? "99+"
                          : ctx.unreadFeedbackReplyCount}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </div>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-slate-600">
                    Bấm để xem trả lời từ Giảng viên / Quản trị viên.
                  </p>
                </div>
              </Link>
            )}

            {hasUserGroup && showSectionHeaders && (
              <div className="bg-slate-50/80 px-4 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                Cập nhật gần đây
              </div>
            )}

            {ctx.userNotifications.map((notif) => {
              const meta = renderUserNotifMeta(notif.type);
              const targetHref = resolveNotificationTargetUrl(notif, ctx.userRole);
              const content = (
                <>
                  <span
                    className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${meta.box}`}
                  >
                    {meta.icon}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold leading-snug text-slate-900 break-words">
                        {normalizeRoleTerminologyForDisplay(notif.title)}
                      </span>
                      <span className="fbu-count-badge-dot mt-1 h-2 w-2 shrink-0 rounded-full" />
                    </div>
                    <p className="line-clamp-2 text-[11.5px] leading-relaxed text-slate-600 break-words">
                      {normalizeRoleTerminologyForDisplay(notif.message)}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500">
                      <span>{formatShortTimeVi(notif.createdAt)}</span>
                      {targetHref && (
                        <span className="font-semibold text-blue-700">
                          Xem chi tiết →
                        </span>
                      )}
                    </div>
                  </div>
                </>
              );
              return (
                <div
                  key={notif.id}
                  data-testid={`notification-bell-user-${notif.id}`}
                  className="flex items-start gap-2 bg-blue-50/25 pr-2.5 transition-colors hover:bg-slate-50"
                >
                  {targetHref ? (
                    <Link
                      href={targetHref}
                      onClick={() => {
                        ctx.setBellOpen(false);
                        void ctx.dismissUserNotification(notif.id);
                      }}
                      className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4"
                    >
                      {content}
                    </Link>
                  ) : (
                    <div className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4">
                      {content}
                    </div>
                  )}
                  <button
                    type="button"
                    aria-label="Đánh dấu đã đọc"
                    title="Đánh dấu đã đọc"
                    onClick={() => void ctx.dismissUserNotification(notif.id)}
                    className="mt-2.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}

            {ctx.badges.unreadUserNotificationCount >
              ctx.userNotifications.length && (
              <div className="bg-blue-50/40 px-4 py-2 text-[11px] font-medium text-blue-800">
                Còn{" "}
                <strong>
                  {ctx.badges.unreadUserNotificationCount -
                    ctx.userNotifications.length}
                </strong>{" "}
                thông báo chưa đọc khác — mở{" "}
                <Link
                  href="/notifications"
                  onClick={() => ctx.setBellOpen(false)}
                  className="font-bold underline"
                >
                  Tất cả thông báo
                </Link>{" "}
                để xem đủ.
              </div>
            )}

            {hasAnnouncementGroup && showSectionHeaders && (
              <div className="bg-slate-50/80 px-4 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                Thông báo chung
              </div>
            )}

            {ctx.items.length === 0 &&
            ctx.actionItems.length === 0 &&
            ctx.userNotifications.length === 0 &&
            !ctx.needsProfileCheck &&
            ctx.unreadFeedbackReplyCount === 0 ? (
              <div className="px-4 py-10 text-center space-y-1.5">
                <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-500" />
                <p className="text-xs font-semibold text-slate-600">
                  Hiện chưa có thông báo mới.
                </p>
              </div>
            ) : (
              ctx.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`notification-bell-item-${item.id}`}
                  onClick={() => ctx.openAnnouncement(item)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                    item.isUnread ? "bg-blue-50/25" : "bg-white"
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                      item.priority === "URGENT"
                        ? "border-rose-200/80 bg-rose-50 text-rose-600"
                        : item.priority === "IMPORTANT"
                        ? "border-amber-200/80 bg-amber-50 text-amber-700"
                        : "border-slate-200 bg-slate-50 text-blue-700"
                    }`}
                  >
                    {item.isPinned ? (
                      <Pin className="h-4 w-4" />
                    ) : (
                      <Megaphone className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-xs leading-snug break-words ${
                          item.isUnread
                            ? "font-bold text-slate-900"
                            : "font-semibold text-slate-700"
                        }`}
                      >
                        {normalizeRoleTerminologyForDisplay(item.title)}
                      </span>
                      {item.isUnread && (
                        <span
                          aria-label="Chưa đọc"
                          className="fbu-count-badge-dot mt-1 h-2 w-2 shrink-0 rounded-full"
                        />
                      )}
                    </div>
                    <p className="line-clamp-2 text-[11.5px] leading-relaxed text-slate-600 break-words">
                      {normalizeRoleTerminologyForDisplay(item.content)}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500">
                      <span>{formatShortTimeVi(item.createdAt)}</span>
                      <span>·</span>
                      <span>{getAnnouncementTargetBadgeLabel(item)}</span>
                      {item.requireAck && !item.ackedAt && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">
                          Cần xác nhận
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="border-t border-slate-100 bg-slate-50/90 px-3 py-2">
            <Link
              href="/notifications"
              data-testid="notification-bell-view-all"
              onClick={() => ctx.setBellOpen(false)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-bold text-blue-700 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50"
            >
              <span>Xem tất cả thông báo</span>
              {totalBadge > 0 && (
                <span
                  data-testid="notification-bell-view-all-badge"
                  data-badge-total={totalBadge}
                  className="fbu-count-badge inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums"
                >
                  {badgeText}
                </span>
              )}
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
