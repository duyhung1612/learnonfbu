import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  getLeaderboardData,
  LeaderboardPeriod,
  LeaderboardSortBy,
} from "@/lib/gamification";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

function parsePeriod(raw: string | null): LeaderboardPeriod {
  if (raw === "week" || raw === "all" || raw === "month") return raw;
  return "month";
}

function parseSortBy(raw: string | null): LeaderboardSortBy {
  if (raw === "diligence") return "diligence";
  return "avg";
}

export async function GET(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const period = parsePeriod(searchParams.get("period"));
  const sortBy = parseSortBy(searchParams.get("sortBy"));
  const classId = searchParams.get("classId")?.trim() || undefined;

  const [data, classes] = await Promise.all([
    getLeaderboardData({
      period,
      sortBy,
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

  const body = (await request.json().catch(() => null)) as {
    period?: string;
    sortBy?: string;
    classId?: string;
  } | null;

  const period: LeaderboardPeriod = "month";
  const sortBy = parseSortBy(body?.sortBy || "avg");
  // Khóa chốt Bằng khen tháng ở phạm vi Toàn trường (tránh ghi đè chéo khi lọc lớp)
  const classId = undefined;

  const data = await getLeaderboardData({ period, sortBy, classId });
  const top3 = data.ranked
    .slice(0, 3)
    .filter(
      (r) =>
        r.examTotalScore > 0 ||
        r.diligencePoints > 0 ||
        r.completedExamsCount > 0
    );
  if (top3.length === 0) {
    return NextResponse.json(
      {
        error:
          "Chưa có học sinh nào có điểm bài kiểm tra hoặc Điểm Chăm trong kỳ này để chốt bằng khen.",
      },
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

  const refreshed = await getLeaderboardData({ period, sortBy, classId });
  return NextResponse.json({
    awards: refreshed.awards,
    message: `Đã chốt Top ${awards.length} Bảng Phong Thần Toàn trường (${
      sortBy === "diligence" ? "theo Điểm Chăm" : "theo Điểm TB"
    }) và cấp Bằng khen online tháng ${data.monthKey}!`,
  });
}
