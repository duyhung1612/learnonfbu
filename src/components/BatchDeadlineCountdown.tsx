"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Clock } from "lucide-react";
import {
  formatRemainingCountdownVi,
  formatVietnamDateTime,
  formatVietnamDateTimeReadable,
} from "@/lib/vn-time";

const emptySubscribe = () => () => {};
function useIsMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function BatchDeadlineCountdown({
  endsAt,
  prefix,
  showCountdown = true,
  compact = false,
  readableVi = false,
  hideTimeWhenMoreThanOneDay = false,
  layout = "inline",
  className = "",
}: {
  endsAt: string;
  prefix?: string;
  showCountdown?: boolean;
  compact?: boolean;
  readableVi?: boolean;
  hideTimeWhenMoreThanOneDay?: boolean;
  layout?: "inline" | "bar";
  className?: string;
}) {
  const mounted = useIsMounted();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!showCountdown) return;
    const targetMsValue = new Date(endsAt).getTime();
    if (!Number.isFinite(targetMsValue)) return;

    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const schedule = () => {
      stop();
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      const now = Date.now();
      const diff = targetMsValue - now;
      if (diff <= 0) return;
      // Chỉ đếm từng giây khi thực sự hiển thị giờ:phút:giây; còn trên 1 ngày thì cập nhật mỗi 60 giây.
      const delayMs =
        hideTimeWhenMoreThanOneDay && diff > 25 * 60 * 60 * 1000
          ? 60_000
          : 1_000;
      timer = window.setTimeout(() => {
        setNowMs(Date.now());
        schedule();
      }, delayMs);
    };

    const syncAndSchedule = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
        schedule();
      } else {
        stop();
      }
    };

    const initTimer = window.setTimeout(syncAndSchedule, 0);
    document.addEventListener("visibilitychange", syncAndSchedule);
    return () => {
      window.clearTimeout(initTimer);
      stop();
      document.removeEventListener("visibilitychange", syncAndSchedule);
    };
  }, [showCountdown, endsAt, hideTimeWhenMoreThanOneDay]);

  const formattedVn = readableVi
    ? formatVietnamDateTimeReadable(endsAt)
    : formatVietnamDateTime(endsAt);
  const targetMs = new Date(endsAt).getTime();
  const countdown =
    mounted && showCountdown && Number.isFinite(targetMs)
      ? formatRemainingCountdownVi(targetMs, nowMs, {
          hideTimeWhenMoreThanOneDay,
        })
      : null;

  const badgeToneClass = countdown?.expired
    ? "fbu-batch-countdown-expired"
    : hideTimeWhenMoreThanOneDay && countdown?.isUrgent
    ? "fbu-batch-countdown-urgent"
    : "fbu-batch-countdown-active";

  if (layout === "bar") {
    return (
      <div
        className={`fbu-batch-deadline flex w-full flex-wrap items-center justify-between gap-2 ${className}`}
      >
        <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
          <Clock className="fbu-batch-deadline-icon h-4 w-4 shrink-0" />
          <span className="min-w-0">
            {prefix ? `${prefix}` : ""}
            <strong className="fbu-batch-deadline-date font-bold tabular-nums">
              {formattedVn}
            </strong>{" "}
            {!compact && (
              <span className="fbu-batch-deadline-tz text-[11px] font-medium">
                {readableVi ? "(giờ Việt Nam)" : "(Giờ VN)"}
              </span>
            )}
          </span>
        </span>
        {countdown && (
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tabular-nums ${badgeToneClass}`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full bg-current ${
                !countdown.expired && countdown.isUrgent ? "animate-pulse" : ""
              }`}
            />
            {countdown.text}
          </span>
        )}
      </div>
    );
  }

  return (
    <span
      className={`fbu-batch-deadline inline-flex flex-wrap items-center gap-1.5 ${className}`}
    >
      <span>
        {prefix ? `${prefix}` : ""}
        <strong className="fbu-batch-deadline-date font-bold tabular-nums">
          {formattedVn}
        </strong>{" "}
        {!compact && (
          <span className="fbu-batch-deadline-tz text-[11px] font-medium">
            {readableVi ? "(giờ Việt Nam)" : "(Giờ VN)"}
          </span>
        )}
      </span>
      {countdown && (
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${badgeToneClass}`}
        >
          {countdown.text}
        </span>
      )}
    </span>
  );
}
