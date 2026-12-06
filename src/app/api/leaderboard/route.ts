import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { getLeaderboardData } from "@/lib/gamification";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

export async function GET(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const period = searchParams.get("period") === "week" ? "week" : "month";
  const classId = searchParams.get("classId")?.trim() || undefined;

  const [data, classes] = await Promise.all([
    getLeaderboardData({
      period,
      classId,
      currentUserId: guard.user.id,
    }),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  return NextResponse.json({ ...data, classes });
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER"]);
  if (!guard.ok) return guard.response;

  const data = await getLeaderboardData({ period: "month" });
  const top3 = data.ranked.slice(0, 3).filter((r) => r.diligencePoints > 0);
  if (top3.length === 0) {
    return NextResponse.json(
      { error: "Chưa có học sinh nào có Điểm Chăm trong tháng này để chốt bằng khen." },
      { status: 400 }
    );
  }

  const awards = await prisma.$transaction(async (tx) => {
    const out = [];
    for (let i = 0; i < top3.length; i++) {
      const item = top3[i];
      const rank = i + 1;
      const bonus =
        rank === 1
          ? data.settings.top1BonusPoints
          : rank === 2
          ? data.settings.top2BonusPoints
          : data.settings.top3BonusPoints;

      const row = await tx.monthlyAward.upsert({
        where: {
          monthKey_rank: { monthKey: data.monthKey, rank },
        },
        update: {
          userId: item.userId,
          diligencePoints: item.diligencePoints,
          bonusPoints: bonus,
          awardedById: guard.user.id,
        },
        create: {
          monthKey: data.monthKey,
          rank,
          userId: item.userId,
          diligencePoints: item.diligencePoints,
          bonusPoints: bonus,
          awardedById: guard.user.id,
        },
      });
      out.push(row);
    }
    return out;
  });

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "AWARD_MONTHLY_TOP3",
    detail: `Chốt Bảng Phong Thần tháng ${data.monthKey} (${awards.length} bằng khen)`,
    ipAddress: extractClientIp(request),
  });

  const refreshed = await getLeaderboardData({ period: "month" });
  return NextResponse.json({
    awards: refreshed.awards,
    message: `Đã chốt Top ${awards.length} Bảng Phong Thần và cấp Bằng khen online tháng ${data.monthKey}!`,
  });
}
