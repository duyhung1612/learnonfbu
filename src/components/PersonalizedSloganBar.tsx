"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import { DEFAULT_GUEST_SLOGANS } from "@/lib/slogans";
import { shouldHidePrimaryNavbar } from "./NavbarClient";

export function PersonalizedSloganBar({
  enabled,
  speedSeconds = 34,
  messages,
  isAuthenticated = false,
}: {
  enabled: boolean;
  speedSeconds?: number;
  messages: string[];
  isAuthenticated?: boolean;
}) {
  const pathname = usePathname() || "";
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const syncMotion = () => {
      const domReduced =
        document.documentElement.dataset.reduceMotion === "true";
      const sysReduced =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setReduceMotion(domReduced || sysReduced);
    };
    syncMotion();

    const onMotionChange = (event: Event) => {
      const detail = (event as CustomEvent<{ reduceMotion?: boolean }>)?.detail;
      const sysReduced =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (typeof detail?.reduceMotion === "boolean") {
        setReduceMotion(detail.reduceMotion || sysReduced);
      } else {
        syncMotion();
      }
    };

    const mql =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    mql?.addEventListener?.("change", syncMotion);
    window.addEventListener("fbu-motion-change", onMotionChange);

    return () => {
      mql?.removeEventListener?.("change", syncMotion);
      window.removeEventListener("fbu-motion-change", onMotionChange);
    };
  }, []);

  if (!enabled || shouldHidePrimaryNavbar(pathname)) {
    return null;
  }

  const safeSpeed = Math.min(90, Math.max(12, Math.round(speedSeconds || 34)));
  const cleanedMessages = messages.map((m) => m.trim()).filter(Boolean);
  const joinedMessages =
    cleanedMessages.length > 0
      ? cleanedMessages
      : !isAuthenticated
      ? DEFAULT_GUEST_SLOGANS
      : [];
  if (joinedMessages.length === 0) return null;

  return (
    <div
      data-testid="personalized-slogan-bar"
      role="region"
      aria-label="Slogan học tập cá nhân hóa"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onTouchCancel={() => setPaused(false)}
      className="no-print relative z-30 border-b border-blue-200/70 bg-gradient-to-r from-blue-50 via-indigo-50/80 to-sky-50 text-blue-950 select-none"
    >
      <div className="mx-auto flex min-h-[34px] max-w-[1440px] items-center gap-2 px-3 py-1 sm:px-5 xl:px-6">
        <span
          aria-hidden="true"
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600/10 text-blue-700"
        >
          <Sparkles className="h-3 w-3" />
        </span>

        {reduceMotion ? (
          <p
            data-testid="personalized-slogan-static"
            className="min-w-0 flex-1 text-[12px] font-medium leading-snug text-blue-900 break-words sm:text-[12.5px]"
          >
            {joinedMessages[0]}
          </p>
        ) : (
          <div className="fbu-slogan-viewport relative min-w-0 flex-1 overflow-hidden">
            <div
              data-testid="personalized-slogan-track"
              data-paused={paused ? "true" : "false"}
              style={
                {
                  "--fbu-slogan-duration": `${safeSpeed}s`,
                } as React.CSSProperties
              }
              className={`fbu-slogan-track flex w-max items-center ${
                paused ? "fbu-slogan-paused" : ""
              }`}
            >
              {[0, 1].map((dupIdx) => (
                <div
                  key={dupIdx}
                  aria-hidden={dupIdx === 1 ? "true" : undefined}
                  className="flex shrink-0 items-center gap-8 pr-8"
                >
                  {joinedMessages.map((msg, i) => (
                    <span
                      key={`${dupIdx}-${i}`}
                      className="inline-flex items-center gap-2 whitespace-nowrap text-[12px] font-semibold tracking-[0.005em] text-blue-900 sm:text-[12.5px]"
                    >
                      <span>{msg}</span>
                      <span
                        aria-hidden="true"
                        className="inline-block h-1 w-1 rounded-full bg-blue-400"
                      />
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
