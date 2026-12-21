import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { guardApi } from "@/lib/auth/api-guard";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { getCachedClassesLite } from "@/lib/shared-cached-queries";
import {
  buildLeaderboardViewerPayload,
  canFinalizeMonthKey,
  getLeaderboardData,
  LEADERBOARD_TOP_LIMIT,
  LeaderboardPeriod,
  LeaderboardSortBy,
} from "@/lib/gamification";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import { sanitizeGuestDisplayName } from "@/lib/mask-pii";

function parsePeriod(raw: string | null): LeaderboardPeriod {
  if (raw === "week" || raw === "all" || raw === "month") return raw;
  return "month";
}

function parseSortBy(raw: string | null): LeaderboardSortBy {
  if (raw === "avg") return "avg";
  return "diligence";
}

export async function GET(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  const isGuest = !user;

  if (user && user.role !== "TEACHER" && user.role !== "STUDENT") {
    return NextResponse.json({ error: "Không có quyền truy cập." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const period = parsePeriod(searchParams.get("period"));
  const sortBy = parseSortBy(searchParams.get("sortBy"));
  const classId = isGuest ? undefined : searchParams.get("classId")?.trim() || undefined;
  const rawLimit = Number(
    searchParams.get("limit") ?? searchParams.get("pageSize")
  );
  const rawPage = Number(searchParams.get("page"));
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const pageSize =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(50, Math.floor(rawLimit))
      : LEADERBOARD_TOP_LIMIT;

  const [data, cachedClasses] = await Promise.all([
    getLeaderboardData({
      period,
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

  const payload = buildLeaderboardViewerPayload({
    data,
    viewerUserId: user?.id ?? "",
    page,
    pageSize,
  });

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

  return NextResponse.json(
    isGuest
      ? {
          ...payload,
          topThree: payload.topThree.map(sanitizeEntry),
          ranked: payload.ranked.map(sanitizeEntry),
          mine: null,
          awards: payload.awards.map((aw) => ({
            ...aw,
            user: {
              ...aw.user,
              fullName: sanitizeGuestDisplayName(aw.user.fullName),
              username: "",
            },
          })),
          canFinalizeMonth: false,
          classes: [],
        }
      : {
          ...payload,
          classes,
        },
    {
      headers: {
        "Cache-Control": isGuest
          ? "public, s-maxage=300, stale-while-revalidate=600"
          : "private, no-store",
      },
    }
  );
}

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER"]);
  if (!guard.ok) return guard.response;

  await request.json().catch(() => null);

  // Khóa kỳ, tiêu chí chính thức và phạm vi ở server để chống thao túng từ client
  const period: LeaderboardPeriod = "month";
  const sortBy: LeaderboardSortBy = "diligence";
  const classId = undefined;

  const data = await getLeaderboardData({ period, sortBy, classId });
  if (!canFinalizeMonthKey(data.monthKey)) {
    return NextResponse.json(
      {
        error: `Chưa hết tháng ${data.monthKey}, chỉ có thể chốt Bảng Phong Thần vào ngày cuối tháng hoặc sau khi sang tháng mới.`,
      },
      { status: 400 }
    );
  }
  const existingMonthCount = await prisma.monthlyAward.count({
    where: { monthKey: data.monthKey, awardedById: { not: null } },
  });
  if (existingMonthCount > 0) {
    return NextResponse.json(
      {
        error: `Bảng Phong Thần tháng ${data.monthKey} đã được chốt chính thức trước đó và không thể ghi đè.`,
      },
      { status: 409 }
    );
  }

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

  let awards;
  try {
    awards = await prisma.$transaction(async (tx) => {
      // Khóa advisory theo tháng để hai yêu cầu chốt đồng thời không thể đua nhau tạo trùng
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`award_${data.monthKey}`}))`;

      const lockedCheck = await tx.monthlyAward.count({
        where: { monthKey: data.monthKey, awardedById: { not: null } },
      });
      if (lockedCheck > 0) {
        throw new Error("ALREADY_FINALIZED");
      }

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
            monthKey_rank: {
              monthKey: data.monthKey,
              rank,
            },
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
  } catch (err) {
    if (
      (err instanceof Error && err.message === "ALREADY_FINALIZED") ||
      (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")
    ) {
      return NextResponse.json(
        {
          error: `Bảng Phong Thần tháng ${data.monthKey} đã được chốt chính thức trước đó và không thể ghi đè.`,
        },
        { status: 409 }
      );
    }
    throw err;
  }

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "AWARD_MONTHLY_TOP3",
    detail: `Chốt Bảng Phong Thần tháng ${data.monthKey} (${awards.length} bằng khen)`,
    ...extractClientIpInfo(request),
  });

  revalidateCacheTagsNow(CACHE_TAGS.leaderboard, CACHE_TAGS.homePublic);

  const refreshed = await getLeaderboardData({ period, sortBy, classId });
  const sanitizedAwards = refreshed.awards.map((aw) => ({
    ...aw,
    user: {
      ...aw.user,
      username: aw.user.id === guard.user.id ? aw.user.username : "",
    },
  }));
  return NextResponse.json({
    awards: sanitizedAwards,
    message: `Đã chốt Top ${awards.length} Bảng Phong Thần Toàn trường (theo Điểm Chăm) và cấp Bằng khen online tháng ${data.monthKey}!`,
  });
}
