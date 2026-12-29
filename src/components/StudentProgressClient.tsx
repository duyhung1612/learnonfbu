"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Award, BookOpenCheck, Coins, Crown, EyeOff, Flame, Layers, RotateCcw, Sparkles, Trophy } from "lucide-react";
import { STREAK_MILESTONES } from "@/lib/gamification-constants";
import { UX_EASE } from "./MotionPrimitives";

interface ProgressProps {
  currentStreak: number;
  longestStreak: number;
  todayDiligencePoints: number;
  totalDiligencePoints: number;
  availableCoins: number;
  averageScore: number | null;
  scoredAttemptsCount: number;
  completedExamsCount: number;
  assignedExamsCount: number;
  completedAttemptsCount: number;
  learnedItemsCount: number;
  dueReviewCount: number;
  wrongReviewCount?: number;
  unsureReviewCount?: number;
  last14DaysSeries?: Array<{ dateKey: string; label: string; points: number }>;
  skillAccuracy?: Array<{
    type: string;
    label: string;
    total: number;
    correct: number;
    percent: number;
  }>;
  isPremium?: boolean;
  retentionRate7d: number | null;
  retentionSampleCount: number;
  treePercent: number;
  treeStage: "SEED" | "LEAVES" | "BUD" | "BLOOM";
  treeLabel: string;
  treeDescription: string;
  heatmapDays: Array<{ dateKey: string; label: string; points: number }>;
  myRank?: number | null;
  myMonthDiligencePoints?: number;
  showOnLeaderboard?: boolean;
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
      <section
        className={`relative rounded-2xl border p-4 sm:p-6 shadow-sm ${
          props.isPremium
            ? "fbu-premium-card border-2 border-amber-400"
            : "border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50"
        }`}
      >
        {props.isPremium && (
          <div aria-hidden="true" className="fbu-premium-sheen-layer" />
        )}
        <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="flex justify-center">
            <div className="fbu-char-float origin-bottom">
              <KnowledgeTreeIllustration stage={props.treeStage} />
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
              Cây Tri Thức · {props.treeLabel}
            </div>
            <h2 className="text-xl font-extrabold text-slate-900">
              Tiến độ hoàn thành bài học:{" "}
              <span className="tabular-nums">{props.treePercent.toLocaleString("vi-VN")}%</span>
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              {props.treeDescription}
            </p>

            <div className="space-y-1">
              <div
                className={`h-3 w-full overflow-hidden rounded-full ${
                  props.isPremium ? "fbu-premium-progress-track" : "bg-emerald-100"
                }`}
              >
                <div
                  ref={(el) => {
                    if (el) {
                      el.style.width = `${Math.max(0, Math.min(100, props.treePercent))}%`;
                    }
                  }}
                  className="h-full"
                >
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.55, ease: UX_EASE }}
                    className={`h-full w-full origin-left rounded-full will-change-transform ${
                      props.isPremium ? "fbu-premium-progress-bar" : "bg-emerald-600"
                    }`}
                  />
                </div>
              </div>
              <div className="flex justify-between gap-1 text-[10px] font-semibold text-slate-500 sm:text-[11px]">
                <span>Mầm (0%)</span>
                <span>Ra lá (25%)</span>
                <span>Đơm nụ (60%)</span>
                <span>Nở hoa (90%+)</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6 Thẻ thống kê: Điểm TB, Chuỗi học, Xu Chăm, Số bài đã làm, Thẻ cần ôn, Điểm Chăm & Thẻ đã học */}
      {props.myRank !== undefined && (
        <section
          data-testid="progress-rank-card"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50/70 to-white px-4 py-3.5 sm:px-5 shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Trophy className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide text-amber-900">
                  Bảng Phong Thần (Tháng này)
                </span>
                {props.showOnLeaderboard === false && (
                  <span
                    data-testid="progress-hidden-leaderboard-badge"
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700"
                  >
                    <EyeOff className="h-3 w-3 shrink-0" />
                    Đang ẩn tên công khai
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-baseline gap-2 text-sm text-slate-700">
                <span className="text-lg font-black text-amber-950 tabular-nums">
                  {props.myRank ? `Hạng #${props.myRank}` : "Chưa xếp hạng"}
                </span>
                <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                  · {(props.myMonthDiligencePoints ?? 0).toLocaleString("vi-VN")} Điểm Chăm tháng này
                </span>
              </div>
              {props.showOnLeaderboard === false && (
                <p className="text-[11px] text-slate-600">
                  Tên của bạn đang được ẩn khỏi Top 20 công khai; chỉ bạn, giảng viên và Admin thấy thứ hạng này.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {props.showOnLeaderboard === false && (
              <Link
                href="/profile#display-settings-section"
                className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Bật lại hiển thị tên
              </Link>
            )}
            <Link
              href="/leaderboard"
              className="inline-flex items-center rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
            >
              Xem Top 20 →
            </Link>
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3">
        <div className="flex h-full flex-col justify-between rounded-2xl border border-indigo-200 bg-white p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 uppercase sm:gap-2 sm:text-xs">
            <Award className="h-4 w-4 shrink-0" />
            <span>Điểm trung bình</span>
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {props.averageScore !== null
              ? `${props.averageScore.toLocaleString("vi-VN")}/10`
              : "Chưa có"}
          </div>
          <div className="text-[11px] text-slate-500">
            {props.scoredAttemptsCount > 0
              ? `Tính trên ${props.scoredAttemptsCount.toLocaleString("vi-VN")} lượt đã có điểm`
              : "Làm bài để xem điểm trung bình"}
          </div>
        </div>

        <div className="flex h-full flex-col justify-between rounded-2xl border border-orange-200 bg-white p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-orange-700 uppercase sm:gap-2 sm:text-xs">
            <Flame className="h-4 w-4 shrink-0" />
            <span>Chuỗi ngày học</span>
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {props.currentStreak.toLocaleString("vi-VN")} ngày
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

        <Link
          href="/student/profile"
          className="flex h-full flex-col justify-between rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5 sm:p-4 shadow-xs transition hover:bg-amber-50"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800 uppercase sm:gap-2 sm:text-xs">
            <Coins className="h-4 w-4 shrink-0" />
            <span>Xu Chăm</span>
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-amber-900 sm:text-2xl">
            {props.availableCoins.toLocaleString("vi-VN")}
          </div>
          <div className="text-[11px] font-semibold text-amber-800">
            Vào cửa hàng nhân vật →
          </div>
        </Link>

        <div className="flex h-full flex-col justify-between rounded-2xl border border-blue-200 bg-white p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-700 uppercase sm:gap-2 sm:text-xs">
            <BookOpenCheck className="h-4 w-4 shrink-0" />
            <span>Số bài đã làm</span>
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {props.completedAttemptsCount.toLocaleString("vi-VN")} lượt
          </div>
          <div className="text-[11px] text-slate-500">
            Hoàn thành {props.completedExamsCount}/{props.assignedExamsCount} bài được giao
          </div>
        </div>

        <Link
          href="/student/review"
          className="flex h-full flex-col justify-between rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 sm:p-4 shadow-xs transition hover:bg-emerald-50"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 uppercase sm:gap-2 sm:text-xs">
            <RotateCcw className="h-4 w-4 shrink-0" />
            <span>Câu cần ôn tập</span>
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-emerald-900 sm:text-2xl">
            {props.dueReviewCount.toLocaleString("vi-VN")}
          </div>
          <div className="text-[11px] font-semibold text-emerald-800">
            Sai, chưa chắc &amp; đến hạn · Ôn ngay →
          </div>
        </Link>

        <div className="flex h-full flex-col justify-between rounded-2xl border border-purple-200 bg-white p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-700 uppercase sm:gap-2 sm:text-xs">
            <Layers className="h-4 w-4 shrink-0" />
            <span>Điểm Chăm &amp; Thẻ học</span>
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {props.totalDiligencePoints.toLocaleString("vi-VN")}đ
          </div>
          <div className="text-[11px] text-slate-500">
            Kho thẻ ôn đã tạo: {props.learnedItemsCount.toLocaleString("vi-VN")} thẻ (gồm thẻ đến hạn)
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
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.22,
                    delay: Math.min(wIdx * 0.025, 0.35),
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
                stroke="var(--fbu-chart-grid)"
                strokeWidth="10"
                fill="none"
              />
              <motion.circle
                cx="48"
                cy="48"
                r={radius}
                stroke="var(--fbu-chart-accent, #1d4ed8)"
                strokeWidth="10"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset: offset }}
                transition={{ duration: 0.75, ease: UX_EASE }}
              />
            </svg>
            <span className="absolute text-center text-lg font-extrabold tabular-nums text-blue-700 leading-tight">
              {props.retentionRate7d !== null ? (
                `${props.retentionRate7d.toLocaleString("vi-VN")}%`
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

      {/* Thống kê tiến bộ nâng cao — CHỈ hiển thị cho sinh viên Premium */}
      {props.isPremium && (
        <section
          data-testid="premium-progress-insights"
          className="fbu-premium-card relative rounded-2xl border-2 border-amber-400 p-5 shadow-sm space-y-5"
        >
          <div aria-hidden="true" className="fbu-premium-sheen-layer" />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="fbu-premium-badge inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold">
                <Crown className="h-3.5 w-3.5 shrink-0" />
                Premium
              </span>
              <h2 className="text-base font-extrabold text-slate-900">
                Phân tích tiến bộ chuyên sâu &amp; Ôn nhanh
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-bold text-rose-800">
                Câu sai cần ôn: {props.wrongReviewCount ?? 0}
              </span>
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-bold text-amber-900">
                Câu chưa chắc: {props.unsureReviewCount ?? 0}
              </span>
            </div>
          </div>

          <div className="relative z-10 grid gap-5 lg:grid-cols-2">
            {/* Biểu đồ cột nhẹ CSS 14 ngày gần nhất */}
            <div className="rounded-xl border border-amber-200/80 bg-white/95 p-4 space-y-3">
              <div className="text-xs font-bold text-slate-800">
                Điểm Chăm 14 ngày gần nhất
              </div>
              {(() => {
                const series = props.last14DaysSeries ?? [];
                const maxPt = Math.max(10, ...series.map((d) => d.points));
                return (
                  <div className="grid grid-cols-14 items-end gap-1 h-28 pt-2">
                    {series.map((d) => {
                      const pct = Math.max(
                        d.points > 0 ? 10 : 4,
                        Math.round((d.points / maxPt) * 100)
                      );
                      return (
                        <div
                          key={d.dateKey}
                          className="flex h-full flex-col items-center justify-end gap-1"
                          title={`${d.label}: ${d.points} Điểm Chăm`}
                        >
                          <div
                            ref={(el) => {
                              if (el) el.style.height = `${pct}%`;
                            }}
                            className={`w-full rounded-t-md transition-all ${
                              d.points > 0
                                ? "bg-gradient-to-t from-amber-500 to-yellow-300"
                                : "bg-slate-200"
                            }`}
                          />
                          <span className="text-[9px] font-medium text-slate-400 tabular-nums">
                            {d.label.slice(0, 2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Độ chính xác theo từng kỹ năng */}
            <div className="rounded-xl border border-amber-200/80 bg-white/95 p-4 space-y-2.5">
              <div className="text-xs font-bold text-slate-800">
                Độ chính xác theo kỹ năng
              </div>
              {(props.skillAccuracy ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  Làm thêm bài tập để mở biểu đồ tỉ lệ đúng theo từng kỹ năng.
                </p>
              ) : (
                <div className="space-y-2">
                  {(props.skillAccuracy ?? []).map((sk) => (
                    <div key={sk.type} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">
                          {sk.label}
                        </span>
                        <span className="font-bold tabular-nums text-slate-900">
                          {sk.percent}% ({sk.correct}/{sk.total})
                        </span>
                      </div>
                      <div className="fbu-premium-progress-track h-2 w-full overflow-hidden rounded-full">
                        <div
                          ref={(el) => {
                            if (el) {
                              el.style.width = `${Math.max(0, Math.min(100, sk.percent))}%`;
                            }
                          }}
                          className={`h-full rounded-full ${
                            sk.percent >= 80
                              ? "fbu-premium-progress-bar"
                              : sk.percent >= 50
                              ? "bg-amber-500"
                              : "bg-rose-500"
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-2 border-t border-amber-200/70 pt-3">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-900">
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              Tạo vòng ôn nhanh ngay:
            </span>
            {([10, 20, 30] as const).map((sz) => (
              <Link
                key={sz}
                href={`/student/review?quickRound=${sz}`}
                className="fbu-premium-btn-soft inline-flex items-center rounded-lg border px-3 py-1.5 text-xs font-bold"
              >
                {sz} câu
              </Link>
            ))}
            <Link
              href="/student/review?mode=wrong"
              className="fbu-premium-btn inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-extrabold"
            >
              Ôn riêng câu sai
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
