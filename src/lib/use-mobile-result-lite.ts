"use client";

import { useSyncExternalStore } from "react";
import {
  isMobileViewportClient,
  isStudentResultPath,
} from "./mobile-result-mode";

function subscribeMobileViewport(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mqWidth = window.matchMedia?.("(max-width: 1023px)");
  const mqCoarse = window.matchMedia?.("(pointer: coarse)");

  window.addEventListener("resize", onStoreChange);
  mqWidth?.addEventListener?.("change", onStoreChange);
  mqCoarse?.addEventListener?.("change", onStoreChange);

  return () => {
    window.removeEventListener("resize", onStoreChange);
    mqWidth?.removeEventListener?.("change", onStoreChange);
    mqCoarse?.removeEventListener?.("change", onStoreChange);
  };
}

export function useIsMobileLite(initialIsMobile = false): boolean {
  return useSyncExternalStore(
    subscribeMobileViewport,
    isMobileViewportClient,
    () => initialIsMobile
  );
}

export function useMobileResultLite(
  pathname?: string | null,
  initialIsMobile = false
): boolean {
  const isMobileLite = useIsMobileLite(initialIsMobile);
  return isStudentResultPath(pathname) && isMobileLite;
}
