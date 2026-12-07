"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

const SNOWFLAKES = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: `${((i * 19 + 7) % 94) + 3}%`,
  size: 10 + (i % 4) * 3,
  duration: `${10 + (i % 5) * 2.5}s`,
  delay: `${-((i * 1.7) % 10)}s`,
  opacity: 0.35 + (i % 3) * 0.16,
}));

export function ChristmasThemeLayer() {
  const prefersReduced = useReducedMotion();
  const [enabled, setEnabled] = useState<boolean>(false);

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

    void loadTheme();
    const onThemeUpdated = () => {
      void loadTheme();
    };
    window.addEventListener("fbu-theme-updated", onThemeUpdated);
    return () => {
      active = false;
      window.removeEventListener("fbu-theme-updated", onThemeUpdated);
    };
  }, []);

  if (!enabled) return null;

  return (
    <>
      <style>{`
        @keyframes fbuSnowFall {
          0% {
            transform: translate3d(0, -12vh, 0) rotate(0deg);
          }
          50% {
            transform: translate3d(18px, 50vh, 0) rotate(180deg);
          }
          100% {
            transform: translate3d(-12px, 108vh, 0) rotate(360deg);
          }
        }
      `}</style>

      {/* Dải màu Noel nhẹ trên cùng — pointer-events-none */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-20 h-1 bg-gradient-to-r from-red-600 via-emerald-600 to-amber-400 opacity-85"
      />

      {/* Tuyết rơi nhẹ không cản thao tác click */}
      {!prefersReduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[5] overflow-hidden select-none"
        >
          {SNOWFLAKES.map((f) => (
            <span
              key={f.id}
              style={{
                position: "absolute",
                left: f.left,
                top: "-5vh",
                fontSize: `${f.size}px`,
                opacity: f.opacity,
                color: f.id % 3 === 0 ? "#93c5fd" : "#bae6fd",
                textShadow: "0 1px 4px rgba(15, 23, 42, 0.14)",
                animation: `fbuSnowFall ${f.duration} linear ${f.delay} infinite`,
              }}
            >
              ❄
            </span>
          ))}
        </div>
      )}
    </>
  );
}
