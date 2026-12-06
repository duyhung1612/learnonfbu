"use client";

import { ReactNode, useEffect, useState } from "react";
import { MotionConfig, motion, useReducedMotion } from "framer-motion";

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/**
 * Hiệu ứng đếm số từ 0 lên giá trị thật trong tối đa 600ms–750ms.
 * Tự động hiển thị ngay giá trị cuối khi bật prefers-reduced-motion.
 */
export function CountUpNumber({
  value,
  durationMs = 600,
  decimals = 0,
  prefix = "",
  suffix = "",
}: {
  value: number;
  durationMs?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}) {
  const prefersReduced = useReducedMotion();
  const safeDuration = Math.min(Math.max(durationMs, 150), 800);
  const [display, setDisplay] = useState<number>(prefersReduced ? value : 0);

  useEffect(() => {
    if (prefersReduced) return;

    let rafId = 0;
    const start = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / safeDuration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = value * eased;
      setDisplay(progress >= 1 ? value : current);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, safeDuration, prefersReduced]);

  const renderedValue = prefersReduced ? value : display;
  const formatted =
    decimals > 0
      ? Number(renderedValue.toFixed(decimals)).toString()
      : Math.round(renderedValue).toLocaleString("vi-VN");

  return (
    <span>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export function PageFadeIn({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerRow({
  index,
  children,
  className = "",
  delayStepMs = 40,
}: {
  index: number;
  children: ReactNode;
  className?: string;
  delayStepMs?: number;
}) {
  const prefersReduced = useReducedMotion();
  const cappedDelay = Math.min(index * (delayStepMs / 1000), 0.45);
  return (
    <motion.tr
      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: cappedDelay, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.tr>
  );
}

export function StaggerCard({
  index,
  children,
  className = "",
  delayStepMs = 60,
}: {
  index: number;
  children: ReactNode;
  className?: string;
  delayStepMs?: number;
}) {
  const prefersReduced = useReducedMotion();
  const cappedDelay = Math.min(index * (delayStepMs / 1000), 0.45);
  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: cappedDelay, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
