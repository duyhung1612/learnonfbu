"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Cấu hình duy nhất cho dịp Chúc mừng năm mới trên trang chủ.
 * Lần sau đổi dịp chỉ cần chỉnh các giá trị trong hằng số này.
 */
export const NEW_YEAR_CELEBRATION_CONFIG = {
  label: "Chúc mừng năm mới 2027",
  shortYear: "2027",
  /** 00:00:00 ngày 31/12/2026 theo giờ Việt Nam (UTC+7) */
  startIso: "2026-12-31T00:00:00+07:00",
  /** Hết ngày 03/01/2027 (23:59:59.999) theo giờ Việt Nam (UTC+7) */
  endIso: "2027-01-03T23:59:59.999+07:00",
  /** Thời lượng chạy hiệu ứng pháo hoa (ms) */
  durationMs: 4500,
  /** Khóa lưu trong sessionStorage để mỗi phiên chỉ chạy 1 lần */
  sessionStorageKey: "fbu_new_year_2027_hero_played",
} as const;

export type NewYearCelebrationPhase = "before" | "active" | "after";

const START_MS = Date.parse(NEW_YEAR_CELEBRATION_CONFIG.startIso);
const END_MS = Date.parse(NEW_YEAR_CELEBRATION_CONFIG.endIso);
const MAX_ONE_SHOT_TIMEOUT_MS = 24 * 60 * 60 * 1000;

export function getNewYearCelebrationWindowMs(): {
  startMs: number;
  endMs: number;
} {
  return { startMs: START_MS, endMs: END_MS };
}

export function getNewYearCelebrationPhase(
  nowMs: number = Date.now()
): NewYearCelebrationPhase {
  if (!Number.isFinite(nowMs)) return "before";
  if (nowMs < START_MS) return "before";
  if (nowMs <= END_MS) return "active";
  return "after";
}

export function isNewYearCelebrationActive(
  nowMs: number = Date.now()
): boolean {
  return getNewYearCelebrationPhase(nowMs) === "active";
}

/**
 * Đồng bộ trạng thái mùa năm mới không gây lệch hydration:
 * - Render đầu khớp mốc serverNowMs để không nháy giao diện cũ;
 * - Sau khi mount, đối chiếu đồng hồ trình duyệt (hỗ trợ cả giả lập ngày test);
 * - Nếu sắp tới mốc bật/tắt trong vòng 24 giờ, hẹn đúng 1 timer duy nhất (không polling).
 */
export function useNewYearCelebrationPhase(
  serverNowMs?: number
): NewYearCelebrationPhase {
  const [phase, setPhase] = useState<NewYearCelebrationPhase>(() =>
    getNewYearCelebrationPhase(
      typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
        ? serverNowMs
        : START_MS - 1
    )
  );

  useEffect(() => {
    let timerId: number | null = null;

    const syncPhase = () => {
      const now = Date.now();
      const nextPhase = getNewYearCelebrationPhase(now);
      setPhase(nextPhase);

      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }

      let nextBoundaryMs: number | null = null;
      if (nextPhase === "before") {
        nextBoundaryMs = START_MS - now;
      } else if (nextPhase === "active") {
        nextBoundaryMs = END_MS - now + 10;
      }

      if (
        nextBoundaryMs !== null &&
        nextBoundaryMs > 0 &&
        nextBoundaryMs <= MAX_ONE_SHOT_TIMEOUT_MS
      ) {
        timerId = window.setTimeout(syncPhase, nextBoundaryMs);
      }
    };

    syncPhase();
    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  return phase;
}

function isReducedMotionActive(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.dataset.reduceMotion === "true") return true;
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

function hasPlayedInSession(): boolean {
  try {
    return (
      window.sessionStorage.getItem(
        NEW_YEAR_CELEBRATION_CONFIG.sessionStorageKey
      ) === "1"
    );
  } catch {
    return false;
  }
}

function markPlayedInSession(): void {
  try {
    window.sessionStorage.setItem(
      NEW_YEAR_CELEBRATION_CONFIG.sessionStorageKey,
      "1"
    );
  } catch {
    // Ignore restricted storage contexts
  }
}

export function NewYearHeroBadge({ active }: { active: boolean }) {
  if (!active) return null;

  const { label, shortYear } = NEW_YEAR_CELEBRATION_CONFIG;
  const yearIndex = shortYear ? label.lastIndexOf(shortYear) : -1;
  const prefix = yearIndex >= 0 ? label.slice(0, yearIndex) : label;
  const suffix =
    yearIndex >= 0 ? label.slice(yearIndex + shortYear.length) : "";

  return (
    <div
      data-testid="new-year-hero-badge"
      className="fbu-ny-hero-badge mb-2.5 inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold leading-tight tracking-wide sm:text-xs"
    >
      <svg
        aria-hidden="true"
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        className="fbu-ny-hero-badge-star shrink-0"
      >
        <path
          d="M8 1L9.6 6.1L14.8 8L9.6 9.9L8 15L6.4 9.9L1.2 8L6.4 6.1L8 1Z"
          fill="currentColor"
        />
      </svg>
      <span className="min-w-0 break-words">
        {prefix}
        {yearIndex >= 0 && (
          <span className="fbu-ny-hero-badge-year font-extrabold">
            {shortYear}
          </span>
        )}
        {suffix}
      </span>
    </div>
  );
}

interface BurstSpec {
  delayMs: number;
  rx: number;
  ry: number;
  palette: readonly [string, string, string];
  scale: number;
}

interface SparkParticle {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  ageMs: number;
  lifeMs: number;
  twinklePhase: number;
  isCore: boolean;
}

interface BurstFlash {
  x: number;
  y: number;
  ageMs: number;
  lifeMs: number;
  maxRadius: number;
}

const DESKTOP_BURSTS: readonly BurstSpec[] = [
  { delayMs: 80, rx: 0.44, ry: 0.22, palette: ["#ffcf68", "#fff8e7", "#fde68a"], scale: 1.0 },
  { delayMs: 420, rx: 0.14, ry: 0.22, palette: ["#fde68a", "#ffffff", "#7dd3fc"], scale: 0.88 },
  { delayMs: 820, rx: 0.88, ry: 0.18, palette: ["#ffcf68", "#fff5db", "#fda4af"], scale: 0.96 },
  { delayMs: 1280, rx: 0.30, ry: 0.17, palette: ["#fffaf0", "#ffcf68", "#fbbf24"], scale: 0.92 },
  { delayMs: 1760, rx: 0.52, ry: 0.34, palette: ["#ffcf68", "#fef08a", "#ffffff"], scale: 1.02 },
  { delayMs: 2280, rx: 0.08, ry: 0.42, palette: ["#93c5fd", "#ffcf68", "#fffaf0"], scale: 0.84 },
  { delayMs: 2780, rx: 0.92, ry: 0.32, palette: ["#ffcf68", "#fde68a", "#fffaf0"], scale: 0.98 },
];

const MEDIUM_BURSTS: readonly BurstSpec[] = [
  { delayMs: 80, rx: 0.78, ry: 0.20, palette: ["#ffcf68", "#fff8e7", "#fde68a"], scale: 0.92 },
  { delayMs: 560, rx: 0.22, ry: 0.22, palette: ["#fde68a", "#ffffff", "#7dd3fc"], scale: 0.85 },
  { delayMs: 1180, rx: 0.54, ry: 0.18, palette: ["#ffcf68", "#fff5db", "#fda4af"], scale: 0.9 },
  { delayMs: 1860, rx: 0.86, ry: 0.34, palette: ["#fffaf0", "#ffcf68", "#fbbf24"], scale: 0.86 },
  { delayMs: 2620, rx: 0.16, ry: 0.36, palette: ["#ffcf68", "#fef08a", "#ffffff"], scale: 0.9 },
];

const MOBILE_BURSTS: readonly BurstSpec[] = [
  { delayMs: 80, rx: 0.84, ry: 0.07, palette: ["#ffcf68", "#fff8e7", "#fde68a"], scale: 0.78 },
  { delayMs: 740, rx: 0.88, ry: 0.17, palette: ["#fde68a", "#ffffff", "#7dd3fc"], scale: 0.74 },
  { delayMs: 1540, rx: 0.72, ry: 0.05, palette: ["#ffcf68", "#fff5db", "#fda4af"], scale: 0.74 },
  { delayMs: 2440, rx: 0.88, ry: 0.30, palette: ["#ffcf68", "#fef08a", "#fffaf0"], scale: 0.78 },
];

function resolveFireworkBudget(width: number): {
  bursts: readonly BurstSpec[];
  particlesPerBurst: number;
} {
  if (width < 480) {
    return { bursts: MOBILE_BURSTS, particlesPerBurst: 20 };
  }
  if (width < 900) {
    return { bursts: MEDIUM_BURSTS, particlesPerBurst: 28 };
  }
  return { bursts: DESKTOP_BURSTS, particlesPerBurst: 38 };
}

export function NewYearHeroFireworks({
  active,
  heroRef,
}: {
  active: boolean;
  heroRef: RefObject<HTMLElement | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasPhase, setCanvasPhase] = useState<"idle" | "running" | "done">(
    "idle"
  );

  // Chỉ bật canvas sau khi mount ở client nếu đang trong dịp, chưa chạy trong phiên và không bật giảm chuyển động
  useEffect(() => {
    if (!active || canvasPhase !== "idle") return;

    const rafId = window.requestAnimationFrame(() => {
      if (
        !isNewYearCelebrationActive(Date.now()) ||
        isReducedMotionActive() ||
        document.visibilityState !== "visible" ||
        hasPlayedInSession()
      ) {
        setCanvasPhase("done");
        return;
      }

      const heroEl = heroRef.current;
      if (heroEl) {
        const rect = heroEl.getBoundingClientRect();
        if (rect.bottom <= 48 || rect.top >= window.innerHeight) {
          setCanvasPhase("done");
          return;
        }
      }

      setCanvasPhase("running");
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [active, canvasPhase, heroRef]);

  useEffect(() => {
    if (!active || canvasPhase !== "running") return;

    const canvas = canvasRef.current;
    const heroEl = heroRef.current;
    if (!canvas || !heroEl) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const fallbackRaf = window.requestAnimationFrame(() =>
        setCanvasPhase("done")
      );
      return () => window.cancelAnimationFrame(fallbackRaf);
    }

    let stopped = false;
    let rafId = 0;
    let cssWidth = Math.max(1, heroEl.clientWidth);
    let cssHeight = Math.max(1, heroEl.clientHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const budget = resolveFireworkBudget(cssWidth);

    const syncCanvasSize = () => {
      if (stopped) return;
      cssWidth = Math.max(1, heroEl.clientWidth);
      cssHeight = Math.max(1, heroEl.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      canvas.dataset.dpr = String(dpr);
      canvas.dataset.particleBudget = String(budget.particlesPerBurst);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncCanvasSize();

    const particles: SparkParticle[] = [];
    const flashes: BurstFlash[] = [];
    let nextBurstIndex = 0;
    let startTs = 0;
    let lastTs = 0;
    let sessionMarked = false;

    const spawnBurst = (spec: BurstSpec) => {
      const cx = spec.rx * cssWidth;
      const cy = spec.ry * cssHeight;
      const count = budget.particlesPerBurst;
      const baseSpeed =
        Math.min(cssWidth, cssHeight) *
        (cssWidth < 480 ? 0.0046 : 0.0052) *
        spec.scale;
      const speedClamp = Math.max(1.35, Math.min(baseSpeed, 3.4));

      flashes.push({
        x: cx,
        y: cy,
        ageMs: 0,
        lifeMs: 360,
        maxRadius: (cssWidth < 480 ? 30 : 44) * spec.scale,
      });

      const outerCount = Math.round(count * 0.7);
      for (let i = 0; i < count; i++) {
        const isCore = i >= outerCount;
        const angleBase = isCore
          ? ((i - outerCount) / Math.max(1, count - outerCount)) * Math.PI * 2
          : (i / Math.max(1, outerCount)) * Math.PI * 2;
        const angle = angleBase + (Math.random() - 0.5) * 0.24;
        const speed = isCore
          ? speedClamp * (0.28 + Math.random() * 0.34)
          : speedClamp * (0.68 + Math.random() * 0.52);
        const color = spec.palette[i % spec.palette.length];
        particles.push({
          x: cx,
          y: cy,
          prevX: cx,
          prevY: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.22,
          color,
          size: isCore ? 1.5 + Math.random() * 1.1 : 1.7 + Math.random() * 1.3,
          ageMs: 0,
          lifeMs: isCore
            ? 820 + Math.random() * 380
            : 1180 + Math.random() * 440,
          twinklePhase: Math.random() * Math.PI * 2,
          isCore,
        });
      }
    };

    const stopAndUnmount = (markSeen = true) => {
      if (stopped) return;
      stopped = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (markSeen) {
        markPlayedInSession();
      }
      ctx.clearRect(0, 0, cssWidth, cssHeight);
      setCanvasPhase("done");
    };

    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        stopAndUnmount(true);
      }
    };

    const onPageHide = () => {
      stopAndUnmount(true);
    };

    const onMotionCheck = () => {
      if (isReducedMotionActive()) {
        stopAndUnmount(false);
      }
    };

    const onScrollCheck = () => {
      if (stopped) return;
      const rect = heroEl.getBoundingClientRect();
      if (rect.bottom <= 48 || rect.top >= window.innerHeight) {
        stopAndUnmount(true);
      }
    };

    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    motionQuery?.addEventListener("change", onMotionCheck);

    const motionAttrObserver =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(onMotionCheck)
        : null;
    motionAttrObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-reduce-motion"],
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => syncCanvasSize())
        : null;
    resizeObserver?.observe(heroEl);

    let hasSeenInitialIntersection = false;
    const intersectionObserver =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry) return;
              if (!entry.isIntersecting) {
                if (hasSeenInitialIntersection || window.scrollY > 40) {
                  stopAndUnmount(true);
                }
              } else {
                hasSeenInitialIntersection = true;
              }
            },
            { threshold: 0.05 }
          )
        : null;
    intersectionObserver?.observe(heroEl);

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("scroll", onScrollCheck, { passive: true });
    window.addEventListener("fbu-motion-change", onMotionCheck);

    const durationMs = NEW_YEAR_CELEBRATION_CONFIG.durationMs;
    const fadeOutTailMs = 550;

    const frame = (ts: number) => {
      if (stopped) return;
      if (document.visibilityState !== "visible") {
        stopAndUnmount(true);
        return;
      }

      if (!sessionMarked) {
        sessionMarked = true;
        markPlayedInSession();
      }

      if (!startTs) {
        startTs = ts;
        lastTs = ts;
      }

      const elapsed = ts - startTs;
      const dtMs = Math.min(40, Math.max(8, ts - lastTs));
      const dtScale = dtMs / 16.667;
      lastTs = ts;

      if (elapsed >= durationMs) {
        stopAndUnmount(true);
        return;
      }

      while (
        nextBurstIndex < budget.bursts.length &&
        elapsed >= budget.bursts[nextBurstIndex].delayMs
      ) {
        spawnBurst(budget.bursts[nextBurstIndex]);
        nextBurstIndex += 1;
      }

      const masterFade =
        elapsed > durationMs - fadeOutTailMs
          ? Math.max(0, (durationMs - elapsed) / fadeOutTailMs)
          : 1;

      ctx.clearRect(0, 0, cssWidth, cssHeight);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      // Vầng sáng lõi nhẹ tại điểm nở
      for (let i = flashes.length - 1; i >= 0; i--) {
        const fl = flashes[i];
        fl.ageMs += dtMs;
        if (fl.ageMs >= fl.lifeMs) {
          flashes.splice(i, 1);
          continue;
        }
        const progress = fl.ageMs / fl.lifeMs;
        const radius = fl.maxRadius * (0.25 + progress * 0.75);
        const alpha = (1 - progress) * 0.32 * masterFade;
        const grad = ctx.createRadialGradient(
          fl.x,
          fl.y,
          0,
          fl.x,
          fl.y,
          radius
        );
        grad.addColorStop(0, `rgba(255, 248, 224, ${alpha})`);
        grad.addColorStop(0.45, `rgba(255, 207, 104, ${alpha * 0.65})`);
        grad.addColorStop(1, "rgba(255, 207, 104, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tia pháo hoa với đuôi mờ nhẹ và lấp lánh cuối quỹ đạo
      const drag = Math.pow(0.962, dtScale);
      const gravity = 0.044 * dtScale;

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.ageMs += dtMs;
        if (p.ageMs >= p.lifeMs) {
          particles.splice(i, 1);
          continue;
        }

        p.prevX = p.x;
        p.prevY = p.y;
        p.vx *= drag;
        p.vy = p.vy * drag + gravity;
        p.x += p.vx * dtScale;
        p.y += p.vy * dtScale;

        const lifeRatio = p.ageMs / p.lifeMs;
        const fade = Math.pow(1 - lifeRatio, 1.35);
        const twinkle =
          lifeRatio > 0.55
            ? 0.62 + 0.38 * Math.sin(p.ageMs * 0.028 + p.twinklePhase)
            : 1;
        const alpha = Math.max(
          0,
          Math.min(1, fade * twinkle * 0.92 * masterFade)
        );
        if (alpha <= 0.015) continue;

        ctx.globalAlpha = alpha * 0.68;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.9, p.size * 0.62);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.prevX, p.prevY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - lifeRatio * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      stopped = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      motionQuery?.removeEventListener("change", onMotionCheck);
      motionAttrObserver?.disconnect();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("scroll", onScrollCheck);
      window.removeEventListener("fbu-motion-change", onMotionCheck);
    };
  }, [active, canvasPhase, heroRef]);

  if (!active || canvasPhase !== "running") {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid="new-year-fireworks-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
    />
  );
}
