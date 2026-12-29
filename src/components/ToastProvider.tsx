"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";

export type ToastType = "ok" | "err" | "warn" | "info";

interface ToastItem {
  id: number;
  key?: string;
  title: string;
  text: string;
  type: ToastType;
  important: boolean;
}

interface ToastContextValue {
  showToast: (
    text: string,
    type?: ToastType,
    title?: string,
    options?: { key?: string; important?: boolean }
  ) => void;
  dismissToastByKey: (key: string) => void;
}

const DEFAULT_TITLES: Record<ToastType, string> = {
  ok: "Thành công",
  err: "Có lỗi xảy ra",
  warn: "Chú ý",
  info: "Thông báo",
};

const ROUTINE_TOAST_DURATION_MS = 5200;
const ERROR_TOAST_DURATION_MS = 7500;
const MAX_VISIBLE_TOASTS = 3;

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  dismissToastByKey: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: number) => void;
}) {
  const durationMs =
    toast.type === "err" ? ERROR_TOAST_DURATION_MS : ROUTINE_TOAST_DURATION_MS;
  const [paused, setPaused] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const remainingRef = useRef(durationMs);
  const dismissedRef = useRef(false);

  useEffect(() => {
    if (toast.important || paused) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const delta = now - lastTime;
      lastTime = now;
      remainingRef.current = Math.max(0, remainingRef.current - delta);
      const ratio = remainingRef.current / durationMs;
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${ratio})`;
      }

      if (remainingRef.current <= 0) {
        if (!dismissedRef.current) {
          dismissedRef.current = true;
          onDismiss(toast.id);
        }
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [paused, toast.id, toast.important, durationMs, onDismiss]);

  const tone =
    toast.type === "ok"
      ? {
          border: "border-emerald-200/90",
          bar: "bg-emerald-500",
          title: "text-emerald-900",
          iconBox: "bg-emerald-50 text-emerald-600 border-emerald-200/70",
          icon: <CheckCircle2 className="h-4 w-4 shrink-0" />,
        }
      : toast.type === "err"
      ? {
          border: "border-rose-200/90",
          bar: "bg-rose-500",
          title: "text-rose-900",
          iconBox: "bg-rose-50 text-rose-600 border-rose-200/70",
          icon: <AlertCircle className="h-4 w-4 shrink-0" />,
        }
      : toast.type === "warn"
      ? {
          border: "border-amber-200/90",
          bar: "bg-amber-500",
          title: "text-amber-950",
          iconBox: "bg-amber-50 text-amber-600 border-amber-200/70",
          icon: <Info className="h-4 w-4 shrink-0" />,
        }
      : {
          border: "border-blue-200/90",
          bar: "bg-blue-600",
          title: "text-slate-900",
          iconBox: "bg-blue-50 text-blue-700 border-blue-200/70",
          icon: <Info className="h-4 w-4 shrink-0" />,
        };

  return (
    <motion.div
      layout
      drag="x"
      dragConstraints={{ left: -12, right: 260 }}
      dragSnapToOrigin
      dragElastic={{ left: 0.12, right: 0.45 }}
      onDragStart={() => setPaused(true)}
      onDragEnd={(_, info) => {
        setPaused(false);
        if (info.offset.x > 80 || info.velocity.x > 400) {
          if (!dismissedRef.current) {
            dismissedRef.current = true;
            onDismiss(toast.id);
          }
        }
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      initial={{ opacity: 0, y: -14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 48, scale: 0.95 }}
      transition={{
        duration: 0.24,
        ease: UX_SPRING,
        opacity: { duration: 0.18, ease: UX_EASE },
      }}
      role={toast.type === "err" ? "alert" : "status"}
      className={`fbu-floating-notice pointer-events-auto relative w-full cursor-grab overflow-hidden rounded-2xl border bg-white/95 shadow-[0_12px_30px_-10px_rgba(15,23,42,0.16)] backdrop-blur-md active:cursor-grabbing ${tone.border}`}
    >
      <div className="flex items-start gap-2.5 px-3.5 pt-3 pb-3">
        <span
          className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border ${tone.iconBox}`}
        >
          {tone.icon}
        </span>
        <div className="min-w-0 flex-1 pr-1">
          <div className={`text-xs font-bold leading-snug ${tone.title}`}>
            {toast.title}
          </div>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600 break-words">
            {toast.text}
          </p>
        </div>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            if (!dismissedRef.current) {
              dismissedRef.current = true;
              onDismiss(toast.id);
            }
          }}
          aria-label="Đóng thông báo"
          title="Đóng thông báo"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {!toast.important ? (
        <div className="h-[3px] w-full bg-slate-100">
          <div
            ref={barRef}
            className={`h-full w-full origin-left will-change-transform ${tone.bar}`}
            style={{ transform: "scaleX(1)" }}
          />
        </div>
      ) : (
        <div className={`h-[3px] w-full opacity-75 ${tone.bar}`} />
      )}
    </motion.div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismissToastByKey = useCallback((key: string) => {
    setToasts((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const dismissAllRoutine = useCallback(() => {
    setToasts((prev) => {
      const remaining = prev.filter((item) => item.important);
      return remaining.length === prev.length ? [] : remaining;
    });
  }, []);

  const showToast = useCallback(
    (
      text: string,
      type: ToastType = "ok",
      title?: string,
      options?: { key?: string; important?: boolean }
    ) => {
      idRef.current += 1;
      const nextKey = options?.key;
      const next: ToastItem = {
        id: idRef.current,
        key: nextKey,
        title: title?.trim() || DEFAULT_TITLES[type],
        text,
        type,
        important: Boolean(options?.important),
      };
      setToasts((prev) => {
        const filtered = nextKey
          ? prev.filter((item) => item.key !== nextKey)
          : prev;
        return [next, ...filtered].slice(0, 12);
      });
    },
    []
  );

  const shownToasts = toasts.slice(0, MAX_VISIBLE_TOASTS);
  const hiddenToastCount = Math.max(0, toasts.length - shownToasts.length);

  return (
    <ToastContext.Provider value={{ showToast, dismissToastByKey }}>
      {children}
      <div
        aria-live="polite"
        data-testid="toast-container"
        className="no-print pointer-events-none fixed top-[calc(4.15rem+env(safe-area-inset-top,0px))] left-1/2 z-[110] flex w-[calc(100vw-1.5rem)] max-w-[22rem] -translate-x-1/2 flex-col gap-2 sm:top-[4.5rem] sm:left-auto sm:right-4 sm:w-[22rem] sm:translate-x-0"
      >
        {shownToasts.length > 0 && (
          <div className="flex w-full flex-col gap-2">
            <AnimatePresence initial={false}>
              {shownToasts.map((toast) => (
                <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
              ))}
            </AnimatePresence>

            {(hiddenToastCount > 0 || shownToasts.length >= 2) && (
              <div
                data-testid="toast-stack-footer"
                className="fbu-floating-notice pointer-events-auto flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] shadow-md backdrop-blur-md"
              >
                <span className="truncate font-semibold text-slate-600">
                  {hiddenToastCount > 0
                    ? `+${hiddenToastCount} thông báo khác`
                    : `${shownToasts.length} thông báo đang hiện`}
                </span>
                <button
                  type="button"
                  data-testid="toast-hide-temp-btn"
                  onClick={dismissAllRoutine}
                  className="shrink-0 rounded-md px-2 py-0.5 font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  Ẩn tạm
                </button>
              </div>
            )}
          </div>
        )}

        {/* Khay xếp dọc dùng chung cho GiftNotificationCenter để không bao giờ đè lên toast */}
        <div
          id="fbu-floating-notif-slot"
          className="flex w-full flex-col gap-2 empty:hidden"
        />
      </div>
    </ToastContext.Provider>
  );
}
