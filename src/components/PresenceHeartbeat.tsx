"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/** Chu kỳ gửi nhịp trực tuyến khi tab đang hiển thị (5 phút — giảm tải Vercel Function Invocations). */
const HEARTBEAT_INTERVAL_MS = 300 * 1000;
/** Khoảng cách tối thiểu giữa hai lần gửi nhịp khi chuyển tab/quay lại/đổi trang (4 phút). */
const MIN_PING_GAP_MS = 240 * 1000;
/** Khoảng cách tối thiểu khi vừa có mạng trở lại (2 phút). */
const MIN_ONLINE_PING_GAP_MS = 120 * 1000;

export function PresenceHeartbeat({
  userId,
}: {
  userId: string | null;
  userRole?: string | null;
}) {
  const pathname = usePathname() || "/";
  const pathnameRef = useRef(pathname);
  const lastSentAtRef = useRef(0);
  const lastSentPathRef = useRef<string | null>(null);
  const lastUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!userId) {
      lastSentAtRef.current = 0;
      lastSentPathRef.current = null;
      lastUserIdRef.current = null;
      return;
    }

    let cancelled = false;
    let intervalId: number | null = null;

    const sendHeartbeat = async (minGapMs: number) => {
      if (cancelled) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      const now = Date.now();
      if (lastSentAtRef.current > 0 && now - lastSentAtRef.current < minGapMs) {
        return;
      }

      const currentPath = pathnameRef.current;
      lastSentAtRef.current = now;
      lastSentPathRef.current = currentPath;

      try {
        await fetch("/api/presence/heartbeat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: currentPath }),
          keepalive: true,
        });
      } catch {
        // Mất mạng hoặc trình duyệt hủy request — sẽ tự chuyển Offline sau ngưỡng Online
      }
    };

    const stopTimer = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const startTimer = () => {
      if (intervalId !== null) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      intervalId = window.setInterval(() => {
        if (document.visibilityState === "visible") {
          void sendHeartbeat(HEARTBEAT_INTERVAL_MS - 5_000);
        } else {
          stopTimer();
        }
      }, HEARTBEAT_INTERVAL_MS);
    };

    // Gửi nhịp ngay lần đầu cho mỗi tài khoản đăng nhập khi tab đang hiển thị
    if (lastUserIdRef.current !== userId) {
      lastUserIdRef.current = userId;
      void sendHeartbeat(0);
    }

    startTimer();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void sendHeartbeat(MIN_PING_GAP_MS);
        startTimer();
      } else {
        stopTimer();
      }
    };

    const handleOnline = () => {
      if (document.visibilityState === "visible") {
        void sendHeartbeat(MIN_ONLINE_PING_GAP_MS);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      cancelled = true;
      stopTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
    };
  }, [userId]);

  return null;
}
