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
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
        <div className="text-xs font-semibold text-blue-800 uppercase">
          Tổng điểm
        </div>
        <div className="mt-1 text-3xl font-bold text-blue-700 tabular-nums">
          {Number(props.score.toFixed(2))} / 10
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <div className="text-xs font-semibold text-slate-500 uppercase">
          Số câu đúng
        </div>
        <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
          {props.correctCount} / {props.totalQuestions}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Tỉ lệ đúng
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {props.percent}%
          </div>
        </div>
        <svg
          width="54"
          height="54"
          viewBox="0 0 54 54"
          className="-rotate-90 shrink-0"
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
