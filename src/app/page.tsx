import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { getLeaderboardData } from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import { HomeClient, type HeroTopThreeItem } from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  const targetHref = user ? getHomePathForRole(user.role) : null;

  // Lấy Top 3 Bảng Phong Thần thật cho hình minh họa Hero (chỉ truyền Hạng + Họ tên + Avatar, không lộ điểm/lớp/MSSV)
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

  const topThreeHero: HeroTopThreeItem[] = activeBoard.ranked
    .slice(0, 3)
    .map((r, idx) => ({
      rank: (idx + 1) as 1 | 2 | 3,
      fullName: r.fullName,
      gender: r.gender,
      equippedCharacter: r.equippedCharacter,
    }));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <HomeClient targetHref={targetHref} topThreeHero={topThreeHero} />

      <footer className="mt-auto border-t border-slate-200 bg-white py-3 text-center text-xs text-slate-500">
        Learn on FBU · Hệ thống hỗ trợ ôn tập và kiểm tra tiếng Anh nội bộ
      </footer>
    </div>
  );
}
