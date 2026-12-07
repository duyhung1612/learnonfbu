"use client";

import { motion, useReducedMotion } from "framer-motion";
import { CountUpNumber, UX_EASE } from "./MotionPrimitives";

export function StudentResultStatsGrid(props: {
  score: number;
  correctCount: number;
  totalQuestions: number;
  percent: number;
  durationFormatted: string;
}) {
  const prefersReduced = useReducedMotion();
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(100, Math.max(0, props.percent)) / 100);

  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
        <div className="text-xs font-semibold text-blue-800 uppercase">
          Tổng điểm
        </div>
        <div className="mt-1 text-3xl font-bold text-blue-700">
          <CountUpNumber value={props.score} decimals={2} durationMs={650} /> / 10
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <div className="text-xs font-semibold text-slate-500 uppercase">
          Số câu đúng
        </div>
        <div className="mt-1 text-2xl font-bold text-slate-900">
          <CountUpNumber value={props.correctCount} durationMs={600} /> /{" "}
          {props.totalQuestions}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Tỉ lệ đúng
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            <CountUpNumber value={props.percent} durationMs={650} suffix="%" />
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
            stroke="#e2e8f0"
            strokeWidth="5"
          />
          <motion.circle
            cx="27"
            cy="27"
            r={radius}
            fill="none"
            stroke={
              props.percent >= 70
                ? "#059669"
                : props.percent >= 50
                ? "#d97706"
                : "#dc2626"
            }
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={prefersReduced ? { strokeDashoffset: dashOffset } : { strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.72, ease: UX_EASE }}
          />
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
