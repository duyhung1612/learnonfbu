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
}

interface ToastContextValue {
  showToast: (
    text: string,
    type?: ToastType,
    title?: string,
    options?: { key?: string }
  ) => void;
  dismissToastByKey: (key: string) => void;
}

const DEFAULT_TITLES: Record<ToastType, string> = {
  ok: "Thành công",
  err: "Có lỗi xảy ra",
  warn: "Chú ý",
  info: "Thông báo",
};

const TOAST_DURATION_MS = 5000;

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
  const [paused, setPaused] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const remainingRef = useRef(TOAST_DURATION_MS);
  const dismissedRef = useRef(false);

  useEffect(() => {
    if (paused) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const delta = now - lastTime;
      lastTime = now;
      remainingRef.current = Math.max(0, remainingRef.current - delta);
      const ratio = remainingRef.current / TOAST_DURATION_MS;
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
  }, [paused, toast.id, onDismiss]);

  const tone =
    toast.type === "ok"
      ? {
          border: "border-emerald-200",
          bar: "bg-emerald-500",
          title: "text-emerald-900",
          icon: <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />,
        }
      : toast.type === "err"
      ? {
          border: "border-red-200",
          bar: "bg-red-500",
          title: "text-red-900",
          icon: <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />,
        }
      : {
          border: "border-amber-200",
          bar: "bg-amber-500",
          title: "text-amber-950",
          icon: <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />,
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
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.96 }}
      transition={{
        duration: 0.26,
        ease: UX_SPRING,
        opacity: { duration: 0.2, ease: UX_EASE },
      }}
      role={toast.type === "err" ? "alert" : "status"}
      className={`pointer-events-auto relative w-full cursor-grab overflow-hidden rounded-2xl border bg-white shadow-xl active:cursor-grabbing ${tone.border}`}
    >
      <div className="flex items-start gap-3 px-4 pt-3.5 pb-4">
        {tone.icon}
        <div className="min-w-0 flex-1 pr-2">
          <div className={`text-xs font-bold ${tone.title}`}>{toast.title}</div>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 break-words">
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
          className="shrink-0 rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="h-1 w-full bg-slate-100">
        <div
          ref={barRef}
          className={`h-full w-full origin-left will-change-transform ${tone.bar}`}
          style={{ transform: "scaleX(1)" }}
        />
      </div>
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

  const showToast = useCallback(
    (
      text: string,
      type: ToastType = "ok",
      title?: string,
      options?: { key?: string }
    ) => {
      idRef.current += 1;
      const nextKey = options?.key;
      const next: ToastItem = {
        id: idRef.current,
        key: nextKey,
        title: title?.trim() || DEFAULT_TITLES[type],
        text,
        type,
      };
      setToasts((prev) => {
        const filtered = nextKey
          ? prev.filter((item) => item.key !== nextKey)
          : prev;
        return [next, ...filtered].slice(0, 5);
      });
    },
    []
  );

  return (
    <ToastContext.Provider value={{ showToast, dismissToastByKey }}>
      {children}
      <div
        aria-live="polite"
        data-testid="toast-container"
        className="pointer-events-none fixed top-[4.5rem] left-1/2 z-[110] flex w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2.5"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
