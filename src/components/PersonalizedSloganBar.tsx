"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import { shouldHidePrimaryNavbar } from "./NavbarClient";

export interface SloganChangeEventDetail {
  userId?: string | null;
  enabled: boolean;
  globalEnabled?: boolean;
  speedSeconds?: number;
  messages?: string[];
}

export function PersonalizedSloganBar({
  userId = null,
  enabled,
  globalEnabled = true,
  speedSeconds = 34,
  messages,
}: {
  userId?: string | null;
  enabled: boolean;
  globalEnabled?: boolean;
  speedSeconds?: number;
  messages: string[];
  isAuthenticated?: boolean;
}) {
  const pathname = usePathname() || "";
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  const serverKey = `${userId ?? "guest"}|${globalEnabled ? 1 : 0}|${
    enabled ? 1 : 0
  }|${speedSeconds}|${messages.join("\u0001")}`;

  const [override, setOverride] = useState<{
    forServerKey: string;
    forUserId: string | null;
    globalEnabled: boolean;
    enabled: boolean;
    speedSeconds: number;
    messages: string[];
  } | null>(null);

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

  useEffect(() => {
    const onSloganChange = (event: Event) => {
      const detail = (event as CustomEvent<SloganChangeEventDetail>)?.detail;
      if (!detail || typeof detail.enabled !== "boolean") return;
      if (detail.userId && userId && detail.userId !== userId) return;
      if (!userId && detail.userId) return;
      const nextGlobalEnabled =
        typeof detail.globalEnabled === "boolean"
          ? detail.globalEnabled
          : globalEnabled;
      setOverride({
        forServerKey: serverKey,
        forUserId: userId,
        globalEnabled: nextGlobalEnabled,
        enabled: nextGlobalEnabled ? detail.enabled : false,
        speedSeconds:
          typeof detail.speedSeconds === "number"
            ? detail.speedSeconds
            : speedSeconds,
        messages: Array.isArray(detail.messages) ? detail.messages : messages,
      });
    };

    window.addEventListener("fbu-slogan-change", onSloganChange);
    return () => {
      window.removeEventListener("fbu-slogan-change", onSloganChange);
    };
  }, [globalEnabled, messages, serverKey, speedSeconds, userId]);

  const activeOverride =
    override &&
    override.forServerKey === serverKey &&
    override.forUserId === userId
      ? override
      : null;

  const effectiveGlobalEnabled = activeOverride
    ? activeOverride.globalEnabled
    : globalEnabled;
  const effectiveEnabled = effectiveGlobalEnabled
    ? activeOverride
      ? activeOverride.enabled
      : enabled
    : false;
  const effectiveSpeed = activeOverride ? activeOverride.speedSeconds : speedSeconds;
  const effectiveMessages = activeOverride ? activeOverride.messages : messages;

  if (!effectiveEnabled || shouldHidePrimaryNavbar(pathname)) {
    return null;
  }

  const isResourceReader = /^\/student\/resources\/[^/]+$/.test(pathname);
  const safeSpeed = Math.min(90, Math.max(12, Math.round(effectiveSpeed || 34)));
  const joinedMessages = effectiveMessages.map((m) => m.trim()).filter(Boolean);
  if (joinedMessages.length === 0) return null;

  return (
    <div
      data-testid="personalized-slogan-bar"
      role="region"
      aria-label="Slogan Learn on FBU"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onTouchCancel={() => setPaused(false)}
      className={`no-print relative z-30 border-b border-blue-200/70 bg-gradient-to-r from-blue-50 via-indigo-50/80 to-sky-50 text-blue-950 select-none${
        isResourceReader ? " [@media(max-height:520px)]:hidden" : ""
      }`}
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
                  className="flex shrink-0 items-center gap-8 pl-5 pr-3"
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
