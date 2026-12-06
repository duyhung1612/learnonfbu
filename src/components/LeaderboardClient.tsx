"use client";

import { useState } from "react";
import { Award, Crown, Flame, Loader2, Medal, Settings2, Trophy } from "lucide-react";
import { useToast } from "./ToastProvider";

type LeaderboardPeriod = "month" | "week" | "all";
type LeaderboardSortBy = "score" | "avg" | "diligence";

interface LeaderboardEntry {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  classes: string[];
  currentStreak: number;
  longestStreak: number;
  activeDaysCount: number;
  diligencePoints: number;
  breakdown: {
    total: number;
    practice: number;
    exam: number;
    onTime: number;
    review: number;
    bug: number;
  };
  examTotalScore: number;
  examAvgScore: number;
  bestExamScore: number;
  completedExamsCount: number;
  submittedAttemptsCount: number;
  accuracyPercent: number;
  rank: number;
  bonusPoints: number;
}

interface MonthlyAwardItem {
  id: string;
  monthKey: string;
  rank: number;
  diligencePoints: number;
  bonusPoints: number;
  user: {
    id: string;
    fullName: string;
    username: string;
    avatarUrl: string | null;
  };
}

interface Props {
  initialPeriod: LeaderboardPeriod;
  initialSortBy: LeaderboardSortBy;
  monthKey: string;
  ranked: LeaderboardEntry[];
  mine: LeaderboardEntry | null;
  awards: MonthlyAwardItem[];
  classes: Array<{ id: string; code: string; name: string }>;
  settings: {
    top1BonusPoints: number;
    top2BonusPoints: number;
    top3BonusPoints: number;
  };
  canConfigure: boolean;
  currentUserId: string;
}

function AvatarCircle({
  fullName,
  avatarUrl,
  size = "md",
}: {
  fullName: string;
  avatarUrl: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const cls =
    size === "lg"
      ? "h-14 w-14 text-base"
      : size === "sm"
      ? "h-8 w-8 text-xs"
      : "h-10 w-10 text-xs";
  const initials = fullName
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((p) => p[0] || "")
    .join("")
    .toUpperCase();

  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={fullName}
        className={`${cls} shrink-0 rounded-full object-cover ring-2 ring-amber-200`}
      />
    );
  }
  return (
    <span
      className={`${cls} inline-flex shrink-0 items-center justify-center rounded-full bg-blue-700 font-bold text-white`}
    >
      {initials || "F"}
    </span>
  );
}

export function LeaderboardClient(props: Props) {
  const { showToast } = useToast();
  const [period, setPeriod] = useState<LeaderboardPeriod>(props.initialPeriod);
  const [sortBy, setSortBy] = useState<LeaderboardSortBy>(props.initialSortBy);
  const [classId, setClassId] = useState("");
  const [ranked, setRanked] = useState<LeaderboardEntry[]>(props.ranked);
  const [mine, setMine] = useState<LeaderboardEntry | null>(props.mine);
  const [awards, setAwards] = useState<MonthlyAwardItem[]>(props.awards);
  const [loading, setLoading] = useState(false);
  const [awarding, setAwarding] = useState(false);

  const [top1, setTop1] = useState(props.settings.top1BonusPoints);
  const [top2, setTop2] = useState(props.settings.top2BonusPoints);
  const [top3, setTop3] = useState(props.settings.top3BonusPoints);
  const [savingBonus, setSavingBonus] = useState(false);

  async function refreshBoard(
    nextPeriod: LeaderboardPeriod,
    nextSortBy: LeaderboardSortBy,
    nextClassId: string
  ) {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set("period", nextPeriod);
      sp.set("sortBy", nextSortBy);
      if (nextClassId) sp.set("classId", nextClassId);
      const res = await fetch(`/api/leaderboard?${sp.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setRanked(data.ranked || []);
        setMine(data.mine || null);
        setAwards(data.awards || []);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveBonus() {
    if (savingBonus) return;
    setSavingBonus(true);
    try {
      const res = await fetch("/api/settings/app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          top1BonusPoints: top1,
          top2BonusPoints: top2,
          top3BonusPoints: top3,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể lưu mức điểm cộng.", "err");
        return;
      }
      showToast("Đã cập nhật mức điểm cộng Top 1/2/3!", "ok");
      await refreshBoard(period, sortBy, classId);
    } finally {
      setSavingBonus(false);
    }
  }

  async function handleAwardMonthly() {
    if (awarding) return;
    setAwarding(true);
    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period, sortBy, classId }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể chốt bảng khen.", "err");
        return;
      }
      setAwards(data.awards || []);
      showToast(data.message || "Đã trao Bằng khen online!", "ok");
    } finally {
      setAwarding(false);
    }
  }

  const periodLabel =
    period === "month"
      ? "Tháng này"
      : period === "week"
      ? "7 ngày qua"
      : "Tất cả thời gian";

  const topThree = ranked.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Banner vinh danh */}
      <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50 to-orange-50 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/80 px-3 py-0.5 text-xs font-bold text-amber-950">
              <Crown className="h-3.5 w-3.5" />
              Dữ liệu trực tiếp từ điểm bài kiểm tra &amp; lịch sử rèn luyện
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Bảng Phong Thần — Kết quả Kiểm tra &amp; Điểm Chăm
            </h1>
            <p className="text-xs leading-relaxed text-slate-700 max-w-2xl">
              Tổng hợp điểm thật từ các bài kiểm tra &amp; ôn tập sinh viên đã nộp (mỗi bài tính điểm cao nhất) kèm Điểm Chăm (tối đa 100đ/ngày). Top 3 nhận Bằng khen online + điểm cộng học phần (<strong>+{top1}đ / +{top2}đ / +{top3}đ</strong>).
            </p>
          </div>

          {mine && (
            <div className="rounded-2xl border border-amber-300 bg-white px-5 py-3.5 text-right shadow-xs">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Thứ hạng của bạn ({periodLabel})
              </div>
              <div className="mt-0.5 text-2xl font-extrabold text-amber-700">
                Hạng #{mine.rank}
              </div>
              <div className="text-xs font-bold text-blue-700">
                {mine.examTotalScore}đ Tổng điểm · TB {mine.examAvgScore}/10 ({mine.completedExamsCount} bài)
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-slate-600">
                {mine.diligencePoints} Điểm Chăm · 🔥 Chuỗi {mine.currentStreak} ngày
                {mine.activeDaysCount > 0 ? ` (${mine.activeDaysCount} ngày học)` : ""}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Điều khiển lọc kỳ, tiêu chí xếp hạng & lớp */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPeriod("month");
              void refreshBoard("month", sortBy, classId);
            }}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              period === "month"
                ? "bg-blue-700 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Tháng này ({props.monthKey})
          </button>
          <button
            type="button"
            onClick={() => {
              setPeriod("week");
              void refreshBoard("week", sortBy, classId);
            }}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              period === "week"
                ? "bg-blue-700 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Tuần này (7 ngày qua)
          </button>
          <button
            type="button"
            onClick={() => {
              setPeriod("all");
              void refreshBoard("all", sortBy, classId);
            }}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              period === "all"
                ? "bg-blue-700 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Tất cả thời gian
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Tiêu chí xếp hạng"
            value={sortBy}
            onChange={(e) => {
              const nextSort = e.target.value as LeaderboardSortBy;
              setSortBy(nextSort);
              void refreshBoard(period, nextSort, classId);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none"
          >
            <option value="score">Xếp theo Tổng điểm K.Tra</option>
            <option value="avg">Xếp theo Điểm TB K.Tra</option>
            <option value="diligence">Xếp theo Điểm Chăm</option>
          </select>
          <select
            value={classId}
            onChange={(e) => {
              const v = e.target.value;
              setClassId(v);
              void refreshBoard(period, sortBy, v);
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold outline-none"
          >
            <option value="">Toàn trường (Tất cả lớp)</option>
            {props.classes.map((c) => (
              <option key={c.id} value={c.id}>
                Lớp {c.code}
              </option>
            ))}
          </select>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-blue-700" />}
        </div>
      </div>

      {/* Bục vinh danh Top 3 hiện tại */}
      {topThree.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3">
          {topThree.map((item, idx) => {
            const rank = idx + 1;
            const ringStyle =
              rank === 1
                ? "border-amber-400 bg-gradient-to-b from-amber-50 to-white"
                : rank === 2
                ? "border-slate-300 bg-gradient-to-b from-slate-50 to-white"
                : "border-orange-300 bg-gradient-to-b from-orange-50 to-white";
            const badgeStyle =
              rank === 1
                ? "bg-amber-500 text-white"
                : rank === 2
                ? "bg-slate-500 text-white"
                : "bg-orange-600 text-white";

            const primaryMetric =
              sortBy === "avg"
                ? `${item.examAvgScore} / 10 TB`
                : sortBy === "diligence"
                ? `${item.diligencePoints} Điểm Chăm`
                : `${item.examTotalScore} điểm`;
            const subMetric =
              sortBy === "avg"
                ? `Tổng ${item.examTotalScore}đ · ${item.completedExamsCount} bài (${item.submittedAttemptsCount} lượt)`
                : sortBy === "diligence"
                ? `Điểm K.Tra: ${item.examTotalScore}đ · TB ${item.examAvgScore}/10 (${item.completedExamsCount} bài)`
                : `TB ${item.examAvgScore}/10 · ${item.completedExamsCount} bài (${item.submittedAttemptsCount} lượt)`;

            return (
              <div
                key={item.userId}
                className={`rounded-2xl border-2 p-5 shadow-sm text-center space-y-2 ${ringStyle}`}
              >
                <div className="flex items-center justify-center">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${badgeStyle}`}
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Hạng {rank} · +{item.bonusPoints}đ cộng
                  </span>
                </div>
                <div className="flex justify-center pt-1">
                  <AvatarCircle
                    fullName={item.fullName}
                    avatarUrl={item.avatarUrl}
                    size="lg"
                  />
                </div>
                <div className="text-base font-bold text-slate-900">
                  {item.fullName}
                </div>
                <div className="text-xs font-mono text-slate-500">
                  {item.username}{" "}
                  {item.classes.length > 0 ? `· ${item.classes.join(", ")}` : ""}
                </div>
                <div className="pt-1 text-xl font-extrabold text-blue-700">
                  {primaryMetric}
                </div>
                <div className="text-xs font-medium text-slate-600">
                  {subMetric}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-orange-800">
                    <Flame className="h-3.5 w-3.5 text-orange-600" />
                    Chuỗi {item.currentStreak} ngày
                  </span>
                  <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                    {item.diligencePoints} Điểm Chăm
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bằng khen online đã chốt trong tháng */}
      {awards.length > 0 && (
        <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-emerald-700" />
            <h2 className="text-base font-bold text-slate-900">
              Bằng khen Online Bảng Phong Thần — Tháng {props.monthKey}
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {awards.map((aw) => (
              <div
                key={aw.id}
                className="rounded-xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-white to-yellow-50 p-4 text-center space-y-1.5"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  Bằng khen Online · Tháng {aw.monthKey}
                </div>
                <div className="text-sm font-extrabold text-slate-900">
                  Hạng {aw.rank} Bảng Phong Thần
                </div>
                <div className="text-base font-bold text-blue-800">
                  {aw.user.fullName}
                </div>
                <div className="text-xs font-mono text-slate-500">
                  MSSV: {aw.user.username}
                </div>
                <div className="pt-1 text-xs font-bold text-emerald-700">
                  {aw.diligencePoints} Điểm Chăm · Thưởng +{aw.bonusPoints} điểm kiểm tra học phần
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bảng cấu hình Điểm cộng Top 1/2/3 & nút chốt tháng dành cho Giáo viên / Admin */}
      {props.canConfigure && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900">
                Cấu hình Điểm cộng Top 3 &amp; Chốt Bằng khen tháng
              </h2>
            </div>
            <button
              type="button"
              disabled={awarding}
              onClick={() => void handleAwardMonthly()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {awarding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Medal className="h-3.5 w-3.5" />
              )}
              <span>Chốt &amp; Trao Bằng khen tháng {props.monthKey}</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 items-end">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Điểm cộng Top 1
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={top1}
                onChange={(e) => setTop1(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Điểm cộng Top 2
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={top2}
                onChange={(e) => setTop2(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Điểm cộng Top 3
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={top3}
                onChange={(e) => setTop3(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              disabled={savingBonus}
              onClick={() => void handleSaveBonus()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {savingBonus && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Lưu mức điểm cộng</span>
            </button>
          </div>
        </section>
      )}

      {/* Bảng xếp hạng đầy đủ */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-3">
          Bảng xếp hạng toàn bộ sinh viên ({ranked.length} bạn)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-3 whitespace-nowrap">Hạng</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Sinh viên</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Lớp</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Bài đã làm</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Tỷ lệ đúng</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Cao nhất</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Điểm TB</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Tổng điểm K.Tra</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Chuỗi 🔥</th>
                <th className="py-2.5 text-right whitespace-nowrap">Điểm Chăm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ranked.map((r) => {
                const isMe = r.userId === props.currentUserId;
                return (
                  <tr
                    key={r.userId}
                    className={
                      isMe
                        ? "bg-blue-50/70 font-semibold"
                        : "hover:bg-slate-50"
                    }
                  >
                    <td className="py-3 pr-3 font-bold whitespace-nowrap">#{r.rank}</td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <AvatarCircle
                          fullName={r.fullName}
                          avatarUrl={r.avatarUrl}
                          size="sm"
                        />
                        <div>
                          <div className="font-semibold text-slate-900">
                            {r.fullName} {isMe && <span className="text-blue-700">(Bạn)</span>}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {r.username}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600 whitespace-nowrap">
                      {r.classes.join(", ") || "—"}
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {r.completedExamsCount > 0 ? (
                        <span>
                          {r.completedExamsCount} bài
                          {r.submittedAttemptsCount > r.completedExamsCount
                            ? ` (${r.submittedAttemptsCount} lượt)`
                            : ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {r.submittedAttemptsCount > 0 ? `${r.accuracyPercent}%` : "—"}
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {r.completedExamsCount > 0 ? `${r.bestExamScore}đ` : "—"}
                    </td>
                    <td className="py-3 pr-3 font-semibold text-slate-800 whitespace-nowrap">
                      {r.completedExamsCount > 0 ? `${r.examAvgScore}đ` : "—"}
                    </td>
                    <td className="py-3 pr-3 font-extrabold text-blue-700 whitespace-nowrap">
                      {r.examTotalScore}đ
                    </td>
                    <td className="py-3 pr-3 font-bold text-orange-700 whitespace-nowrap">
                      🔥 {r.currentStreak}d
                      {r.activeDaysCount > r.currentStreak && (
                        <span className="ml-1 font-normal text-[11px] text-slate-500">
                          ({r.activeDaysCount}n)
                        </span>
                      )}
                    </td>
                    <td
                      className="py-3 text-right font-bold text-emerald-700 whitespace-nowrap"
                      title={`Ôn tập: ${r.breakdown.practice} | Kiểm tra: ${r.breakdown.exam} | Đúng hạn: ${r.breakdown.onTime} | Ôn thẻ: ${r.breakdown.review} | Báo lỗi: ${r.breakdown.bug}`}
                    >
                      {r.diligencePoints}đ
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
