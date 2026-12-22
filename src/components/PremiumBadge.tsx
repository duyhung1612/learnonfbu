"use client";

import { useId } from "react";

export function MultiColorPremiumCrown({ className }: { className: string }) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const gradId = `fbu-crown-gold-${safeId}`;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="2" y1="5" x2="22" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fff9c4" />
          <stop offset="32%" stopColor="#fde047" />
          <stop offset="68%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      {/* Thân vương miện vàng ánh kim chủ đạo */}
      <path
        d="M3.2 8.2L7.7 12.1L12 5.4L16.3 12.1L20.8 8.2L19.1 17.6C18.95 18.45 18.2 19.05 17.34 19.05H6.66C5.8 19.05 5.05 18.45 4.9 17.6L3.2 8.2Z"
        fill={`url(#${gradId})`}
        stroke="#5c2806"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      {/* Dải nền đáy vương miện có điểm nhấn đa sắc */}
      <path
        d="M5.4 16.2H18.6L18.35 17.6C18.28 18 17.92 18.3 17.5 18.3H6.5C6.08 18.3 5.72 18 5.65 17.6L5.4 16.2Z"
        fill="#7c2d12"
      />
      {/* 3 viên ngọc ở đỉnh vương miện: xanh dương - đỏ hồng - xanh ngọc */}
      <circle cx="3.1" cy="7.6" r="1.55" fill="#38bdf8" stroke="#5c2806" strokeWidth="0.9" />
      <circle cx="12" cy="4.8" r="1.85" fill="#f43f5e" stroke="#5c2806" strokeWidth="0.9" />
      <circle cx="20.9" cy="7.6" r="1.55" fill="#10b981" stroke="#5c2806" strokeWidth="0.9" />
      {/* 3 hạt đá nhỏ trên đai vương miện */}
      <circle cx="8.2" cy="14.5" r="1.05" fill="#a855f7" />
      <circle cx="12" cy="14.2" r="1.25" fill="#f43f5e" />
      <circle cx="15.8" cy="14.5" r="1.05" fill="#0ea5e9" />
      {/* Ánh sáng lóe nhỏ trên ngọc đỏ trung tâm */}
      <circle cx="11.55" cy="4.3" r="0.48" fill="#ffffff" opacity="0.92" />
    </svg>
  );
}

export function PremiumBadge({
  size = "sm",
  label = "Premium",
  title,
  className = "",
}: {
  size?: "xs" | "sm" | "md";
  label?: string;
  title?: string;
  className?: string;
}) {
  const isIconOnly = !label || label === "Premium";

  const iconClass = isIconOnly
    ? size === "xs"
      ? "h-3.5 w-3.5"
      : size === "md"
      ? "h-[19px] w-[19px]"
      : "h-4 w-4"
    : size === "xs"
    ? "h-3 w-3"
    : size === "md"
    ? "h-4 w-4"
    : "h-3.5 w-3.5";

  const resolvedTitle =
    title ??
    (label === "Chỉ Premium"
      ? "Vật phẩm chỉ dành cho tài khoản Premium"
      : `Tài khoản ${label}`);

  if (isIconOnly) {
    const crestSizeClass =
      size === "xs"
        ? "h-[22px] w-[22px]"
        : size === "md"
        ? "h-8 w-8"
        : "h-6 w-6";

    return (
      <span
        role="img"
        aria-label={resolvedTitle}
        title={resolvedTitle}
        className={`fbu-premium-badge fbu-premium-crest inline-flex shrink-0 items-center justify-center rounded-full leading-none ${crestSizeClass} ${className}`}
      >
        <MultiColorPremiumCrown className={`${iconClass} relative z-10 shrink-0`} />
      </span>
    );
  }

  const pillSizeClass =
    size === "xs"
      ? "px-1.5 py-0.5 text-[10px] gap-0.5"
      : size === "md"
      ? "px-3 py-1 text-xs gap-1.5"
      : "px-2 py-0.5 text-[11px] gap-1";

  return (
    <span
      className={`fbu-premium-badge inline-flex shrink-0 items-center rounded-full font-extrabold whitespace-nowrap leading-none ${pillSizeClass} ${className}`}
      title={resolvedTitle}
    >
      <MultiColorPremiumCrown className={`${iconClass} relative z-10 shrink-0`} />
      <span className="relative z-10">{label}</span>
    </span>
  );
}
