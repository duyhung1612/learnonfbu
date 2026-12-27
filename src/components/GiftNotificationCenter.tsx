"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  Coins,
  Crown,
  Gift,
  KeyRound,
  Lock,
  MessageSquareCheck,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  dedupeActiveNotifications,
  isFeedbackReplyNotificationType,
  TEACHER_FEEDBACK_REPLY_TYPE,
} from "@/lib/feedback-notifications";
import { UX_SPRING } from "./MotionPrimitives";
import { dispatchPetReaction } from "@/lib/pet-events";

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

function isActiveExamAttemptPath(path: string): boolean {
  return /^\/student\/attempts\/[^/]+$/.test(path);
}

export function GiftNotificationCenter({
  userId,
  initialNotifications,
}: {
  userId: string | null;
  initialNotifications: ActiveGiftNotification[];
}) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const [items, setItems] = useState<ActiveGiftNotification[]>(() =>
    userId ? dedupeActiveNotifications(initialNotifications) : []
  );
  const [exitDirections, setExitDirections] = useState<Record<string, number>>(
    {}
  );
  const itemsRef = useRef<ActiveGiftNotification[]>(items);
  const dismissedIdsRef = useRef<Set<string>>(new Set());
  const celebratedGiftIdsRef = useRef<Set<string>>(new Set());
  const prevUserIdRef = useRef<string | null>(userId);
  const lastFetchedAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const pathnameRef = useRef<string>(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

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
    if (prevUserIdRef.current !== userId) {
      prevUserIdRef.current = userId;
      dismissedIdsRef.current.clear();
      celebratedGiftIdsRef.current.clear();
      setExitDirections({});
      setItems(userId ? dedupeActiveNotifications(initialNotifications) : []);
    } else if (!userId) {
      setItems([]);
    } else if (initialNotifications.length > 0) {
      setItems((prev) => {
        const merged = new Map<string, ActiveGiftNotification>();
        for (const n of initialNotifications) {
          if (!dismissedIdsRef.current.has(n.id)) merged.set(n.id, n);
        }
        for (const n of prev) {
          if (!dismissedIdsRef.current.has(n.id) && !merged.has(n.id)) {
            merged.set(n.id, n);
          }
        }
        return dedupeActiveNotifications(Array.from(merged.values()));
      });
    }
    if (userId && initialNotifications.length > 0) {
      celebrateCoinGift(initialNotifications);
    }
  }, [userId, initialNotifications, celebrateCoinGift]);

  const fetchNotifications = useCallback(async (force = false) => {
    if (!userId) return;
    // Không gọi nền /api/notifications khi đang trong phòng thi (UI cũng đang ẩn để tránh làm phiền & tốn CPU)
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
        unreadFeedbackReplyCount?: number;
        adminInboxCount?: number;
        teacherOrderCount?: number;
        bellActionItems?: unknown[];
        announcements?: unknown[];
      };
      if (
        typeof window !== "undefined" &&
        (typeof data.unreadFeedbackReplyCount === "number" ||
          typeof data.adminInboxCount === "number" ||
          typeof data.teacherOrderCount === "number" ||
          Array.isArray(data.bellActionItems) ||
          Array.isArray(data.notifications) ||
          Array.isArray(data.announcements))
      ) {
        window.dispatchEvent(
          new CustomEvent("fbu-notifications-updated", {
            detail: {
              unreadFeedbackReplyCount: data.unreadFeedbackReplyCount,
              adminInboxCount: data.adminInboxCount,
              teacherOrderCount: data.teacherOrderCount,
              ...(Array.isArray(data.bellActionItems)
                ? { bellActionItems: data.bellActionItems }
                : {}),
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
        data.notifications.filter((n) => !dismissedIdsRef.current.has(n.id))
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
  }, [userId, celebrateCoinGift]);

  useEffect(() => {
    if (!userId) return;
    // Dữ liệu ban đầu đã được SSR RootLayout truyền sẵn qua initialNotifications.
    // Không polling định kỳ (setInterval) khi tab đứng yên; chỉ làm mới khi người dùng quay lại tab/cửa sổ (giãn cách >= 5 phút).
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

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const onExternalDismiss = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>)?.detail?.id;
      if (typeof id === "string" && id) {
        dismissedIdsRef.current.add(id);
        setItems((prev) => prev.filter((item) => item.id !== id));
      }
    };
    window.addEventListener("fbu-notification-dismissed", onExternalDismiss);

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("fbu-notification-dismissed", onExternalDismiss);
    };
  }, [userId, fetchNotifications]);

  const handleDismiss = useCallback(
    async (id: string, direction: -1 | 1 = 1) => {
      if (dismissedIdsRef.current.has(id)) return;
      const removedItem = itemsRef.current.find((item) => item.id === id);
      dismissedIdsRef.current.add(id);
      setExitDirections((prev) => ({ ...prev, [id]: direction }));
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-notification-dismissed", { detail: { id } })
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
        // Nếu lưu đóng vào máy chủ thất bại thì hiện lại để người dùng bấm X đóng lại.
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
      // Không tự đóng thông báo khi bấm Xem phản hồi; thông báo chỉ mất khi người dùng bấm nút X.
      const targetUrl =
        item.actionUrl ||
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
    [pathname, router]
  );

  // Không hiện thông báo nổi giữa lúc đang làm bài kiểm tra
  const isExamAttemptRoute = isActiveExamAttemptPath(pathname);
  if (!userId || items.length === 0 || isExamAttemptRoute) return null;

  return (
    <div
      aria-live="assertive"
      data-testid="gift-notification-center"
      className="no-print pointer-events-none fixed top-[4.25rem] left-1/2 z-[80] flex max-h-[calc(100vh-5rem)] w-[calc(100vw-1.5rem)] max-w-md -translate-x-1/2 flex-col gap-2.5 overflow-x-hidden overflow-y-auto p-1 sm:top-[4.5rem] sm:left-auto sm:right-4 sm:translate-x-0"
    >
      <AnimatePresence initial={false}>
        {items.map((item) => {
          const exitDir = exitDirections[item.id] ?? 1;
          const isFeedbackReply = isFeedbackReplyNotificationType(item.type);
          const isTeacherReply = item.type === TEACHER_FEEDBACK_REPLY_TYPE;

          const isAlertTone =
            item.type === "ADMIN_ANTI_CHEAT_LOCK" ||
            item.type === "ACCOUNT_LOCKED" ||
            item.type === "ACCOUNT_DELETED_TRASH" ||
            item.type === "CLASS_REMOVED";
          const isGoldTone =
            item.type === "PREMIUM_GRANTED" || item.type === "ADMIN_COIN_GIFT";
          const isInfoTone =
            !isFeedbackReply && !isAlertTone && !isGoldTone;

          const headerLabel = isFeedbackReply
            ? isTeacherReply
              ? "Phản hồi góp ý từ Giáo viên"
              : "Phản hồi góp ý từ Quản trị viên"
            : item.type === "ADMIN_ANTI_CHEAT_LOCK"
            ? "Cảnh báo chống gian lận"
            : item.type === "ACCOUNT_LOCKED"
            ? "Thông báo khóa tài khoản"
            : item.type === "ACCOUNT_DELETED_TRASH"
            ? "Thông báo xóa tài khoản"
            : item.type === "CLASS_REMOVED"
            ? "Thay đổi lớp học"
            : item.type === "PREMIUM_GRANTED"
            ? "Nâng cấp Premium"
            : item.type === "ACCOUNT_UNLOCKED"
            ? "Mở khóa tài khoản"
            : item.type === "ACCOUNT_RESTORED"
            ? "Khôi phục tài khoản"
            : item.type === "ACCOUNT_APPROVED"
            ? "Duyệt tài khoản"
            : item.type === "CLASS_ENROLLED"
            ? "Lớp học mới"
            : item.type === "ADMIN_PASSWORD_RESET_AUTO"
            ? "Quên mật khẩu tự động"
            : item.type === "ADMIN_PASSWORD_RESET_MISMATCH"
            ? "Quên MK chưa khớp Gmail"
            : item.type === "ADMIN_GOOGLE_FORM_ADD_CLASS"
            ? "Google Form thêm lớp"
            : item.type === "ADMIN_GOOGLE_FORM_REVIEW"
            ? "Google Form cần kiểm tra"
            : item.type === "TEACHER_STUDENT_STATUS_NOTICE"
            ? "Cập nhật học sinh"
            : isGoldTone
            ? "Quà từ Quản trị viên"
            : "Thông báo hệ thống";

          const cardClass = isFeedbackReply
            ? "cursor-default select-text border-rose-500 bg-gradient-to-br from-rose-50 via-white to-orange-50 ring-2 ring-rose-200/80"
            : isAlertTone
            ? "cursor-grab select-none touch-pan-y border-red-400 bg-gradient-to-br from-red-50 via-white to-rose-50 ring-1 ring-red-200/80 active:cursor-grabbing"
            : isInfoTone
            ? "cursor-grab select-none touch-pan-y border-sky-400 bg-gradient-to-br from-sky-50 via-white to-emerald-50 active:cursor-grabbing"
            : "cursor-grab select-none touch-pan-y border-amber-400 bg-gradient-to-br from-amber-50 via-white to-yellow-50 active:cursor-grabbing";

          const iconWrapClass = isFeedbackReply
            ? "bg-rose-600 text-white"
            : isAlertTone
            ? "bg-red-600 text-white"
            : isInfoTone
            ? "bg-sky-600 text-white"
            : "bg-amber-500 text-amber-950";

          const labelToneClass = isFeedbackReply
            ? "text-rose-700"
            : isAlertTone
            ? "text-red-700"
            : isInfoTone
            ? "text-sky-800"
            : "text-amber-800";

          const closeToneClass = isFeedbackReply
            ? "border-rose-200 hover:bg-rose-100"
            : isAlertTone
            ? "border-red-200 hover:bg-red-100"
            : isInfoTone
            ? "border-sky-200 hover:bg-sky-100"
            : "border-amber-200 hover:bg-amber-100";

          const renderIcon = () => {
            if (isFeedbackReply) return <MessageSquareCheck className="h-5 w-5" />;
            if (item.type === "ADMIN_ANTI_CHEAT_LOCK") return <ShieldAlert className="h-5 w-5" />;
            if (item.type === "ACCOUNT_LOCKED") return <Lock className="h-5 w-5" />;
            if (item.type === "ACCOUNT_DELETED_TRASH") return <Trash2 className="h-5 w-5" />;
            if (item.type === "PREMIUM_GRANTED") return <Crown className="h-5 w-5" />;
            if (item.type === "ADMIN_PASSWORD_RESET_AUTO" || item.type === "ADMIN_PASSWORD_RESET_MISMATCH") {
              return <KeyRound className="h-5 w-5" />;
            }
            if (item.type === "CLASS_ENROLLED" || item.type === "ADMIN_GOOGLE_FORM_ADD_CLASS") {
              return <BookOpenCheck className="h-5 w-5" />;
            }
            if (
              item.type === "ACCOUNT_UNLOCKED" ||
              item.type === "ACCOUNT_RESTORED" ||
              item.type === "ACCOUNT_APPROVED"
            ) {
              return <CheckCircle2 className="h-5 w-5" />;
            }
            if (isGoldTone) return <Gift className="h-5 w-5" />;
            return <Bell className="h-5 w-5" />;
          };

          return (
            <motion.div
              key={item.id}
              data-testid={
                isFeedbackReply
                  ? "feedback-reply-notification"
                  : "admin-gift-notification"
              }
              data-notification-type={item.type}
              data-ref-id={item.refId || undefined}
              layout
              role="alert"
              drag={isFeedbackReply ? false : "x"}
              dragConstraints={isFeedbackReply ? undefined : { left: 0, right: 0 }}
              dragElastic={isFeedbackReply ? undefined : 0.85}
              onDragEnd={
                isFeedbackReply
                  ? undefined
                  : (_, info) => {
                      if (
                        Math.abs(info.offset.x) > 80 ||
                        Math.abs(info.velocity.x) > 420
                      ) {
                        void handleDismiss(item.id, info.offset.x >= 0 ? 1 : -1);
                      }
                    }
              }
              initial={{ opacity: 0, y: -18, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                x: exitDir * 360,
                scale: 0.94,
                transition: { duration: 0.22, ease: "easeIn" },
              }}
              transition={{ duration: 0.24, ease: UX_SPRING }}
              whileDrag={isFeedbackReply ? undefined : { scale: 1.02 }}
              className={`pointer-events-auto rounded-2xl border-2 p-4 shadow-2xl ${cardClass}`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm ${iconWrapClass}`}
                >
                  {renderIcon()}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider ${labelToneClass}`}
                    >
                      <Sparkles className="h-3 w-3 shrink-0" />
                      {headerLabel}
                    </span>
                    <button
                      type="button"
                      data-testid={
                        isFeedbackReply
                          ? "feedback-reply-close-btn"
                          : "admin-gift-close-btn"
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => void handleDismiss(item.id, 1)}
                      aria-label="Đóng thông báo"
                      title="Đóng thông báo"
                      className={`-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border bg-white/95 text-slate-600 transition hover:text-slate-900 ${closeToneClass}`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="text-sm font-extrabold leading-snug text-slate-900 break-words">
                    {item.title}
                  </div>

                  {!isFeedbackReply &&
                    typeof item.amountCoins === "number" &&
                    item.amountCoins > 0 && (
                      <div className="pt-0.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-extrabold text-amber-900">
                          <Coins className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          +{item.amountCoins.toLocaleString("vi-VN")} Xu Chăm
                        </span>
                      </div>
                    )}

                  <p className="text-xs leading-relaxed text-slate-700 break-words">
                    {item.message}
                  </p>

                  {item.note && (
                    <div
                      data-testid="notification-reply-content"
                      className={`max-h-40 overflow-y-auto rounded-xl border bg-white/95 px-3 py-2 text-xs leading-relaxed text-slate-800 whitespace-pre-line break-words ${
                        isFeedbackReply
                          ? "border-rose-200"
                          : "border-amber-200"
                      }`}
                    >
                      <span
                        className={`font-bold ${
                          isFeedbackReply ? "text-rose-700" : "text-amber-800"
                        }`}
                      >
                        {isFeedbackReply ? "Nội dung phản hồi: " : "Lời nhắn: "}
                      </span>
                      <span>{item.note}</span>
                    </div>
                  )}

                  {isFeedbackReply ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="feedback-reply-view-now-btn"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => handleOpenFeedbackAction(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.97]"
                      >
                        <span>Xem phản hồi</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : item.actionUrl ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          router.push(item.actionUrl!);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-sm transition active:scale-[0.97] ${
                          isAlertTone
                            ? "bg-red-600 hover:bg-red-700"
                            : isInfoTone
                            ? "bg-sky-600 hover:bg-sky-700"
                            : "bg-amber-600 hover:bg-amber-700"
                        }`}
                      >
                        <span>Xem chi tiết</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}

                  <div className="pt-0.5 text-[11px] font-medium text-slate-500">
                    {isFeedbackReply
                      ? "Thông báo chỉ đóng khi bạn bấm nút X."
                      : "Vuốt sang trái/phải hoặc bấm ✕ để tắt thông báo"}
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
