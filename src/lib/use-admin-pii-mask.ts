"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "fbu_admin_mask_pii";
const EVENT_NAME = "fbu-admin-pii-mask-change";

let memoryPiiMask: boolean | null = null;

function subscribePiiMask(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
  };
}

function readStoredPiiMask(): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "1" || saved === "true") return true;
    if (saved === "0" || saved === "false") return false;
  } catch {
    // Ignore storage restrictions
  }
  return memoryPiiMask;
}

export function useAdminPiiMask(options?: {
  defaultMasked?: boolean;
}): {
  masked: boolean;
  setMasked: (next: boolean) => void;
  toggleMasked: () => void;
} {
  const defaultMasked = Boolean(options?.defaultMasked);

  const stored = useSyncExternalStore(
    subscribePiiMask,
    readStoredPiiMask,
    () => null
  );
  const masked = stored === null ? defaultMasked : stored;

  const setMasked = useCallback((next: boolean) => {
    memoryPiiMask = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(EVENT_NAME, { detail: { masked: next } })
      );
    }
  }, []);

  const toggleMasked = useCallback(() => {
    setMasked(!masked);
  }, [masked, setMasked]);

  return { masked, setMasked, toggleMasked };
}
