"use client";

import { useEffect, useState } from "react";
import { Crown, Sparkles } from "lucide-react";

const LOGIN_WELCOME_STORAGE_KEY = "fbu_premium_welcome";
const LOGIN_WELCOME_MAX_AGE_MS = 45_000;

const BURST_CLASSES: ReadonlyArray<string> = [
  "fbu-premium-burst-p0 fbu-premium-burst-star",
  "fbu-premium-burst-p1",
  "fbu-premium-burst-p2 fbu-premium-burst-star",
  "fbu-premium-burst-p3",
  "fbu-premium-burst-p4 fbu-premium-burst-star",
  "fbu-premium-burst-p5",
  "fbu-premium-burst-p6 fbu-premium-burst-star",
  "fbu-premium-burst-p7",
  "fbu-premium-burst-p8 fbu-premium-burst-star",
  "fbu-premium-burst-p9",
  "fbu-premium-burst-p10 fbu-premium-burst-star",
  "fbu-premium-burst-p11",
];

function isMotionReduced(): boolean {
  if (typeof window === "undefined") return true;
  if (document.documentElement.dataset.reduceMotion === "true") return true;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

/**
 * Đánh dấu phiên đăng nhập Premium để trang /student chào mừng 1 lần (không lặp khi reload).
 */
export function markPremiumLoginWelcome() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(LOGIN_WELCOME_STORAGE_KEY, String(Date.now()));
  } catch {
    // Bỏ qua nếu trình duyệt chặn sessionStorage
  }
}

/**
 * Hiệu ứng ánh kim ngắn 1 lần (100% CSS class tuân thủ CSP nghiêm ngặt, không vòng lặp, không gọi API, tự gỡ khỏi DOM sau khi chạy xong).
 */
export function PremiumMomentEffect({
  variant,
  scopeKey,
  score,
  isMobileLite = false,
}: {
  variant: "login" | "enter-class" | "high-score";
  scopeKey?: string;
  score?: number;
  isMobileLite?: boolean;
}) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (variant === "high-score" && isMobileLite) return;
    if (isMotionReduced()) return;

    let shouldPlay = false;
    try {
      if (variant === "login") {
        const raw = window.sessionStorage.getItem(LOGIN_WELCOME_STORAGE_KEY);
        if (raw) {
          window.sessionStorage.removeItem(LOGIN_WELCOME_STORAGE_KEY);
          const ts = Number(raw);
          if (Number.isFinite(ts) && Date.now() - ts <= LOGIN_WELCOME_MAX_AGE_MS) {
            shouldPlay = true;
          }
        }
      } else {
        const key =
          variant === "enter-class"
            ? `fbu_premium_class_fx:${scopeKey || "default"}`
            : `fbu_premium_score_fx:${scopeKey || "default"}`;
        if (!window.sessionStorage.getItem(key)) {
          window.sessionStorage.setItem(key, "1");
          shouldPlay = true;
        }
      }
    } catch {
      shouldPlay = false;
    }

    if (!shouldPlay) return;
    const rafId = window.requestAnimationFrame(() => setActive(true));
    const endMs = variant === "enter-class" ? 1400 : 2750;
    const timer = window.setTimeout(() => setActive(false), endMs);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timer);
    };
  }, [variant, scopeKey, isMobileLite]);

  if (!active) return null;

  if (variant === "enter-class") {
    return (
      <div
        aria-hidden="true"
        data-testid="premium-enter-class-effect"
        className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[inherit]"
      >
        <div className="fbu-premium-rim-flash absolute inset-y-0 -left-1/3 w-2/5" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      data-testid={
        variant === "login"
          ? "premium-login-welcome-effect"
          : "premium-high-score-effect"
      }
      className="pointer-events-none fixed inset-x-0 top-[7.5rem] z-[95] flex flex-col items-center px-4 sm:top-[7.75rem]"
    >
      <div className="relative flex items-center justify-center">
        {/* Hào quang nở nhẹ 1 lần */}
        <span className="fbu-premium-moment-halo absolute h-20 w-72 rounded-full" />

        {/* Pháo sáng ánh kim ngắn 1 lần */}
        {BURST_CLASSES.map((cls, idx) => (
          <span
            key={idx}
            className={`fbu-premium-confetti-dot absolute rounded-[2px] ${cls}`}
          />
        ))}

        {/* Dải chúc mừng ngắn tự tắt */}
        <div className="fbu-premium-moment-banner relative z-10 inline-flex items-center gap-2 rounded-full border border-amber-200/95 bg-gradient-to-r from-[#3b1502] via-[#78350f] to-[#b45309] px-4 py-2 text-xs font-extrabold text-amber-50 shadow-[0_14px_34px_-8px_rgba(180,83,9,0.58)] sm:px-5 sm:py-2.5 sm:text-sm">
          {variant === "login" ? (
            <>
              <Crown className="h-4 w-4 shrink-0 text-yellow-300" />
              <span>Chào mừng tài khoản Premium trở lại!</span>
              <Sparkles className="h-4 w-4 shrink-0 text-yellow-200" />
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4 shrink-0 text-yellow-200" />
              <span>
                Xuất sắc Premium!{" "}
                {typeof score === "number"
                  ? `${Number(score.toFixed(2))}/10 điểm`
                  : "Điểm cao"}
              </span>
              <Crown className="h-4 w-4 shrink-0 text-yellow-300" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
