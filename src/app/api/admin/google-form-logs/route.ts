import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { getGoogleFormProtectionState } from "@/lib/app-settings";
import {
  getPermanentBounceMap,
  normalizeOptionalEmail,
} from "@/lib/email";

const UNSENT_EMAIL_WHERE: Prisma.GoogleFormSubmissionLogWhereInput = {
  outcome: "CREATED",
  emailSent: false,
  NOT: { sheetStatus: { startsWith: "Đã đăng nhập" } },
};

function buildSearchWhere(
  rawQ: string
): Prisma.GoogleFormSubmissionLogWhereInput | null {
  const q = rawQ.trim();
  if (!q) return null;

  // Hỗ trợ tìm theo khoảng dòng Sheet: "560-654" hoặc "560..654"
  const rangeMatch = q.match(/^#?(\d+)\s*(?:-|–|\.\.)\s*#?(\d+)$/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (Number.isInteger(start) && Number.isInteger(end)) {
      const minRow = Math.min(start, end);
      const maxRow = Math.max(start, end);
      return { sheetRow: { gte: minRow, lte: maxRow } };
    }
  }

  // Hỗ trợ tìm theo 1 số dòng Sheet: "602" hoặc "#602"
  const singleRowMatch = q.match(/^#?(\d{1,6})$/);
  if (singleRowMatch) {
    const rowNum = Number(singleRowMatch[1]);
    return {
      OR: [
        { sheetRow: rowNum },
        { username: { contains: singleRowMatch[1], mode: "insensitive" } },
        { email: { contains: singleRowMatch[1], mode: "insensitive" } },
      ],
    };
  }

  return {
    OR: [
      { username: { contains: q, mode: "insensitive" } },
      { fullName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { reason: { contains: q, mode: "insensitive" } },
      { sheetStatus: { contains: q, mode: "insensitive" } },
    ],
  };
}

export async function GET(request: NextRequest) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const sp = request.nextUrl.searchParams;
  const filter = (sp.get("filter") || "all").toLowerCase();
  const q = (sp.get("q") || "").trim().slice(0, 120);
  const rawPage = Number(sp.get("page") || "1");
  const rawPageSize = Number(sp.get("pageSize") || "25");
  const pageSize = Math.min(
    100,
    Math.max(10, Number.isFinite(rawPageSize) ? Math.floor(rawPageSize) : 25)
  );
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const since24h = new Date(Date.now() - 24 * 60 * 60_000);

  const filterWhere: Prisma.GoogleFormSubmissionLogWhereInput | undefined =
    filter === "email_failed"
      ? UNSENT_EMAIL_WHERE
      : filter === "errors"
      ? {
          OR: [
            { outcome: { in: ["REJECTED", "RATE_LIMITED", "PAUSED"] } },
            UNSENT_EMAIL_WHERE,
          ],
        }
      : filter === "review"
      ? { outcome: { in: ["NEEDS_ADMIN_REVIEW", "PENDING_ADMIN"] } }
      : filter === "created"
      ? { outcome: "CREATED" }
      : undefined;

  const searchWhere = buildSearchWhere(q);
  const where: Prisma.GoogleFormSubmissionLogWhereInput | undefined =
    filterWhere && searchWhere
      ? { AND: [filterWhere, searchWhere] }
      : filterWhere || searchWhere || undefined;

  const [protection, totalCount, statsRows] = await Promise.all([
    getGoogleFormProtectionState(),
    prisma.googleFormSubmissionLog.count({ where }),
    prisma.$queryRaw<
      Array<{
        created24h: number;
        emailFailed24h: number;
        rejected24h: number;
        review24h: number;
        totalLogsAll: number;
        totalEmailFailed: number;
        totalReview: number;
        totalRejected: number;
      }>
    >(Prisma.sql`
      SELECT
        COUNT(*) FILTER (
          WHERE "outcome" = 'CREATED'
            AND "emailSent" = true
            AND "createdAt" >= ${since24h}
        )::int AS "created24h",
        COUNT(*) FILTER (
          WHERE "outcome" = 'CREATED'
            AND "emailSent" = false
            AND "sheetStatus" NOT LIKE 'Đã đăng nhập%'
            AND "createdAt" >= ${since24h}
        )::int AS "emailFailed24h",
        COUNT(*) FILTER (
          WHERE "outcome" IN ('REJECTED', 'RATE_LIMITED', 'PAUSED')
            AND "createdAt" >= ${since24h}
        )::int AS "rejected24h",
        COUNT(*) FILTER (
          WHERE "outcome" IN ('NEEDS_ADMIN_REVIEW', 'PENDING_ADMIN')
            AND "createdAt" >= ${since24h}
        )::int AS "review24h",
        COUNT(*)::int AS "totalLogsAll",
        COUNT(*) FILTER (
          WHERE "outcome" = 'CREATED'
            AND "emailSent" = false
            AND "sheetStatus" NOT LIKE 'Đã đăng nhập%'
        )::int AS "totalEmailFailed",
        COUNT(*) FILTER (
          WHERE "outcome" IN ('NEEDS_ADMIN_REVIEW', 'PENDING_ADMIN')
        )::int AS "totalReview",
        COUNT(*) FILTER (
          WHERE "outcome" IN ('REJECTED', 'RATE_LIMITED', 'PAUSED')
        )::int AS "totalRejected"
      FROM "GoogleFormSubmissionLog"
    `),
  ]);

  const stats = statsRows[0];
  const created24h = Number(stats?.created24h) || 0;
  const emailFailed24h = Number(stats?.emailFailed24h) || 0;
  const rejected24h = Number(stats?.rejected24h) || 0;
  const review24h = Number(stats?.review24h) || 0;
  const totalLogsAll = Number(stats?.totalLogsAll) || 0;
  const totalEmailFailed = Number(stats?.totalEmailFailed) || 0;
  const totalReview = Number(stats?.totalReview) || 0;
  const totalRejected = Number(stats?.totalRejected) || 0;

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);

  const logs = await prisma.googleFormSubmissionLog.findMany({
    where,
    orderBy: [{ sheetRow: "desc" }, { createdAt: "desc" }],
    skip: (safePage - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      sheetRow: true,
      username: true,
      fullName: true,
      email: true,
      major: true,
      classesRaw: true,
      outcome: true,
      sheetStatus: true,
      reason: true,
      emailSent: true,
      createdUserId: true,
      ipAddress: true,
      createdAt: true,
    },
  });

  const userIds = Array.from(
    new Set(logs.map((l) => l.createdUserId).filter((id): id is string => Boolean(id)))
  );
  const usernames = Array.from(
    new Set(logs.map((l) => l.username).filter((u): u is string => Boolean(u)))
  );
  const matchedUsers =
    userIds.length > 0 || usernames.length > 0
      ? await prisma.user.findMany({
          where: {
            OR: [
              ...(userIds.length > 0 ? [{ id: { in: userIds } }] : []),
              ...(usernames.length > 0 ? [{ username: { in: usernames } }] : []),
            ],
          },
          select: {
            id: true,
            username: true,
            email: true,
            isDefaultPassword: true,
            mustChangePassword: true,
          },
        })
      : [];
  const userById = new Map(matchedUsers.map((u) => [u.id, u]));
  const userByUsername = new Map(
    matchedUsers.map((u) => [u.username.toUpperCase(), u])
  );
  const bounceMap = await getPermanentBounceMap([
    ...logs.map((l) => l.email),
    ...matchedUsers.map((u) => u.email),
  ]);

  return NextResponse.json(
    {
      protection,
      stats24h: {
        created: created24h,
        emailFailed: emailFailed24h,
        errors: rejected24h + emailFailed24h,
        rejected: rejected24h,
        review: review24h,
      },
      statsTotal: {
        total: totalLogsAll,
        emailFailed: totalEmailFailed,
        review: totalReview,
        rejected: totalRejected,
      },
      pagination: {
        page: safePage,
        pageSize,
        totalCount,
        totalPages,
      },
      logs: logs.map((l) => {
        const linkedUser =
          (l.createdUserId ? userById.get(l.createdUserId) : undefined) ||
          (l.username ? userByUsername.get(l.username.toUpperCase()) : undefined);
        const logEmailNorm = normalizeOptionalEmail(l.email);
        const curUserEmailNorm = normalizeOptionalEmail(linkedUser?.email);
        const effectiveEmailNorm = curUserEmailNorm || logEmailNorm;
        const logBounceAt = logEmailNorm ? bounceMap.get(logEmailNorm) : undefined;
        const curBounceAt = curUserEmailNorm
          ? bounceMap.get(curUserEmailNorm)
          : undefined;
        const sheetIsPermanent =
          (l.sheetStatus || "").startsWith("Lỗi vĩnh viễn") ||
          /gmail sai\/chưa tồn tại|không tồn tại|chưa tồn tại|dừng gửi/i.test(
            l.sheetStatus || ""
          );
        const emailChangedSinceFailure = Boolean(
          curUserEmailNorm && logEmailNorm && curUserEmailNorm !== logEmailNorm
        );
        const hasPermanentEmailFailure = Boolean(
          curBounceAt ||
            (!emailChangedSinceFailure && (logBounceAt || sheetIsPermanent))
        );
        const permanentFailureAt =
          curBounceAt?.toISOString() ??
          (!emailChangedSinceFailure ? logBounceAt?.toISOString() : undefined) ??
          null;
        const isAlreadyActive =
          (l.sheetStatus || "").startsWith("Đã đăng nhập") ||
          Boolean(
            linkedUser &&
              (!linkedUser.isDefaultPassword || !linkedUser.mustChangePassword)
          );

        return {
          ...l,
          createdAt: l.createdAt.toISOString(),
          currentUserEmail: linkedUser?.email ?? null,
          effectiveEmail: effectiveEmailNorm,
          emailChangedSinceFailure,
          hasPermanentEmailFailure,
          permanentFailureAt,
          canResend:
            l.outcome === "CREATED" &&
            !l.emailSent &&
            !isAlreadyActive &&
            Boolean(l.username) &&
            Boolean(effectiveEmailNorm) &&
            !hasPermanentEmailFailure,
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
