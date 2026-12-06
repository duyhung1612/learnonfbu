"use client";

import { ReactNode, useEffect, useState } from "react";
import { MotionConfig, motion, useReducedMotion } from "framer-motion";

/** Lucian UX/UI Prompt motion easing presets */
export const UX_EASE = [0.2, 0.8, 0.2, 1] as const;
export const UX_SPRING = [0.34, 1.45, 0.64, 1] as const;
export const UX_STD = [0.22, 1, 0.36, 1] as const;

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/**
 * #098 Live metric with rolling/eased count-up using Lucian deceleration curve.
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
      const eased = 1 - Math.pow(1 - progress, 4);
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
    <motion.span
      initial={prefersReduced ? false : { opacity: 0.35, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: UX_EASE }}
      className="inline-block tabular-nums"
    >
      {prefix}
      {formatted}
      {suffix}
    </motion.span>
  );
}

/**
 * #237 Line-by-line mask reveal upward from under an invisible clip mask.
 */
export function LineMaskReveal({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <div className={`overflow-hidden ${className}`}>
      <motion.div
        initial={prefersReduced ? false : { y: "100%", opacity: 0 }}
        animate={{ y: "0%", opacity: 1 }}
        transition={{ duration: 0.32, delay, ease: UX_EASE }}
      >
        {children}
      </motion.div>
    </div>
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
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: UX_EASE }}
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
  delayStepMs = 35,
}: {
  index: number;
  children: ReactNode;
  className?: string;
  delayStepMs?: number;
}) {
  const prefersReduced = useReducedMotion();
  const cappedDelay = Math.min(index * (delayStepMs / 1000), 0.42);
  return (
    <motion.tr
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: cappedDelay, ease: UX_EASE }}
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
  delayStepMs = 55,
}: {
  index: number;
  children: ReactNode;
  className?: string;
  delayStepMs?: number;
}) {
  const prefersReduced = useReducedMotion();
  const cappedDelay = Math.min(index * (delayStepMs / 1000), 0.42);
  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.24, delay: cappedDelay, ease: UX_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
