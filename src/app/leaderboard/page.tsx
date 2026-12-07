import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import {
  getLeaderboardData,
  LeaderboardPeriod,
  LeaderboardSortBy,
} from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import { LeaderboardClient } from "@/components/LeaderboardClient";

export const dynamic = "force-dynamic";

const LEADERBOARD_PAGE_SIZE = 30;

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    sortBy?: string;
    classId?: string;
    page?: string;
  }>;
}) {
  const [user, resolvedParams] = await Promise.all([
    requireUser(),
    searchParams,
  ]);
  const rawPage = Number(resolvedParams.page);
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const explicitPeriod: LeaderboardPeriod | null =
    resolvedParams.period === "week" ||
    resolvedParams.period === "all" ||
    resolvedParams.period === "month"
      ? resolvedParams.period
      : null;
  const sortBy: LeaderboardSortBy =
    resolvedParams.sortBy === "diligence" ? "diligence" : "avg";
  const classId = resolvedParams.classId?.trim() || undefined;

  const initialPeriod: LeaderboardPeriod = explicitPeriod || "month";

  const [initialData, classes] = await Promise.all([
    getLeaderboardData({
      period: initialPeriod,
      sortBy,
      classId,
      currentUserId: user.id,
    }),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  const hasMonthActivity = initialData.ranked.some(
    (r) => r.completedExamsCount > 0 || r.diligencePoints > 0
  );
  const data =
    explicitPeriod || hasMonthActivity
      ? initialData
      : await getLeaderboardData({
          period: "all",
          sortBy,
          classId,
          currentUserId: user.id,
        });

  const totalCount = data.ranked.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / LEADERBOARD_PAGE_SIZE));
  const safePage = Math.min(requestedPage, totalPages);
  const topThree = data.ranked.slice(0, 3);
  const pagedRanked = data.ranked.slice(
    (safePage - 1) * LEADERBOARD_PAGE_SIZE,
    safePage * LEADERBOARD_PAGE_SIZE
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <LeaderboardClient
          initialPeriod={data.period}
          initialSortBy={data.sortBy}
          initialClassId={classId || ""}
          monthKey={data.monthKey}
          topThree={topThree}
          ranked={pagedRanked}
          mine={data.mine}
          awards={data.awards}
          classes={classes}
          settings={{
            top1BonusPoints: data.settings.top1BonusPoints,
            top2BonusPoints: data.settings.top2BonusPoints,
            top3BonusPoints: data.settings.top3BonusPoints,
          }}
          canConfigure={user.role === "ADMIN" || user.role === "TEACHER"}
          currentUserId={user.id}
          page={safePage}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={LEADERBOARD_PAGE_SIZE}
        />
      </main>
    </div>
  );
}
