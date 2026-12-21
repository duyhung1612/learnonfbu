"use client";

import type { MouseEvent, ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";

function RouteActionInner({
  icon,
  label,
  pendingLabel,
}: {
  icon: ReactNode;
  label: ReactNode;
  pendingLabel: string;
}) {
  const { pending } = useLinkStatus();
  if (pending) {
    return (
      <>
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
        <span>{pendingLabel}</span>
      </>
    );
  }
  return (
    <>
      {icon}
      {label}
    </>
  );
}

export function RouteActionLink({
  href,
  className,
  title,
  icon,
  label,
  pendingLabel = "Đang mở...",
  stopPropagation = false,
}: {
  href: string;
  className: string;
  title?: string;
  icon?: ReactNode;
  label: ReactNode;
  pendingLabel?: string;
  stopPropagation?: boolean;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      title={title}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (stopPropagation) e.stopPropagation();
      }}
      className={className}
    >
      <RouteActionInner
        icon={icon ?? null}
        label={label}
        pendingLabel={pendingLabel}
      />
    </Link>
  );
}
