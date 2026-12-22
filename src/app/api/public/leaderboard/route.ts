import { NextResponse } from "next/server";
import {
  buildLeaderboardViewerPayload,
  getLeaderboardData,
  LEADERBOARD_TOP_LIMIT,
  LeaderboardPeriod,
  LeaderboardSortBy,
} from "@/lib/gamification";

function parsePeriod(raw: string | null): LeaderboardPeriod {
  if (raw === "week" || raw === "all" || raw === "month") return raw;
  return "month";
}

function parseSortBy(raw: string | null): LeaderboardSortBy {
  if (raw === "avg") return "avg";
  return "diligence";
}

/**
 * Endpoint Bảng Phong Thần công khai cho khách (không đọc cookie/session).
 * Được loại trừ khỏi no-store trong next.config.ts để Vercel CDN cache trực tiếp 30 phút (0ms Fluid CPU).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const period = parsePeriod(searchParams.get("period"));
  const sortBy = parseSortBy(searchParams.get("sortBy"));

  const data = await getLeaderboardData({
    period,
    sortBy,
  });

  const payload = buildLeaderboardViewerPayload({
    data,
    viewerUserId: "",
    viewerRole: "GUEST",
    page: 1,
    pageSize: LEADERBOARD_TOP_LIMIT,
  });

  return NextResponse.json(
    {
      ...payload,
      classes: [],
    },
    {
      headers: {
        "Cache-Control":
          "public, max-age=60, s-maxage=1800, stale-while-revalidate=60",
      },
    }
  );
}
