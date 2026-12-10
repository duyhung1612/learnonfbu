"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Thanh tiến độ cuộn siêu mảnh phía trên cùng màn hình (0 React re-render khi cuộn).
 * Tự ẩn trong phòng làm bài thi để tránh gây mất tập trung.
 */
export function ScrollProgressBar() {
  const pathname = usePathname() || "";
  const barRef = useRef<HTMLDivElement>(null);
  const hiddenOnExam = pathname.startsWith("/student/attempts/");

  useEffect(() => {
    if (hiddenOnExam) return;

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const bar = barRef.current;
      if (!bar) return;
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - window.innerHeight;
      if (scrollable <= 120) {
        bar.style.opacity = "0";
        bar.style.transform = "scaleX(0)";
        return;
      }
      const ratio = Math.min(1, Math.max(0, window.scrollY / scrollable));
      bar.style.opacity = ratio > 0.01 ? "1" : "0";
      bar.style.transform = `scaleX(${ratio})`;
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [hiddenOnExam, pathname]);

  if (hiddenOnExam) return null;

  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px]"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left scale-x-0 bg-gradient-to-r from-blue-600 via-sky-400 to-indigo-500 opacity-0 transition-opacity duration-200 will-change-transform"
      />
    </div>
  );
}
