"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  motion,
  useAnimationControls,
  useReducedMotion,
} from "framer-motion";
import { UX_EASE } from "./MotionPrimitives";

export type FlipDirection = "left" | "right";

/**
 * Shared Lucian #052-inspired 3D card-flip navigation hook for /login and /register transitions.
 */
export function useCardFlipNav() {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const [exitRotateY, setExitRotateY] = useState<number | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  function flipNavigate(
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    direction: FlipDirection = "right"
  ) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    if (exitRotateY !== null) return;

    if (prefersReduced) {
      router.push(href);
      return;
    }

    setExitRotateY(direction === "left" ? -90 : 90);
    timerRef.current = window.setTimeout(() => {
      router.push(href);
    }, 220);
  }

  return {
    isFlippingOut: exitRotateY !== null,
    exitRotateY,
    flipNavigate,
  };
}

export function AuthFlipCard({
  children,
  entryFromDeg,
  exitRotateY,
  leavingFade = false,
  shakeTick = 0,
  className = "",
}: {
  children: ReactNode;
  entryFromDeg: number;
  exitRotateY: number | null;
  leavingFade?: boolean;
  shakeTick?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const shakeCtrl = useAnimationControls();

  useEffect(() => {
    if (shakeTick > 0 && !prefersReduced) {
      void shakeCtrl.start({
        x: [0, -8, 8, -5, 5, -2, 0],
        transition: { duration: 0.32, ease: UX_EASE },
      });
    }
  }, [shakeTick, prefersReduced, shakeCtrl]);

  const animateState =
    exitRotateY !== null
      ? { opacity: 0, rotateY: exitRotateY, scale: 0.94 }
      : leavingFade
      ? { opacity: 0, rotateY: 0, scale: 0.97 }
      : { opacity: 1, rotateY: 0, scale: 1 };

  return (
    <div style={{ perspective: 1200 }}>
      <motion.div
        initial={
          prefersReduced
            ? false
            : { opacity: 0, rotateY: entryFromDeg, scale: 0.95 }
        }
        animate={animateState}
        transition={{
          duration: exitRotateY !== null ? 0.22 : 0.28,
          ease: exitRotateY !== null ? "easeIn" : UX_EASE,
        }}
        style={{ transformStyle: "preserve-3d" }}
      >
        <motion.div
          animate={shakeCtrl}
          className={`relative overflow-hidden ${className}`}
        >
          {/* #052 Subtle glint sweep across the card when flipping in */}
          {!prefersReduced && (
            <motion.span
              aria-hidden="true"
              initial={{ x: "-120%", opacity: 0.55 }}
              animate={{ x: "160%", opacity: 0 }}
              transition={{ duration: 0.55, delay: 0.08, ease: UX_EASE }}
              className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-blue-100/50 to-transparent"
            />
          )}
          {children}
        </motion.div>
      </motion.div>
    </div>
  );
}
