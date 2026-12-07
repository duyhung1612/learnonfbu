"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { Award, BookOpenCheck, Flame, Layers, RotateCcw } from "lucide-react";
import { STREAK_MILESTONES } from "@/lib/gamification";
import { CountUpNumber, UX_EASE } from "./MotionPrimitives";

interface ProgressProps {
  currentStreak: number;
  longestStreak: number;
  todayDiligencePoints: number;
  totalDiligencePoints: number;
  completedExamsCount: number;
  assignedExamsCount: number;
  completedAttemptsCount: number;
  learnedItemsCount: number;
  dueReviewCount: number;
  retentionRate7d: number | null;
  retentionSampleCount: number;
  treePercent: number;
  treeStage: "SEED" | "LEAVES" | "BUD" | "BLOOM";
  treeLabel: string;
  treeDescription: string;
  heatmapDays: Array<{ dateKey: string; label: string; points: number }>;
}

function KnowledgeTreeIllustration({
  stage,
}: {
  stage: ProgressProps["treeStage"];
}) {
  return (
    <svg
      viewBox="0 0 180 160"
      className="h-36 w-40 shrink-0"
      role="img"
      aria-label={`Cây Tri Thức giai đoạn ${stage}`}
    >
      {/* Ground */}
      <ellipse cx="90" cy="144" rx="64" ry="10" fill="#dcfce7" />
      <rect x="35" y="138" width="110" height="8" rx="4" fill="#86efac" opacity="0.5" />

      {stage === "SEED" ? (
        <g>
          <path d="M90 140 C90 124, 90 118, 90 112" stroke="#15803d" strokeWidth="5" strokeLinecap="round" />
          <ellipse cx="90" cy="136" rx="11" ry="7" fill="#a16207" />
          <path d="M90 118 C80 106, 70 112, 78 122 Z" fill="#4ade80" />
          <path d="M90 114 C100 102, 110 108, 102 118 Z" fill="#22c55e" />
        </g>
      ) : stage === "LEAVES" ? (
        <g>
          <path d="M90 140 L90 78" stroke="#78350f" strokeWidth="9" strokeLinecap="round" />
          <path d="M90 106 L66 88" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
          <path d="M90 98 L114 82" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
          <circle cx="64" cy="80" r="18" fill="#4ade80" />
          <circle cx="116" cy="76" r="18" fill="#22c55e" />
          <circle cx="90" cy="64" r="24" fill="#16a34a" />
        </g>
      ) : stage === "BUD" ? (
        <g>
          <path d="M90 142 L90 66" stroke="#78350f" strokeWidth="11" strokeLinecap="round" />
          <path d="M90 102 L62 80" stroke="#78350f" strokeWidth="6" strokeLinecap="round" />
          <path d="M90 96 L118 76" stroke="#78350f" strokeWidth="6" strokeLinecap="round" />
          <circle cx="60" cy="74" r="24" fill="#22c55e" />
          <circle cx="120" cy="70" r="24" fill="#16a34a" />
          <circle cx="90" cy="52" r="32" fill="#15803d" />
          <circle cx="66" cy="68" r="6" fill="#f472b6" />
          <circle cx="106" cy="56" r="7" fill="#fb7185" />
          <circle cx="88" cy="40" r="6" fill="#f472b6" />
        </g>
      ) : (
        <g>
          <path d="M90 142 L90 64" stroke="#78350f" strokeWidth="12" strokeLinecap="round" />
          <path d="M90 102 L58 76" stroke="#78350f" strokeWidth="6" strokeLinecap="round" />
          <path d="M90 96 L122 72" stroke="#78350f" strokeWidth="6" strokeLinecap="round" />
          <circle cx="56" cy="72" r="26" fill="#22c55e" />
          <circle cx="124" cy="68" r="26" fill="#16a34a" />
          <circle cx="90" cy="48" r="36" fill="#15803d" />
          {/* Blossoms */}
          <circle cx="60" cy="64" r="7" fill="#f472b6" />
          <circle cx="60" cy="64" r="2.5" fill="#fef08a" />
          <circle cx="90" cy="36" r="8" fill="#fb7185" />
          <circle cx="90" cy="36" r="3" fill="#fef08a" />
          <circle cx="118" cy="60" r="7" fill="#f472b6" />
          <circle cx="118" cy="60" r="2.5" fill="#fef08a" />
          <circle cx="74" cy="50" r="6" fill="#fda4af" />
          <circle cx="106" cy="46" r="6" fill="#f9a8d4" />
        </g>
      )}
    </svg>
  );
}

export function StudentProgressClient(props: ProgressProps) {
  const prefersReduced = useReducedMotion();
  const weeks: Array<ProgressProps["heatmapDays"]> = [];
  for (let i = 0; i < props.heatmapDays.length; i += 7) {
    weeks.push(props.heatmapDays.slice(i, i + 7));
  }

  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const offset =
    props.retentionRate7d !== null
      ? circumference - (props.retentionRate7d / 100) * circumference
      : circumference;

  return (
    <div className="space-y-6">
      {/* Cây Tri Thức & Tiến độ % */}
      <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-6 shadow-sm">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="flex justify-center">
            <motion.div
              animate={
                prefersReduced
                  ? undefined
                  : { rotate: [-1.2, 1.2, -1.2], y: [0, -2, 0] }
              }
              transition={
                prefersReduced
                  ? undefined
                  : { duration: 4.5, repeat: Infinity, ease: "easeInOut" }
              }
              className="origin-bottom"
            >
              <KnowledgeTreeIllustration stage={props.treeStage} />
            </motion.div>
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
              Cây Tri Thức · {props.treeLabel}
            </div>
            <h2 className="text-xl font-extrabold text-slate-900">
              Tiến độ hoàn thành bài học:{" "}
              <CountUpNumber value={props.treePercent} durationMs={650} suffix="%" />
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              {props.treeDescription}
            </p>

            <div className="space-y-1">
              <div className="h-3 w-full overflow-hidden rounded-full bg-emerald-100">
                <motion.div
                  initial={prefersReduced ? false : { width: "0%" }}
                  animate={{ width: `${props.treePercent}%` }}
                  transition={{ duration: 0.7, ease: UX_EASE }}
                  className="h-full rounded-full bg-emerald-600"
                />
              </div>
              <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                <span>Mầm (0%)</span>
                <span>Ra lá (25%)</span>
                <span>Đơm nụ (60%)</span>
                <span>Nở hoa (90%+)</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 Thẻ thống kê */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-orange-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold text-orange-700 uppercase">
            <Flame className="h-4 w-4" />
            Chuỗi ngày học
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            <CountUpNumber value={props.currentStreak} durationMs={500} /> ngày
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {STREAK_MILESTONES.map((m) => (
              <span
                key={m}
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  props.longestStreak >= m
                    ? "bg-orange-100 text-orange-800"
                    : "bg-slate-100 text-slate-400"
                }`}
              >
                {m}d
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase">
            <BookOpenCheck className="h-4 w-4" />
            Câu / Thẻ đã học
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            <CountUpNumber value={props.learnedItemsCount} durationMs={550} />
          </div>
          <div className="text-[11px] text-slate-500">
            Đã hoàn thành {props.completedExamsCount}/{props.assignedExamsCount} bài
          </div>
        </div>

        <Link
          href="/student/review"
          className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs transition hover:bg-amber-50"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 uppercase">
            <RotateCcw className="h-4 w-4" />
            Thẻ cần ôn hôm nay
          </div>
          <div className="mt-1 text-2xl font-extrabold text-amber-900">
            <CountUpNumber value={props.dueReviewCount} durationMs={500} />
          </div>
          <div className="text-[11px] font-semibold text-amber-800">
            Bấm vào để ôn ngay →
          </div>
        </Link>

        <div className="rounded-2xl border border-purple-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold text-purple-700 uppercase">
            <Layers className="h-4 w-4" />
            Lượt luyện tập &amp; Điểm Chăm
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            <CountUpNumber value={props.completedAttemptsCount} durationMs={500} /> lượt
          </div>
          <div className="text-[11px] text-slate-500">
            Tổng Điểm Chăm:{" "}
            <strong>
              <CountUpNumber value={props.totalDiligencePoints} durationMs={600} suffix="đ" />
            </strong>
          </div>
        </div>
      </div>

      {/* Heatmap 16 tuần + Vòng tròn tỉ lệ nhớ 7 ngày */}
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Hoạt động 16 tuần qua (112 ngày)
              </h2>
              <p className="text-xs text-slate-500">
                Mỗi ô là 1 ngày — màu càng đậm, Điểm Chăm ngày đó càng cao
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span>Ít</span>
              <span className="h-3 w-3 rounded-xs bg-slate-100 border border-slate-200" />
              <span className="h-3 w-3 rounded-xs bg-emerald-200" />
              <span className="h-3 w-3 rounded-xs bg-emerald-400" />
              <span className="h-3 w-3 rounded-xs bg-emerald-600" />
              <span>Nhiều</span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1.5">
              {weeks.map((wk, wIdx) => (
                <motion.div
                  key={wIdx}
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.22,
                    delay: prefersReduced ? 0 : Math.min(wIdx * 0.025, 0.35),
                    ease: UX_EASE,
                  }}
                  className="flex flex-col gap-1.5"
                >
                  {wk.map((day) => {
                    const tone =
                      day.points === 0
                        ? "bg-slate-100 border-slate-200"
                        : day.points <= 15
                        ? "bg-emerald-200 border-emerald-300"
                        : day.points <= 40
                        ? "bg-emerald-400 border-emerald-500"
                        : "bg-emerald-600 border-emerald-700";

                    return (
                      <div
                        key={day.dateKey}
                        title={`${day.label} (${day.dateKey}): ${day.points} Điểm Chăm`}
                        className={`h-4 w-4 rounded-xs border transition-transform hover:scale-125 ${tone}`}
                      />
                    );
                  })}
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col items-center justify-center text-center space-y-3">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Award className="h-4 w-4 text-blue-700" />
            <span>Tỉ lệ nhớ 7 ngày qua</span>
          </div>

          <div className="relative flex h-28 w-28 items-center justify-center">
            <svg className="h-28 w-28 -rotate-90" viewBox="0 0 96 96">
              <circle
                cx="48"
                cy="48"
                r={radius}
                stroke="#e2e8f0"
                strokeWidth="10"
                fill="none"
              />
              <motion.circle
                cx="48"
                cy="48"
                r={radius}
                stroke="#1d4ed8"
                strokeWidth="10"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                initial={
                  prefersReduced ? false : { strokeDashoffset: circumference }
                }
                animate={{ strokeDashoffset: offset }}
                transition={{ duration: 0.75, ease: UX_EASE }}
              />
            </svg>
            <span className="absolute text-center text-lg font-extrabold text-blue-700 leading-tight">
              {props.retentionRate7d !== null ? (
                <CountUpNumber
                  value={props.retentionRate7d}
                  durationMs={650}
                  suffix="%"
                />
              ) : (
                "Chưa có"
              )}
            </span>
          </div>

          <p className="text-xs text-slate-500">
            {props.retentionRate7d !== null ? (
              <>
                Tính trên <strong>{props.retentionSampleCount}</strong> câu hỏi
                &amp; thẻ ôn trong 7 ngày gần nhất
              </>
            ) : (
              "Chưa có dữ liệu câu hỏi hoặc thẻ ôn trong 7 ngày gần nhất."
            )}
          </p>
        </section>
      </div>
    </div>
  );
}
