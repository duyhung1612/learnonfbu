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

const POLL_INTERVAL_MS = 6000;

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
    userId ? initialNotifications : []
  );
  const [exitDirections, setExitDirections] = useState<Record<string, number>>(
    {}
  );
  const dismissedIdsRef = useRef<Set<string>>(new Set());
  const celebratedGiftIdsRef = useRef<Set<string>>(new Set());
  const prevUserIdRef = useRef<string | null>(userId);

  const celebrateCoinGift = useCallback((rows: ActiveGiftNotification[]) => {
    const newGift = rows.find(
      (n) =>
        n.type !== "ADMIN_FEEDBACK_REPLY" &&
        (n.amountCoins ?? 0) > 0 &&
        !dismissedIdsRef.current.has(n.id) &&
        !celebratedGiftIdsRef.current.has(n.id)
    );
    if (!newGift) return;
    for (const n of rows) {
      if (n.type !== "ADMIN_FEEDBACK_REPLY" && (n.amountCoins ?? 0) > 0) {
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
      setItems(userId ? initialNotifications : []);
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
        return Array.from(merged.values());
      });
    }
    if (userId && initialNotifications.length > 0) {
      celebrateCoinGift(initialNotifications);
    }
  }, [userId, initialNotifications, celebrateCoinGift]);

  const fetchNotifications = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await fetch("/api/notifications", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications?: ActiveGiftNotification[];
        unreadFeedbackReplyCount?: number;
      };
      if (
        typeof window !== "undefined" &&
        typeof data.unreadFeedbackReplyCount === "number"
      ) {
        window.dispatchEvent(
          new CustomEvent("fbu-notifications-updated", {
            detail: { unreadFeedbackReplyCount: data.unreadFeedbackReplyCount },
          })
        );
      }
      if (!Array.isArray(data.notifications)) return;
      const incoming = data.notifications.filter(
        (n) => !dismissedIdsRef.current.has(n.id)
      );
      celebrateCoinGift(incoming);
      setItems((prev) => {
        if (
          prev.length === incoming.length &&
          prev.every((p, idx) => p.id === incoming[idx]?.id)
        ) {
          return prev;
        }
        return incoming;
      });
    } catch {
      // Giữ nguyên danh sách hiện tại nếu mạng chập chờn
    }
  }, [userId, celebrateCoinGift]);

  useEffect(() => {
    if (!userId) return;

    void fetchNotifications();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications();
      }
    };
    const onFocus = () => {
      void fetchNotifications();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const onNotifUpdated = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          seenFeedbackIds?: string[];
        }>
      )?.detail;
      if (Array.isArray(detail?.seenFeedbackIds) && detail.seenFeedbackIds.length > 0) {
        const seenSet = new Set(detail.seenFeedbackIds);
        setItems((prev) => {
          const next: ActiveGiftNotification[] = [];
          for (const item of prev) {
            if (
              item.type === "ADMIN_FEEDBACK_REPLY" &&
              item.refId &&
              seenSet.has(item.refId)
            ) {
              dismissedIdsRef.current.add(item.id);
              continue;
            }
            next.push(item);
          }
          return next;
        });
      }
    };
    window.addEventListener("fbu-notifications-updated", onNotifUpdated);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchNotifications();
      }
    }, POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("fbu-notifications-updated", onNotifUpdated);
      window.clearInterval(timer);
    };
  }, [userId, pathname, fetchNotifications]);

  const handleDismiss = useCallback(
    async (id: string, direction: -1 | 1 = 1) => {
      dismissedIdsRef.current.add(id);
      setExitDirections((prev) => ({ ...prev, [id]: direction }));
      setItems((prev) => prev.filter((item) => item.id !== id));

      try {
        await fetch(`/api/notifications/${encodeURIComponent(id)}/dismiss`, {
          method: "PATCH",
          credentials: "same-origin",
          keepalive: true,
        });
      } catch {
        // Bỏ qua lỗi mạng; lần tải lại tiếp theo sẽ cho phép đóng lại nếu chưa lưu DB
      }
    },
    []
  );

  const handleOpenFeedbackAction = useCallback(
    async (item: ActiveGiftNotification) => {
      await handleDismiss(item.id, 1);
      const targetUrl =
        item.actionUrl ||
        (item.refId ? `/feedback?reportId=${encodeURIComponent(item.refId)}` : "/feedback");
      router.push(targetUrl);
      if (pathname === "/feedback") {
        router.refresh();
      }
    },
    [handleDismiss, pathname, router]
  );

  if (!userId || items.length === 0) return null;

  return (
    <div
      aria-live="assertive"
      data-testid="gift-notification-center"
      className="no-print pointer-events-none fixed top-[4.25rem] left-1/2 z-[80] flex w-[calc(100vw-1.5rem)] max-w-md -translate-x-1/2 flex-col gap-2.5 sm:top-[4.5rem] sm:left-auto sm:right-4 sm:translate-x-0"
    >
      <AnimatePresence initial={false}>
        {items.map((item) => {
          const exitDir = exitDirections[item.id] ?? 1;
          const isFeedbackReply = item.type === "ADMIN_FEEDBACK_REPLY";

          return (
            <motion.div
              key={item.id}
              data-testid={
                isFeedbackReply
                  ? "feedback-reply-notification"
                  : "admin-gift-notification"
              }
              layout
              role="alert"
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.85}
              onDragEnd={(_, info) => {
                if (
                  Math.abs(info.offset.x) > 80 ||
                  Math.abs(info.velocity.x) > 420
                ) {
                  void handleDismiss(item.id, info.offset.x >= 0 ? 1 : -1);
                }
              }}
              initial={{ opacity: 0, y: -18, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                x: exitDir * 360,
                scale: 0.94,
                transition: { duration: 0.22, ease: "easeIn" },
              }}
              transition={{ duration: 0.24, ease: UX_SPRING }}
              whileDrag={{ scale: 1.02 }}
              className={`pointer-events-auto cursor-grab select-none touch-pan-y rounded-2xl border-2 p-4 shadow-2xl active:cursor-grabbing ${
                isFeedbackReply
                  ? "border-rose-400 bg-gradient-to-br from-rose-50 via-white to-orange-50"
                  : "border-amber-400 bg-gradient-to-br from-amber-50 via-white to-yellow-50"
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

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider ${
                        isFeedbackReply ? "text-rose-700" : "text-amber-800"
                      }`}
                    >
                      <Sparkles className="h-3 w-3 shrink-0" />
                      {isFeedbackReply
                        ? "Phản hồi góp ý từ Quản trị viên"
                        : "Quà từ Quản trị viên"}
                    </span>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => void handleDismiss(item.id, 1)}
                      aria-label="Đóng thông báo"
                      title="Đóng thông báo"
                      className={`-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border bg-white/90 text-slate-600 transition hover:text-slate-900 ${
                        isFeedbackReply
                          ? "border-rose-200 hover:bg-rose-100"
                          : "border-amber-200 hover:bg-amber-100"
                      }`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="text-sm font-extrabold text-slate-900 leading-snug">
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

                  <p className="text-xs leading-relaxed text-slate-700">
                    {item.message}
                  </p>

                  {item.note && (
                    <div
                      className={`rounded-xl border bg-white/85 px-2.5 py-1.5 text-xs text-slate-700 ${
                        isFeedbackReply
                          ? "border-rose-200"
                          : "border-amber-200"
                      }`}
                    >
                      <span
                        className={`font-semibold ${
                          isFeedbackReply ? "text-rose-700" : "text-amber-800"
                        }`}
                      >
                        {isFeedbackReply ? "Nội dung trả lời: " : "Lời nhắn: "}
                      </span>
                      <span>{item.note}</span>
                    </div>
                  )}

                  {isFeedbackReply && (
                    <div className="pt-1.5">
                      <button
                        type="button"
                        data-testid="feedback-reply-view-now-btn"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => void handleOpenFeedbackAction(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.97]"
                      >
                        <span>Xem ngay</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="pt-1 text-[11px] font-medium text-slate-500">
                    Vuốt sang trái/phải hoặc bấm ✕ để tắt thông báo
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
