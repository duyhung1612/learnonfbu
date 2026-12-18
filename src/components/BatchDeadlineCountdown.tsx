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
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <span>
        {prefix ? `${prefix}` : ""}
        <strong className="font-semibold tabular-nums text-slate-700">
          {formattedVn}
        </strong>{" "}
        {!compact && (
          <span className="text-[11px] font-normal text-slate-500">
            {readableVi ? "(giờ Việt Nam)" : "(Giờ VN)"}
          </span>
        )}
      </span>
      {countdown && (
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
            countdown.expired
              ? "bg-rose-100 text-rose-700 border border-rose-200"
              : "bg-emerald-100 text-emerald-800 border border-emerald-200"
          }`}
        >
          {countdown.text}
        </span>
      )}
    </span>
  );
}
