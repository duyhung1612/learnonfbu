"use client";

import {
  CSSProperties,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { usePathname } from "next/navigation";
import { useMobileResultLite } from "@/lib/use-mobile-result-lite";

const emptySubscribe = () => () => {};

const SNOWFLAKES = Array.from({ length: 16 }, (_, i) => {
  const isLeftEdge = i % 2 === 0;
  const edgeOffset = 1 + ((i * 2.3) % 7);
  return {
    id: i,
    left: isLeftEdge ? `${edgeOffset}%` : `${99 - edgeOffset}%`,
    size: 13 + (i % 3) * 2.5,
    duration: `${10 + (i % 4) * 2.2}s`,
    delay: `${-((i * 1.6) % 10)}s`,
    opacity: 0.44 + (i % 3) * 0.08,
  };
});

const BURST_GLYPHS = ["❄", "❅", "❆", "✦"] as const;
const BURST_COLORS = ["#60a5fa", "#93c5fd", "#38bdf8", "#bae6fd"] as const;
const RAPID_CLICK_WINDOW_MS = 900;
const RAPID_CLICK_THRESHOLD = 3;
const MAX_BURST_FLAKES = 42;

interface ClickSnowFlake {
  id: number;
  x: number;
  y: number;
  bx: number;
  by: number;
  fx: number;
  fy: number;
  rot: number;
  size: number;
  durationMs: number;
  glyph: string;
  color: string;
}

function isReducedMotionActive(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.dataset.reduceMotion === "true") return true;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function ChristmasThemeLayer({
  initialEnabled = false,
}: {
  initialEnabled?: boolean;
}) {
  const pathname = usePathname() || "";
  const isMobileResultLite = useMobileResultLite(pathname);
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [enabled, setEnabled] = useState<boolean>(initialEnabled);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined" ? isReducedMotionActive() : false
  );
  const [burstFlakes, setBurstFlakes] = useState<ClickSnowFlake[]>([]);
  const clickTimesRef = useRef<number[]>([]);
  const flakeIdRef = useRef(0);
  const cleanupTimersRef = useRef<number[]>([]);

  useEffect(() => {
    let active = true;

    async function loadTheme() {
      try {
        const res = await fetch("/api/theme", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active) {
          setEnabled(Boolean(data?.christmasThemeEnabled));
        }
      } catch {
        // Ignore transient network errors
      }
    }

    const onThemeUpdated = (event: Event) => {
      const detail = (
        event as CustomEvent<{ christmasThemeEnabled?: boolean }>
      )?.detail;
      if (typeof detail?.christmasThemeEnabled === "boolean") {
        setEnabled(detail.christmasThemeEnabled);
        return;
      }
      void loadTheme();
    };
    const syncMotion = () => {
      const next = isReducedMotionActive();
      setReducedMotion(next);
      if (next) setBurstFlakes([]);
    };
    syncMotion();

    const observer =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(syncMotion)
        : null;
    if (observer && typeof document !== "undefined") {
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-reduce-motion"],
      });
    }

    window.addEventListener("fbu-theme-updated", onThemeUpdated);
    window.addEventListener("fbu-motion-change", syncMotion);
    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener("fbu-theme-updated", onThemeUpdated);
      window.removeEventListener("fbu-motion-change", syncMotion);
    };
  }, []);

  // Nhấn chuột / chạm liên tục từ 3 lần trở lên sẽ tạo hiệu ứng tuyết bung nhẹ tại vị trí nhấn
  useEffect(() => {
    if (!isClient || isMobileResultLite || pathname.startsWith("/student/attempts/")) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (isReducedMotionActive() || isTypingTarget(e.target)) return;

      const now = performance.now();
      const recent = clickTimesRef.current.filter(
        (t) => now - t <= RAPID_CLICK_WINDOW_MS
      );
      recent.push(now);
      clickTimesRef.current = recent;

      if (recent.length < RAPID_CLICK_THRESHOLD) return;

      const batchSize = 8;
      const spawnedIds: number[] = [];
      const nextBatch: ClickSnowFlake[] = Array.from(
        { length: batchSize },
        (_, idx) => {
          flakeIdRef.current += 1;
          const id = flakeIdRef.current;
          spawnedIds.push(id);
          const angle =
            (idx / batchSize) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
          const radius = 34 + Math.random() * 38;
          const bx = Math.round(Math.cos(angle) * radius);
          const by = Math.round(Math.sin(angle) * radius - 14);
          const fx = Math.round(bx * 1.35 + (Math.random() - 0.5) * 26);
          const fy = Math.round(by + 78 + Math.random() * 64);
          return {
            id,
            x: e.clientX,
            y: e.clientY,
            bx,
            by,
            fx,
            fy,
            rot: Math.round((Math.random() - 0.5) * 280),
            size: 11 + Math.floor(Math.random() * 8),
            durationMs: 1180 + Math.floor(Math.random() * 420),
            glyph: BURST_GLYPHS[id % BURST_GLYPHS.length],
            color: BURST_COLORS[id % BURST_COLORS.length],
          };
        }
      );

      setBurstFlakes((prev) =>
        [...prev, ...nextBatch].slice(-MAX_BURST_FLAKES)
      );

      const idSet = new Set(spawnedIds);
      const timerId = window.setTimeout(() => {
        setBurstFlakes((prev) => prev.filter((item) => !idSet.has(item.id)));
        cleanupTimersRef.current = cleanupTimersRef.current.filter(
          (t) => t !== timerId
        );
      }, 1680);
      cleanupTimersRef.current.push(timerId);
    };

    window.addEventListener("pointerdown", handlePointerDown, {
      passive: true,
    });
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      for (const timerId of cleanupTimersRef.current) {
        window.clearTimeout(timerId);
      }
      cleanupTimersRef.current = [];
    };
  }, [isClient, isMobileResultLite, pathname]);

  // Chỉ mount ở phía client để tránh thuộc tính inline style trong SSR HTML bị CSP chặn.
  if (!isClient || isMobileResultLite || reducedMotion) return null;

  const isActiveExamRoute =
    /^\/student\/attempts\/[^/]+$/.test(pathname) ||
    /^\/exams\/[^/]+$/.test(pathname);

  return (
    <>
      {enabled && !isActiveExamRoute && (
        <>
          {/* Dải màu Noel nhẹ trên cùng — pointer-events-none */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 top-0 z-20 h-1 bg-gradient-to-r from-red-600 via-emerald-600 to-amber-400 opacity-85"
          />

          {/* Tuyết rơi nhẹ dọc 2 mép màn hình — không che chữ, bảng hay nút thao tác */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[1] overflow-hidden select-none"
          >
            {SNOWFLAKES.map((f) => (
              <span
                key={f.id}
                className="fbu-snow-flake"
                style={{
                  position: "absolute",
                  left: f.left,
                  top: "-5vh",
                  fontSize: `${f.size}px`,
                  opacity: f.opacity,
                  color: f.id % 3 === 0 ? "#93c5fd" : "#bae6fd",
                  willChange: "transform",
                  animation: `fbuSnowFall ${f.duration} linear ${f.delay} infinite`,
                }}
              >
                ❄
              </span>
            ))}
          </div>
        </>
      )}

      {burstFlakes.length > 0 && (
        <div
          aria-hidden="true"
          className="no-print pointer-events-none fixed inset-0 z-[60] overflow-hidden select-none"
        >
          {burstFlakes.map((f) => (
            <span
              key={f.id}
              className="fbu-click-snow"
              style={
                {
                  left: `${f.x}px`,
                  top: `${f.y}px`,
                  fontSize: `${f.size}px`,
                  color: f.color,
                  "--bx": `${f.bx}px`,
                  "--by": `${f.by}px`,
                  "--fx": `${f.fx}px`,
                  "--fy": `${f.fy}px`,
                  "--rot": `${f.rot}deg`,
                  "--dur": `${f.durationMs}ms`,
                } as CSSProperties
              }
            >
              {f.glyph}
            </span>
          ))}
        </div>
      )}
    </>
  );
}
