"use client";

import { useEffect, useRef } from "react";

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

/**
 * Lắng nghe thụ động phản hồi HTTP 401 có header X-Auth-Revoked từ các API sẵn có.
 * Tuyệt đối KHÔNG polling, KHÔNG hẹn giờ, KHÔNG phát sinh thêm bất kỳ API nào.
 * Khi Admin khóa hoặc xóa tài khoản đang đăng nhập, ngay ở thao tác API đầu tiên
 * trình duyệt lập tức đá người dùng về /login kèm lý do rõ ràng.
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
            const revoked = response.headers.get("x-auth-revoked")?.trim();
            if (
              revoked === "account_locked" ||
              revoked === "account_deleted" ||
              revoked === "session_revoked"
            ) {
              redirectedRef.current = true;
              const target = `/login?reason=${encodeURIComponent(revoked)}`;
              window.location.replace(target);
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
      if (window.fetch === wrappedFetch) {
        window.fetch = originalFetch;
      }
    };
  }, [userId]);

  return null;
}
