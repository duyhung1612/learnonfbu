"use client";

import { ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useMobileResultLite } from "@/lib/use-mobile-result-lite";

const emptySubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

/** Lucian UX/UI Prompt motion easing presets */
export const UX_EASE = [0.2, 0.8, 0.2, 1] as const;
export const UX_SPRING = [0.22, 1.08, 0.36, 1] as const;
export const UX_STD = [0.22, 1, 0.36, 1] as const;

export function MotionProvider({
  children,
  nonce,
  reduceMotion = false,
}: {
  children: ReactNode;
  nonce?: string;
  reduceMotion?: boolean;
}) {
  const pathname = usePathname() || "";
  const isMobileResultLite = useMobileResultLite(pathname);
  const [liveOverride, setLiveOverride] = useState<{
    serverBase: boolean;
    value: boolean;
  } | null>(null);

  const effectiveReduceMotion =
    liveOverride && liveOverride.serverBase === reduceMotion
      ? liveOverride.value
      : reduceMotion;

  useEffect(() => {
    const onMotionChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ reduceMotion?: boolean }>).detail;
      if (typeof detail?.reduceMotion === "boolean") {
        setLiveOverride({
          serverBase: reduceMotion,
          value: detail.reduceMotion,
        });
      }
    };
    window.addEventListener("fbu-motion-change", onMotionChange);
    return () => {
      window.removeEventListener("fbu-motion-change", onMotionChange);
    };
  }, [reduceMotion]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      if (effectiveReduceMotion) {
        document.documentElement.dataset.reduceMotion = "true";
      } else {
        delete document.documentElement.dataset.reduceMotion;
      }
    }
  }, [effectiveReduceMotion]);

  return (
    <MotionConfig
      reducedMotion={effectiveReduceMotion || isMobileResultLite ? "always" : "never"}
      nonce={nonce}
    >
      {children}
    </MotionConfig>
  );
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
  const safeDuration = Math.min(Math.max(durationMs, 150), 700);
  const [display, setDisplay] = useState<number>(value);

  useEffect(() => {
    setDisplay(value);
  }, [value, safeDuration, decimals]);

  const formatted =
    decimals > 0
      ? Number(display.toFixed(decimals)).toString()
      : Math.round(display).toLocaleString("vi-VN");

  return (
    <motion.span
      initial={{ opacity: 0.35, y: 4 }}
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
  return (
    <div className={`overflow-hidden ${className}`}>
      <motion.div
        initial={{ y: "100%", opacity: 0 }}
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
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: UX_STD }}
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
  delayStepMs = 24,
  onClick,
}: {
  index: number;
  children: ReactNode;
  className?: string;
  delayStepMs?: number;
  onClick?: () => void;
}) {
  const cappedDelay = Math.min(index * (delayStepMs / 1000), 0.22);
  return (
    <motion.tr
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay: cappedDelay, ease: UX_STD }}
      onClick={onClick}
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
  delayStepMs = 38,
  onClick,
}: {
  index: number;
  children: ReactNode;
  className?: string;
  delayStepMs?: number;
  onClick?: () => void;
}) {
  const cappedDelay = Math.min(index * (delayStepMs / 1000), 0.22);
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, delay: cappedDelay, ease: UX_STD }}
      onClick={onClick}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedModal({
  open,
  onClose,
  children,
  maxWidthClass = "max-w-lg",
  zIndexClass = "z-[90]",
  panelClassName = "p-6",
}: {
  open: boolean;
  onClose?: () => void;
  children: ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
  panelClassName?: string;
}) {
  const isClient = useIsClient();

  useEffect(() => {
    if (!open || !onClose) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const body = document.body;
    const currentCount = Number(body.dataset.fbuModalCount || "0");
    if (currentCount === 0) {
      body.dataset.fbuPrevOverflow = body.style.overflow || "";
      body.style.overflow = "hidden";
    }
    body.dataset.fbuModalCount = String(currentCount + 1);
    return () => {
      const nextCount = Math.max(0, Number(body.dataset.fbuModalCount || "1") - 1);
      if (nextCount === 0) {
        body.style.overflow = body.dataset.fbuPrevOverflow || "";
        delete body.dataset.fbuModalCount;
        delete body.dataset.fbuPrevOverflow;
      } else {
        body.dataset.fbuModalCount = String(nextCount);
      }
    };
  }, [open]);

  if (!isClient) {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: UX_EASE }}
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) onClose();
          }}
          className={`fixed inset-0 ${zIndexClass} flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[2px]`}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            transition={{ duration: 0.18, ease: UX_STD }}
            className={`my-auto will-change-[transform,opacity] w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl ${panelClassName}`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
