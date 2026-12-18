"use client";

import { motion } from "framer-motion";
import { UX_EASE } from "./MotionPrimitives";
import { useIsMobileLite } from "@/lib/use-mobile-result-lite";

export function StudentResultStatsGrid(props: {
  score: number;
  correctCount: number;
  totalQuestions: number;
  percent: number;
  durationFormatted: string;
  initialIsMobile?: boolean;
}) {
  const isMobileLite = useIsMobileLite(props.initialIsMobile ?? false);
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    circumference * (1 - Math.min(100, Math.max(0, props.percent)) / 100);
  const ringStroke =
    props.percent >= 70
      ? "#059669"
      : props.percent >= 50
      ? "#d97706"
      : "#dc2626";

  return (
    <div className="mt-5 grid grid-cols-2 gap-2.5 sm:mt-6 sm:gap-4 lg:grid-cols-4">
      <div className="flex h-full flex-col justify-center rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 sm:p-4">
        <div className="text-[11px] font-semibold text-blue-800 uppercase sm:text-xs">
          Tổng điểm
        </div>
        <div className="mt-1 text-2xl font-bold text-blue-700 tabular-nums sm:text-3xl">
          {Number(props.score.toFixed(2))} / 10
        </div>
      </div>

      <div className="flex h-full flex-col justify-center rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4">
        <div className="text-[11px] font-semibold text-slate-500 uppercase sm:text-xs">
          Số câu đúng
        </div>
        <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums sm:text-2xl">
          {props.correctCount} / {props.totalQuestions}
        </div>
      </div>

      <div className="flex h-full items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:gap-3 sm:p-4">
        <div>
          <div className="text-[11px] font-semibold text-slate-500 uppercase sm:text-xs">
            Tỉ lệ đúng
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums sm:text-2xl">
            {props.percent}%
          </div>
        </div>
        <svg
          width="54"
          height="54"
          viewBox="0 0 54 54"
          className="h-11 w-11 -rotate-90 shrink-0 sm:h-[54px] sm:w-[54px]"
          aria-hidden="true"
        >
          <circle
            cx="27"
            cy="27"
            r={radius}
            fill="none"
            stroke="var(--fbu-border-strong)"
            strokeWidth="5"
          />
          {isMobileLite ? (
            <circle
              cx="27"
              cy="27"
              r={radius}
              fill="none"
              stroke={ringStroke}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          ) : (
            <motion.circle
              cx="27"
              cy="27"
              r={radius}
              fill="none"
              stroke={ringStroke}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ duration: 0.72, ease: UX_EASE }}
            />
          )}
        </svg>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <div className="text-xs font-semibold text-slate-500 uppercase">
          Thời gian làm
        </div>
        <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
          {props.durationFormatted}
        </div>
      </div>
    </div>
  );
}
