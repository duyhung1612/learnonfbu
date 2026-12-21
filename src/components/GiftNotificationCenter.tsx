"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Coins,
  Gift,
  MessageSquareCheck,
  Sparkles,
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

const POLL_INTERVAL_MS = 600_000; // 10 phút (SSR đã cấp dữ liệu ban đầu; giảm mạnh Vercel Function Invocations & CPU)
const MIN_FOCUS_REFETCH_GAP_MS = 300_000; // Tối thiểu 5 phút giữa các lần làm mới khi chuyển tab/focus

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
        announcements?: unknown[];
      };
      if (
        typeof window !== "undefined" &&
        (typeof data.unreadFeedbackReplyCount === "number" ||
          typeof data.adminInboxCount === "number" ||
          Array.isArray(data.announcements))
      ) {
        window.dispatchEvent(
          new CustomEvent("fbu-notifications-updated", {
            detail: {
              unreadFeedbackReplyCount: data.unreadFeedbackReplyCount,
              adminInboxCount: data.adminInboxCount,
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
    // Không gọi lại /api/notifications ngay khi mount hay mỗi lần đổi trang (pathname).
    lastFetchedAtRef.current = Date.now();

    let timer: number | null = null;
    const stopTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const startTimer = () => {
      if (timer !== null) return;
      if (document.visibilityState !== "visible") return;
      timer = window.setInterval(() => {
        if (document.visibilityState === "visible") {
          void fetchNotifications(false);
        }
      }, POLL_INTERVAL_MS);
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(false);
        startTimer();
      } else {
        stopTimer();
      }
    };
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(false);
      }
    };

    startTimer();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopTimer();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, fetchNotifications]);

  const handleDismiss = useCallback(
    async (id: string, direction: -1 | 1 = 1) => {
      if (dismissedIdsRef.current.has(id)) return;
      const removedItem = itemsRef.current.find((item) => item.id === id);
      dismissedIdsRef.current.add(id);
      setExitDirections((prev) => ({ ...prev, [id]: direction }));
      setItems((prev) => prev.filter((item) => item.id !== id));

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

          return (
            <motion.div
              key={item.id}
              data-testid={
                isFeedbackReply
                  ? "feedback-reply-notification"
                  : "admin-gift-notification"
              }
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
              className={`pointer-events-auto rounded-2xl border-2 p-4 shadow-2xl ${
                isFeedbackReply
                  ? "cursor-default select-text border-rose-500 bg-gradient-to-br from-rose-50 via-white to-orange-50 ring-2 ring-rose-200/80"
                  : "cursor-grab select-none touch-pan-y border-amber-400 bg-gradient-to-br from-amber-50 via-white to-yellow-50 active:cursor-grabbing"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm ${
                    isFeedbackReply
                      ? "bg-rose-600 text-white"
                      : "bg-amber-500 text-amber-950"
                  }`}
                >
                  {isFeedbackReply ? (
                    <MessageSquareCheck className="h-5 w-5" />
                  ) : (
                    <Gift className="h-5 w-5" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider ${
                        isFeedbackReply ? "text-rose-700" : "text-amber-800"
                      }`}
                    >
                      <Sparkles className="h-3 w-3 shrink-0" />
                      {isFeedbackReply
                        ? isTeacherReply
                          ? "Phản hồi góp ý từ Giáo viên"
                          : "Phản hồi góp ý từ Quản trị viên"
                        : "Quà từ Quản trị viên"}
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
                      className={`-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border bg-white/95 text-slate-600 transition hover:text-slate-900 ${
                        isFeedbackReply
                          ? "border-rose-200 hover:bg-rose-100"
                          : "border-amber-200 hover:bg-amber-100"
                      }`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="text-sm font-extrabold leading-snug text-slate-900">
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

                  {isFeedbackReply && (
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
                  )}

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
