"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/** Chu kỳ gửi nhịp trực tuyến khi tab đang hiển thị (7 phút — SSR & lưu đáp án đã tự cập nhật Online nền). */
const HEARTBEAT_INTERVAL_MS = 420 * 1000;
/** Khoảng cách tối thiểu giữa hai lần gửi nhịp khi chuyển tab/quay lại (6 phút). */
const MIN_PING_GAP_MS = 360 * 1000;
/** Khoảng cách tối thiểu khi vừa có mạng trở lại (3 phút). */
const MIN_ONLINE_PING_GAP_MS = 180 * 1000;

function isActiveExamAttemptPath(path: string): boolean {
  return /^\/student\/attempts\/[^/]+$/.test(path);
}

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
      // Khi đang làm bài kiểm tra, batch lưu đáp án đã tự cập nhật trạng thái Online chạy nền
      if (isActiveExamAttemptPath(pathnameRef.current)) {
        return;
      }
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

    // RootLayout SSR (getCurrentUser -> schedulePresenceTouch) đã cập nhật lastActiveAt khi tải trang,
    // nên không cần bắn trùng thêm 1 request /api/presence/heartbeat ngay lúc mount.
    if (lastUserIdRef.current !== userId) {
      lastUserIdRef.current = userId;
      lastSentAtRef.current = Date.now();
      lastSentPathRef.current = pathnameRef.current;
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
