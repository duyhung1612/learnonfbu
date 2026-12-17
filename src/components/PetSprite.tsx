"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getPetSpriteEntry,
  type PetAnimationState,
} from "@/lib/pet-sprites";
import { renderPetArtworkSvg } from "./PetArtwork";

const HAPPY_CLICK_LINES = [
  "Cố lên bạn ơi! ✨",
  "Học vui quá nè! 🎉",
  "Mình cổ vũ bạn đó! 💛",
  "Sẵn sàng chinh phục! ★",
];

function readReducedMotionFlag(): boolean {
  if (typeof window === "undefined") return false;
  const mediaReduced = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const appReduced =
    document.documentElement?.getAttribute("data-reduce-motion") === "true";
  return Boolean(mediaReduced || appReduced);
}

export function PetSprite({
  petKey,
  state = "idle",
  sizeClass = "h-16 w-16",
  alt = "Thú cưng đồng hành",
  interactive = false,
  allowSleepAfterMs = null,
  reactionNonce = 0,
  showSpeechBubble = false,
  speechText = null,
  animate = true,
  className = "",
  onPetClick,
}: {
  petKey: string;
  state?: PetAnimationState;
  sizeClass?: string;
  alt?: string;
  interactive?: boolean;
  allowSleepAfterMs?: number | null;
  reactionNonce?: number;
  showSpeechBubble?: boolean;
  speechText?: string | null;
  animate?: boolean;
  className?: string;
  onPetClick?: () => void;
}) {
  const entry = useMemo(() => getPetSpriteEntry(petKey), [petKey]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [spriteFailed, setSpriteFailed] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const [isTabVisible, setIsTabVisible] = useState(true);
  const [clickMood, setClickMood] = useState<PetAnimationState | null>(null);
  const [clickSpeech, setClickSpeech] = useState<string | null>(null);
  const [isAsleep, setIsAsleep] = useState(false);
  const [frameIndex, setFrameIndex] = useState(0);

  const clickTimersRef = useRef<number[]>([]);
  const sleepTimerRef = useRef<number | null>(null);
  const clickCountRef = useRef(0);

  useEffect(() => {
    setSpriteFailed(false);
    setFrameIndex(0);
  }, [petKey]);

  // Theo dõi prefers-reduced-motion và cấu hình data-reduce-motion của web
  useEffect(() => {
    if (typeof window === "undefined") return;
    setReduceMotion(readReducedMotionFlag());

    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(readReducedMotionFlag());

    mq?.addEventListener?.("change", sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-reduce-motion"],
    });

    return () => {
      mq?.removeEventListener?.("change", sync);
      observer.disconnect();
    };
  }, []);

  // Tạm dừng chuyển khung hình khi cuộn khuất khỏi màn hình hoặc chuyển tab
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const obs = new IntersectionObserver(
      (entries) => {
        const hit = entries[0];
        if (hit) setIsInView(hit.isIntersecting);
      },
      { rootMargin: "80px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncVis = () =>
      setIsTabVisible(document.visibilityState === "visible");
    syncVis();
    document.addEventListener("visibilitychange", syncVis);
    return () => document.removeEventListener("visibilitychange", syncVis);
  }, []);

  const clearClickTimers = useCallback(() => {
    for (const id of clickTimersRef.current) {
      window.clearTimeout(id);
    }
    clickTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearClickTimers();
      if (sleepTimerRef.current !== null) {
        window.clearTimeout(sleepTimerRef.current);
      }
    };
  }, [clearClickTimers]);

  // Chế độ ngủ gật nhẹ khi đứng yên lâu (nếu được bật)
  useEffect(() => {
    if (sleepTimerRef.current !== null) {
      window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    setIsAsleep(false);

    if (!allowSleepAfterMs || state !== "idle" || clickMood) {
      return;
    }

    sleepTimerRef.current = window.setTimeout(() => {
      setIsAsleep(true);
    }, allowSleepAfterMs);

    return () => {
      if (sleepTimerRef.current !== null) {
        window.clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = null;
      }
    };
  }, [allowSleepAfterMs, state, clickMood, reactionNonce]);

  const effectiveState: PetAnimationState =
    clickMood || (state === "idle" && isAsleep ? "sleep" : state);

  const stateSpec = entry
    ? entry.states[effectiveState] ?? entry.states.idle
    : null;

  useEffect(() => {
    setFrameIndex(0);
    if (
      !entry ||
      !stateSpec ||
      spriteFailed ||
      !animate ||
      reduceMotion ||
      !isInView ||
      !isTabVisible ||
      stateSpec.frames <= 1
    ) {
      return;
    }

    const intervalMs = Math.max(90, Math.round(1000 / stateSpec.fps));
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => {
        const next = prev + 1;
        if (next >= stateSpec.frames) {
          return stateSpec.loop ? 0 : stateSpec.frames - 1;
        }
        return next;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [
    entry,
    stateSpec,
    spriteFailed,
    animate,
    reduceMotion,
    isInView,
    isTabVisible,
  ]);

  const handleActivate = useCallback(
    (e?: React.MouseEvent | React.KeyboardEvent) => {
      if (!interactive) return;
      e?.stopPropagation();
      e?.preventDefault();

      clearClickTimers();
      setIsAsleep(false);
      clickCountRef.current += 1;
      const line =
        HAPPY_CLICK_LINES[(clickCountRef.current - 1) % HAPPY_CLICK_LINES.length];

      setClickMood("wave");
      setClickSpeech(line);
      onPetClick?.();

      const t1 = window.setTimeout(() => {
        setClickMood("happy");
      }, 750);
      const t2 = window.setTimeout(() => {
        setClickMood(null);
        setClickSpeech(null);
      }, 2200);
      clickTimersRef.current = [t1, t2];
    },
    [interactive, clearClickTimers, onPetClick]
  );

  const activeSpeech = clickSpeech || speechText || (effectiveState === "sleep" ? "Zzz..." : null);

  const content =
    entry && !spriteFailed && stateSpec ? (
      <div className="relative h-full w-full overflow-hidden select-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={entry.src}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setSpriteFailed(true)}
          style={{
            width: `${entry.cols * 100}%`,
            height: `${entry.rows * 100}%`,
            maxWidth: "none",
            willChange: animate && !reduceMotion ? "transform" : undefined,
            transform: `translate3d(-${
              ((reduceMotion || !animate ? 0 : frameIndex) * 100) / entry.cols
            }%, -${(stateSpec.row * 100) / entry.rows}%, 0)`,
          }}
          className="pointer-events-none block select-none"
        />
      </div>
    ) : (
      <svg
        viewBox="-8 -8 80 80"
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
        role="img"
        aria-label={alt}
      >
        {renderPetArtworkSvg(petKey)}
      </svg>
    );

  return (
    <div
      ref={containerRef}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `${alt} — Bấm để tương tác` : undefined}
      title={interactive ? `Chạm vào ${alt}` : alt}
      onClick={interactive ? handleActivate : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                handleActivate(e);
              }
            }
          : undefined
      }
      className={`relative inline-flex items-center justify-center ${sizeClass} ${
        interactive
          ? "cursor-pointer select-none transition-transform duration-150 hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-xl"
          : ""
      } ${className}`}
    >
      {content}

      {showSpeechBubble && activeSpeech && (
        <span
          className={`pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-sm z-20 ${
            effectiveState === "sad"
              ? "border-sky-200 bg-sky-50 text-sky-800"
              : effectiveState === "sleep"
              ? "border-indigo-200 bg-indigo-50 text-indigo-700"
              : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          {activeSpeech}
        </span>
      )}
    </div>
  );
}
