import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getCachedClassesLite } from "@/lib/shared-cached-queries";
import {
  buildLeaderboardViewerPayload,
  getLeaderboardData,
  LEADERBOARD_TOP_LIMIT,
  LeaderboardPeriod,
  LeaderboardSortBy,
} from "@/lib/gamification";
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
  if (user.role === "ADMIN") {
    redirect("/admin");
  }

  const explicitPeriod: LeaderboardPeriod | null =
    resolvedParams.period === "week" ||
    resolvedParams.period === "all" ||
    resolvedParams.period === "month"
      ? resolvedParams.period
      : null;
  const sortBy: LeaderboardSortBy =
    resolvedParams.sortBy === "diligence"
      ? "diligence"
      : resolvedParams.sortBy === "avg"
      ? "avg"
      : "overall";
  const classId = resolvedParams.classId?.trim() || undefined;
  const rawPage = Number(resolvedParams.page);
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const initialPeriod: LeaderboardPeriod = explicitPeriod || "month";

  const [initialData, cachedClasses] = await Promise.all([
    getLeaderboardData({
      period: initialPeriod,
      sortBy,
      classId,
      currentUserId: user.id,
    }),
    getCachedClassesLite(),
  ]);
  const classes = cachedClasses.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
  }));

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
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-28 sm:px-6 sm:pt-8 sm:pb-28">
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
            leaderboardTheme: payload.settings.leaderboardTheme,
          }}
          isOfficiallyFinalized={payload.isOfficiallyFinalized}
          canFinalizeMonth={payload.canFinalizeMonth}
          canConfigure={user.role === "TEACHER"}
          isAdmin={false}
          currentUserId={user.id}
          page={payload.page}
          totalPages={payload.totalPages}
          totalCount={payload.totalCount}
          activeCount={payload.activeCount}
          pageSize={payload.pageSize}
        />
      </main>
    </div>
  );
}
