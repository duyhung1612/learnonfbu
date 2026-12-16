"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/** Chu kỳ gửi nhịp hoạt động khi tab đang hiển thị (45 giây — rất nhẹ cho điện thoại). */
const HEARTBEAT_INTERVAL_MS = 45 * 1000;
const MIN_PATH_PING_GAP_MS = 15 * 1000;

export function PresenceHeartbeat({ userId }: { userId: string | null }) {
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

    const sendHeartbeat = async (force: boolean) => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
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
        // Mất mạng hoặc trình duyệt hủy request — sẽ tự chuyển Offline sau ngưỡng thời gian
      }
    };

    const sendOfflineSignal = () => {
      if (
        typeof navigator === "undefined" ||
        typeof navigator.sendBeacon !== "function"
      ) {
        return;
      }
      try {
        const blob = new Blob(
          [JSON.stringify({ offline: true, path: pathname })],
          { type: "application/json" }
        );
        navigator.sendBeacon("/api/presence/heartbeat", blob);
      } catch {
        // Bỏ qua nếu trình duyệt chặn beacon
      }
    };

    void sendHeartbeat(false);

    const intervalId = window.setInterval(() => {
      void sendHeartbeat(true);
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void sendHeartbeat(false);
      }
    };

    const handleOnline = () => {
      void sendHeartbeat(true);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("pagehide", sendOfflineSignal);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("pagehide", sendOfflineSignal);
    };
  }, [userId, pathname]);

  return null;
}
