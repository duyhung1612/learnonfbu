"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/** Chu kỳ gửi nhịp khi tab đang hiển thị (30 giây — luôn trong ngưỡng Online 2 phút). */
const HEARTBEAT_INTERVAL_MS = 30 * 1000;
/** Với Quản trị viên đang mở máy tính/chuyển tab xử lý công việc: giữ nhịp nền nhẹ mỗi 25 giây. */
const ADMIN_BACKGROUND_INTERVAL_MS = 25 * 1000;
const MIN_PATH_PING_GAP_MS = 15 * 1000;
const MIN_ACTIVITY_PING_GAP_MS = 20 * 1000;

export function PresenceHeartbeat({
  userId,
  userRole = null,
}: {
  userId: string | null;
  userRole?: string | null;
}) {
  const pathname = usePathname() || "/";
  const lastSentAtRef = useRef(0);
  const lastSentPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) {
      lastSentAtRef.current = 0;
      lastSentPathRef.current = null;
      return;
    }

    let cancelled = false;
    const isAdmin = userRole === "ADMIN";

    const sendHeartbeat = async (force: boolean, allowWhenHidden = false) => {
      if (cancelled) return;
      if (
        !allowWhenHidden &&
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      const now = Date.now();
      if (
        !force &&
        lastSentPathRef.current === pathname &&
        now - lastSentAtRef.current < MIN_PATH_PING_GAP_MS
      ) {
        return;
      }

      lastSentAtRef.current = now;
      lastSentPathRef.current = pathname;

      try {
        await fetch("/api/presence/heartbeat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: pathname }),
          keepalive: true,
        });
      } catch {
        // Mất mạng hoặc trình duyệt hủy request — sẽ tự chuyển Offline sau ngưỡng 2 phút
      }
    };

    void sendHeartbeat(true, isAdmin);

    const intervalMs = isAdmin
      ? ADMIN_BACKGROUND_INTERVAL_MS
      : HEARTBEAT_INTERVAL_MS;

    const intervalId = window.setInterval(() => {
      void sendHeartbeat(true, isAdmin);
    }, intervalMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void sendHeartbeat(true, true);
      }
    };

    const handleWindowFocus = () => {
      void sendHeartbeat(true, isAdmin);
    };

    const handleOnline = () => {
      void sendHeartbeat(true, isAdmin);
    };

    const handleUserActivity = () => {
      if (Date.now() - lastSentAtRef.current >= MIN_ACTIVITY_PING_GAP_MS) {
        void sendHeartbeat(true, isAdmin);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener("online", handleOnline);
    window.addEventListener("pointerdown", handleUserActivity, { passive: true });
    window.addEventListener("keydown", handleUserActivity, { passive: true });
    window.addEventListener("scroll", handleUserActivity, { passive: true });
    window.addEventListener("touchstart", handleUserActivity, { passive: true });

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("pointerdown", handleUserActivity);
      window.removeEventListener("keydown", handleUserActivity);
      window.removeEventListener("scroll", handleUserActivity);
      window.removeEventListener("touchstart", handleUserActivity);
    };
  }, [userId, userRole, pathname]);

  return null;
}
