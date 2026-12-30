"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Expand,
  Eye,
  FileSpreadsheet,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Presentation,
  ShieldAlert,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  PROTECTED_SHORTCUT_LABELS,
  classifyProtectedContentShortcut,
} from "@/lib/content-protection";
import {
  formatWatchDuration,
  type LearningResourceKindValue,
  type RenderedLearningResourceContent,
  type RenderedSlideDeck,
  type RenderedSpreadsheetWorkbook,
} from "@/lib/learning-resources/types";
import {
  normalizeSlideBlocksForDisplay,
  normalizeSlideTableRows,
} from "@/lib/learning-resources/slide-layout";

interface ViewerResourceMeta {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  kind: LearningResourceKindValue;
  title: string;
  chapter: string | null;
  description: string | null;
  maxViews: number | null;
  maxViewDurationMinutes: number | null;
  renderedItemCount: number;
}

type LightboxPayload =
  | { type: "image"; src: string; alt: string }
  | { type: "table"; rows: string[][]; label: string };

const ZOOM_STEPS = [85, 95, 100, 115, 130, 145] as const;
const ZOOM_CLASS_MAP: Record<number, string> = {
  85: "text-[13.5px] sm:text-sm leading-[1.65]",
  95: "text-[14.5px] sm:text-[15px] leading-[1.68]",
  100: "text-[15px] sm:text-[16px] leading-[1.7]",
  115: "text-[16.5px] sm:text-[17.5px] leading-[1.7]",
  130: "text-[18px] sm:text-[19px] leading-[1.7]",
  145: "text-[19.5px] sm:text-[21px] leading-[1.7]",
};

const SLIDE_TITLE_ZOOM_MAP: Record<number, string> = {
  85: "text-base sm:text-xl",
  95: "text-[17px] sm:text-[21px]",
  100: "text-lg sm:text-2xl",
  115: "text-[19px] sm:text-[25px]",
  130: "text-xl sm:text-[27px]",
  145: "text-[22px] sm:text-[29px]",
};

const SHEET_CELL_CLASS_MAP: Record<number, string> = {
  85: "px-2 py-1 text-[11px]",
  95: "px-2.5 py-1.5 text-xs",
  100: "px-2.5 py-1.5 text-xs sm:px-3 sm:py-2",
  115: "px-3 py-2 text-[13px]",
  130: "px-3.5 py-2.5 text-sm",
  145: "px-4 py-3 text-[15px]",
};

function colIndexToLetter(index: number): string {
  let num = index + 1;
  let out = "";
  while (num > 0) {
    const rem = (num - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    num = Math.floor((num - 1) / 26);
  }
  return out;
}

const CHECKPOINT_INTERVAL_MS = 60_000;

export function StudentLearningResourceViewer({
  resource,
  studentName,
  studentUsername,
}: {
  resource: ViewerResourceMeta;
  studentName: string;
  studentUsername: string;
}) {
  const isPptx = resource.kind === "PPTX_LECTURE";
  const unitLabel = isPptx ? "Slide" : "Sheet";

  const [loading, setLoading] = useState(true);
  const [blockedError, setBlockedError] = useState<string | null>(null);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const [content, setContent] =
    useState<RenderedLearningResourceContent | null>(null);
  const [viewCount, setViewCount] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomIdx, setZoomIdx] = useState(2); // 100%
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [protectionWarning, setProtectionWarning] = useState("");
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [durationExpired, setDurationExpired] = useState(false);
  const [isTabActive, setIsTabActive] = useState(true);

  // Mobile-friendly jump drawer & image/table lightbox
  const [slideDrawerOpen, setSlideDrawerOpen] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxPayload | null>(null);
  const [lightboxScale, setLightboxScale] = useState<1 | 1.35 | 1.75>(1);

  const rootRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    ignoreSwipe: boolean;
  } | null>(null);
  const sessionStartedRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const unsyncedDeltaRef = useRef(0);
  const lastSyncedAtMsRef = useRef(0);
  const currentItemIndexRef = useRef(0);
  const currentItemLabelRef = useRef<string>("");
  const durationExpiredRef = useRef(false);
  const isActiveRef = useRef(true);
  const tickActiveRef = useRef<(() => void) | null>(null);
  const lastActiveTickMsRef = useRef<number>(0);
  const sessionSecondsRef = useRef(0);

  const maxSessionSeconds =
    resource.maxViewDurationMinutes && resource.maxViewDurationMinutes > 0
      ? resource.maxViewDurationMinutes * 60
      : null;

  const zoomPercent = ZOOM_STEPS[zoomIdx];

  const slideDeck =
    isPptx && content?.kind === "PPTX_LECTURE"
      ? (content as RenderedSlideDeck)
      : null;
  const workbook =
    !isPptx && content?.kind === "XLSX_PRACTICE"
      ? (content as RenderedSpreadsheetWorkbook)
      : null;

  const itemCount = isPptx
    ? slideDeck?.slides.length ?? resource.renderedItemCount
    : workbook?.sheets.length ?? resource.renderedItemCount;

  const getItemLabel = useCallback(
    (idx: number): string => {
      if (isPptx && slideDeck) {
        const s = slideDeck.slides[idx];
        return s
          ? `Slide ${s.number}/${slideDeck.slides.length}`
          : `Slide ${idx + 1}`;
      }
      if (!isPptx && workbook) {
        const sh = workbook.sheets[idx];
        return sh ? `Sheet ${sh.name}` : `Sheet ${idx + 1}`;
      }
      return `${unitLabel} ${idx + 1}`;
    },
    [isPptx, slideDeck, unitLabel, workbook]
  );

  useEffect(() => {
    currentItemIndexRef.current = activeIndex;
    currentItemLabelRef.current = getItemLabel(activeIndex);
  }, [activeIndex, getItemLabel]);

  const flushViewProgress = useCallback(
    (options?: { ended?: boolean; useBeacon?: boolean }) => {
      const sid = sessionIdRef.current;
      if (!sid) return;

      const delta = Math.max(0, Math.floor(unsyncedDeltaRef.current));
      if (delta === 0 && !options?.ended) return;
      unsyncedDeltaRef.current -= delta;
      lastSyncedAtMsRef.current = Date.now();

      const payload = JSON.stringify({
        action: "sync",
        sessionId: sid,
        deltaActiveSeconds: delta,
        currentItemIndex: currentItemIndexRef.current,
        currentItemLabel:
          currentItemLabelRef.current ||
          `${unitLabel} ${currentItemIndexRef.current + 1}`,
        ...(options?.ended ? { ended: true } : {}),
      });

      const url = `/api/student/learning-resources/${resource.id}/session`;
      if (options?.useBeacon) {
        if (
          typeof navigator !== "undefined" &&
          typeof navigator.sendBeacon === "function"
        ) {
          const blob = new Blob([payload], { type: "application/json" });
          const sent = navigator.sendBeacon(url, blob);
          if (sent) {
            if (options?.ended) sessionIdRef.current = null;
            return;
          }
        }
        void fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
        if (options?.ended) sessionIdRef.current = null;
        return;
      }

      void fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: payload,
      })
        .then(async (res) => {
          if (res.status === 401) {
            sessionIdRef.current = null;
            const errData = await res.json().catch(() => null);
            const revoked =
              res.headers.get("x-auth-revoked")?.trim() ||
              (errData?.code === "ACCOUNT_DELETED"
                ? "account_deleted"
                : errData?.code === "ACCOUNT_LOCKED"
                ? "account_locked"
                : "session_revoked");
            window.location.replace(
              `/login?reason=${encodeURIComponent(revoked)}`
            );
            return;
          }
          const data = await res.json().catch(() => null);
          if (data?.durationExceeded) {
            durationExpiredRef.current = true;
            setDurationExpired(true);
            sessionIdRef.current = null;
          }
        })
        .catch(() => {
          unsyncedDeltaRef.current += delta;
        });

      if (options?.ended) {
        sessionIdRef.current = null;
      }
    },
    [resource.id, unitLabel]
  );

  // Khởi tạo phiên xem ĐÚNG 1 LẦN khi mở trang
  useEffect(() => {
    if (sessionStartedRef.current) return;
    sessionStartedRef.current = true;

    let cancelled = false;
    async function startSession() {
      try {
        const res = await fetch(
          `/api/student/learning-resources/${resource.id}/session`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (!res.ok) {
          if (res.status === 401) {
            const revoked =
              res.headers.get("x-auth-revoked")?.trim() ||
              (data?.code === "ACCOUNT_DELETED"
                ? "account_deleted"
                : data?.code === "ACCOUNT_LOCKED"
                ? "account_locked"
                : "session_revoked");
            window.location.replace(
              `/login?reason=${encodeURIComponent(revoked)}`
            );
            return;
          }
          setBlockedError(
            data?.error || "Không thể mở tài liệu này lúc này."
          );
          setBlockedReason(data?.blockedReason || "FORBIDDEN");
          setViewCount(typeof data?.viewCount === "number" ? data.viewCount : 0);
          setLoading(false);
          return;
        }

        sessionIdRef.current = data.sessionId;
        setViewCount(data.viewCount || 1);
        setTotalSeconds(data.totalDurationSeconds || 0);
        setContent(data.renderedContent ?? null);
        const resumeIdx =
          typeof data.lastItemIndex === "number" && data.lastItemIndex > 0
            ? data.lastItemIndex
            : 0;
        const maxAllowedIdx = Math.max(0, (data.renderedItemCount || 1) - 1);
        setActiveIndex(Math.min(resumeIdx, maxAllowedIdx));
        lastActiveTickMsRef.current = Date.now();
        lastSyncedAtMsRef.current = Date.now();
        setLoading(false);
      } catch {
        if (!cancelled) {
          setBlockedError("Lỗi kết nối máy chủ khi mở bài giảng.");
          setLoading(false);
        }
      }
    }

    void startSession();
    return () => {
      cancelled = true;
    };
  }, [resource.id]);

  // Chống copy / chuột phải / kéo thả / in / phím tắt lưu trang + phím mũi tên chuyển slide
  useEffect(() => {
    document.body.classList.add("fbu-content-protected");

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightbox(null);
        setSlideDrawerOpen(false);
        return;
      }
      if (
        e.key === "ArrowRight" &&
        isPptx &&
        !durationExpiredRef.current &&
        !lightbox
      ) {
        setActiveIndex((prev) =>
          Math.min(Math.max(0, itemCount - 1), prev + 1)
        );
        return;
      }
      if (
        e.key === "ArrowLeft" &&
        isPptx &&
        !durationExpiredRef.current &&
        !lightbox
      ) {
        setActiveIndex((prev) => Math.max(0, prev - 1));
        return;
      }
      const kind = classifyProtectedContentShortcut(e);
      if (kind) {
        e.preventDefault();
        setProtectionWarning(
          `Nội dung được bảo vệ: không được phép ${PROTECTED_SHORTCUT_LABELS[kind]}.`
        );
      }
    };

    const onCopyCut = (e: ClipboardEvent) => {
      e.preventDefault();
      setProtectionWarning(
        "Nội dung bài giảng được bảo vệ: không được sao chép."
      );
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      setProtectionWarning(
        "Đã khóa menu chuột phải để bảo vệ nội dung bài giảng."
      );
    };

    const onDragStart = (e: DragEvent) => {
      e.preventDefault();
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("copy", onCopyCut);
    document.addEventListener("cut", onCopyCut);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("dragstart", onDragStart);

    return () => {
      document.body.classList.remove("fbu-content-protected");
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("copy", onCopyCut);
      document.removeEventListener("cut", onCopyCut);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("dragstart", onDragStart);
    };
  }, [isPptx, itemCount, lightbox]);

  // Chỉ tính thời gian khi tab đang mở VÀ đang focus thật; chuyển tab/đóng tab dừng tính ngay
  useEffect(() => {
    const syncActiveState = () => {
      return (
        typeof document !== "undefined" &&
        !document.hidden &&
        (typeof document.hasFocus === "function" ? document.hasFocus() : true)
      );
    };

    const commitElapsedIfActive = () => {
      if (!sessionIdRef.current || durationExpiredRef.current) return;
      const now = Date.now();
      if (isActiveRef.current) {
        const deltaSec = Math.floor(
          (now - lastActiveTickMsRef.current) / 1000
        );
        if (deltaSec > 0) {
          const capped = Math.min(deltaSec, 5);
          unsyncedDeltaRef.current += capped;
          sessionSecondsRef.current += capped;
          setSessionSeconds(sessionSecondsRef.current);
          setTotalSeconds((prev) => prev + capped);

          if (
            maxSessionSeconds !== null &&
            sessionSecondsRef.current >= maxSessionSeconds
          ) {
            durationExpiredRef.current = true;
            setDurationExpired(true);
            flushViewProgress({ ended: true, useBeacon: false });
          }
        }
      }
      lastActiveTickMsRef.current = now;
    };

    tickActiveRef.current = commitElapsedIfActive;

    const timer = window.setInterval(() => {
      const activeNow = syncActiveState();
      if (activeNow !== isActiveRef.current) {
        if (isActiveRef.current) {
          commitElapsedIfActive();
        }
        isActiveRef.current = activeNow;
        setIsTabActive(activeNow);
        lastActiveTickMsRef.current = Date.now();
      } else if (
        activeNow &&
        sessionIdRef.current &&
        !durationExpiredRef.current
      ) {
        commitElapsedIfActive();
      }

      // Chỉ gửi checkpoint nền mỗi 60 giây khi đang xem liên tục (không gọi lặp)
      if (
        sessionIdRef.current &&
        !durationExpiredRef.current &&
        unsyncedDeltaRef.current > 0 &&
        Date.now() - lastSyncedAtMsRef.current >= CHECKPOINT_INTERVAL_MS
      ) {
        flushViewProgress({ ended: false, useBeacon: false });
      }
    }, 1000);

    const handleVisibilityOrBlur = () => {
      const activeNow = syncActiveState();
      if (!activeNow && isActiveRef.current) {
        commitElapsedIfActive();
        isActiveRef.current = false;
        setIsTabActive(false);
        flushViewProgress({ ended: false, useBeacon: true });
      } else if (activeNow && !isActiveRef.current) {
        isActiveRef.current = true;
        setIsTabActive(true);
        lastActiveTickMsRef.current = Date.now();
      }
    };

    const handlePageHide = () => {
      if (isActiveRef.current) {
        commitElapsedIfActive();
        isActiveRef.current = false;
      }
      flushViewProgress({ ended: true, useBeacon: true });
    };

    const handleSessionRevoked = () => {
      sessionIdRef.current = null;
    };

    document.addEventListener("visibilitychange", handleVisibilityOrBlur);
    window.addEventListener("blur", handleVisibilityOrBlur);
    window.addEventListener("focus", handleVisibilityOrBlur);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("fbu-session-revoked", handleSessionRevoked);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityOrBlur);
      window.removeEventListener("blur", handleVisibilityOrBlur);
      window.removeEventListener("focus", handleVisibilityOrBlur);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("fbu-session-revoked", handleSessionRevoked);
      if (isActiveRef.current) {
        commitElapsedIfActive();
      }
      flushViewProgress({ ended: true, useBeacon: true });
    };
  }, [flushViewProgress, maxSessionSeconds]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  function toggleFullscreen() {
    const el = rootRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  // Vuốt trái / phải chuyển slide trên điện thoại (không cản cuộn ngang của bảng)
  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (!isPptx || e.touches.length !== 1) return;
    const t = e.touches[0];
    const target = e.target as HTMLElement | null;
    const ignoreSwipe = Boolean(target?.closest('[data-swipe-ignore="true"]'));
    touchStartRef.current = { x: t.clientX, y: t.clientY, ignoreSwipe };
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLDivElement>) {
    if (!isPptx || !touchStartRef.current || e.changedTouches.length === 0) {
      return;
    }
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (start.ignoreSwipe) return;

    const end = e.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      if (dx < 0) {
        setActiveIndex((prev) =>
          Math.min(Math.max(0, itemCount - 1), prev + 1)
        );
      } else {
        setActiveIndex((prev) => Math.max(0, prev - 1));
      }
    }
  }

  const remainingSessionSeconds =
    maxSessionSeconds !== null
      ? Math.max(0, maxSessionSeconds - sessionSeconds)
      : null;

  const currentSlide = slideDeck?.slides[activeIndex] ?? null;
  const currentSlideBlocks = useMemo(
    () =>
      currentSlide ? normalizeSlideBlocksForDisplay(currentSlide.blocks) : [],
    [currentSlide]
  );
  const currentSheet = workbook?.sheets[activeIndex] ?? null;

  const sheetMergeInfo = useMemo(() => {
    const spanMap = new Map<string, { rowSpan: number; colSpan: number }>();
    const hiddenSet = new Set<string>();
    if (!currentSheet) return { spanMap, hiddenSet };
    for (const m of currentSheet.merges) {
      spanMap.set(`${m.r1}:${m.c1}`, {
        rowSpan: m.r2 - m.r1 + 1,
        colSpan: m.c2 - m.c1 + 1,
      });
      for (let r = m.r1; r <= m.r2; r++) {
        for (let c = m.c1; c <= m.c2; c++) {
          if (r === m.r1 && c === m.c1) continue;
          hiddenSet.add(`${r}:${c}`);
        }
      }
    }
    return { spanMap, hiddenSet };
  }, [currentSheet]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Loader2 className="h-8 w-8 animate-spin text-blue-700" />
        <p className="text-sm font-medium text-slate-600">
          Đang mở {isPptx ? "bài giảng PowerPoint" : "bài thực hành Excel"}...
        </p>
      </div>
    );
  }

  if (blockedError) {
    return (
      <div
        data-testid="resource-blocked-notice"
        className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm sm:p-8 space-y-4"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-700">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          {blockedReason === "MAX_VIEWS_EXCEEDED"
            ? "Bạn đã hết số lần xem cho phép"
            : "Không thể mở tài liệu này"}
        </h2>
        <p className="text-sm text-slate-600">{blockedError}</p>
        {blockedReason === "MAX_VIEWS_EXCEEDED" && resource.maxViews !== null && (
          <p className="text-xs font-semibold text-rose-700">
            Số lần đã xem: {viewCount}/{resource.maxViews} lần. Vui lòng liên hệ
            giảng viên nếu cần mở thêm lượt xem.
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <Link
            href="/student/resources"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại danh sách bài giảng</span>
          </Link>
        </div>
      </div>
    );
  }

  if (durationExpired) {
    return (
      <div
        data-testid="resource-duration-expired-notice"
        className="mx-auto max-w-xl rounded-2xl border border-amber-300 bg-white p-6 text-center shadow-sm sm:p-8 space-y-4"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
          <Clock className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          Đã hết thời lượng xem của lần này
        </h2>
        <p className="text-sm text-slate-600">
          Bài này giới hạn tối đa{" "}
          <strong>{resource.maxViewDurationMinutes} phút</strong> mỗi lần xem.
          Hệ thống đã ghi nhận đầy đủ thời gian xem của bạn và dừng phiên xem.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <Link
            href="/student/resources"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại danh sách bài giảng</span>
          </Link>
        </div>
      </div>
    );
  }

  const subtitleText = [resource.chapter, resource.description]
    .map((v) => v?.trim() || "")
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      ref={rootRef}
      data-testid="student-learning-resource-viewer"
      className={`select-none space-y-3 sm:space-y-4 [@media(max-height:520px)]:!space-y-1.5${
        isPptx
          ? " pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] [@media(max-height:520px)]:!pb-12 lg:pb-0"
          : ""
      }`}
    >
      {/* Thanh tiêu đề & điều khiển gọn gàng — căn đều 2 mép trên điện thoại, 1 hàng gọn khi xoay ngang & laptop, KHÔNG bao giờ ép dọc chữ */}
      <div
        className={`${
          isPptx ? "mx-auto w-full max-w-5xl " : ""
        }rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4 [@media(max-height:520px)]:!p-2 space-y-2.5 sm:space-y-3 [@media(max-height:520px)]:!space-y-1.5`}
      >
        {/* Hàng 1: Quay lại danh sách + mã lớp + (tên bài gọn khi xoay ngang) + số slide/sheet */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <Link
              href="/student/resources"
              data-testid="viewer-back-to-list"
              className="inline-flex h-8 [@media(max-height:520px)]:h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>Danh sách</span>
            </Link>
            <Link
              href={`/student/classes?classId=${encodeURIComponent(resource.classId)}`}
              className="inline-flex h-8 [@media(max-height:520px)]:h-7 shrink-0 items-center rounded-lg bg-blue-50 px-2.5 font-mono text-[11px] font-bold text-blue-800 hover:bg-blue-100"
            >
              {resource.classCode}
            </Link>
            <span
              className={`hidden sm:inline-flex [@media(max-height:520px)]:!hidden h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold ${
                isPptx
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {isPptx ? (
                <Presentation className="h-3 w-3" />
              ) : (
                <FileSpreadsheet className="h-3 w-3" />
              )}
              <span>{isPptx ? "PowerPoint" : "Excel"}</span>
            </span>
            <span
              title={resource.title}
              className="hidden [@media(max-height:520px)]:block min-w-0 flex-1 truncate text-xs font-extrabold text-slate-900"
            >
              {resource.title}
            </span>
          </div>

          <span
            data-testid="viewer-header-counter"
            className="inline-flex h-8 [@media(max-height:520px)]:h-7 shrink-0 items-center whitespace-nowrap rounded-lg bg-blue-700 px-2.5 font-mono text-xs font-extrabold text-white tabular-nums"
          >
            {unitLabel} {activeIndex + 1}/{Math.max(1, itemCount)}
          </span>
        </div>

        {/* Hàng 2: Tên bài giảng rộng 100% chiều ngang, cân dòng tự nhiên, không bao giờ ép cột (ẩn trên màn xoay ngang thấp vì đã gộp gọn lên Hàng 1) */}
        <div className="min-w-0 space-y-1 [@media(max-height:520px)]:hidden">
          <h1
            data-testid="viewer-resource-title"
            title={resource.title}
            className="w-full line-clamp-2 sm:line-clamp-none break-words [text-wrap:balance] text-[15px] font-extrabold leading-snug text-slate-900 sm:text-xl"
          >
            {resource.title}
          </h1>
          {subtitleText && (
            <p className="line-clamp-1 sm:line-clamp-2 text-xs leading-relaxed text-slate-600">
              {subtitleText}
            </p>
          )}
        </div>

        {/* Hàng 3: Thông tin lượt xem + Đồng hồ + Nút phóng chữ & danh sách slide — lưới 2 cột đều 2 mép trên mobile, 1 hàng cân đối trên xoay ngang & laptop */}
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between [@media(max-height:520px)]:!pt-1.5">
          <div className="grid grid-cols-2 gap-2 text-[11px] sm:flex sm:flex-wrap sm:items-center sm:gap-1.5 sm:text-xs">
            <span
              data-testid="resource-view-count-badge"
              className="inline-flex h-8 [@media(max-height:520px)]:h-7 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-semibold text-slate-700"
            >
              <Eye className="h-3.5 w-3.5 shrink-0 text-blue-600" />
              <span className="truncate">
                Lần xem: {viewCount}
                {resource.maxViews !== null ? `/${resource.maxViews}` : ""}
              </span>
            </span>
            <span
              data-testid="resource-watch-timer"
              className={`inline-flex h-8 [@media(max-height:520px)]:h-7 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 font-mono font-bold tabular-nums ${
                !isTabActive
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : remainingSessionSeconds !== null &&
                    remainingSessionSeconds <= 60
                  ? "border-rose-300 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {!isTabActive
                  ? "Tạm dừng"
                  : remainingSessionSeconds !== null
                  ? `Còn ${formatWatchDuration(remainingSessionSeconds)}`
                  : `Đang xem: ${formatWatchDuration(sessionSeconds)}`}
              </span>
            </span>
            <span className="hidden sm:inline-flex [@media(max-height:520px)]:!hidden h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-medium text-slate-600 tabular-nums">
              Tổng: {formatWatchDuration(totalSeconds)}
            </span>
            <span className="hidden md:inline-flex [@media(max-height:520px)]:!hidden items-center gap-1 text-[11px] text-slate-500">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              <span>Chỉ xem trực tuyến — đã khóa tải xuống, sao chép &amp; in</span>
            </span>
          </div>

          <div
            className={`${
              isPptx && slideDeck
                ? "grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-1.5"
                : "flex items-center justify-end gap-1.5"
            }`}
          >
            {/* Cụm thu nhỏ / phóng to chữ liền khối, căn đều bề ngang */}
            <div className="inline-flex h-8 [@media(max-height:520px)]:h-7 w-full sm:w-auto items-center overflow-hidden rounded-lg border border-slate-300 bg-white">
              <button
                type="button"
                disabled={zoomIdx <= 0}
                onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
                aria-label="Thu nhỏ chữ"
                data-testid="resource-zoom-out"
                className="inline-flex h-full w-9 sm:w-8 shrink-0 items-center justify-center text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span
                data-testid="resource-zoom-level"
                className="inline-flex h-full min-w-[44px] flex-1 items-center justify-center border-x border-slate-200 px-1.5 text-center font-mono text-[11px] font-bold text-slate-700 tabular-nums"
              >
                {zoomPercent}%
              </span>
              <button
                type="button"
                disabled={zoomIdx >= ZOOM_STEPS.length - 1}
                onClick={() =>
                  setZoomIdx((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))
                }
                aria-label="Phóng to chữ"
                data-testid="resource-zoom-in"
                className="inline-flex h-full w-9 sm:w-8 shrink-0 items-center justify-center text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            {isPptx && slideDeck && (
              <button
                type="button"
                data-testid="viewer-open-slide-drawer"
                onClick={() => setSlideDrawerOpen(true)}
                aria-label="Mở danh sách slide nhảy nhanh"
                className="inline-flex h-8 [@media(max-height:520px)]:h-7 w-full sm:w-auto min-w-0 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-bold text-blue-800 transition hover:bg-blue-100"
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Danh sách slide</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              className="hidden sm:inline-flex h-8 w-8 [@media(max-height:520px)]:h-7 [@media(max-height:520px)]:w-7 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {protectionWarning && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{protectionWarning}</span>
          </div>
        )}
      </div>

      {/* ===================== TRÌNH XEM POWERPOINT SLIDE ===================== */}
      {isPptx && slideDeck && currentSlide && (
        <div className="space-y-3 sm:space-y-4 [@media(max-height:520px)]:!space-y-1.5">
          {/* Khung slide cố định, căn giữa trên laptop, vừa chiều ngang trên điện thoại (cả dọc & xoay ngang), KHÔNG chứa thanh điều khiển/nhãn ngoài lề */}
          <div
            data-testid="pptx-slide-frame"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className={`fbu-slide-frame relative mx-auto flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-sm ${
              isFullscreen
                ? "h-[min(76dvh,720px)]"
                : "h-[min(51dvh,430px)] sm:h-[min(62vh,520px)] lg:h-[min(64vh,560px)] [@media(max-height:520px)]:!h-[max(155px,calc(100dvh-212px))]"
            }`}
          >
            {/* Watermark chống chụp lén */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden opacity-[0.045]"
            >
              <div className="-rotate-12 whitespace-nowrap text-xl font-black tracking-widest text-slate-900 sm:text-4xl">
                {studentName} · {studentUsername} · Learn on FBU
              </div>
            </div>

            {/* Thanh màu nhấn mỏng trên mép khung */}
            <div className="h-1 w-full shrink-0 bg-gradient-to-r from-blue-700 via-indigo-600 to-amber-500" />

            <div
              data-testid="pptx-slide-stage"
              className={`fbu-slide-stage relative z-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-4 sm:px-7 sm:py-6 [@media(max-height:520px)]:!px-5 [@media(max-height:520px)]:!py-2.5 lg:px-10 lg:py-8 ${ZOOM_CLASS_MAP[zoomPercent]}`}
            >
              <div className="mx-auto w-full min-w-0 max-w-4xl space-y-4 sm:space-y-5">
                {currentSlideBlocks.length === 0 ? (
                  <div className="flex min-h-[220px] items-center justify-center text-center text-slate-400">
                    (Slide {currentSlide.number} không có nội dung văn bản)
                  </div>
                ) : (
                  currentSlideBlocks.map((blk, bIdx) => {
                    if (blk.type === "text") {
                      if (blk.role === "title") {
                        return (
                          <div
                            key={bIdx}
                            className="fbu-slide-title-box w-full min-w-0 rounded-xl px-3.5 py-2.5 sm:px-5 sm:py-3.5"
                          >
                            {blk.paragraphs.map((p, pIdx) => (
                              <h2
                                key={pIdx}
                                className={`w-full min-w-0 break-words font-extrabold leading-snug text-blue-950 ${SLIDE_TITLE_ZOOM_MAP[zoomPercent]} ${
                                  p.align === "c"
                                    ? "text-center"
                                    : p.align === "r"
                                    ? "text-right"
                                    : "text-left"
                                }`}
                              >
                                {p.runs.map((r, rIdx) => (
                                  <span
                                    key={rIdx}
                                    className={r.italic ? "italic" : undefined}
                                  >
                                    {r.text}
                                  </span>
                                ))}
                              </h2>
                            ))}
                          </div>
                        );
                      }

                      if (blk.role === "subtitle") {
                        return (
                          <div
                            key={bIdx}
                            className="w-full min-w-0 space-y-1.5 text-slate-600"
                          >
                            {blk.paragraphs.map((p, pIdx) => (
                              <p
                                key={pIdx}
                                className={`w-full min-w-0 break-words font-semibold ${
                                  p.align === "c"
                                    ? "text-center"
                                    : p.align === "r"
                                    ? "text-right"
                                    : "text-left"
                                }`}
                              >
                                {p.runs.map((r, rIdx) => (
                                  <span
                                    key={rIdx}
                                    className={`${
                                      r.bold ? "font-bold text-slate-900" : ""
                                    } ${r.italic ? "italic" : ""}`}
                                  >
                                    {r.text}
                                  </span>
                                ))}
                              </p>
                            ))}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={bIdx}
                          className="w-full min-w-0 space-y-2.5 text-slate-800"
                        >
                          {blk.paragraphs.map((p, pIdx) => {
                            const hasBullet =
                              typeof p.bulletLevel === "number";
                            const indentCls =
                              (p.bulletLevel ?? 0) >= 2
                                ? "pl-5 sm:pl-8"
                                : hasBullet
                                ? "pl-3 sm:pl-5"
                                : "";
                            return (
                              <p
                                key={pIdx}
                                className={`w-full min-w-0 break-words ${indentCls} ${
                                  p.align === "c"
                                    ? "text-center"
                                    : p.align === "r"
                                    ? "text-right"
                                    : "text-left"
                                }`}
                              >
                                {hasBullet && (
                                  <span className="mr-2 font-bold text-blue-700">
                                    •
                                  </span>
                                )}
                                {p.runs.map((r, rIdx) => (
                                  <span
                                    key={rIdx}
                                    className={`${
                                      r.bold
                                        ? "font-bold text-slate-950"
                                        : ""
                                    } ${r.italic ? "italic" : ""}`}
                                  >
                                    {r.text}
                                  </span>
                                ))}
                              </p>
                            );
                          })}
                        </div>
                      );
                    }

                    if (blk.type === "table") {
                      const normalizedTable = normalizeSlideTableRows(blk.rows);
                      if (normalizedTable.rows.length === 0) return null;
                      return (
                        <div key={bIdx} className="w-full min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span>Vuốt ngang trong bảng nếu nhiều cột</span>
                            <button
                              type="button"
                              data-testid="slide-table-zoom-btn"
                              onClick={() => {
                                setLightboxScale(1);
                                setLightbox({
                                  type: "table",
                                  rows: normalizedTable.rows,
                                  label: `Bảng — Slide ${currentSlide.number}/${slideDeck.slides.length}`,
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                            >
                              <Expand className="h-3 w-3" />
                              <span>Phóng to bảng</span>
                            </button>
                          </div>
                          <div
                            data-swipe-ignore="true"
                            className="w-full max-w-full overflow-x-auto overscroll-x-contain rounded-xl border border-slate-200 shadow-2xs"
                          >
                            <table className="w-max min-w-full border-collapse text-left text-xs sm:text-[13.5px]">
                              <tbody>
                                {normalizedTable.rows.map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className={
                                      rIdx === 0
                                        ? "bg-blue-50 font-bold text-blue-950"
                                        : rIdx % 2 === 1
                                        ? "bg-white text-slate-800"
                                        : "bg-slate-50/75 text-slate-800"
                                    }
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        style={{
                                          minWidth: `${
                                            normalizedTable.colMinWidthsPx[cIdx] ?? 120
                                          }px`,
                                        }}
                                        className="max-w-[260px] sm:max-w-[340px] break-words border border-slate-200 px-3 py-2 align-top leading-relaxed"
                                      >
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    }

                    if (blk.type === "image") {
                      const imgSrc = blk.assetId
                        ? `/api/learning-resources/${encodeURIComponent(
                            resource.id
                          )}/media/${encodeURIComponent(blk.assetId)}`
                        : blk.dataUrl || "";
                      if (!imgSrc) return null;
                      return (
                        <div
                          key={bIdx}
                          className="fbu-slide-image-canvas flex flex-col items-center gap-2 rounded-xl p-2.5 sm:p-3"
                        >
                          <button
                            type="button"
                            data-testid="slide-image-zoom-btn"
                            onClick={() => {
                              setLightboxScale(1);
                              setLightbox({
                                type: "image",
                                src: imgSrc,
                                alt:
                                  blk.alt ||
                                  `Hình minh họa Slide ${currentSlide.number}`,
                              });
                            }}
                            className="group relative flex w-full flex-col items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={imgSrc}
                              alt={blk.alt}
                              loading="eager"
                              draggable={false}
                              className="pointer-events-none max-h-[220px] sm:max-h-[300px] lg:max-h-[320px] max-w-full w-auto rounded-lg object-contain"
                            />
                            <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-bold text-slate-700 shadow-2xs group-hover:border-blue-300 group-hover:text-blue-700">
                              <Expand className="h-3 w-3" />
                              <span>Bấm ảnh để phóng to</span>
                            </span>
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={bIdx}
                        className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
                      >
                        {blk.message}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <p className="px-2 text-center text-[11px] leading-snug text-slate-500 [@media(max-height:520px)]:hidden lg:hidden">
            Vuốt trái/phải đổi slide · Bấm ảnh hoặc bảng để phóng to
          </p>

          {currentSlide.notes && (
            <div className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700 shadow-2xs">
              <div className="mb-1 font-bold text-slate-900">
                Ghi chú bài giảng:
              </div>
              <p className="whitespace-pre-wrap break-words leading-relaxed">
                {currentSlide.notes}
              </p>
            </div>
          )}

          {/* Thanh điều khiển slide NGOÀI khung slide: dính gọn ở đáy màn hình điện thoại (không bị thanh menu che vì đã ẩn menu đáy), tĩnh gọn giữa trang trên laptop */}
          <div
            data-testid="pptx-bottom-controls"
            className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 py-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] [@media(max-height:520px)]:!py-1.5 shadow-[0_-4px_18px_rgba(15,23,42,0.08)] backdrop-blur-md lg:static lg:mx-auto lg:max-w-5xl lg:rounded-2xl lg:border lg:px-4 lg:py-3 lg:shadow-xs"
          >
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
              <button
                type="button"
                disabled={activeIndex <= 0}
                data-testid="pptx-prev-slide"
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                className="inline-flex min-h-[40px] [@media(max-height:520px)]:min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 [@media(max-height:520px)]:py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.97] disabled:opacity-40 sm:px-4"
              >
                <ChevronLeft className="h-4 w-4 shrink-0" />
                <span>Trước</span>
              </button>

              <button
                type="button"
                data-testid="pptx-slide-jump-trigger"
                onClick={() => setSlideDrawerOpen(true)}
                className="inline-flex min-h-[40px] [@media(max-height:520px)]:min-h-[34px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 [@media(max-height:520px)]:py-1 text-xs font-extrabold text-blue-900 transition hover:bg-blue-100 active:scale-[0.98]"
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                <span className="whitespace-nowrap font-mono tabular-nums">
                  Slide {currentSlide.number}/{slideDeck.slides.length}
                </span>
              </button>

              <button
                type="button"
                disabled={activeIndex >= slideDeck.slides.length - 1}
                data-testid="pptx-next-slide"
                onClick={() =>
                  setActiveIndex((i) =>
                    Math.min(slideDeck.slides.length - 1, i + 1)
                  )
                }
                className="inline-flex min-h-[40px] [@media(max-height:520px)]:min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-xl bg-blue-700 px-3.5 py-2 [@media(max-height:520px)]:py-1 text-xs font-bold text-white transition hover:bg-blue-800 active:scale-[0.97] disabled:opacity-40 sm:px-4"
              >
                <span>Sau</span>
                <ChevronRight className="h-4 w-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== TRÌNH XEM EXCEL SHEET ===================== */}
      {!isPptx && workbook && currentSheet && (
        <div className="space-y-3">
          {/* Thanh chọn Sheet cuộn ngang gọn trên điện thoại (0 API call) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs sm:p-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="shrink-0 px-1 text-xs font-bold text-slate-500">
                Sheet ({workbook.sheets.length}):
              </span>
              {workbook.sheets.map((sh) => (
                <button
                  key={sh.index}
                  type="button"
                  data-testid={`xlsx-sheet-tab-${sh.index}`}
                  onClick={() => setActiveIndex(sh.index)}
                  className={`shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    sh.index === activeIndex
                      ? "border-emerald-600 bg-emerald-700 text-white shadow-2xs"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-emerald-50 hover:text-emerald-800"
                  }`}
                >
                  {sh.name}
                </button>
              ))}
            </div>
          </div>

          {currentSheet.truncated && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              Sheet <strong>{currentSheet.name}</strong> có{" "}
              {currentSheet.totalRowsInFile} dòng ×{" "}
              {currentSheet.totalColsInFile} cột — đang hiển thị{" "}
              {currentSheet.rowCount} dòng × {currentSheet.colCount} cột đầu
              tiên để web chạy mượt.
            </div>
          )}

          <div className="relative w-full max-w-full overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-sm">
            {/* Watermark mờ */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden opacity-[0.05]"
            >
              <div className="-rotate-12 whitespace-nowrap text-xl font-black tracking-widest text-slate-900 sm:text-4xl">
                {studentName} · {studentUsername} · Learn on FBU
              </div>
            </div>

            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[11px] text-slate-500">
              <span>
                Sheet <strong>{currentSheet.name}</strong> ({currentSheet.rowCount}{" "}
                dòng × {currentSheet.colCount} cột)
              </span>
              <span>Vuốt ngang/dọc trong khung để xem bảng</span>
            </div>

            <div
              data-testid="xlsx-grid-container"
              className="max-h-[65vh] sm:max-h-[70vh] w-full max-w-full overflow-auto overscroll-contain"
            >
              <table className="w-max min-w-full border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600">
                  <tr>
                    <th className="sticky left-0 z-20 border border-slate-300 bg-slate-200 px-2 py-1.5 text-center font-mono text-[11px] font-bold">
                      #
                    </th>
                    {Array.from({ length: currentSheet.colCount }).map(
                      (_, cIdx) => (
                        <th
                          key={cIdx}
                          className="min-w-[92px] sm:min-w-[110px] whitespace-nowrap border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-center font-mono text-[11px] font-bold"
                        >
                          {colIndexToLetter(cIdx)}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {currentSheet.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="bg-white hover:bg-emerald-50/30"
                    >
                      <td className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-2 py-1 text-center font-mono text-[11px] font-semibold text-slate-500">
                        {rIdx + 1}
                      </td>
                      {row.map((cell, cIdx) => {
                        if (sheetMergeInfo.hiddenSet.has(`${rIdx}:${cIdx}`)) {
                          return null;
                        }
                        const span = sheetMergeInfo.spanMap.get(
                          `${rIdx}:${cIdx}`
                        );
                        const alignCls =
                          cell?.a === "c"
                            ? "text-center"
                            : cell?.a === "r" || cell?.num
                            ? "text-right tabular-nums"
                            : "text-left";
                        return (
                          <td
                            key={cIdx}
                            rowSpan={span?.rowSpan}
                            colSpan={span?.colSpan}
                            className={`max-w-[240px] sm:max-w-[320px] whitespace-pre-wrap break-words [overflow-wrap:anywhere] border border-slate-200 ${SHEET_CELL_CLASS_MAP[zoomPercent]} ${alignCls} ${
                              cell?.b
                                ? "bg-slate-50/90 font-bold text-slate-950"
                                : "text-slate-800"
                            } ${cell?.i ? "italic" : ""}`}
                          >
                            {cell?.v ?? ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {currentSheet.rowCount === 0 && (
                    <tr>
                      <td
                        colSpan={Math.max(2, currentSheet.colCount + 1)}
                        className="p-8 text-center text-sm text-slate-400"
                      >
                        Sheet này chưa có dữ liệu.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================== DRAWER NHẢY NHANH SLIDE ===================== */}
      {slideDrawerOpen && slideDeck && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Danh sách slide nhảy nhanh"
          data-testid="pptx-slide-drawer"
          onClick={() => setSlideDrawerOpen(false)}
          className="no-print fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <LayoutGrid className="h-4 w-4 text-blue-700" />
                <span>Danh sách slide ({slideDeck.slides.length})</span>
              </div>
              <button
                type="button"
                aria-label="Đóng danh sách slide"
                onClick={() => setSlideDrawerOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-3 space-y-1.5">
              {slideDeck.slides.map((s) => {
                const isCurrent = s.index === activeIndex;
                return (
                  <button
                    key={s.index}
                    type="button"
                    data-testid={`pptx-jump-slide-${s.number}`}
                    onClick={() => {
                      setActiveIndex(s.index);
                      setSlideDrawerOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                      isCurrent
                        ? "border-blue-600 bg-blue-50 font-bold text-blue-950"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-extrabold ${
                        isCurrent
                          ? "bg-blue-700 text-white"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {s.number}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {s.title || `Slide ${s.number}`}
                    </span>
                    {isCurrent && (
                      <span className="shrink-0 rounded-full bg-blue-700 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang xem
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================== LIGHTBOX PHÓNG TO ẢNH / BẢNG ===================== */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Phóng to nội dung slide"
          data-testid="slide-lightbox-modal"
          onClick={() => setLightbox(null)}
          className="no-print fixed inset-0 z-[75] flex flex-col bg-slate-950/85 p-3 backdrop-blur-xs sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 pb-3 text-white"
          >
            <span className="min-w-0 truncate text-xs font-bold sm:text-sm">
              {lightbox.type === "image" ? lightbox.alt : lightbox.label}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {lightbox.type === "image" && (
                <>
                  {([1, 1.35, 1.75] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setLightboxScale(sc)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                        lightboxScale === sc
                          ? "bg-blue-600 text-white"
                          : "bg-white/15 text-white hover:bg-white/25"
                      }`}
                    >
                      {Math.round(sc * 100)}%
                    </button>
                  ))}
                </>
              )}
              <button
                type="button"
                data-testid="slide-lightbox-close"
                onClick={() => setLightbox(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25"
              >
                <X className="h-4 w-4" />
                <span>Đóng</span>
              </button>
            </div>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative mx-auto flex min-h-0 w-full max-w-5xl flex-1 overflow-auto rounded-2xl border border-slate-700 bg-white p-3 sm:p-5 ${
              lightbox.type === "table"
                ? "items-start justify-start sm:justify-center"
                : "items-center justify-center"
            }`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden opacity-[0.07]"
            >
              <div className="-rotate-12 whitespace-nowrap text-2xl font-black tracking-widest text-slate-900">
                {studentName} · {studentUsername} · Learn on FBU
              </div>
            </div>

            {lightbox.type === "image" ? (
              <div className="relative z-0 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lightbox.src}
                  alt={lightbox.alt}
                  draggable={false}
                  style={{
                    transform: `scale(${lightboxScale})`,
                    transformOrigin: "center center",
                  }}
                  className="pointer-events-none max-h-[76dvh] max-w-full rounded-lg object-contain transition-transform"
                />
              </div>
            ) : (
              <div className="relative z-0 max-h-[76dvh] w-full overflow-auto">
                <table className="w-max min-w-full border-collapse text-left text-xs sm:text-sm">
                  <tbody>
                    {lightbox.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={
                          rIdx === 0
                            ? "bg-blue-50 font-bold text-blue-950"
                            : rIdx % 2 === 1
                            ? "bg-white text-slate-800"
                            : "bg-slate-50/70 text-slate-800"
                        }
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="min-w-[120px] max-w-[340px] border border-slate-200 px-3 py-2 break-words align-top leading-relaxed"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
