"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { HideOnMobileResult } from "./MobileResultEffectsGate";

const LazyChristmasThemeLayer = dynamic(
  () =>
    import("./ChristmasThemeLayer").then((mod) => ({
      default: mod.ChristmasThemeLayer,
    })),
  { ssr: false }
);

const LazyGlobalFloatingPet = dynamic(
  () =>
    import("./GlobalFloatingPet").then((mod) => ({
      default: mod.GlobalFloatingPet,
    })),
  { ssr: false }
);

/**
 * Tải thú cưng và hiệu ứng tuyết rơi sau khi nội dung chính đã hiển thị xong
 * (không tắt animation — chỉ tách bundle để trang và chuyển trang nhanh hơn).
 */
export function DeferredLayoutEffects(props: {
  christmasEnabled: boolean;
  userId: string | null;
  initialPetKey: string;
  initialPetName: string;
  initialIsPremiumPet: boolean;
  isPremiumAccount: boolean;
  isPremiumUser?: boolean;
  ownerNickname?: string | null;
  currentStreak: number;
  lastStudyDate: string | null;
  hasInProgressAttempt: boolean;
}) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: number | undefined;
    let idleId: number | undefined;

    const activate = () => {
      if (!cancelled) setReady(true);
    };

    const rafId = window.requestAnimationFrame(() => {
      const win = window as Window & {
        requestIdleCallback?: (
          cb: () => void,
          opts?: { timeout: number }
        ) => number;
      };
      if (typeof win.requestIdleCallback === "function") {
        idleId = win.requestIdleCallback(activate, { timeout: 350 });
      } else {
        timeoutId = window.setTimeout(activate, 160);
      }
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleId !== undefined && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
    };
  }, []);

  if (!ready) return null;

  return (
    <>
      <LazyChristmasThemeLayer initialEnabled={props.christmasEnabled} />
      {props.userId && (
        <HideOnMobileResult>
          <LazyGlobalFloatingPet
            userId={props.userId}
            initialPetKey={props.initialPetKey}
            initialPetName={props.initialPetName}
            initialIsPremiumPet={props.initialIsPremiumPet}
            isPremiumAccount={props.isPremiumAccount}
            isPremiumUser={props.isPremiumUser}
            ownerNickname={props.ownerNickname}
            currentStreak={props.currentStreak}
            lastStudyDate={props.lastStudyDate}
            hasInProgressAttempt={props.hasInProgressAttempt}
          />
        </HideOnMobileResult>
      )}
    </>
  );
}
