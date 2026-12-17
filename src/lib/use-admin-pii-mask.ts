"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "fbu_admin_mask_pii";
const EVENT_NAME = "fbu-admin-pii-mask-change";

export function useAdminPiiMask(): {
  masked: boolean;
  setMasked: (next: boolean) => void;
  toggleMasked: () => void;
} {
  const [masked, setMaskedState] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "1" || saved === "true") {
        setMaskedState(true);
      }
    } catch {
      // Ignore storage restrictions
    }

    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<{ masked?: boolean }>)?.detail;
      if (typeof detail?.masked === "boolean") {
        setMaskedState(detail.masked);
      }
    };
    window.addEventListener(EVENT_NAME, onChange);
    return () => window.removeEventListener(EVENT_NAME, onChange);
  }, []);

  const setMasked = useCallback((next: boolean) => {
    setMaskedState(next);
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
