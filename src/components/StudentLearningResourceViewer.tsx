"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileSpreadsheet,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Presentation,
  ShieldAlert,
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

const ZOOM_STEPS = [80, 90, 100, 115, 130, 150] as const;
const ZOOM_CLASS_MAP: Record<number, string> = {
  80: "text-xs leading-snug",
  90: "text-[13px] leading-snug",
  100: "text-sm leading-normal",
  115: "text-base leading-normal",
  130: "text-lg leading-relaxed",
  150: "text-xl leading-relaxed",
};

const SLIDE_WIDTH_CLASS_MAP: Record<number, string> = {
  80: "max-w-2xl",
  90: "max-w-3xl",
  100: "max-w-4xl",
  115: "max-w-5xl",
  130: "max-w-6xl",
  150: "max-w-full",
};

const SHEET_CELL_CLASS_MAP: Record<number, string> = {
  80: "px-2 py-1 text-[11px]",
  90: "px-2.5 py-1.5 text-xs",
  100: "px-3 py-2 text-xs",
  115: "px-3.5 py-2.5 text-[13px]",
  130: "px-4 py-3 text-sm",
  150: "px-5 py-3.5 text-base",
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
  const [content, setContent] = useState<RenderedLearningResourceContent | null>(null);
  const [viewCount, setViewCount] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomIdx, setZoomIdx] = useState(2); // 100%
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [protectionWarning, setProtectionWarning] = useState("");
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [durationExpired, setDurationExpired] = useState(false);
  const [isTabActive, setIsTabActive] = useState(true);

  const rootRef = useRef<HTMLDivElement>(null);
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

  const slideDeck = isPptx && content?.kind === "PPTX_LECTURE" ? (content as RenderedSlideDeck) : null;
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
        return s ? `Slide ${s.number}/${slideDeck.slides.length}` : `Slide ${idx + 1}`;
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
        currentItemLabel: currentItemLabelRef.current || `${unitLabel} ${currentItemIndexRef.current + 1}`,
        ...(options?.ended ? { ended: true } : {}),
      });

      const url = `/api/student/learning-resources/${resource.id}/session`;
      if (options?.useBeacon) {
        if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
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
            const revoked =
              res.headers.get("x-auth-revoked")?.trim() || "session_revoked";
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
          // Hoàn lại delta nếu mất mạng để lần đồng bộ kế tiếp gửi bù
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
              res.headers.get("x-auth-revoked")?.trim() || "session_revoked";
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

  // Chống copy / chuột phải / kéo thả / in / phím tắt lưu trang
  useEffect(() => {
    document.body.classList.add("fbu-content-protected");

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && isPptx && !durationExpiredRef.current) {
        setActiveIndex((prev) => Math.min(Math.max(0, itemCount - 1), prev + 1));
        return;
      }
      if (e.key === "ArrowLeft" && isPptx && !durationExpiredRef.current) {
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
      setProtectionWarning("Nội dung bài giảng được bảo vệ: không được sao chép.");
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      setProtectionWarning("Đã khóa menu chuột phải để bảo vệ nội dung bài giảng.");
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
  }, [isPptx, itemCount]);

  // Chỉ tính thời gian khi tab đang mở VÀ đang focus thật; chuyển tab/đóng tab dừng tính ngay
  useEffect(() => {
    const syncActiveState = () => {
      const activeNow =
        typeof document !== "undefined" &&
        !document.hidden &&
        (typeof document.hasFocus === "function" ? document.hasFocus() : true);
      return activeNow;
    };

    const commitElapsedIfActive = () => {
      if (!sessionIdRef.current || durationExpiredRef.current) return;
      const now = Date.now();
      if (isActiveRef.current) {
        const deltaSec = Math.floor((now - lastActiveTickMsRef.current) / 1000);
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
      } else if (activeNow && sessionIdRef.current && !durationExpiredRef.current) {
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

    document.addEventListener("visibilitychange", handleVisibilityOrBlur);
    window.addEventListener("blur", handleVisibilityOrBlur);
    window.addEventListener("focus", handleVisibilityOrBlur);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityOrBlur);
      window.removeEventListener("blur", handleVisibilityOrBlur);
      window.removeEventListener("focus", handleVisibilityOrBlur);
      window.removeEventListener("pagehide", handlePageHide);
      if (isActiveRef.current) {
        commitElapsedIfActive();
      }
      flushViewProgress({ ended: true, useBeacon: true });
    };
  }, [flushViewProgress, maxSessionSeconds]);

  // Theo dõi chế độ toàn màn hình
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

  const remainingSessionSeconds =
    maxSessionSeconds !== null
      ? Math.max(0, maxSessionSeconds - sessionSeconds)
      : null;

  const currentSlide = slideDeck?.slides[activeIndex] ?? null;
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
        className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm space-y-4"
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
            Số lần đã xem: {viewCount}/{resource.maxViews} lần. Vui lòng liên hệ giảng viên nếu cần mở thêm lượt xem.
          </p>
        )}
        <div className="pt-2">
          <Link
            href={`/student/classes?classId=${encodeURIComponent(resource.classId)}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại lớp {resource.classCode}</span>
          </Link>
        </div>
      </div>
    );
  }

  if (durationExpired) {
    return (
      <div
        data-testid="resource-duration-expired-notice"
        className="mx-auto max-w-xl rounded-2xl border border-amber-300 bg-white p-8 text-center shadow-sm space-y-4"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
          <Clock className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          Đã hết thời lượng xem của lần này
        </h2>
        <p className="text-sm text-slate-600">
          Bài này giới hạn tối đa <strong>{resource.maxViewDurationMinutes} phút</strong> mỗi lần xem. Hệ thống đã ghi nhận đầy đủ thời gian xem của bạn và dừng phiên xem.
        </p>
        <div className="pt-2">
          <Link
            href={`/student/classes?classId=${encodeURIComponent(resource.classId)}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại lớp {resource.classCode}</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      data-testid="student-learning-resource-viewer"
      className="select-none space-y-4"
    >
      {/* Thanh tiêu đề & điều khiển (không có nút tải xuống) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Link
                href={`/student/classes?classId=${encodeURIComponent(resource.classId)}`}
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Lớp {resource.classCode}</span>
              </Link>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                  isPptx
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {isPptx ? (
                  <Presentation className="h-3.5 w-3.5" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                )}
                <span>{isPptx ? "Bài giảng PowerPoint" : "Bài thực hành Excel"}</span>
              </span>
              {resource.chapter && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                  {resource.chapter}
                </span>
              )}
            </div>
            <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
              {resource.title}
            </h1>
            {resource.description && (
              <p className="text-xs text-slate-600">{resource.description}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
              <Eye className="h-3.5 w-3.5 text-blue-600" />
              <span>
                Lần xem: {viewCount}
                {resource.maxViews !== null ? `/${resource.maxViews}` : ""}
              </span>
            </span>
            <span
              data-testid="resource-watch-timer"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono font-bold tabular-nums ${
                !isTabActive
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : remainingSessionSeconds !== null && remainingSessionSeconds <= 60
                  ? "border-rose-300 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>
                {!isTabActive
                  ? `Tạm dừng (${formatWatchDuration(sessionSeconds)})`
                  : remainingSessionSeconds !== null
                  ? `Còn ${formatWatchDuration(remainingSessionSeconds)}`
                  : `Đang xem ${formatWatchDuration(sessionSeconds)}`}
              </span>
            </span>
          </div>
        </div>

        {/* Thanh công cụ zoom & toàn màn hình */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {unitLabel} {activeIndex + 1}/{Math.max(1, itemCount)}
            </span>
            <span className="text-slate-300">|</span>
            <span>Tổng đã xem: {formatWatchDuration(totalSeconds)}</span>
            <span className="hidden sm:inline text-slate-300">|</span>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-500">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              <span>Chỉ xem trực tuyến — đã khóa tải xuống, sao chép &amp; in</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={zoomIdx <= 0}
              onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
              aria-label="Thu nhỏ"
              className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span
              data-testid="resource-zoom-level"
              className="min-w-[46px] text-center font-mono text-xs font-bold text-slate-700 tabular-nums"
            >
              {zoomPercent}%
            </span>
            <button
              type="button"
              disabled={zoomIdx >= ZOOM_STEPS.length - 1}
              onClick={() => setZoomIdx((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))}
              aria-label="Phóng to"
              data-testid="resource-zoom-in"
              className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              className="ml-1 rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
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

      {/* Trình xem PowerPoint Slide */}
      {isPptx && slideDeck && currentSlide && (
        <div className="space-y-4">
          <div
            className={`relative mx-auto w-full ${SLIDE_WIDTH_CLASS_MAP[zoomPercent]} overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-md`}
          >
            {/* Watermark chống chụp lén */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden opacity-[0.06]"
            >
              <div className="-rotate-12 whitespace-nowrap text-2xl font-black tracking-widest text-slate-900 sm:text-4xl">
                {studentName} · {studentUsername} · Learn on FBU
              </div>
            </div>

            <div
              data-testid="pptx-slide-stage"
              className={`relative z-0 min-h-[340px] sm:min-h-[460px] flex flex-col justify-between p-6 sm:p-10 ${ZOOM_CLASS_MAP[zoomPercent]}`}
            >
              <div className="space-y-4">
                {currentSlide.blocks.length === 0 ? (
                  <p className="py-16 text-center text-slate-400">
                    (Slide {currentSlide.number} không có nội dung văn bản)
                  </p>
                ) : (
                  currentSlide.blocks.map((blk, bIdx) => {
                    if (blk.type === "text") {
                      if (blk.role === "title") {
                        return (
                          <div
                            key={bIdx}
                            className="border-b-2 border-blue-700/20 pb-3"
                          >
                            {blk.paragraphs.map((p, pIdx) => (
                              <h2
                                key={pIdx}
                                className={`text-xl font-extrabold text-blue-950 sm:text-2xl ${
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
                          <div key={bIdx} className="space-y-1 text-slate-600">
                            {blk.paragraphs.map((p, pIdx) => (
                              <p
                                key={pIdx}
                                className={`font-medium ${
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
                                    className={`${r.bold ? "font-bold" : ""} ${
                                      r.italic ? "italic" : ""
                                    }`}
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
                        <div key={bIdx} className="space-y-2 text-slate-800">
                          {blk.paragraphs.map((p, pIdx) => {
                            const hasBullet = typeof p.bulletLevel === "number";
                            const indentCls =
                              (p.bulletLevel ?? 0) >= 2
                                ? "pl-8"
                                : hasBullet
                                ? "pl-4"
                                : "";
                            return (
                              <p
                                key={pIdx}
                                className={`${indentCls} ${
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
                                      r.bold ? "font-bold text-slate-950" : ""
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
                      return (
                        <div
                          key={bIdx}
                          className="overflow-x-auto rounded-xl border border-slate-200"
                        >
                          <table className="w-full border-collapse text-left text-xs">
                            <tbody>
                              {blk.rows.map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={
                                    rIdx === 0
                                      ? "bg-blue-50 font-bold text-blue-950"
                                      : "odd:bg-white even:bg-slate-50/70 text-slate-700"
                                  }
                                >
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="border border-slate-200 px-3 py-2"
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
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
                          className="flex justify-center rounded-xl bg-slate-50 p-2"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={imgSrc}
                            alt={blk.alt}
                            loading="eager"
                            draggable={false}
                            className="pointer-events-none max-h-[360px] w-auto rounded-lg object-contain"
                          />
                        </div>
                      );
                    }

                    return (
                      <div
                        key={bIdx}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
                      >
                        {blk.message}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400">
                <span>{resource.title}</span>
                <span className="font-mono font-bold text-slate-500">
                  Slide {currentSlide.number} / {slideDeck.slides.length}
                </span>
              </div>
            </div>
          </div>

          {/* Điều hướng chuyển slide (0 API call) */}
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            <button
              type="button"
              disabled={activeIndex <= 0}
              data-testid="pptx-prev-slide"
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Slide trước</span>
            </button>

            <div className="flex max-w-full flex-wrap items-center justify-center gap-1.5 overflow-x-auto">
              {slideDeck.slides.map((s) => (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => setActiveIndex(s.index)}
                  title={s.title}
                  className={`h-8 min-w-[32px] rounded-lg px-2 text-xs font-bold transition ${
                    s.index === activeIndex
                      ? "bg-blue-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {s.number}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={activeIndex >= slideDeck.slides.length - 1}
              data-testid="pptx-next-slide"
              onClick={() =>
                setActiveIndex((i) => Math.min(slideDeck.slides.length - 1, i + 1))
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-40"
            >
              <span>Slide tiếp</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {currentSlide.notes && (
            <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <div className="mb-1 font-bold text-slate-900">Ghi chú bài giảng:</div>
              <p className="whitespace-pre-wrap leading-relaxed">{currentSlide.notes}</p>
            </div>
          )}
        </div>
      )}

      {/* Trình xem Excel Sheet */}
      {!isPptx && workbook && currentSheet && (
        <div className="space-y-3">
          {/* Thanh chọn Sheet (0 API call) */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            <span className="text-xs font-bold text-slate-500 px-1">Sheet:</span>
            {workbook.sheets.map((sh) => (
              <button
                key={sh.index}
                type="button"
                data-testid={`xlsx-sheet-tab-${sh.index}`}
                onClick={() => setActiveIndex(sh.index)}
                className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                  sh.index === activeIndex
                    ? "border-emerald-600 bg-emerald-700 text-white shadow-xs"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-emerald-50 hover:text-emerald-800"
                }`}
              >
                {sh.name}
              </button>
            ))}
          </div>

          {currentSheet.truncated && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              Sheet <strong>{currentSheet.name}</strong> có {currentSheet.totalRowsInFile} dòng ×{" "}
              {currentSheet.totalColsInFile} cột — đang hiển thị {currentSheet.rowCount} dòng ×{" "}
              {currentSheet.colCount} cột đầu tiên để web chạy mượt.
            </div>
          )}

          <div className="relative overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-sm">
            {/* Watermark mờ */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden opacity-[0.05]"
            >
              <div className="-rotate-12 whitespace-nowrap text-2xl font-black tracking-widest text-slate-900 sm:text-4xl">
                {studentName} · {studentUsername} · Learn on FBU
              </div>
            </div>

            <div
              data-testid="xlsx-grid-container"
              className="max-h-[70vh] overflow-auto overscroll-contain"
            >
              <table className="w-max min-w-full border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600">
                  <tr>
                    <th className="sticky left-0 z-20 border border-slate-300 bg-slate-200 px-2.5 py-1.5 text-center font-mono text-[11px] font-bold">
                      #
                    </th>
                    {Array.from({ length: currentSheet.colCount }).map((_, cIdx) => (
                      <th
                        key={cIdx}
                        className="border border-slate-300 bg-slate-100 px-3 py-1.5 text-center font-mono text-[11px] font-bold whitespace-nowrap min-w-[110px]"
                      >
                        {colIndexToLetter(cIdx)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {currentSheet.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="bg-white hover:bg-emerald-50/30">
                      <td className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-2.5 py-1 text-center font-mono text-[11px] font-semibold text-slate-500">
                        {rIdx + 1}
                      </td>
                      {row.map((cell, cIdx) => {
                        if (sheetMergeInfo.hiddenSet.has(`${rIdx}:${cIdx}`)) {
                          return null;
                        }
                        const span = sheetMergeInfo.spanMap.get(`${rIdx}:${cIdx}`);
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
                            className={`border border-slate-200 whitespace-pre-wrap break-words max-w-[320px] ${SHEET_CELL_CLASS_MAP[zoomPercent]} ${alignCls} ${
                              cell?.b
                                ? "font-bold text-slate-950 bg-slate-50/90"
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
    </div>
  );
}
