import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCachedClassesLite } from "@/lib/shared-cached-queries";
import {
  buildLeaderboardViewerPayload,
  getLeaderboardData,
  LEADERBOARD_TOP_LIMIT,
  LeaderboardPeriod,
  LeaderboardSortBy,
} from "@/lib/gamification";
import { LeaderboardClient } from "@/components/LeaderboardClient";
import { sanitizeGuestDisplayName } from "@/lib/mask-pii";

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
    getCurrentUser().catch(() => null),
    searchParams,
  ]);
  if (user?.role === "ADMIN") {
    redirect("/admin");
  }

  const isGuest = !user;

  const explicitPeriod: LeaderboardPeriod | null =
    resolvedParams.period === "week" ||
    resolvedParams.period === "all" ||
    resolvedParams.period === "month"
      ? resolvedParams.period
      : null;
  const sortBy: LeaderboardSortBy =
    resolvedParams.sortBy === "avg" ? "avg" : "diligence";
  const classId = !isGuest ? resolvedParams.classId?.trim() || undefined : undefined;
  const rawPage = Number(resolvedParams.page);
  const page =
    Number.isFinite(rawPage) && rawPage >= 1
      ? Math.floor(rawPage)
      : 1;

  const initialPeriod: LeaderboardPeriod = explicitPeriod || "month";

  const [initialData, cachedClasses] = await Promise.all([
    getLeaderboardData({
      period: initialPeriod,
      sortBy,
      classId,
      currentUserId: user?.id,
    }),
    isGuest ? Promise.resolve([]) : getCachedClassesLite(),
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
          currentUserId: user?.id,
        });

  const payload = buildLeaderboardViewerPayload({
    data,
    viewerUserId: user?.id ?? "",
    page,
    pageSize: LEADERBOARD_TOP_LIMIT,
  });

  // Với khách chưa đăng nhập: chỉ công khai tên hiển thị an toàn (không email), avatar, điểm & chuỗi; tuyệt đối ẩn MSV/username và danh sách lớp
  const sanitizeEntry = <
    T extends { fullName: string; username: string; classes: string[] }
  >(
    e: T
  ): T =>
    isGuest
      ? {
          ...e,
          fullName: sanitizeGuestDisplayName(e.fullName),
          username: "",
          classes: [],
        }
      : e;

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-28 sm:px-6 sm:pt-8 sm:pb-28">
        <LeaderboardClient
          initialPeriod={payload.period}
          initialSortBy={payload.sortBy}
          initialClassId={classId || ""}
          monthKey={payload.monthKey}
          topThree={payload.topThree.map(sanitizeEntry)}
          ranked={payload.ranked.map(sanitizeEntry)}
          mine={isGuest ? null : payload.mine}
          awards={payload.awards.map((aw) =>
            isGuest
              ? {
                  ...aw,
                  user: {
                    ...aw.user,
                    fullName: sanitizeGuestDisplayName(aw.user.fullName),
                    username: "",
                  },
                }
              : aw
          )}
          classes={classes}
          settings={{
            top1BonusPoints: payload.settings.top1BonusPoints,
            top2BonusPoints: payload.settings.top2BonusPoints,
            top3BonusPoints: payload.settings.top3BonusPoints,
            leaderboardTheme: payload.settings.leaderboardTheme,
          }}
          isOfficiallyFinalized={payload.isOfficiallyFinalized}
          canFinalizeMonth={!isGuest && payload.canFinalizeMonth}
          canConfigure={user?.role === "TEACHER"}
          isAdmin={false}
          isGuest={isGuest}
          currentUserId={user?.id ?? ""}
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
