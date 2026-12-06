import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import { getLeaderboardData } from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import { LeaderboardClient } from "@/components/LeaderboardClient";

export const dynamic = "force-dynamic";

export default async function LeaderboardPage() {
  const user = await requireUser();

  const [data, classes] = await Promise.all([
    getLeaderboardData({
      period: "month",
      currentUserId: user.id,
    }),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <LeaderboardClient
          initialPeriod="month"
          monthKey={data.monthKey}
          ranked={data.ranked}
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
        />
      </main>
    </div>
  );
}
