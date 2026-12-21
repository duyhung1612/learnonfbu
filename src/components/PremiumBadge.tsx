"use client";

import { Crown } from "lucide-react";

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
  const sizeClass =
    size === "xs"
      ? "px-1.5 py-0.5 text-[10px] gap-0.5"
      : size === "md"
      ? "px-3 py-1 text-xs gap-1.5"
      : "px-2 py-0.5 text-[11px] gap-1";

  const iconClass =
    size === "xs"
      ? "h-2.5 w-2.5"
      : size === "md"
      ? "h-3.5 w-3.5"
      : "h-3 w-3";

  const resolvedTitle =
    title ??
    (label === "Chỉ Premium"
      ? "Vật phẩm chỉ dành cho tài khoản Premium"
      : `Tài khoản ${label}`);

  return (
    <span
      className={`fbu-premium-badge inline-flex shrink-0 items-center rounded-full font-extrabold whitespace-nowrap leading-none ${sizeClass} ${className}`}
      title={resolvedTitle}
    >
      <Crown className={`${iconClass} shrink-0`} />
      <span>{label}</span>
    </span>
  );
}
