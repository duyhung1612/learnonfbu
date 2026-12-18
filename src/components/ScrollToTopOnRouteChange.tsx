"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Khi chuyển sang trang mới luôn cuộn tức thì về đầu trang (0, 0),
 * tránh giữ vị trí cuộn cũ khiến tiêu đề bị thanh header cố định cắt mất.
 */
export function ScrollToTopOnRouteChange() {
  const pathname = usePathname();
  const prevPathnameRef = useRef<string | null>(pathname);

  useLayoutEffect(() => {
    if (prevPathnameRef.current === pathname) return;
    prevPathnameRef.current = pathname;

    if (typeof window === "undefined") return;
    if (window.location.hash) return;

    const resetTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };

    resetTop();
    const rafId = window.requestAnimationFrame(() => {
      if (window.scrollY > 0 && !window.location.hash) {
        resetTop();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pathname]);

  return null;
}
