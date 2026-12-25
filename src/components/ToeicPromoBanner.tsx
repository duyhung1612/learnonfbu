"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ExternalLink, X, Zap } from "lucide-react";
import {
  TOEIC_FORM_URL,
  TOEIC_PROMO_BANNER_TEXT,
  TOEIC_PROMO_DISMISS_COOKIE,
  TOEIC_PROMO_DISMISS_STORAGE_KEY,
} from "@/lib/toeic-order-shared";
import { shouldHidePrimaryNavbar } from "./NavbarClient";

export function ToeicPromoBanner({
  userRole = null,
  hasInProgressAttempt = false,
  initialDismissed = false,
}: {
  userRole?: "ADMIN" | "TEACHER" | "STUDENT" | null;
  hasInProgressAttempt?: boolean;
  initialDismissed?: boolean;
}) {
  const pathname = usePathname() || "";
  const [dismissed, setDismissed] = useState(initialDismissed);
  const [attemptCleared, setAttemptCleared] = useState(false);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || typeof window === "undefined") return;
      try {
        if (window.localStorage.getItem(TOEIC_PROMO_DISMISS_STORAGE_KEY) === "1") {
          setDismissed(true);
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onSubmitted = () => setAttemptCleared(true);
    window.addEventListener("fbu-attempt-submitted", onSubmitted);
    return () => window.removeEventListener("fbu-attempt-submitted", onSubmitted);
  }, []);

  if (dismissed || shouldHidePrimaryNavbar(pathname)) {
    return null;
  }

  // Không bao giờ hiển thị trong lúc đang làm bài kiểm tra hoặc trang kết quả lượt làm
  if (/^\/student\/attempts\//.test(pathname)) {
    return null;
  }
  if (userRole === "STUDENT" && hasInProgressAttempt && !attemptCleared) {
    return null;
  }

  const isHomepage = pathname === "/";
  const isStudentArea = userRole === "STUDENT" && pathname.startsWith("/student");
  if (!isHomepage && !isStudentArea) {
    return null;
  }

  function handleDismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(TOEIC_PROMO_DISMISS_STORAGE_KEY, "1");
    } catch {
      // ignore storage errors
    }
    try {
      document.cookie = `${TOEIC_PROMO_DISMISS_COOKIE}=1; path=/; max-age=1209600; samesite=lax`;
    } catch {
      // ignore cookie errors
    }
  }

  return (
    <div
      data-testid="toeic-promo-banner"
      role="region"
      aria-label="Thông báo lớp ôn cấp tốc TOEIC"
      className="no-print relative z-20 border-b border-amber-300/80 bg-gradient-to-r from-amber-50 via-orange-50/95 to-sky-50 px-3 py-2 text-slate-900 sm:px-5"
    >
      <div className="mx-auto flex max-w-[1440px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
          <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-2 py-0.5 text-[10.5px] font-extrabold tracking-wide text-white shadow-2xs sm:mt-0">
            <Zap className="h-3 w-3" />
            TOEIC 30K
          </span>
          <p className="min-w-0 flex-1 text-xs font-semibold leading-snug text-slate-900 break-words sm:text-[13px]">
            {TOEIC_PROMO_BANNER_TEXT}
          </p>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-1.5 sm:justify-start">
          <a
            href={TOEIC_FORM_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="toeic-promo-cta"
            className="inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-blue-800 active:scale-[0.98]"
          >
            <span>Đăng ký Form TOEIC</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>

          <button
            type="button"
            data-testid="toeic-promo-dismiss"
            onClick={handleDismiss}
            aria-label="Đóng thông báo TOEIC"
            title="Tắt thông báo này"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-300/80 bg-white/85 text-slate-600 transition hover:bg-white hover:text-slate-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
