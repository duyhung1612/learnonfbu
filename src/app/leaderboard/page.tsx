import type { Metadata } from "next";
import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import {
  buildLeaderboardViewerPayload,
  getLeaderboardData,
  LEADERBOARD_TOP_LIMIT,
  LeaderboardPeriod,
  LeaderboardSortBy,
} from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import { LeaderboardClient } from "@/components/LeaderboardClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bảng Phong Thần",
};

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

  const explicitPeriod: LeaderboardPeriod | null =
    resolvedParams.period === "week" ||
    resolvedParams.period === "all" ||
    resolvedParams.period === "month"
      ? resolvedParams.period
      : null;
  const sortBy: LeaderboardSortBy =
    resolvedParams.sortBy === "diligence" ? "diligence" : "avg";
  const classId = resolvedParams.classId?.trim() || undefined;
  const rawPage = Number(resolvedParams.page);
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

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

  const payload = buildLeaderboardViewerPayload({
    data,
    viewerUserId: user.id,
    page,
    pageSize: LEADERBOARD_TOP_LIMIT,
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <LeaderboardClient
          initialPeriod={payload.period}
          initialSortBy={payload.sortBy}
          initialClassId={classId || ""}
          monthKey={payload.monthKey}
          topThree={payload.topThree}
          ranked={payload.ranked}
          mine={payload.mine}
          awards={payload.awards}
          classes={classes}
          settings={{
            top1BonusPoints: payload.settings.top1BonusPoints,
            top2BonusPoints: payload.settings.top2BonusPoints,
            top3BonusPoints: payload.settings.top3BonusPoints,
          }}
          isOfficiallyFinalized={payload.isOfficiallyFinalized}
          canFinalizeMonth={payload.canFinalizeMonth}
          canConfigure={user.role === "ADMIN" || user.role === "TEACHER"}
          currentUserId={user.id}
          page={payload.page}
          totalPages={payload.totalPages}
          totalCount={payload.totalCount}
          pageSize={payload.pageSize}
        />
      </main>
    </div>
  );
}
