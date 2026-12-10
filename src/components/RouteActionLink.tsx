"use client";

import type { MouseEvent, ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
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
  const router = useRouter();
  return (
    <Link
      href={href}
      prefetch={true}
      title={title}
      onMouseEnter={() => router.prefetch(href)}
      onFocus={() => router.prefetch(href)}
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
