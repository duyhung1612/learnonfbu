"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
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
  className = "",
}: {
  endsAt: string;
  prefix?: string;
  showCountdown?: boolean;
  compact?: boolean;
  readableVi?: boolean;
  className?: string;
}) {
  const mounted = useIsMounted();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!showCountdown) return;
    const sync = () => setNowMs(Date.now());
    const initTimer = window.setTimeout(sync, 0);
    const interval = window.setInterval(sync, 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [showCountdown, endsAt]);

  const formattedVn = readableVi
    ? formatVietnamDateTimeReadable(endsAt)
    : formatVietnamDateTime(endsAt);
  const targetMs = new Date(endsAt).getTime();
  const countdown =
    mounted && showCountdown && Number.isFinite(targetMs)
      ? formatRemainingCountdownVi(targetMs, nowMs)
      : null;

  return (
    <span className={`fbu-batch-deadline inline-flex flex-wrap items-center gap-1.5 ${className}`}>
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
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
            countdown.expired
              ? "fbu-batch-countdown-expired"
              : "fbu-batch-countdown-active"
          }`}
        >
          {countdown.text}
        </span>
      )}
    </span>
  );
}
