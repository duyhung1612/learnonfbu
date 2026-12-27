import { Prisma, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export const TEACHER_STUDENTS_PAGE_SIZE = 25;
export const TEACHER_STUDENTS_MAX_PAGE_SIZE = 50;

export type TeacherStudentStatusFilter = "ALL" | UserStatus;
export type TeacherStudentScoreBandFilter = "ALL" | "NONE" | "HIGH" | "MID" | "LOW";
export type TeacherStudentSortMode =
  | "ORDER"
  | "AVG_DESC"
  | "AVG_ASC"
  | "ATTEMPTS_DESC";

export interface TeacherStudentStats {
  attemptCount: number;
  avgScore: number | null;
  bestScore: number | null;
  pendingEssayCount?: number;
  lastSubmittedAt: string | null;
}

export interface TeacherStudentPageRow {
  rowKey: string;
  id: string;
  classId: string | null;
  classCode: string | null;
  className: string | null;
  classMaxCapacity: number | null;
  canManage: boolean;
  fullName: string;
  username: string;
  nickname?: string | null;
  status: UserStatus;
  showOnLeaderboard: boolean;
  studentOrder: number | null;
  displayOrder: number;
  stats: TeacherStudentStats;
}

export interface TeacherStudentsPageResult {
  rows: TeacherStudentPageRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  pendingIdsOnPage: string[];
}

const EMPTY_STATS: TeacherStudentStats = {
  attemptCount: 0,
  avgScore: null,
  bestScore: null,
  pendingEssayCount: 0,
  lastSubmittedAt: null,
};

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function parseTeacherStudentsParams(input: {
  classId?: string | null;
  q?: string | null;
  status?: string | null;
  scoreBand?: string | null;
  sort?: string | null;
  page?: string | number | null;
  pageSize?: string | number | null;
}) {
  const scopeClassId = (input.classId || "").trim() || "ALL";
  const q = (input.q || "").trim().slice(0, 120);

  const rawStatus = (input.status || "ALL").trim().toUpperCase();
  const status: TeacherStudentStatusFilter =
    rawStatus === "ACTIVE" ||
    rawStatus === "PENDING" ||
    rawStatus === "LOCKED" ||
    rawStatus === "REJECTED"
      ? rawStatus
      : "ALL";

  const rawBand = (input.scoreBand || "ALL").trim().toUpperCase();
  const scoreBand: TeacherStudentScoreBandFilter =
    rawBand === "NONE" || rawBand === "HIGH" || rawBand === "MID" || rawBand === "LOW"
      ? rawBand
      : "ALL";

  const rawSort = (input.sort || "ORDER").trim().toUpperCase();
  const sort: TeacherStudentSortMode =
    rawSort === "AVG_DESC" || rawSort === "AVG_ASC" || rawSort === "ATTEMPTS_DESC"
      ? rawSort
      : "ORDER";

  const rawPage = Number(input.page);
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const rawPageSize = Number(input.pageSize);
  const pageSize =
    Number.isFinite(rawPageSize) && rawPageSize >= 1
      ? Math.min(TEACHER_STUDENTS_MAX_PAGE_SIZE, Math.floor(rawPageSize))
      : TEACHER_STUDENTS_PAGE_SIZE;

  return { scopeClassId, q, status, scoreBand, sort, page, pageSize };
}

interface RawAggRow {
  studentId: string;
  attemptCount: number;
  pendingEssayCount: number;
  avgScore: number | null;
  bestScore: number | null;
  lastSubmittedAt: Date | null;
}

function buildTeacherAttemptScopeSql(viewerId: string, isAdmin: boolean): Prisma.Sql {
  if (isAdmin) return Prisma.empty;
  return Prisma.sql`AND EXISTS (
    SELECT 1 FROM "Exam" ex
    WHERE ex."id" = a."examId"
      AND (
        ex."creatorId" = ${viewerId}
        OR EXISTS (
          SELECT 1 FROM "ExamCollaborator" ec
          WHERE ec."examId" = ex."id" AND ec."teacherId" = ${viewerId}
        )
      )
  )`;
}

/**
 * Tổng hợp thống kê làm bài trực tiếp trong PostgreSQL chỉ cho danh sách studentIds được yêu cầu.
 * Chuẩn hóa điểm về thang 0-10 khi tổng hợp.
 */
async function fetchStatsForStudentIds(
  studentIds: string[],
  viewerId: string,
  isAdmin: boolean
): Promise<Map<string, TeacherStudentStats>> {
  const map = new Map<string, TeacherStudentStats>();
  const uniqueIds = Array.from(new Set(studentIds));
  if (uniqueIds.length === 0) return map;

  const teacherScope = buildTeacherAttemptScopeSql(viewerId, isAdmin);
  const rows = await prisma.$queryRaw<RawAggRow[]>(Prisma.sql`
    SELECT
      a."studentId" AS "studentId",
      COUNT(*)::int AS "attemptCount",
      COUNT(*) FILTER (
        WHERE a."essayGradingStatus" IS NOT NULL
          AND a."essayGradingStatus" <> 'TEACHER_FINALIZED'
      )::int AS "pendingEssayCount",
      ROUND(
        AVG(LEAST(10, GREATEST(0, a."score"))) FILTER (
          WHERE (a."essayGradingStatus" IS NULL OR a."essayGradingStatus" = 'TEACHER_FINALIZED')
            AND a."score" IS NOT NULL
        )::numeric,
        2
      )::double precision AS "avgScore",
      ROUND(
        MAX(LEAST(10, GREATEST(0, a."score"))) FILTER (
          WHERE (a."essayGradingStatus" IS NULL OR a."essayGradingStatus" = 'TEACHER_FINALIZED')
            AND a."score" IS NOT NULL
        )::numeric,
        2
      )::double precision AS "bestScore",
      MAX(a."submittedAt") AS "lastSubmittedAt"
    FROM "Attempt" a
    WHERE a."studentId" IN (${Prisma.join(uniqueIds)})
      AND a."deletedAt" IS NULL
      AND a."status" <> 'IN_PROGRESS'
      ${teacherScope}
    GROUP BY a."studentId"
  `);

  for (const r of rows) {
    map.set(r.studentId, {
      attemptCount: Number(r.attemptCount) || 0,
      avgScore: r.avgScore !== null ? Number(r.avgScore) : null,
      bestScore: r.bestScore !== null ? Number(r.bestScore) : null,
      pendingEssayCount: Number(r.pendingEssayCount) || 0,
      lastSubmittedAt: r.lastSubmittedAt ? r.lastSubmittedAt.toISOString() : null,
    });
  }
  return map;
}

function buildScoreBandSql(scoreBand: TeacherStudentScoreBandFilter): Prisma.Sql {
  switch (scoreBand) {
    case "NONE":
      return Prisma.sql`AND (COALESCE(s."attemptCount", 0) = 0 OR s."avgScore" IS NULL)`;
    case "HIGH":
      return Prisma.sql`AND s."avgScore" >= 7`;
    case "MID":
      return Prisma.sql`AND s."avgScore" >= 5 AND s."avgScore" < 7`;
    case "LOW":
      return Prisma.sql`AND s."avgScore" < 5`;
    case "ALL":
    default:
      return Prisma.empty;
  }
}

export async function queryTeacherStudentsPage(params: {
  viewerId: string;
  isAdmin: boolean;
  scopeClassId: string;
  q: string;
  status: TeacherStudentStatusFilter;
  scoreBand: TeacherStudentScoreBandFilter;
  sort: TeacherStudentSortMode;
  page: number;
  pageSize: number;
}): Promise<TeacherStudentsPageResult> {
  const { viewerId, isAdmin, scopeClassId, q, status, scoreBand, sort, pageSize } =
    params;
  const requestedPage = Math.max(1, params.page);
  const likePattern = q ? `%${escapeLikePattern(q)}%` : "";
  const isUnenrolledMode = isAdmin && scopeClassId === "__UNENROLLED__";
  const needsScoreJoin = scoreBand !== "ALL" || sort !== "ORDER";

  const statusSql =
    status !== "ALL"
      ? Prisma.sql`AND u."status" = ${status}::"UserStatus"`
      : Prisma.empty;
  const searchSql = q
    ? Prisma.sql`AND (u."username" ILIKE ${likePattern} ESCAPE '\\' OR u."fullName" ILIKE ${likePattern} ESCAPE '\\' OR COALESCE(u."nickname", '') ILIKE ${likePattern} ESCAPE '\\')`
    : Prisma.empty;

  if (isUnenrolledMode) {
    if (!needsScoreJoin) {
      const offset = (requestedPage - 1) * pageSize;
      const [countRows, pageRaw] = await Promise.all([
        prisma.$queryRaw<Array<{ cnt: number }>>(Prisma.sql`
          SELECT COUNT(*)::int AS cnt
          FROM "User" u
          WHERE u."role" = 'STUDENT'
            AND u."isTestAccount" = false
            AND u."deletedAt" IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM "ClassEnrollment" e WHERE e."studentId" = u."id"
            )
            ${statusSql}
            ${searchSql}
        `),
        prisma.$queryRaw<
          Array<{
            id: string;
            fullName: string;
            username: string;
            nickname: string | null;
            status: UserStatus;
            showOnLeaderboard: boolean;
          }>
        >(Prisma.sql`
          SELECT u."id", u."fullName", u."username", u."nickname", u."status", u."showOnLeaderboard"
          FROM "User" u
          WHERE u."role" = 'STUDENT'
            AND u."isTestAccount" = false
            AND u."deletedAt" IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM "ClassEnrollment" e WHERE e."studentId" = u."id"
            )
            ${statusSql}
            ${searchSql}
          ORDER BY u."username" ASC
          LIMIT ${pageSize} OFFSET ${offset}
        `),
      ]);

      const totalCount = Number(countRows[0]?.cnt ?? 0);
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
      const safePage = Math.min(requestedPage, totalPages);
      const safeOffset = (safePage - 1) * pageSize;
      const finalRaw =
        safePage === requestedPage
          ? pageRaw
          : await prisma.$queryRaw<
              Array<{
                id: string;
                fullName: string;
                username: string;
                nickname: string | null;
                status: UserStatus;
                showOnLeaderboard: boolean;
              }>
            >(Prisma.sql`
              SELECT u."id", u."fullName", u."username", u."nickname", u."status", u."showOnLeaderboard"
              FROM "User" u
              WHERE u."role" = 'STUDENT'
                AND u."isTestAccount" = false
                AND u."deletedAt" IS NULL
                AND NOT EXISTS (
                  SELECT 1 FROM "ClassEnrollment" e WHERE e."studentId" = u."id"
                )
                ${statusSql}
                ${searchSql}
              ORDER BY u."username" ASC
              LIMIT ${pageSize} OFFSET ${safeOffset}
            `);

      const statsMap = await fetchStatsForStudentIds(
        finalRaw.map((r) => r.id),
        viewerId,
        isAdmin
      );

      const rows: TeacherStudentPageRow[] = finalRaw.map((u, idx) => ({
        rowKey: `unenrolled:${u.id}`,
        id: u.id,
        classId: null,
        classCode: null,
        className: null,
        classMaxCapacity: null,
        canManage: true,
        fullName: u.fullName,
        username: u.username,
        nickname: u.nickname?.trim() || null,
        status: u.status,
        showOnLeaderboard: u.showOnLeaderboard,
        studentOrder: null,
        displayOrder: safeOffset + idx + 1,
        stats: statsMap.get(u.id) || EMPTY_STATS,
      }));

      return {
        rows,
        totalCount,
        page: safePage,
        pageSize,
        totalPages,
        pendingIdsOnPage: rows.filter((r) => r.status === "PENDING").map((r) => r.id),
      };
    }

    const orderSql =
      sort === "AVG_DESC"
        ? Prisma.sql`s."avgScore" DESC NULLS LAST, u."username" ASC`
        : sort === "AVG_ASC"
        ? Prisma.sql`s."avgScore" ASC NULLS LAST, u."username" ASC`
        : sort === "ATTEMPTS_DESC"
        ? Prisma.sql`COALESCE(s."attemptCount", 0) DESC, u."username" ASC`
        : Prisma.sql`u."username" ASC`;
    const bandSql = buildScoreBandSql(scoreBand);
    const offset = (requestedPage - 1) * pageSize;

    const raw = await prisma.$queryRaw<
      Array<{
        id: string;
        fullName: string;
        username: string;
        nickname: string | null;
        status: UserStatus;
        showOnLeaderboard: boolean;
        attemptCount: number;
        pendingEssayCount: number;
        avgScore: number | null;
        bestScore: number | null;
        lastSubmittedAt: Date | null;
        totalCount: number;
      }>
    >(Prisma.sql`
      WITH matched AS (
        SELECT u."id", u."fullName", u."username", u."nickname", u."status", u."showOnLeaderboard"
        FROM "User" u
        WHERE u."role" = 'STUDENT'
          AND u."isTestAccount" = false
          AND u."deletedAt" IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM "ClassEnrollment" e WHERE e."studentId" = u."id"
          )
          ${statusSql}
          ${searchSql}
      ),
      stats AS (
        SELECT
          a."studentId",
          COUNT(*)::int AS "attemptCount",
          COUNT(*) FILTER (
            WHERE a."essayGradingStatus" IS NOT NULL
              AND a."essayGradingStatus" <> 'TEACHER_FINALIZED'
          )::int AS "pendingEssayCount",
          ROUND(
            AVG(LEAST(10, GREATEST(0, a."score"))) FILTER (
              WHERE (a."essayGradingStatus" IS NULL OR a."essayGradingStatus" = 'TEACHER_FINALIZED')
                AND a."score" IS NOT NULL
            )::numeric,
            2
          )::double precision AS "avgScore",
          ROUND(
            MAX(LEAST(10, GREATEST(0, a."score"))) FILTER (
              WHERE (a."essayGradingStatus" IS NULL OR a."essayGradingStatus" = 'TEACHER_FINALIZED')
                AND a."score" IS NOT NULL
            )::numeric,
            2
          )::double precision AS "bestScore",
          MAX(a."submittedAt") AS "lastSubmittedAt"
        FROM "Attempt" a
        INNER JOIN matched m ON m."id" = a."studentId"
        WHERE a."deletedAt" IS NULL
          AND a."status" <> 'IN_PROGRESS'
        GROUP BY a."studentId"
      )
      SELECT
        u."id",
        u."fullName",
        u."username",
        u."nickname",
        u."status",
        u."showOnLeaderboard",
        COALESCE(s."attemptCount", 0)::int AS "attemptCount",
        COALESCE(s."pendingEssayCount", 0)::int AS "pendingEssayCount",
        s."avgScore",
        s."bestScore",
        s."lastSubmittedAt",
        COUNT(*) OVER()::int AS "totalCount"
      FROM matched u
      LEFT JOIN stats s ON s."studentId" = u."id"
      WHERE 1 = 1
        ${bandSql}
      ORDER BY ${orderSql}
      LIMIT ${pageSize} OFFSET ${offset}
    `);

    const totalCount = Number(raw[0]?.totalCount ?? 0);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(requestedPage, totalPages);
    const rows: TeacherStudentPageRow[] = raw.map((r, idx) => ({
      rowKey: `unenrolled:${r.id}`,
      id: r.id,
      classId: null,
      classCode: null,
      className: null,
      classMaxCapacity: null,
      canManage: true,
      fullName: r.fullName,
      username: r.username,
      nickname: r.nickname?.trim() || null,
      status: r.status,
      showOnLeaderboard: r.showOnLeaderboard,
      studentOrder: null,
      displayOrder: offset + idx + 1,
      stats: {
        attemptCount: Number(r.attemptCount) || 0,
        pendingEssayCount: Number(r.pendingEssayCount) || 0,
        avgScore: r.avgScore !== null ? Number(r.avgScore) : null,
        bestScore: r.bestScore !== null ? Number(r.bestScore) : null,
        lastSubmittedAt: r.lastSubmittedAt ? r.lastSubmittedAt.toISOString() : null,
      },
    }));

    return {
      rows,
      totalCount,
      page: safePage,
      pageSize,
      totalPages,
      pendingIdsOnPage: rows.filter((r) => r.status === "PENDING").map((r) => r.id),
    };
  }

  // Enrolled mode: "ALL" accessible classes or a specific classId
  const classScopeSql =
    scopeClassId !== "ALL"
      ? Prisma.sql`AND e."classId" = ${scopeClassId}`
      : Prisma.empty;
  const teacherClassSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`AND c."teacherId" = ${viewerId}`;

  if (!needsScoreJoin) {
    const offset = (requestedPage - 1) * pageSize;
    const [countRows, pageRaw] = await Promise.all([
      prisma.$queryRaw<Array<{ cnt: number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS cnt
        FROM "ClassEnrollment" e
        INNER JOIN "User" u ON u."id" = e."studentId"
        INNER JOIN "Class" c ON c."id" = e."classId"
        WHERE u."role" = 'STUDENT'
          AND u."isTestAccount" = false
          AND u."deletedAt" IS NULL
          AND e."approvalStatus" = 'APPROVED'
          ${teacherClassSql}
          ${classScopeSql}
          ${statusSql}
          ${searchSql}
      `),
      prisma.$queryRaw<
        Array<{
          id: string;
          classId: string;
          classCode: string;
          className: string;
          classMaxCapacity: number;
          teacherId: string | null;
          fullName: string;
          username: string;
          nickname: string | null;
          status: UserStatus;
          showOnLeaderboard: boolean;
          studentOrder: number | null;
        }>
      >(Prisma.sql`
        SELECT
          u."id",
          c."id" AS "classId",
          c."code" AS "classCode",
          c."name" AS "className",
          c."maxCapacity" AS "classMaxCapacity",
          c."teacherId" AS "teacherId",
          u."fullName",
          u."username",
          u."nickname",
          u."status",
          u."showOnLeaderboard",
          e."studentOrder"
        FROM "ClassEnrollment" e
        INNER JOIN "User" u ON u."id" = e."studentId"
        INNER JOIN "Class" c ON c."id" = e."classId"
        WHERE u."role" = 'STUDENT'
          AND u."isTestAccount" = false
          AND u."deletedAt" IS NULL
          AND e."approvalStatus" = 'APPROVED'
          ${teacherClassSql}
          ${classScopeSql}
          ${statusSql}
          ${searchSql}
        ORDER BY c."code" ASC, COALESCE(e."studentOrder", 2147483647) ASC, u."username" ASC
        LIMIT ${pageSize} OFFSET ${offset}
      `),
    ]);

    const totalCount = Number(countRows[0]?.cnt ?? 0);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(requestedPage, totalPages);
    const safeOffset = (safePage - 1) * pageSize;

    const finalRaw =
      safePage === requestedPage
        ? pageRaw
        : await prisma.$queryRaw<typeof pageRaw>(Prisma.sql`
            SELECT
              u."id",
              c."id" AS "classId",
              c."code" AS "classCode",
              c."name" AS "className",
              c."maxCapacity" AS "classMaxCapacity",
              c."teacherId" AS "teacherId",
              u."fullName",
              u."username",
              u."nickname",
              u."status",
              u."showOnLeaderboard",
              e."studentOrder"
            FROM "ClassEnrollment" e
            INNER JOIN "User" u ON u."id" = e."studentId"
            INNER JOIN "Class" c ON c."id" = e."classId"
            WHERE u."role" = 'STUDENT'
              AND u."isTestAccount" = false
              AND u."deletedAt" IS NULL
              AND e."approvalStatus" = 'APPROVED'
              ${teacherClassSql}
              ${classScopeSql}
              ${statusSql}
              ${searchSql}
            ORDER BY c."code" ASC, COALESCE(e."studentOrder", 2147483647) ASC, u."username" ASC
            LIMIT ${pageSize} OFFSET ${safeOffset}
          `);

    const statsMap = await fetchStatsForStudentIds(
      finalRaw.map((r) => r.id),
      viewerId,
      isAdmin
    );

    const rows: TeacherStudentPageRow[] = finalRaw.map((r, idx) => ({
      rowKey: `${r.classId}:${r.id}`,
      id: r.id,
      classId: r.classId,
      classCode: r.classCode,
      className: r.className,
      classMaxCapacity: r.classMaxCapacity,
      canManage: isAdmin || r.teacherId === viewerId,
      fullName: r.fullName,
      username: r.username,
      nickname: r.nickname?.trim() || null,
      status: r.status,
      showOnLeaderboard: r.showOnLeaderboard,
      studentOrder: r.studentOrder,
      displayOrder: r.studentOrder ?? safeOffset + idx + 1,
      stats: statsMap.get(r.id) || EMPTY_STATS,
    }));

    return {
      rows,
      totalCount,
      page: safePage,
      pageSize,
      totalPages,
      pendingIdsOnPage: Array.from(
        new Set(
          rows
            .filter((r) => r.canManage && r.status === "PENDING")
            .map((r) => r.id)
        )
      ),
    };
  }

  // Enrolled mode with scoreBand filter or score/attempts sorting (single SQL CTE + NULLS LAST, clamped to 0-10 scale)
  const teacherAttemptScope = buildTeacherAttemptScopeSql(viewerId, isAdmin);
  const bandSql = buildScoreBandSql(scoreBand);
  const orderSql =
    sort === "AVG_DESC"
      ? Prisma.sql`s."avgScore" DESC NULLS LAST, m."classCode" ASC, m."username" ASC`
      : sort === "AVG_ASC"
      ? Prisma.sql`s."avgScore" ASC NULLS LAST, m."classCode" ASC, m."username" ASC`
      : sort === "ATTEMPTS_DESC"
      ? Prisma.sql`COALESCE(s."attemptCount", 0) DESC, m."classCode" ASC, m."username" ASC`
      : Prisma.sql`m."classCode" ASC, COALESCE(m."studentOrder", 2147483647) ASC, m."username" ASC`;
  const offset = (requestedPage - 1) * pageSize;

  const raw = await prisma.$queryRaw<
    Array<{
      id: string;
      classId: string;
      classCode: string;
      className: string;
      classMaxCapacity: number;
      teacherId: string | null;
      fullName: string;
      username: string;
      nickname: string | null;
      status: UserStatus;
      showOnLeaderboard: boolean;
      studentOrder: number | null;
      attemptCount: number;
      pendingEssayCount: number;
      avgScore: number | null;
      bestScore: number | null;
      lastSubmittedAt: Date | null;
      totalCount: number;
    }>
  >(Prisma.sql`
    WITH matched AS (
      SELECT
        u."id",
        c."id" AS "classId",
        c."code" AS "classCode",
        c."name" AS "className",
        c."maxCapacity" AS "classMaxCapacity",
        c."teacherId" AS "teacherId",
        u."fullName",
        u."username",
        u."nickname",
        u."status",
        u."showOnLeaderboard",
        e."studentOrder"
      FROM "ClassEnrollment" e
      INNER JOIN "User" u ON u."id" = e."studentId"
      INNER JOIN "Class" c ON c."id" = e."classId"
      WHERE u."role" = 'STUDENT'
        AND u."isTestAccount" = false
        AND u."deletedAt" IS NULL
        AND e."approvalStatus" = 'APPROVED'
        ${teacherClassSql}
        ${classScopeSql}
        ${statusSql}
        ${searchSql}
    ),
    distinct_students AS (
      SELECT DISTINCT "id" FROM matched
    ),
    stats AS (
      SELECT
        a."studentId",
        COUNT(*)::int AS "attemptCount",
        COUNT(*) FILTER (
          WHERE a."essayGradingStatus" IS NOT NULL
            AND a."essayGradingStatus" <> 'TEACHER_FINALIZED'
        )::int AS "pendingEssayCount",
        ROUND(
          AVG(LEAST(10, GREATEST(0, a."score"))) FILTER (
            WHERE (a."essayGradingStatus" IS NULL OR a."essayGradingStatus" = 'TEACHER_FINALIZED')
              AND a."score" IS NOT NULL
          )::numeric,
          2
        )::double precision AS "avgScore",
        ROUND(
          MAX(LEAST(10, GREATEST(0, a."score"))) FILTER (
            WHERE (a."essayGradingStatus" IS NULL OR a."essayGradingStatus" = 'TEACHER_FINALIZED')
              AND a."score" IS NOT NULL
          )::numeric,
          2
        )::double precision AS "bestScore",
        MAX(a."submittedAt") AS "lastSubmittedAt"
      FROM "Attempt" a
      INNER JOIN distinct_students ds ON ds."id" = a."studentId"
      WHERE a."deletedAt" IS NULL
        AND a."status" <> 'IN_PROGRESS'
        ${teacherAttemptScope}
      GROUP BY a."studentId"
    )
    SELECT
      m."id",
      m."classId",
      m."classCode",
      m."className",
      m."classMaxCapacity",
      m."teacherId",
      m."fullName",
      m."username",
      m."nickname",
      m."status",
      m."showOnLeaderboard",
      m."studentOrder",
      COALESCE(s."attemptCount", 0)::int AS "attemptCount",
      COALESCE(s."pendingEssayCount", 0)::int AS "pendingEssayCount",
      s."avgScore",
      s."bestScore",
      s."lastSubmittedAt",
      COUNT(*) OVER()::int AS "totalCount"
    FROM matched m
    LEFT JOIN stats s ON s."studentId" = m."id"
    WHERE 1 = 1
      ${bandSql}
    ORDER BY ${orderSql}
    LIMIT ${pageSize} OFFSET ${offset}
  `);

  const totalCount = Number(raw[0]?.totalCount ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);
  const rows: TeacherStudentPageRow[] = raw.map((r, idx) => ({
    rowKey: `${r.classId}:${r.id}`,
    id: r.id,
    classId: r.classId,
    classCode: r.classCode,
    className: r.className,
    classMaxCapacity: r.classMaxCapacity,
    canManage: isAdmin || r.teacherId === viewerId,
    fullName: r.fullName,
    username: r.username,
    nickname: r.nickname?.trim() || null,
    status: r.status,
    showOnLeaderboard: r.showOnLeaderboard,
    studentOrder: r.studentOrder,
    displayOrder: r.studentOrder ?? offset + idx + 1,
    stats: {
      attemptCount: Number(r.attemptCount) || 0,
      pendingEssayCount: Number(r.pendingEssayCount) || 0,
      avgScore: r.avgScore !== null ? Number(r.avgScore) : null,
      bestScore: r.bestScore !== null ? Number(r.bestScore) : null,
      lastSubmittedAt: r.lastSubmittedAt ? r.lastSubmittedAt.toISOString() : null,
    },
  }));

  return {
    rows,
    totalCount,
    page: safePage,
    pageSize,
    totalPages,
    pendingIdsOnPage: Array.from(
      new Set(
        rows
          .filter((r) => r.canManage && r.status === "PENDING")
          .map((r) => r.id)
      )
    ),
  };
}
