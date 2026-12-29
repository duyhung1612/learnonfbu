"use client";

import { useEffect, useRef } from "react";
import {
  REVOKED_NOTICE_STORAGE_KEY,
  SESSION_REVOKED_BROADCAST_CHANNEL,
  SESSION_REVOKED_STORAGE_EVENT_KEY,
  normalizeRevokedReason,
  sanitizeRevokedNotice,
  type RevokedSessionNotice,
} from "@/lib/auth/revoked-notice";

const IGNORED_API_PREFIXES = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/forgot-password",
  "/api/public/",
];

function extractSameOriginApiPath(input: RequestInfo | URL): string | null {
  try {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.href
        : input.url;
    if (!raw) return null;
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    if (!url.pathname.startsWith("/api/")) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

export function persistRevokedNoticeToStorage(
  revokedReason: string,
  payload?: Record<string, unknown> | null
): RevokedSessionNotice | null {
  const reason = normalizeRevokedReason(revokedReason);
  if (!reason || typeof window === "undefined") return null;
  const notice = sanitizeRevokedNotice({
    reason,
    lockedAt: payload?.lockedAt as string | null | undefined,
    lockedUntil: payload?.lockedUntil as string | null | undefined,
    isPermanentLock: payload?.isPermanentLock as boolean | undefined,
    lockReason: payload?.lockReason as string | null | undefined,
    deletedAt: payload?.deletedAt as string | null | undefined,
    purgeAt: payload?.purgeAt as string | null | undefined,
    deletedReason: payload?.deletedReason as string | null | undefined,
  });
  if (notice) {
    try {
      window.sessionStorage.setItem(
        REVOKED_NOTICE_STORAGE_KEY,
        JSON.stringify(notice)
      );
    } catch {
      // ignore storage errors
    }
  }
  return notice;
}

/**
 * Lắng nghe thụ động phản hồi HTTP 401 có header X-Auth-Revoked từ các API sẵn có
 * và đồng bộ đá phiên ngay giữa các tab cùng tài khoản qua BroadcastChannel/storage.
 * Tuyệt đối KHÔNG polling, KHÔNG hẹn giờ, KHÔNG phát sinh thêm bất kỳ API nào.
 */
export function SessionRevocationListener({
  userId,
}: {
  userId: string | null;
}) {
  const redirectedRef = useRef(false);

  useEffect(() => {
    if (!userId || typeof window === "undefined") return;
    redirectedRef.current = false;

    let channel: BroadcastChannel | null = null;

    const triggerKickToLogin = (
      reason: string,
      notice: RevokedSessionNotice | null,
      shouldBroadcast: boolean
    ) => {
      if (redirectedRef.current) return;
      redirectedRef.current = true;
      if (notice) {
        try {
          window.sessionStorage.setItem(
            REVOKED_NOTICE_STORAGE_KEY,
            JSON.stringify(notice)
          );
        } catch {
          // ignore
        }
      }
      try {
        window.dispatchEvent(
          new CustomEvent("fbu-session-revoked", {
            detail: { reason, notice },
          })
        );
      } catch {
        // ignore
      }
      if (shouldBroadcast) {
        const msg = { userId, reason, notice, at: Date.now() };
        try {
          channel?.postMessage(msg);
        } catch {
          // ignore
        }
        try {
          window.localStorage.setItem(
            SESSION_REVOKED_STORAGE_EVENT_KEY,
            JSON.stringify(msg)
          );
        } catch {
          // ignore
        }
      }
      window.location.replace(`/login?reason=${encodeURIComponent(reason)}`);
    };

    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(SESSION_REVOKED_BROADCAST_CHANNEL);
        channel.onmessage = (ev: MessageEvent) => {
          const data = ev.data as {
            userId?: string;
            reason?: string;
            notice?: RevokedSessionNotice | null;
          } | null;
          if (!data || data.userId !== userId || !data.reason) return;
          const validReason = normalizeRevokedReason(data.reason);
          if (!validReason) return;
          triggerKickToLogin(
            validReason,
            data.notice ? sanitizeRevokedNotice(data.notice) : null,
            false
          );
        };
      } catch {
        channel = null;
      }
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== SESSION_REVOKED_STORAGE_EVENT_KEY || !ev.newValue) return;
      try {
        const data = JSON.parse(ev.newValue) as {
          userId?: string;
          reason?: string;
          notice?: RevokedSessionNotice | null;
        };
        if (!data || data.userId !== userId || !data.reason) return;
        const validReason = normalizeRevokedReason(data.reason);
        if (!validReason) return;
        triggerKickToLogin(
          validReason,
          data.notice ? sanitizeRevokedNotice(data.notice) : null,
          false
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener("storage", onStorage);

    // Nếu trình duyệt khôi phục trang bảo vệ từ bfcache (nút Back/Forward), tải lại từ server để kiểm tra phiên
    const onPageShow = (ev: PageTransitionEvent) => {
      if (ev.persisted && !redirectedRef.current) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", onPageShow);

    const originalFetch = window.fetch.bind(window);

    const wrappedFetch: typeof window.fetch = async (input, init) => {
      const response = await originalFetch(input, init);
      try {
        if (response.status === 401 && !redirectedRef.current) {
          const apiPath = extractSameOriginApiPath(input);
          if (
            apiPath &&
            !IGNORED_API_PREFIXES.some((prefix) => apiPath.startsWith(prefix))
          ) {
            const revoked = normalizeRevokedReason(
              response.headers.get("x-auth-revoked")?.trim()
            );
            if (revoked) {
              const payload = (await response
                .clone()
                .json()
                .catch(() => null)) as Record<string, unknown> | null;
              const notice = persistRevokedNoticeToStorage(revoked, payload);
              triggerKickToLogin(revoked, notice, true);
            }
          }
        }
      } catch {
        // Không ảnh hưởng luồng fetch bình thường
      }
      return response;
    };

    window.fetch = wrappedFetch;

    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
      if (channel) {
        channel.close();
      }
      if (window.fetch === wrappedFetch) {
        window.fetch = originalFetch;
      }
    };
  }, [userId]);

  return null;
}
