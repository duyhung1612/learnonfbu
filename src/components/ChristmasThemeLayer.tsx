"use client";

import { useEffect, useState } from "react";

const SNOWFLAKES = Array.from({ length: 14 }, (_, i) => ({
  id: i,
  left: `${((i * 23 + 7) % 94) + 3}%`,
  size: 10 + (i % 4) * 3,
  duration: `${10 + (i % 5) * 2.5}s`,
  delay: `${-((i * 1.7) % 10)}s`,
  opacity: 0.32 + (i % 3) * 0.14,
}));

export function ChristmasThemeLayer({
  initialEnabled = false,
}: {
  initialEnabled?: boolean;
}) {
  const [enabled, setEnabled] = useState<boolean>(initialEnabled);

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
      {/* Dải màu Noel nhẹ trên cùng — pointer-events-none */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-20 h-1 bg-gradient-to-r from-red-600 via-emerald-600 to-amber-400 opacity-85"
      />

      {/* Tuyết rơi nhẹ không cản thao tác click */}
      <div
        aria-hidden="true"
        style={{ contain: "strict" }}
        className="pointer-events-none fixed inset-0 z-[5] overflow-hidden select-none"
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
  );
}
