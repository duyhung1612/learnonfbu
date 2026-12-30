"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  Coins,
  Crown,
  EyeOff,
  Gift,
  KeyRound,
  Lock,
  MessageSquareCheck,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import {
  dedupeActiveNotifications,
  isFeedbackReplyNotificationType,
} from "@/lib/feedback-notifications";
import {
  filterCornerUserNotifications,
  isBellExcludedUserNotificationType,
} from "@/lib/bell-notifications";
import { useAnnouncementBadges } from "./AnnouncementCenter";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { dispatchPetReaction } from "@/lib/pet-events";
import { normalizeRoleTerminologyForDisplay } from "@/lib/role-terminology";
import { resolveNotificationTargetUrl } from "@/lib/notification-links";
import Link from "next/link";

export interface ActiveGiftNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  amountCoins: number | null;
  note: string | null;
  actionUrl?: string | null;
  refId?: string | null;
  createdAt: string;
}

const MIN_FOCUS_REFETCH_GAP_MS = 300_000; // Tối thiểu 5 phút giữa các lần làm mới khi chuyển tab/focus (không polling nền)
const AUTO_DISMISS_MS = 6000;
const MAX_SESSION_HIDDEN_IDS = 100;
const MAX_VISIBLE_FLOATING = 3;

const PERSISTENT_NOTIFICATION_TYPES = new Set([
  "ADMIN_ANTI_CHEAT_LOCK",
  "ACCOUNT_LOCKED",
  "ACCOUNT_DELETED_TRASH",
  "TEACHER_STUDENT_STATUS_NOTICE",
  "CLASS_REMOVED",
  "ADMIN_COIN_GIFT",
  "PREMIUM_GRANTED",
]);

function isPersistentFloatingNotification(type: string): boolean {
  return (
    isFeedbackReplyNotificationType(type) ||
    PERSISTENT_NOTIFICATION_TYPES.has(type)
  );
}

function isActiveExamAttemptPath(path: string): boolean {
  return /^\/student\/attempts\/[^/]+$/.test(path);
}

function getSessionHiddenStorageKey(userId: string): string {
  return `fbu_floating_autohidden:${userId}`;
}

function readSessionHiddenIds(userId: string | null): Set<string> {
  if (!userId || typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(getSessionHiddenStorageKey(userId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((v): v is string => typeof v === "string").slice(-MAX_SESSION_HIDDEN_IDS)
    );
  } catch {
    return new Set();
  }
}

function writeSessionHiddenIds(userId: string | null, ids: Set<string>) {
  if (!userId || typeof window === "undefined") return;
  try {
    const arr = Array.from(ids).slice(-MAX_SESSION_HIDDEN_IDS);
    window.sessionStorage.setItem(getSessionHiddenStorageKey(userId), JSON.stringify(arr));
  } catch {
    // ignore storage errors
  }
}

function mergeIncomingNotifications(
  prev: ActiveGiftNotification[],
  incoming: ActiveGiftNotification[],
  dismissedIds: Set<string>
): ActiveGiftNotification[] {
  const merged = new Map<string, ActiveGiftNotification>();
  for (const n of incoming) {
    if (!dismissedIds.has(n.id)) merged.set(n.id, n);
  }
  for (const n of prev) {
    if (!dismissedIds.has(n.id) && !merged.has(n.id)) {
      merged.set(n.id, n);
    }
  }
  return dedupeActiveNotifications(Array.from(merged.values()));
}

function getNotificationTone(type: string) {
  const isFeedbackReply = isFeedbackReplyNotificationType(type);
  const isAlertTone =
    type === "ADMIN_ANTI_CHEAT_LOCK" ||
    type === "ACCOUNT_LOCKED" ||
    type === "ACCOUNT_DELETED_TRASH" ||
    type === "TEACHER_STUDENT_STATUS_NOTICE" ||
    type === "CLASS_REMOVED";
  const isGoldTone = type === "PREMIUM_GRANTED" || type === "ADMIN_COIN_GIFT";
  const isSuccessTone =
    type === "CLASS_ENROLLED" ||
    type === "ACCOUNT_UNLOCKED" ||
    type === "ACCOUNT_RESTORED" ||
    type === "ACCOUNT_APPROVED";

  if (isFeedbackReply || isAlertTone) {
    return {
      border: "border-rose-200/90",
      bar: "bg-rose-500",
      title: "text-rose-900",
      iconBox: "bg-rose-50 text-rose-600 border-rose-200/70",
      link: "text-rose-700",
    };
  }
  if (isGoldTone) {
    return {
      border: "border-amber-200/90",
      bar: "bg-amber-500",
      title: "text-amber-950",
      iconBox: "bg-amber-50 text-amber-600 border-amber-200/70",
      link: "text-amber-800",
    };
  }
  if (isSuccessTone) {
    return {
      border: "border-emerald-200/90",
      bar: "bg-emerald-500",
      title: "text-emerald-900",
      iconBox: "bg-emerald-50 text-emerald-600 border-emerald-200/70",
      link: "text-emerald-700",
    };
  }
  return {
    border: "border-blue-200/90",
    bar: "bg-blue-600",
    title: "text-slate-900",
    iconBox: "bg-blue-50 text-blue-700 border-blue-200/70",
    link: "text-blue-700",
  };
}

function renderNotificationIcon(type: string, className: string) {
  if (isFeedbackReplyNotificationType(type)) {
    return <MessageSquareCheck className={className} />;
  }
  if (type === "ADMIN_ANTI_CHEAT_LOCK") return <ShieldAlert className={className} />;
  if (type === "ACCOUNT_LOCKED") return <Lock className={className} />;
  if (type === "ACCOUNT_DELETED_TRASH") return <Trash2 className={className} />;
  if (type === "PREMIUM_GRANTED") return <Crown className={className} />;
  if (
    type === "ADMIN_PASSWORD_RESET_AUTO" ||
    type === "ADMIN_PASSWORD_RESET_MISMATCH"
  ) {
    return <KeyRound className={className} />;
  }
  if (type === "CLASS_ENROLLED" || type === "ADMIN_GOOGLE_FORM_ADD_CLASS") {
    return <BookOpenCheck className={className} />;
  }
  if (
    type === "ACCOUNT_UNLOCKED" ||
    type === "ACCOUNT_RESTORED" ||
    type === "ACCOUNT_APPROVED"
  ) {
    return <CheckCircle2 className={className} />;
  }
  if (type === "ADMIN_COIN_GIFT") return <Gift className={className} />;
  return <Bell className={className} />;
}

function FloatingNotificationCard({
  item,
  resolvedActionUrl,
  exitDir,
  onDismiss,
  onAutoHide,
  onOpenFeedback,
  onOpenAction,
}: {
  item: ActiveGiftNotification;
  resolvedActionUrl: string | null;
  exitDir: number;
  onDismiss: (id: string, direction?: -1 | 1) => void;
  onAutoHide: (id: string) => void;
  onOpenFeedback: (item: ActiveGiftNotification) => void;
  onOpenAction: (item: ActiveGiftNotification, targetUrl: string) => void;
}) {
  const isFeedbackReply = isFeedbackReplyNotificationType(item.type);
  const isPersistent = isPersistentFloatingNotification(item.type);
  const tone = getNotificationTone(item.type);

  const [paused, setPaused] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const remainingRef = useRef(AUTO_DISMISS_MS);
  const hiddenRef = useRef(false);
  const draggedRef = useRef(false);

  useEffect(() => {
    if (isPersistent || paused) return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const delta = now - lastTime;
      lastTime = now;
      remainingRef.current = Math.max(0, remainingRef.current - delta);
      const ratio = remainingRef.current / AUTO_DISMISS_MS;
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${ratio})`;
      }
      if (remainingRef.current <= 0) {
        if (!hiddenRef.current) {
          hiddenRef.current = true;
          onAutoHide(item.id);
        }
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPersistent, paused, item.id, onAutoHide]);

  const hasCoinBadge =
    !isFeedbackReply && typeof item.amountCoins === "number" && item.amountCoins > 0;
  const hasAction = isFeedbackReply || Boolean(resolvedActionUrl);
  const displayTitle = normalizeRoleTerminologyForDisplay(item.title);
  const displayMessage = normalizeRoleTerminologyForDisplay(item.message);
  const displayNote = item.note
    ? normalizeRoleTerminologyForDisplay(item.note)
    : null;

  const handleCardBodyClick = () => {
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    if (isFeedbackReply) {
      onOpenFeedback(item);
      return;
    }
    if (resolvedActionUrl) {
      onOpenAction(item, resolvedActionUrl);
      return;
    }
    onDismiss(item.id, 1);
  };

  return (
    <motion.div
      data-testid={
        isFeedbackReply ? "feedback-reply-notification" : "admin-gift-notification"
      }
      data-notification-id={item.id}
      data-notification-type={item.type}
      data-notification-important={isPersistent ? "true" : "false"}
      data-ref-id={item.refId || undefined}
      layout
      role={isPersistent ? "alert" : "status"}
      drag={isFeedbackReply ? false : "x"}
      dragConstraints={isFeedbackReply ? undefined : { left: 0, right: 0 }}
      dragElastic={isFeedbackReply ? undefined : 0.65}
      onDragStart={
        isFeedbackReply
          ? undefined
          : () => {
              draggedRef.current = true;
              setPaused(true);
            }
      }
      onDragEnd={
        isFeedbackReply
          ? undefined
          : (_, info) => {
              setPaused(false);
              if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 400) {
                onDismiss(item.id, info.offset.x >= 0 ? 1 : -1);
              }
            }
      }
      onMouseEnter={isPersistent ? undefined : () => setPaused(true)}
      onMouseLeave={isPersistent ? undefined : () => setPaused(false)}
      onClick={handleCardBodyClick}
      initial={{ opacity: 0, y: -14, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      exit={{
        opacity: 0,
        x: exitDir * 240,
        scale: 0.95,
        transition: { duration: 0.18, ease: "easeIn" },
      }}
      transition={{
        duration: 0.24,
        ease: UX_SPRING,
        opacity: { duration: 0.18, ease: UX_EASE },
      }}
      className={`fbu-floating-notice pointer-events-auto relative w-full overflow-hidden rounded-2xl border bg-white/95 shadow-[0_12px_30px_-10px_rgba(15,23,42,0.16)] backdrop-blur-md cursor-pointer ${
        isFeedbackReply
          ? "select-text"
          : "select-none touch-pan-y"
      } ${tone.border}`}
    >
      <div className="flex items-start gap-2 px-3 py-2 sm:gap-2.5 sm:px-3.5 sm:py-2.5">
        <span
          className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border ${tone.iconBox}`}
        >
          {renderNotificationIcon(item.type, "h-4 w-4 shrink-0")}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <div
              className={`min-w-0 flex-1 text-xs font-bold leading-snug line-clamp-1 break-words ${tone.title}`}
            >
              {displayTitle}
            </div>
          </div>
          <p className="mt-0.5 text-[11.5px] leading-snug text-slate-600 line-clamp-2 break-words">
            {displayMessage}
          </p>

          {displayNote && (
            <div
              data-testid="notification-reply-content"
              className="mt-1.5 max-h-16 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] leading-snug text-slate-700 whitespace-pre-line break-words"
            >
              {displayNote}
            </div>
          )}

          {(hasCoinBadge || hasAction) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {hasCoinBadge && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                  <Coins className="h-3 w-3 shrink-0 text-amber-600" />+
                  {item.amountCoins!.toLocaleString("vi-VN")} Xu
                </span>
              )}
              {isFeedbackReply ? (
                <button
                  type="button"
                  data-testid="feedback-reply-view-now-btn"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenFeedback(item);
                  }}
                  className={`inline-flex items-center gap-1 text-[11px] font-bold hover:underline ${tone.link}`}
                >
                  <span>Xem phản hồi</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              ) : resolvedActionUrl ? (
                <button
                  type="button"
                  data-testid="floating-notif-detail-btn"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAction(item, resolvedActionUrl);
                  }}
                  className={`inline-flex items-center gap-1 text-[11px] font-bold hover:underline ${tone.link}`}
                >
                  <span>Xem chi tiết</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid={
            isFeedbackReply ? "feedback-reply-close-btn" : "admin-gift-close-btn"
          }
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onDismiss(item.id, 1);
          }}
          aria-label="Đánh dấu đã đọc và ẩn thẻ thông báo"
          title="Đánh dấu đã đọc (vẫn lưu trong Tất cả thông báo)"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {!isPersistent ? (
        <div className="h-[3px] w-full bg-slate-100">
          <div
            ref={barRef}
            className={`h-full w-full origin-left will-change-transform ${tone.bar}`}
            style={{ transform: "scaleX(1)" }}
          />
        </div>
      ) : (
        <div className={`h-[3px] w-full opacity-75 ${tone.bar}`} />
      )}
    </motion.div>
  );
}

export function GiftNotificationCenter({
  userId,
  userRole = null,
  initialNotifications,
}: {
  userId: string | null;
  userRole?: string | null;
  initialNotifications: ActiveGiftNotification[];
}) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const unifiedBadges = useAnnouncementBadges();
  const [bellOpen, setBellOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onBellToggle = (event: Event) => {
      const open = Boolean(
        (event as CustomEvent<{ open?: boolean }>)?.detail?.open
      );
      setBellOpen(open);
    };
    window.addEventListener("fbu-bell-open-changed", onBellToggle);
    return () => {
      window.removeEventListener("fbu-bell-open-changed", onBellToggle);
    };
  }, []);

  const filteredInitialNotifications = useMemo(
    () =>
      userId
        ? dedupeActiveNotifications(
            filterCornerUserNotifications(initialNotifications)
          )
        : [],
    [userId, initialNotifications]
  );
  const [syncedUserId, setSyncedUserId] = useState<string | null>(userId);
  const [syncedInitial, setSyncedInitial] =
    useState<ActiveGiftNotification[]>(initialNotifications);
  const [items, setItems] = useState<ActiveGiftNotification[]>(
    () => filteredInitialNotifications
  );
  const [exitDirections, setExitDirections] = useState<Record<string, number>>({});
  const [sessionHiddenIds, setSessionHiddenIds] = useState<Set<string>>(
    () => new Set()
  );
  const [portalSlot, setPortalSlot] = useState<HTMLElement | null>(null);

  const itemsRef = useRef<ActiveGiftNotification[]>(items);
  const dismissedIdsRef = useRef<Set<string>>(new Set());
  const celebratedGiftIdsRef = useRef<Set<string>>(new Set());
  const lastFetchedAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const pathnameRef = useRef<string>(pathname);

  // Đồng bộ prop từ SSR khi đổi tài khoản hoặc tải lại trang (tránh setState đồng bộ trong effect)
  if (syncedUserId !== userId) {
    setSyncedUserId(userId);
    setSyncedInitial(initialNotifications);
    setExitDirections({});
    setSessionHiddenIds(new Set());
    setItems(filteredInitialNotifications);
  } else if (syncedInitial !== initialNotifications) {
    setSyncedInitial(initialNotifications);
    if (!userId) {
      setItems([]);
    } else if (filteredInitialNotifications.length > 0) {
      setItems((prev) =>
        mergeIncomingNotifications(
          prev,
          filteredInitialNotifications,
          dismissedIdsRef.current
        )
      );
    }
  }

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Gắn vào khay nổi dùng chung góc trên bên phải (laptop) / trên cùng dưới header (điện thoại)
  useEffect(() => {
    if (typeof document === "undefined") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setPortalSlot(document.getElementById("fbu-floating-notif-slot"));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Nạp danh sách thông báo đã ẩn tạm trong phiên (giữ nguyên trong Chuông, 0 API)
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (syncedUserId !== userId) return;
      dismissedIdsRef.current = new Set();
      celebratedGiftIdsRef.current = new Set();
      setSessionHiddenIds(readSessionHiddenIds(userId));
    });
    return () => {
      cancelled = true;
    };
  }, [userId, syncedUserId]);

  const celebrateCoinGift = useCallback((rows: ActiveGiftNotification[]) => {
    const newGift = rows.find(
      (n) =>
        !isFeedbackReplyNotificationType(n.type) &&
        (n.amountCoins ?? 0) > 0 &&
        !dismissedIdsRef.current.has(n.id) &&
        !celebratedGiftIdsRef.current.has(n.id)
    );
    if (!newGift) return;
    for (const n of rows) {
      if (
        !isFeedbackReplyNotificationType(n.type) &&
        (n.amountCoins ?? 0) > 0
      ) {
        celebratedGiftIdsRef.current.add(n.id);
      }
    }
    dispatchPetReaction({
      mood: "happy",
      emotion: "joy",
      celebrate: true,
      hearts: true,
      clearSulk: true,
      message: `Woa! Bạn vừa được tặng +${newGift.amountCoins} Xu Chăm kìa! 🎉💖`,
      durationMs: 4800,
    });
  }, []);

  useEffect(() => {
    if (userId && initialNotifications.length > 0) {
      celebrateCoinGift(initialNotifications);
    }
  }, [userId, initialNotifications, celebrateCoinGift]);

  const fetchNotifications = useCallback(
    async (force = false) => {
      if (!userId) return;
      if (isActiveExamAttemptPath(pathnameRef.current)) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      if (inFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastFetchedAtRef.current < MIN_FOCUS_REFETCH_GAP_MS) {
        return;
      }
      inFlightRef.current = true;
      lastFetchedAtRef.current = now;
      try {
        const res = await fetch("/api/notifications", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          notifications?: ActiveGiftNotification[];
          unreadPersonalNotificationCount?: number;
          unreadFeedbackReplyCount?: number;
          adminInboxCount?: number;
          teacherOrderCount?: number;
          dueReviewCount?: number;
          bellActionItems?: unknown[];
          workCounts?: Record<string, number>;
          announcements?: unknown[];
        };
        if (
          typeof window !== "undefined" &&
          (typeof data.unreadFeedbackReplyCount === "number" ||
            typeof data.unreadPersonalNotificationCount === "number" ||
            typeof data.adminInboxCount === "number" ||
            typeof data.teacherOrderCount === "number" ||
            typeof data.dueReviewCount === "number" ||
            Array.isArray(data.bellActionItems) ||
            Boolean(data.workCounts) ||
            Array.isArray(data.notifications) ||
            Array.isArray(data.announcements))
        ) {
          window.dispatchEvent(
            new CustomEvent("fbu-notifications-updated", {
              detail: {
                unreadFeedbackReplyCount: data.unreadFeedbackReplyCount,
                ...(typeof data.unreadPersonalNotificationCount === "number"
                  ? {
                      unreadPersonalNotificationCount:
                        data.unreadPersonalNotificationCount,
                    }
                  : {}),
                adminInboxCount: data.adminInboxCount,
                teacherOrderCount: data.teacherOrderCount,
                dueReviewCount: data.dueReviewCount,
                ...(Array.isArray(data.bellActionItems)
                  ? { bellActionItems: data.bellActionItems }
                  : {}),
                ...(data.workCounts ? { workCounts: data.workCounts } : {}),
                ...(Array.isArray(data.notifications)
                  ? { notifications: data.notifications }
                  : {}),
                ...(Array.isArray(data.announcements)
                  ? { announcements: data.announcements }
                  : {}),
              },
            })
          );
        }
        if (!Array.isArray(data.notifications)) return;
        const incoming = dedupeActiveNotifications(
          filterCornerUserNotifications(data.notifications).filter(
            (n) => !dismissedIdsRef.current.has(n.id)
          )
        );
        celebrateCoinGift(incoming);
        setItems((prev) => {
          if (
            prev.length === incoming.length &&
            prev.every((p, idx) => {
              const next = incoming[idx];
              return (
                next &&
                p.id === next.id &&
                p.type === next.type &&
                p.title === next.title &&
                p.message === next.message &&
                p.note === next.note &&
                p.createdAt === next.createdAt
              );
            })
          ) {
            return prev;
          }
          return incoming;
        });
      } catch {
        // Giữ nguyên danh sách hiện tại nếu mạng chập chờn
      } finally {
        inFlightRef.current = false;
      }
    },
    [userId, celebrateCoinGift]
  );

  useEffect(() => {
    if (!userId) return;
    lastFetchedAtRef.current = Date.now();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(false);
      }
    };
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(false);
      }
    };
    const onExternalDismiss = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>)?.detail?.id;
      if (typeof id === "string" && id) {
        dismissedIdsRef.current.add(id);
        setItems((prev) => prev.filter((item) => item.id !== id));
      }
    };
    const onExternalReadAll = () => {
      for (const it of itemsRef.current) {
        dismissedIdsRef.current.add(it.id);
      }
      setItems([]);
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("fbu-notification-dismissed", onExternalDismiss);
    window.addEventListener("fbu-notification-read-all", onExternalReadAll);

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("fbu-notification-dismissed", onExternalDismiss);
      window.removeEventListener("fbu-notification-read-all", onExternalReadAll);
    };
  }, [userId, fetchNotifications]);

  const handleAutoHide = useCallback(
    (id: string) => {
      setSessionHiddenIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        writeSessionHiddenIds(userId, next);
        return next;
      });
    },
    [userId]
  );

  const handleTemporaryHideStack = useCallback(() => {
    setSessionHiddenIds((prev) => {
      const next = new Set(prev);
      for (const item of itemsRef.current) {
        next.add(item.id);
      }
      writeSessionHiddenIds(userId, next);
      return next;
    });
  }, [userId]);

  const handleDismiss = useCallback(
    async (id: string, direction: -1 | 1 = 1) => {
      if (dismissedIdsRef.current.has(id)) return;
      const removedItem = itemsRef.current.find((item) => item.id === id);
      const countedInBell = removedItem
        ? !isBellExcludedUserNotificationType(removedItem.type)
        : true;
      dismissedIdsRef.current.add(id);
      setExitDirections((prev) => ({ ...prev, [id]: direction }));
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-notification-dismissed", {
            detail: { id, countedInBell },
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
        if (!res.ok) {
          throw new Error("DISMISS_FAILED");
        }
      } catch {
        dismissedIdsRef.current.delete(id);
        if (removedItem) {
          setItems((prev) =>
            prev.some((item) => item.id === id)
              ? prev
              : dedupeActiveNotifications([removedItem, ...prev])
          );
        }
      }
    },
    []
  );

  const handleOpenFeedbackAction = useCallback(
    (item: ActiveGiftNotification) => {
      void handleDismiss(item.id, 1);
      const targetUrl =
        resolveNotificationTargetUrl(item, userRole) ||
        (item.refId
          ? `/feedback?reportId=${encodeURIComponent(item.refId)}`
          : "/feedback");
      router.push(targetUrl);
      if (pathname === "/feedback") {
        router.refresh();
        if (item.refId) {
          window.setTimeout(() => {
            document
              .getElementById(`feedback-report-${item.refId}`)
              ?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 120);
        }
      }
    },
    [handleDismiss, pathname, router, userRole]
  );

  const handleOpenAction = useCallback(
    (item: ActiveGiftNotification, targetUrl: string) => {
      // Bấm thẻ góc phải / Xem chi tiết chỉ đánh dấu đã đọc (vẫn lưu trong Tất cả thông báo), giảm chuông ngay rồi mở đúng trang đích
      void handleDismiss(item.id, 1);
      router.push(targetUrl);
    },
    [handleDismiss, router]
  );

  const visibleItems = useMemo(() => {
    return items
      .filter((n) => !sessionHiddenIds.has(n.id))
      .sort((a, b) => {
        const ap = isPersistentFloatingNotification(a.type) ? 1 : 0;
        const bp = isPersistentFloatingNotification(b.type) ? 1 : 0;
        if (ap !== bp) return bp - ap;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [items, sessionHiddenIds]);

  const shownItems = visibleItems.slice(0, MAX_VISIBLE_FLOATING);
  const unifiedBellTotal = unifiedBadges?.bellTotal ?? visibleItems.length;
  const unifiedBadgeText =
    unifiedBellTotal > 99 ? "99+" : String(unifiedBellTotal);

  const isExamAttemptRoute = isActiveExamAttemptPath(pathname);
  const isResourceViewerRoute = /^\/student\/resources\/[^/]+$/.test(pathname);
  const isNotificationsArchiveRoute =
    pathname === "/notifications" || pathname.startsWith("/notifications/");
  if (
    !userId ||
    visibleItems.length === 0 ||
    isExamAttemptRoute ||
    isResourceViewerRoute ||
    isNotificationsArchiveRoute ||
    bellOpen
  )
    return null;

  const stackBody = (
    <div
      data-testid="gift-notification-center"
      className="pointer-events-none flex w-full flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {shownItems.map((item) => (
          <FloatingNotificationCard
            key={item.id}
            item={item}
            resolvedActionUrl={resolveNotificationTargetUrl(item, userRole)}
            exitDir={exitDirections[item.id] ?? 1}
            onDismiss={(id, dir) => void handleDismiss(id, dir)}
            onAutoHide={handleAutoHide}
            onOpenFeedback={handleOpenFeedbackAction}
            onOpenAction={handleOpenAction}
          />
        ))}
      </AnimatePresence>

      <div
        data-testid="floating-notif-overflow-pill"
        className="fbu-floating-notice pointer-events-auto flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] shadow-md backdrop-blur-md"
      >
        <Link
          href="/notifications"
          data-testid="floating-notif-all-link"
          className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-blue-700 hover:underline"
        >
          <Bell className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Tất cả thông báo</span>
          {unifiedBellTotal > 0 && (
            <span
              data-testid="floating-notif-all-count"
              data-badge-total={unifiedBellTotal}
              className="fbu-count-badge inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums"
            >
              {unifiedBadgeText}
            </span>
          )}
        </Link>

        <button
          type="button"
          data-testid="floating-notif-hide-all-btn"
          onClick={handleTemporaryHideStack}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <EyeOff className="h-3 w-3 shrink-0" />
          <span>Ẩn tạm</span>
        </button>
      </div>
    </div>
  );

  if (portalSlot) {
    return createPortal(stackBody, portalSlot);
  }

  return (
    <div
      aria-live="polite"
      className="no-print pointer-events-none fixed inset-x-3 top-[calc(4.15rem+env(safe-area-inset-top,0px))] z-[105] mx-auto flex w-auto max-w-[22rem] flex-col gap-2 sm:inset-x-auto sm:top-[4.5rem] sm:right-4 sm:mx-0 sm:w-[22rem]"
    >
      {stackBody}
    </div>
  );
}
