"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  BookOpenCheck,
  Clock,
  FlaskConical,
  Globe,
  GraduationCap,
  Headphones,
  PenTool,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  DEFAULT_CLASS_CARD_THEME,
  PASTEL_CLASS_PALETTES,
  getThemeVisualTokens,
  inferClassSubjectIconKey,
  resolveEffectiveClassCardTheme,
  type ClassCardPatternId,
  type ClassCardSubjectIconId,
  type ClassCardThemeConfig,
  type ClassCardThemePresetId,
} from "@/lib/class-card-theme";
import {
  getNewYearCelebrationWindowMs,
  NEW_YEAR_CELEBRATION_CONFIG,
  type NewYearCelebrationPhase,
} from "./NewYearHeroFireworks";

interface ThemedClassCardProps {
  classCode: string;
  className: string;
  isOpen?: boolean;
  priceLabel: string;
  isFree: boolean;
  examCount: number;
  materialCount?: number;
  studentCount?: number;
  maxCapacity?: number;
  classTheme?: ClassCardThemeConfig | null;
  globalTheme?: ClassCardThemeConfig | null;
  /** Trạng thái dịp năm mới trên trang chủ: thay dây đèn Giáng sinh khi bật và trả về giao diện thường sau mùa */
  newYearPhase?: NewYearCelebrationPhase | null;
  fallbackEndsAt?: string | null;
  /** Cho phép admin ép chế độ xem trước (mobile / desktop) hoặc cấu hình trực tiếp chưa lưu */
  overrideResolvedConfig?: ClassCardThemeConfig | null;
  forceViewportMode?: "auto" | "desktop" | "mobile";
  variant?: "sale_module" | "class_resource";
  onPrimaryAction?: () => void;
  onInspectAction?: () => void;
  primaryButtonLabel?: string;
  primaryButtonHref?: string;
  primaryButtonVariant?: "default" | "enrolled" | "pending";
  primaryButtonTestId?: string;
  cardTestId?: string;
  primaryDisabled?: boolean;
  previewItems?: Array<{
    id: string;
    title: string;
    coverImageUrl?: string;
  }>;
  extraPreviewCount?: number;
  children?: React.ReactNode;
}

const PARTICLE_INDICES = Array.from({ length: 14 }, (_, idx) => idx);
const CHRISTMAS_BULB_INDICES = [0, 1, 2, 3, 4, 5, 6];

function formatCountdownClock(
  targetIso: string | null | undefined,
  nowMs: number
): string {
  let targetMs = targetIso ? Date.parse(targetIso) : NaN;
  if (!Number.isFinite(targetMs)) {
    const vnNow = new Date(nowMs + 7 * 60 * 60 * 1000);
    const vnEndOfDay = Date.UTC(
      vnNow.getUTCFullYear(),
      vnNow.getUTCMonth(),
      vnNow.getUTCDate(),
      23 - 7,
      59,
      59
    );
    targetMs = vnEndOfDay > nowMs ? vnEndOfDay : nowMs + 8 * 3600 * 1000;
  }
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const hh = String(hours).padStart(2, "0");
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  if (days > 0) return `${days}n ${hh}:${mm}:${ss}`;
  return `${hh}:${mm}:${ss}`;
}

function renderSubjectIcon(
  iconKey: Exclude<ClassCardSubjectIconId, "auto">,
  className: string
) {
  switch (iconKey) {
    case "headphones":
      return <Headphones className={className} />;
    case "pen":
      return <PenTool className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "graduation":
      return <GraduationCap className={className} />;
    case "flask":
      return <FlaskConical className={className} />;
    case "globe":
      return <Globe className={className} />;
    case "book":
    default:
      return <BookOpen className={className} />;
  }
}

function NormalPatternOverlay({
  pattern,
  patternUid,
}: {
  pattern: ClassCardPatternId;
  patternUid: string;
}) {
  if (pattern === "none") return null;

  return (
    <svg
      aria-hidden="true"
      className="fbu-ct-pattern-svg pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
    >
      <defs>
        {pattern === "dots" && (
          <pattern
            id={`pat-dots-${patternUid}`}
            width="18"
            height="18"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="3" cy="3" r="1.4" fill="currentColor" />
          </pattern>
        )}
        {pattern === "grid" && (
          <pattern
            id={`pat-grid-${patternUid}`}
            width="22"
            height="22"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 22 0 L 0 0 0 22"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.9"
            />
          </pattern>
        )}
        {pattern === "waves" && (
          <pattern
            id={`pat-waves-${patternUid}`}
            width="44"
            height="18"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 9 Q 11 2 22 9 T 44 9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
            />
          </pattern>
        )}
        {pattern === "diagonal" && (
          <pattern
            id={`pat-diag-${patternUid}`}
            width="14"
            height="14"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="14"
              stroke="currentColor"
              strokeWidth="1.3"
            />
          </pattern>
        )}
        {pattern === "stars" && (
          <pattern
            id={`pat-stars-${patternUid}`}
            width="30"
            height="30"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M15 4 L16.7 9.3 L22 11 L16.7 12.7 L15 18 L13.3 12.7 L8 11 L13.3 9.3 Z"
              fill="currentColor"
            />
          </pattern>
        )}
      </defs>
      <rect
        width="100%"
        height="100%"
        fill={`url(#pat-${pattern === "diagonal" ? "diag" : pattern}-${patternUid})`}
      />
    </svg>
  );
}

function ScopedParticlesLayer({
  themeType,
  reducedMotion,
}: {
  themeType: ClassCardThemePresetId;
  reducedMotion: boolean;
}) {
  const showSnow = themeType === "christmas";
  const showConfetti = themeType === "tet" || themeType === "fbu_birthday";
  if (!showSnow && !showConfetti) return null;

  const activeIndices = reducedMotion
    ? PARTICLE_INDICES.slice(0, 4)
    : PARTICLE_INDICES;

  const colorVariantCls =
    themeType === "tet" ? "fbu-pt-tet" : "fbu-pt-birthday";

  return (
    <div
      aria-hidden="true"
      data-testid="card-scoped-particles"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
    >
      {activeIndices.map((idx) =>
        showSnow ? (
          <span
            key={idx}
            className={`fbu-card-snow fbu-card-particle-base fbu-pt-snow-shape fbu-pt-${idx} ${
              reducedMotion ? "fbu-pt-reduced" : ""
            } select-none leading-none`}
          >
            ❄
          </span>
        ) : (
          <span
            key={idx}
            className={`fbu-card-confetti fbu-card-particle-base fbu-pt-confetti-shape ${colorVariantCls} fbu-pt-${idx} ${
              reducedMotion ? "fbu-pt-reduced" : ""
            }`}
          />
        )
      )}
    </div>
  );
}

function ThemeCornerShowcaseArt({
  themeType,
  reducedMotion,
}: {
  themeType: ClassCardThemePresetId;
  reducedMotion: boolean;
}) {
  switch (themeType) {
    case "tet":
      return (
        <div
          aria-hidden="true"
          data-testid="theme-art-tet"
          className="pointer-events-none flex items-end gap-1.5 select-none"
        >
          <svg width="32" height="32" viewBox="0 0 36 36" fill="none">
            <circle cx="11" cy="11" r="4" fill="#fb7185" />
            <circle cx="17" cy="9" r="3.5" fill="#fda4af" />
            <circle cx="14" cy="15" r="3.5" fill="#f43f5e" />
            <circle cx="14" cy="11.5" r="1.8" fill="#fef08a" />
            <circle cx="26" cy="22" r="3.8" fill="#facc15" />
            <circle cx="31" cy="24" r="3.2" fill="#fde047" />
            <circle cx="28" cy="27" r="3.2" fill="#eab308" />
            <circle cx="28.3" cy="24.2" r="1.5" fill="#dc2626" />
          </svg>
          <svg width="42" height="34" viewBox="0 0 46 36" fill="none">
            <rect
              x="2"
              y="10"
              width="20"
              height="20"
              rx="3"
              fill="#15803d"
              stroke="#14532d"
              strokeWidth="1.5"
            />
            <line
              x1="12"
              y1="10"
              x2="12"
              y2="30"
              stroke="#fef08a"
              strokeWidth="1.4"
            />
            <line
              x1="2"
              y1="20"
              x2="22"
              y2="20"
              stroke="#fef08a"
              strokeWidth="1.4"
            />
            <rect
              x="26"
              y="4"
              width="16"
              height="26"
              rx="3"
              fill="#dc2626"
              stroke="#facc15"
              strokeWidth="1.4"
            />
            <path
              d="M26 11 L34 16 L42 11"
              stroke="#facc15"
              strokeWidth="1.4"
              fill="none"
            />
            <circle cx="34" cy="21" r="3.5" fill="#facc15" />
          </svg>
        </div>
      );
    case "christmas":
      return (
        <div
          aria-hidden="true"
          data-testid="theme-art-christmas"
          className="pointer-events-none flex items-end gap-1.5 select-none"
        >
          <svg width="58" height="36" viewBox="0 0 64 38" fill="none">
            <polygon points="16,4 7,17 25,17" fill="#16a34a" />
            <polygon points="16,11 5,25 27,25" fill="#15803d" />
            <rect x="13.5" y="25" width="5" height="7" rx="1" fill="#78350f" />
            <circle cx="16" cy="3.5" r="2.2" fill="#facc15" />
            <circle cx="13" cy="18" r="1.5" fill="#ef4444" />
            <circle cx="19" cy="21" r="1.5" fill="#fde047" />
            <path
              d="M35 12 C35 8 42 8 42 12 L44 21 L33 21 Z"
              fill="#facc15"
              stroke="#b45309"
              strokeWidth="1.2"
            />
            <circle cx="38.5" cy="22.5" r="1.8" fill="#b45309" />
            <rect x="46" y="16" width="15" height="15" rx="2.5" fill="#dc2626" />
            <rect x="52" y="16" width="3" height="15" fill="#fef08a" />
            <rect x="46" y="21.5" width="15" height="3" fill="#fef08a" />
          </svg>
        </div>
      );
    case "black_friday":
      return (
        <div
          aria-hidden="true"
          data-testid="theme-art-black-friday"
          className="pointer-events-none flex items-center gap-1 select-none"
        >
          <span className="inline-flex items-center gap-0.5 rounded-md bg-yellow-400 px-1.5 py-0.5 text-[10px] font-black tracking-wide text-slate-950">
            <Zap className="h-3 w-3 fill-slate-950" />
            DEAL HOT
          </span>
        </div>
      );
    case "halloween":
      return (
        <div
          aria-hidden="true"
          data-testid="theme-art-halloween"
          className="pointer-events-none flex items-end gap-1.5 select-none"
        >
          <svg width="60" height="36" viewBox="0 0 66 38" fill="none">
            <circle cx="52" cy="11" r="8" fill="#fde68a" opacity="0.9" />
            <path
              d="M32 9 Q36 5 39 9 Q42 5 46 9 Q41 11 39 14 Q37 11 32 9 Z"
              fill="#c084fc"
            />
            <rect x="14.5" y="11" width="3" height="4" rx="1" fill="#4ade80" />
            <ellipse
              cx="16"
              cy="23"
              rx="12"
              ry="9"
              fill="#ea580c"
              stroke="#fdba74"
              strokeWidth="1"
            />
            <ellipse cx="16" cy="23" rx="6" ry="9" fill="#f97316" />
            <polygon points="11,20 14,22 10,23" fill="#fef08a" />
            <polygon points="21,20 18,22 22,23" fill="#fef08a" />
            <path
              d="M11 26 Q16 29 21 26"
              stroke="#fef08a"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      );
    case "mid_autumn":
      return (
        <div
          aria-hidden="true"
          data-testid="theme-art-mid-autumn"
          className="pointer-events-none flex items-end gap-1.5 select-none"
        >
          <svg width="60" height="36" viewBox="0 0 66 38" fill="none">
            <circle cx="18" cy="17" r="13" fill="#fde047" opacity="0.92" />
            <path
              d="M15 24 C15 19 19 17 22 19 C22 15 24 14 25 16 C25 19 23 24 19 24 Z"
              fill="#b45309"
              opacity="0.7"
            />
            <line x1="48" y1="2" x2="48" y2="8" stroke="#fde047" strokeWidth="1.4" />
            <ellipse
              cx="48"
              cy="18"
              rx="9"
              ry="10"
              fill="#ef4444"
              stroke="#facc15"
              strokeWidth="1.4"
            />
            <polygon
              points="48,12 50,16 54,16 51,19 52,23 48,20.5 44,23 45,19 42,16 46,16"
              fill="#fef08a"
            />
            <line x1="48" y1="28" x2="48" y2="35" stroke="#facc15" strokeWidth="1.6" />
          </svg>
        </div>
      );
    case "opening":
      return (
        <div
          aria-hidden="true"
          data-testid="theme-art-opening"
          className="pointer-events-none flex items-end gap-1.5 select-none"
        >
          <svg width="58" height="34" viewBox="0 0 64 36" fill="none">
            <line
              x1="8"
              y1="5"
              x2="8"
              y2="31"
              stroke="#0369a1"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <polygon points="9,6 24,11 9,16" fill="#ef4444" />
            <path
              d="M27 14 Q35 11 39 14 L39 29 Q35 26 27 29 Z"
              fill="#ffffff"
              stroke="#0284c7"
              strokeWidth="1.4"
            />
            <path
              d="M51 14 Q43 11 39 14 L39 29 Q43 26 51 29 Z"
              fill="#e0f2fe"
              stroke="#0284c7"
              strokeWidth="1.4"
            />
            <rect
              x="54"
              y="8"
              width="4"
              height="20"
              rx="1.5"
              transform="rotate(14 54 8)"
              fill="#f59e0b"
              stroke="#92400e"
              strokeWidth="1"
            />
          </svg>
        </div>
      );
    case "summer":
      return (
        <div
          aria-hidden="true"
          data-testid="theme-art-summer"
          className="pointer-events-none flex items-end gap-1.5 select-none"
        >
          <svg
            width="58"
            height="36"
            viewBox="0 0 64 38"
            fill="none"
            className={reducedMotion ? undefined : "fbu-card-float"}
          >
            <circle cx="48" cy="14" r="7" fill="#facc15" stroke="#eab308" strokeWidth="1.2" />
            <line x1="48" y1="2" x2="48" y2="5" stroke="#eab308" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="48" y1="23" x2="48" y2="26" stroke="#eab308" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="36" y1="14" x2="39" y2="14" stroke="#eab308" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="57" y1="14" x2="60" y2="14" stroke="#eab308" strokeWidth="1.8" strokeLinecap="round" />
            <path
              d="M4 28 Q 14 22 24 28 T 44 28 T 60 28"
              stroke="#0284c7"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M8 33 Q 18 28 28 33 T 48 33 T 60 33"
              stroke="#38bdf8"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </div>
      );
    case "fbu_birthday":
      return (
        <div
          aria-hidden="true"
          data-testid="theme-art-fbu-birthday"
          className="pointer-events-none flex items-end gap-1.5 select-none"
        >
          <svg
            width="58"
            height="36"
            viewBox="0 0 64 38"
            fill="none"
            className={reducedMotion ? undefined : "fbu-card-float"}
          >
            <ellipse cx="14" cy="13" rx="6" ry="7.5" fill="#ec4899" />
            <path d="M14 20.5 Q12 27 15 32" stroke="#be185d" strokeWidth="1.1" fill="none" />
            <ellipse cx="25" cy="10" rx="5.5" ry="7" fill="#8b5cf6" />
            <path d="M25 17 Q24 25 22 31" stroke="#6d28d9" strokeWidth="1.1" fill="none" />
            <rect x="35" y="19" width="24" height="14" rx="3" fill="#fbcfe8" stroke="#db2777" strokeWidth="1.3" />
            <path d="M35 24 Q39 27 43 24 T51 24 T59 24" fill="none" stroke="#be185d" strokeWidth="1.5" />
            <rect x="41" y="13" width="2.5" height="6" fill="#facc15" />
            <circle cx="42.2" cy="11" r="1.8" fill="#f97316" />
            <rect x="47" y="12" width="2.5" height="7" fill="#a855f7" />
            <circle cx="48.2" cy="10" r="1.8" fill="#facc15" />
            <rect x="53" y="13" width="2.5" height="6" fill="#ec4899" />
            <circle cx="54.2" cy="11" r="1.8" fill="#f97316" />
          </svg>
        </div>
      );
    case "normal":
    default:
      return null;
  }
}

export function ThemedClassCard({
  classCode,
  className,
  isOpen = true,
  priceLabel,
  isFree,
  examCount,
  materialCount,
  studentCount,
  maxCapacity,
  classTheme,
  globalTheme,
  newYearPhase = null,
  fallbackEndsAt,
  overrideResolvedConfig,
  forceViewportMode = "auto",
  variant = "sale_module",
  onPrimaryAction,
  onInspectAction,
  primaryButtonLabel,
  primaryButtonHref,
  primaryButtonVariant = "default",
  primaryButtonTestId,
  cardTestId,
  primaryDisabled = false,
  previewItems,
  extraPreviewCount = 0,
  children,
}: ThemedClassCardProps) {
  const reactUid = useId().replace(/:/g, "");
  const cardRef = useRef<HTMLElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const [isFinePointer, setIsFinePointer] = useState<boolean>(false);
  const [prefersReduced, setPrefersReduced] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const pointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncCaps = () => {
      setIsFinePointer(pointerQuery.matches && window.innerWidth >= 768);
      setPrefersReduced(motionQuery.matches);
    };
    syncCaps();

    pointerQuery.addEventListener("change", syncCaps);
    motionQuery.addEventListener("change", syncCaps);
    window.addEventListener("resize", syncCaps);
    return () => {
      pointerQuery.removeEventListener("change", syncCaps);
      motionQuery.removeEventListener("change", syncCaps);
      window.removeEventListener("resize", syncCaps);
    };
  }, []);

  const resolved = useMemo(() => {
    if (overrideResolvedConfig) {
      return resolveEffectiveClassCardTheme({
        classTheme: overrideResolvedConfig,
        globalTheme: null,
        nowMs,
      });
    }
    return resolveEffectiveClassCardTheme({
      classTheme: classTheme ?? null,
      globalTheme: globalTheme ?? null,
      nowMs,
    });
  }, [classTheme, globalTheme, nowMs, overrideResolvedConfig]);

  const rawEffectiveConfig = resolved.config ?? DEFAULT_CLASS_CARD_THEME;
  const effectiveConfig = useMemo<ClassCardThemeConfig>(() => {
    if (overrideResolvedConfig || !newYearPhase) {
      return rawEffectiveConfig;
    }
    if (rawEffectiveConfig.themeType !== "christmas") {
      return rawEffectiveConfig;
    }
    if (newYearPhase === "active") {
      return DEFAULT_CLASS_CARD_THEME;
    }
    if (newYearPhase === "after") {
      const { endMs } = getNewYearCelebrationWindowMs();
      const explicitFutureStartMs = rawEffectiveConfig.startAt
        ? Date.parse(rawEffectiveConfig.startAt)
        : NaN;
      if (
        Number.isFinite(explicitFutureStartMs) &&
        explicitFutureStartMs > endMs
      ) {
        return rawEffectiveConfig;
      }
      return DEFAULT_CLASS_CARD_THEME;
    }
    return rawEffectiveConfig;
  }, [newYearPhase, overrideResolvedConfig, rawEffectiveConfig]);

  const showNewYearCardAccent =
    !overrideResolvedConfig &&
    newYearPhase === "active" &&
    effectiveConfig.themeType === "normal";

  const tokens = useMemo(
    () => getThemeVisualTokens(effectiveConfig),
    [effectiveConfig]
  );

  const hasScheduledExpiry = Boolean(effectiveConfig.endAt || effectiveConfig.startAt);
  const needsLiveClock =
    effectiveConfig.themeType === "black_friday" || hasScheduledExpiry;

  useEffect(() => {
    if (!needsLiveClock) return;
    const intervalMs = effectiveConfig.themeType === "black_friday" ? 1000 : 15000;
    let id: number | null = null;
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const start = () => {
      if (id !== null || document.visibilityState !== "visible") return;
      id = window.setInterval(() => {
        if (document.visibilityState === "visible") setNowMs(Date.now());
      }, intervalMs);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
        start();
      } else {
        stop();
      }
    };
    start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [effectiveConfig.themeType, needsLiveClock]);

  const coverUrl =
    effectiveConfig.themeType === "normal" &&
    effectiveConfig.coverImageUrl &&
    failedCoverUrl !== effectiveConfig.coverImageUrl
      ? effectiveConfig.coverImageUrl
      : null;

  useEffect(() => {
    if (
      coverUrl &&
      imgRef.current &&
      imgRef.current.complete &&
      imgRef.current.naturalWidth === 0
    ) {
      setFailedCoverUrl(coverUrl);
    }
  }, [coverUrl]);

  const mobileReduced =
    prefersReduced ||
    forceViewportMode === "mobile" ||
    (forceViewportMode === "auto" && !isFinePointer);

  const allowInteractiveTilt =
    !prefersReduced &&
    forceViewportMode !== "mobile" &&
    (forceViewportMode === "desktop" || isFinePointer);

  const safePastelIndex =
    Number.isInteger(effectiveConfig.pastelIndex) &&
    effectiveConfig.pastelIndex >= 0 &&
    effectiveConfig.pastelIndex < PASTEL_CLASS_PALETTES.length
      ? effectiveConfig.pastelIndex
      : 11;

  const themeClassNames = [
    "fbu-ct-card",
    `fbu-ct-theme-${effectiveConfig.themeType}`,
    effectiveConfig.themeType === "normal" ? `fbu-ct-pastel-${safePastelIndex}` : "",
    effectiveConfig.themeType === "normal" && effectiveConfig.useGradient
      ? "fbu-ct-gradient"
      : "",
    "group relative flex h-full min-h-[240px] w-full flex-col justify-between overflow-hidden rounded-2xl border-2 text-left sm:min-h-[252px]",
    onInspectAction ? "cursor-pointer" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const subjectIconKey =
    effectiveConfig.subjectIcon === "auto"
      ? inferClassSubjectIconKey(classCode, className)
      : effectiveConfig.subjectIcon;

  function handleMouseMove(e: React.MouseEvent<HTMLElement>) {
    if (!allowInteractiveTilt || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    const maxTilt = 2.6;
    const ry = ((relX - 0.5) * 2 * maxTilt).toFixed(2);
    const rx = (-(relY - 0.5) * 2 * maxTilt).toFixed(2);
    cardRef.current.style.transform = `perspective(960px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`;

    if (glowRef.current) {
      const mx = Math.round(relX * 100);
      const my = Math.round(relY * 100);
      glowRef.current.style.opacity = "1";
      glowRef.current.style.background = `radial-gradient(260px circle at ${mx}% ${my}%, ${tokens.glowColor}, transparent 72%)`;
    }
  }

  function handleMouseLeave() {
    if (cardRef.current) {
      cardRef.current.style.transform =
        "perspective(960px) rotateX(0deg) rotateY(0deg) translateY(0px)";
    }
    if (glowRef.current) {
      glowRef.current.style.opacity = "0";
    }
  }

  const blackFridayClockText =
    effectiveConfig.themeType === "black_friday"
      ? formatCountdownClock(resolved.effectiveEndsAt || fallbackEndsAt, nowMs)
      : null;

  return (
    <article
      ref={cardRef}
      data-testid={cardTestId || `themed-class-card-${classCode}`}
      data-themed-card="true"
      data-theme-type={effectiveConfig.themeType}
      data-reduced-effects={mobileReduced ? "true" : "false"}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={
        onInspectAction
          ? (e) => {
              if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) {
                return;
              }
              onInspectAction();
            }
          : undefined
      }
      className={themeClassNames}
    >
      {/* Dải nhấn màu đầu thẻ */}
      <div
        aria-hidden="true"
        className={`${
          showNewYearCardAccent ? "fbu-ct-ny-topbar" : "fbu-ct-topbar"
        } relative z-10 h-1.5 w-full shrink-0`}
      />

      {/* Ảnh bìa Theme thường với chế độ fallback tự chuyển màu khi ảnh lỗi */}
      {coverUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[inherit]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={coverUrl}
            alt=""
            onError={() => setFailedCoverUrl(coverUrl)}
            className="h-full w-full object-cover opacity-30 transition-transform duration-500 group-hover:scale-[1.03]"
          />
          <div className="fbu-ct-cover-scrim absolute inset-0" />
        </div>
      )}

      {/* Họa tiết nền cho Theme thường */}
      {effectiveConfig.themeType === "normal" && (
        <NormalPatternOverlay
          pattern={effectiveConfig.pattern}
          patternUid={reactUid}
        />
      )}

      {/* Lớp tuyết / pháo giấy chỉ rơi trong phạm vi thẻ */}
      <ScopedParticlesLayer
        themeType={effectiveConfig.themeType}
        reducedMotion={mobileReduced}
      />

      {/* Lớp sáng theo chuột trên máy tính */}
      {allowInteractiveTilt && (
        <div
          ref={glowRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] opacity-0 transition-opacity duration-200"
        />
      )}

      {/* Sóng biển ở đáy thẻ Hè */}
      {effectiveConfig.themeType === "summer" && (
        <svg
          aria-hidden="true"
          viewBox="0 0 320 42"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 h-11 w-full opacity-25"
        >
          <path
            d="M0 18 Q 40 4 80 18 T 160 18 T 240 18 T 320 18 L 320 42 L 0 42 Z"
            fill="#0284c7"
          />
          <path
            d="M0 26 Q 40 14 80 26 T 160 26 T 240 26 T 320 26 L 320 42 L 0 42 Z"
            fill="#0ea5e9"
          />
        </svg>
      )}

      {/* Chi tiết năm mới nhẹ thay dây đèn Giáng sinh trong thời gian hiệu ứng bật */}
      {showNewYearCardAccent && (
        <div
          aria-hidden="true"
          data-testid="new-year-card-accent"
          className="fbu-ny-card-strip pointer-events-none relative z-20 flex items-center justify-between gap-2 px-4 pt-2 sm:px-5"
        >
          <span className="fbu-ny-card-dots flex items-center gap-1.5">
            <svg
              width="10"
              height="10"
              viewBox="0 0 16 16"
              fill="none"
              className="fbu-ny-card-star shrink-0"
            >
              <path
                d="M8 1L9.6 6.1L14.8 8L9.6 9.9L8 15L6.4 9.9L1.2 8L6.4 6.1L8 1Z"
                fill="currentColor"
              />
            </svg>
            <span className="fbu-ny-card-dot" />
            <span className="fbu-ny-card-dot fbu-ny-card-dot-sm" />
          </span>
          <span className="fbu-ny-card-line h-px flex-1" />
          <span className="fbu-ny-card-year shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold leading-none tracking-wider">
            {NEW_YEAR_CELEBRATION_CONFIG.shortYear}
          </span>
        </div>
      )}

      {/* Dây đèn Giáng sinh hoặc Cờ Khai giảng ở mép trên an toàn */}
      {effectiveConfig.themeType === "christmas" && (
        <div
          aria-hidden="true"
          data-testid="christmas-lights-strip"
          className="pointer-events-none relative z-20 flex items-center justify-around px-4 pt-1.5"
        >
          {CHRISTMAS_BULB_INDICES.map((idx) => (
            <span
              key={idx}
              className={`fbu-xmas-bulb-${idx} ${
                mobileReduced
                  ? "h-2 w-2 rounded-full"
                  : "fbu-card-twinkle h-2.5 w-2.5 rounded-full"
              }`}
            />
          ))}
        </div>
      )}

      {effectiveConfig.themeType === "opening" && (
        <svg
          aria-hidden="true"
          viewBox="0 0 280 14"
          preserveAspectRatio="none"
          className="pointer-events-none relative z-20 h-3 w-full"
        >
          <polygon points="10,0 26,0 18,12" fill="#0284c7" opacity="0.85" />
          <polygon points="34,0 50,0 42,12" fill="#38bdf8" opacity="0.85" />
          <polygon points="58,0 74,0 66,12" fill="#facc15" opacity="0.9" />
          <polygon points="206,0 222,0 214,12" fill="#facc15" opacity="0.9" />
          <polygon points="230,0 246,0 238,12" fill="#38bdf8" opacity="0.85" />
          <polygon points="254,0 270,0 262,12" fill="#0284c7" opacity="0.85" />
        </svg>
      )}

      {/* NỘI DUNG CHÍNH THẺ */}
      <div className="relative z-20 flex flex-1 flex-col justify-between p-4 sm:p-5 xl:p-6">
        <div>
          {tokens.bannerLabel && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="fbu-ct-banner inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide shadow-2xs">
                {tokens.bannerLabel}
              </span>

              {blackFridayClockText && (
                <span
                  data-testid="black-friday-countdown"
                  className="fbu-ct-countdown inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-bold"
                >
                  <Clock className="h-3 w-3 shrink-0" />
                  <span>{blackFridayClockText}</span>
                </span>
              )}
            </div>
          )}

          {/* Hàng trên: Nhãn Miễn phí/Giá + Mã lớp & Icon môn */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              data-testid={`class-price-badge-${classCode}`}
              className={`${
                isFree ? "fbu-ct-badge-free" : "fbu-ct-badge-paid"
              } inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-extrabold sm:text-[13px]`}
            >
              {priceLabel}
            </span>

            <div className="flex items-center gap-1.5">
              {!isOpen && (
                <span className="fbu-ct-code fbu-ct-muted rounded-full border px-2 py-0.5 text-[11px] font-semibold">
                  Đã đóng
                </span>
              )}
              <span
                data-testid={`class-code-badge-${classCode}`}
                className="fbu-ct-code inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono text-xs font-bold"
              >
                {renderSubjectIcon(
                  subjectIconKey,
                  "fbu-ct-accent h-3.5 w-3.5 shrink-0"
                )}
                <span>{classCode}</span>
              </span>
            </div>
          </div>

          {/* Tên lớp — tuyệt đối không truncate/cắt chữ */}
          <h3
            data-testid={`class-title-${classCode}`}
            className="fbu-ct-title mt-3 min-h-[2.65rem] font-display text-base font-bold leading-snug break-words sm:min-h-[2.9rem] sm:text-[17px]"
          >
            {onInspectAction ? (
              <button
                type="button"
                onClick={onInspectAction}
                className="w-full cursor-pointer rounded-md text-left transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {className}
              </button>
            ) : (
              className
            )}
          </h3>

          {/* Hàng số bài & ô họa tiết góc an toàn */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid={`class-exam-count-${classCode}`}
                className="fbu-ct-exam-badge inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-extrabold"
              >
                <BookOpenCheck className="h-4 w-4 shrink-0" />
                <span>{examCount} bài ôn tập</span>
              </span>

              {typeof materialCount === "number" && (
                <span className="fbu-ct-muted text-xs font-semibold">
                  {materialCount === 0
                    ? "Chưa có tài liệu"
                    : `${materialCount} tài liệu`}
                </span>
              )}

              {typeof studentCount === "number" &&
                typeof maxCapacity === "number" && (
                  <span
                    title="Một sinh viên có thể học nhiều lớp nên tổng sĩ số các lớp có thể lớn hơn tổng số sinh viên."
                    className="fbu-ct-muted text-xs font-medium opacity-80"
                  >
                    · {studentCount}/{maxCapacity}
                  </span>
                )}
            </div>

            <ThemeCornerShowcaseArt
              themeType={effectiveConfig.themeType}
              reducedMotion={mobileReduced}
            />
          </div>

          {previewItems && previewItems.length > 0 && (
            <ul className="fbu-ct-divider mt-3 space-y-1.5 border-t pt-2.5">
              {previewItems.map((item) => (
                <li
                  key={item.id}
                  className="fbu-ct-muted flex items-start gap-2 text-xs"
                >
                  {item.coverImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.coverImageUrl}
                      alt={`Ảnh bìa: ${item.title}`}
                      loading="lazy"
                      decoding="async"
                      className="mt-0.5 h-6 w-11 shrink-0 rounded-md border border-slate-200/80 bg-slate-100 object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="fbu-ct-accent-dot mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    />
                  )}
                  <span
                    title={item.title}
                    aria-label={item.title}
                    className="min-w-0 flex-1 line-clamp-2 break-words leading-snug [overflow-wrap:anywhere]"
                  >
                    {item.title}
                  </span>
                </li>
              ))}
              {extraPreviewCount > 0 && (
                <li className="fbu-ct-accent text-xs font-semibold">
                  +{extraPreviewCount} mục khác
                </li>
              )}
            </ul>
          )}

          {children}
        </div>

        {/* Hàng nút thao tác cuối thẻ */}
        {variant === "sale_module" ? (
          <div className="fbu-ct-divider mt-5 flex flex-wrap items-center gap-2 border-t pt-4 sm:flex-nowrap xl:gap-2.5">
            {primaryButtonHref ? (
              <Link
                href={primaryButtonHref}
                data-testid={primaryButtonTestId || `module-enter-btn-${classCode}`}
                className="fbu-ct-btn-free inline-flex min-h-[44px] min-w-[130px] flex-1 items-center justify-center whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-bold shadow-xs transition hover:brightness-105 active:scale-[0.98] xl:px-4"
              >
                {primaryButtonLabel || "Vào lớp"}
              </Link>
            ) : (
              <button
                type="button"
                disabled={primaryDisabled}
                onClick={onPrimaryAction}
                data-testid={primaryButtonTestId || `module-buy-btn-${classCode}`}
                className={`${
                  primaryButtonVariant === "pending"
                    ? "border border-amber-300 bg-amber-100 text-amber-900"
                    : primaryButtonVariant === "enrolled" || isFree
                    ? "fbu-ct-btn-free"
                    : "fbu-ct-btn-paid"
                } min-h-[44px] min-w-[130px] flex-1 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-bold shadow-xs transition hover:brightness-105 active:scale-[0.98] disabled:opacity-75 disabled:cursor-not-allowed xl:px-4`}
              >
                {primaryButtonLabel || (isFree ? "Đăng ký vào lớp" : "Mua")}
              </button>
            )}
            <button
              type="button"
              onClick={onInspectAction}
              data-testid={`module-inspect-btn-${classCode}`}
              className="fbu-ct-btn-secondary min-h-[44px] min-w-[96px] flex-1 shrink-0 whitespace-nowrap rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition hover:brightness-95 active:scale-[0.98] sm:flex-none xl:min-w-[116px] xl:px-4"
            >
              Xem đề
            </button>
          </div>
        ) : (
          <div className="fbu-ct-divider mt-4 flex items-center justify-end border-t pt-3.5 text-xs sm:text-[13px]">
            <button
              type="button"
              onClick={onInspectAction}
              className="fbu-ct-accent inline-flex items-center gap-1 font-bold hover:underline"
            >
              <span>Xem tài liệu &amp; đề →</span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
