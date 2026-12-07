import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { getLeaderboardData } from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import {
  HomeClient,
  type PublicHomeLeaderboardRow,
} from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  const targetHref = user ? getHomePathForRole(user.role) : null;

  let publicLeaderboard: PublicHomeLeaderboardRow[] = [];
  let leaderboardLabel = "";
  if (!user) {
    const monthBoard = await getLeaderboardData({
      period: "month",
      sortBy: "avg",
    });
    const hasMonthActivity = monthBoard.ranked.some(
      (r) => r.submittedAttemptsCount > 0 || r.diligencePoints > 0
    );
    const activeBoard = hasMonthActivity
      ? monthBoard
      : await getLeaderboardData({ period: "all", sortBy: "avg" });

    leaderboardLabel = hasMonthActivity
      ? `Tháng ${activeBoard.monthKey}`
      : "Tất cả thời gian";

    publicLeaderboard = activeBoard.ranked
      .filter((r) => r.submittedAttemptsCount > 0 || r.diligencePoints > 0)
      .slice(0, 8)
      .map((r) => ({
        rank: r.rank,
        fullName: r.fullName,
        classes: r.classes,
        examAvgScore: r.examAvgScore,
        submittedAttemptsCount: r.submittedAttemptsCount,
        accuracyPercent: r.accuracyPercent,
        diligencePoints: r.diligencePoints,
        currentStreak: r.currentStreak,
      }));
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <HomeClient
        targetHref={targetHref}
        publicLeaderboard={publicLeaderboard}
        leaderboardLabel={leaderboardLabel}
      />

      <footer className="mt-auto border-t border-slate-200 bg-white py-3 text-center text-xs text-slate-500">
        Learn on FBU · Hệ thống hỗ trợ ôn tập và kiểm tra tiếng Anh nội bộ
      </footer>
    </div>
  );
}
