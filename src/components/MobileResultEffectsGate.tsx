"use client";

import { ReactNode, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useMobileResultLite } from "@/lib/use-mobile-result-lite";

export function HideOnMobileResult({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "";
  const isMobileResultLite = useMobileResultLite(pathname);

  if (isMobileResultLite) {
    return null;
  }

  return <>{children}</>;
}

export function MobileResultDocumentFlag({
  initialIsMobile = false,
}: {
  initialIsMobile?: boolean;
}) {
  const pathname = usePathname() || "";
  const isMobileResultLite = useMobileResultLite(pathname, initialIsMobile);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (isMobileResultLite) {
      root.dataset.resultLite = "true";
    } else {
      delete root.dataset.resultLite;
    }
    return () => {
      delete root.dataset.resultLite;
    };
  }, [isMobileResultLite]);

  return null;
}
