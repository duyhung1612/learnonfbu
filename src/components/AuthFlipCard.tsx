"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  motion,
  useAnimationControls,
  useReducedMotion,
} from "framer-motion";

export type FlipDirection = "left" | "right";

/**
 * Shared 3D card-flip navigation hook for /login and /register transitions.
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
        x: [0, -6, 6, -4, 4, 0],
        transition: { duration: 0.28, ease: "easeOut" },
      });
    }
  }, [shakeTick, prefersReduced, shakeCtrl]);

  const animateState =
    exitRotateY !== null
      ? { opacity: 0, rotateY: exitRotateY, scale: 0.94 }
      : leavingFade
      ? { opacity: 0, rotateY: 0, scale: 0.98 }
      : { opacity: 1, rotateY: 0, scale: 1 };

  return (
    <div style={{ perspective: 1200 }}>
      <motion.div
        initial={
          prefersReduced
            ? false
            : { opacity: 0, rotateY: entryFromDeg, scale: 0.96 }
        }
        animate={animateState}
        transition={{
          duration: exitRotateY !== null ? 0.22 : 0.26,
          ease: exitRotateY !== null ? "easeIn" : "easeOut",
        }}
        style={{ transformStyle: "preserve-3d" }}
      >
        <motion.div animate={shakeCtrl} className={className}>
          {children}
        </motion.div>
      </motion.div>
    </div>
  );
}
