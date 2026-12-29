import { Prisma, Role, UserStatus } from "@prisma/client";
import {
  isEffectivePremium,
  isTempLockExpired,
  reconcileExpiredLockedUsers,
} from "@/lib/account-lifecycle";
import { getPrimaryAdminIds } from "@/lib/admin-protection";
import {
  getUserPurgeDate,
  getUserTrashDaysRemaining,
  purgeExpiredTrashedUsers,
} from "@/lib/user-trash";
import { prisma } from "@/lib/db/prisma";
import { ADMIN_USERS_NO_MAJOR_FILTER } from "@/lib/admin-user-shared";
import { ADMIN_ACTIONABLE_PENDING_USER_WHERE } from "@/lib/pending-orders-sql";
import {
  ADMIN_ONLINE_WINDOW_MS,
  isUserOnline,
  ONLINE_WINDOW_MS,
  sanitizePresencePath,
} from "@/lib/presence";

export { ADMIN_USERS_NO_MAJOR_FILTER };

export type AdminUsersRoleFilter = "" | "STUDENT" | "TEACHER" | "ADMIN";
export type AdminUsersStatusFilter =
  | ""
  | "ACTIVE"
  | "PENDING"
  | "LOCKED"
  | "REJECTED"
  | "TRASH";
export type AdminUsersTierFilter = "" | "premium" | "standard";
export type AdminUsersOnlineFilter = "" | "online" | "offline";

export interface AdminUserRow {
  id: string;
  fullName: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  major?: string | null;
  role: Role;
  status: UserStatus;
  isDefaultPassword: boolean;
  mustChangePassword?: boolean;
  isPremium?: boolean;
  premiumGrantedAt?: string | null;
  premiumExpiresAt?: string | null;
  lockedAt?: string | null;
  lockedUntil?: string | null;
  lockReason?: string | null;
  lockedById?: string | null;
  lockedByName?: string | null;
  isLockExpired?: boolean;
  deletedAt?: string | null;
  deletedById?: string | null;
  deletedByName?: string | null;
  deletedReason?: string | null;
  deletedOriginalUsername?: string | null;
  deletedOriginalEmail?: string | null;
  deletedOriginalPhone?: string | null;
  purgeAt?: string | null;
  trashDaysRemaining?: number | null;
  isPrimaryAdmin?: boolean;
  premiumBonusCoins?: number;
  adminBonusCoins?: number;
  isTestAccount?: boolean;
  showOnLeaderboard?: boolean;
  nickname?: string | null;
  isOnline?: boolean;
  lastActiveAt?: string | null;
  lastActivePath?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  enrollments: Array<{
    studentOrder?: number | null;
    class: { id: string; code: string; name: string };
  }>;
  managedClasses?: Array<{ id: string; code: string; name: string }>;
  _count: { attempts: number; createdExams: number };
}

export interface ParsedAdminUsersFilters {
  role: AdminUsersRoleFilter;
  status: AdminUsersStatusFilter;
  major: string;
  classId: string;
  tier: AdminUsersTierFilter;
  online: AdminUsersOnlineFilter;
  q: string;
  page: number;
  pageSize: number;
}

export const ADMIN_USERS_ROW_SELECT = {
  id: true,
  fullName: true,
  username: true,
  email: true,
  phone: true,
  major: true,
  role: true,
  status: true,
  isDefaultPassword: true,
  mustChangePassword: true,
  isPremium: true,
  premiumGrantedAt: true,
  premiumExpiresAt: true,
  lockedAt: true,
  lockedUntil: true,
  lockReason: true,
  lockedById: true,
  deletedAt: true,
  deletedById: true,
  deletedReason: true,
  deletedOriginalUsername: true,
  deletedOriginalEmail: true,
  deletedOriginalPhone: true,
  premiumBonusCoins: true,
  adminBonusCoins: true,
  isTestAccount: true,
  showOnLeaderboard: true,
  nickname: true,
  lastActiveAt: true,
  lastActivePath: true,
  lastOfflineAt: true,
  createdAt: true,
  approvedAt: true,
  enrollments: {
    select: {
      studentOrder: true,
      class: { select: { id: true, code: true, name: true } },
    },
  },
  managedClasses: {
    select: { id: true, code: true, name: true },
  },
  _count: {
    select: {
      attempts: { where: { deletedAt: null } },
      createdExams: true,
    },
  },
} as const;

type SelectedAdminUserRow = Prisma.UserGetPayload<{
  select: typeof ADMIN_USERS_ROW_SELECT;
}>;

export function parseAdminUsersFilters(input: {
  role?: string | null;
  status?: string | null;
  major?: string | null;
  classId?: string | null;
  tier?: string | null;
  online?: string | null;
  q?: string | null;
  page?: string | number | null;
  pageSize?: string | number | null;
}): ParsedAdminUsersFilters {
  const rawRole = (input.role || "").trim().toUpperCase();
  const role: AdminUsersRoleFilter =
    rawRole === "STUDENT" || rawRole === "TEACHER" || rawRole === "ADMIN"
      ? rawRole
      : "";

  const rawStatus = (input.status || "").trim().toUpperCase();
  const status: AdminUsersStatusFilter =
    rawStatus === "ACTIVE" ||
    rawStatus === "PENDING" ||
    rawStatus === "LOCKED" ||
    rawStatus === "REJECTED" ||
    rawStatus === "TRASH"
      ? rawStatus
      : "";

  const rawMajor = (input.major || "").trim();
  const major =
    rawMajor === ADMIN_USERS_NO_MAJOR_FILTER
      ? ADMIN_USERS_NO_MAJOR_FILTER
      : rawMajor.slice(0, 100);

  const classId = (input.classId || "").trim().slice(0, 80);

  const rawTier = (input.tier || "").trim().toLowerCase();
  const tier: AdminUsersTierFilter =
    rawTier === "premium" || rawTier === "standard" ? rawTier : "";

  const rawOnline = (input.online || "").trim().toLowerCase();
  const online: AdminUsersOnlineFilter =
    rawOnline === "online" || rawOnline === "offline" ? rawOnline : "";

  const q = (input.q || "").trim().slice(0, 120);

  const rawPage = Number(input.page);
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const rawPageSize = Number(input.pageSize);
  const pageSize =
    Number.isFinite(rawPageSize) && rawPageSize >= 1
      ? Math.min(100, Math.floor(rawPageSize))
      : 25;

  return {
    role,
    status,
    major,
    classId,
    tier,
    online,
    q,
    page,
    pageSize,
  };
}

export function normalizeAdminSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

export function buildBaseAdminUsersWhere(
  filters: Pick<
    ParsedAdminUsersFilters,
    "role" | "status" | "major" | "classId" | "tier" | "online"
  >,
  nowMs: number = Date.now()
): Prisma.UserWhereInput {
  const andConditions: Prisma.UserWhereInput[] = [];
  const nowDate = new Date(nowMs);

  if (filters.role) {
    andConditions.push({ role: filters.role });
  }
  if (filters.status === "TRASH") {
    andConditions.push({ deletedAt: { not: null } });
  } else {
    andConditions.push({ deletedAt: null });
    if (filters.status) {
      andConditions.push({ status: filters.status });
    }
  }
  if (filters.major === ADMIN_USERS_NO_MAJOR_FILTER) {
    andConditions.push({
      OR: [{ major: null }, { major: "" }],
    });
  } else if (filters.major) {
    andConditions.push({
      major: { equals: filters.major, mode: "insensitive" },
    });
  }
  if (filters.classId) {
    andConditions.push({
      OR: [
        { enrollments: { some: { classId: filters.classId } } },
        { managedClasses: { some: { id: filters.classId } } },
      ],
    });
  }
  if (filters.tier === "premium") {
    andConditions.push({
      isPremium: true,
      OR: [
        { premiumExpiresAt: null },
        { premiumExpiresAt: { gt: nowDate } },
      ],
    });
  } else if (filters.tier === "standard") {
    andConditions.push({
      OR: [
        { isPremium: false },
        {
          AND: [
            { premiumExpiresAt: { not: null } },
            { premiumExpiresAt: { lte: nowDate } },
          ],
        },
      ],
    });
  }

  if (filters.online === "online") {
    const regularCutoff = new Date(nowMs - ONLINE_WINDOW_MS);
    const adminCutoff = new Date(nowMs - ADMIN_ONLINE_WINDOW_MS);
    andConditions.push({
      lastOfflineAt: null,
      OR: [
        { role: "ADMIN", lastActiveAt: { gte: adminCutoff } },
        { role: { not: "ADMIN" }, lastActiveAt: { gte: regularCutoff } },
      ],
    });
  } else if (filters.online === "offline") {
    const regularCutoff = new Date(nowMs - ONLINE_WINDOW_MS);
    const adminCutoff = new Date(nowMs - ADMIN_ONLINE_WINDOW_MS);
    andConditions.push({
      OR: [
        { lastActiveAt: null },
        { lastOfflineAt: { not: null } },
        { role: "ADMIN", lastActiveAt: { lt: adminCutoff } },
        { role: { not: "ADMIN" }, lastActiveAt: { lt: regularCutoff } },
      ],
    });
  }

  return andConditions.length > 0 ? { AND: andConditions } : {};
}

export function serializeAdminUserRow(
  u: SelectedAdminUserRow,
  nowMs: number = Date.now(),
  extra?: {
    primaryAdminIds?: Set<string>;
    actorNameById?: Map<string, string>;
  }
): AdminUserRow {
  const nowDate = new Date(nowMs);
  const purgeDate = u.deletedAt ? getUserPurgeDate(u.deletedAt) : null;
  const trashDaysRemaining = u.deletedAt
    ? getUserTrashDaysRemaining(u.deletedAt, nowDate)
    : null;
  return {
    id: u.id,
    fullName: u.fullName,
    username: u.username,
    email: u.email,
    phone: u.phone,
    major: u.major,
    role: u.role,
    status: u.status,
    isDefaultPassword: u.isDefaultPassword,
    mustChangePassword: u.mustChangePassword,
    isPremium: isEffectivePremium(u, true, nowDate),
    premiumGrantedAt: u.premiumGrantedAt
      ? u.premiumGrantedAt.toISOString()
      : null,
    premiumExpiresAt: u.premiumExpiresAt
      ? u.premiumExpiresAt.toISOString()
      : null,
    lockedAt: u.lockedAt ? u.lockedAt.toISOString() : null,
    lockedUntil: u.lockedUntil ? u.lockedUntil.toISOString() : null,
    lockReason: u.lockReason ?? null,
    lockedById: u.lockedById ?? null,
    lockedByName: u.lockedById
      ? extra?.actorNameById?.get(u.lockedById) ?? null
      : null,
    isLockExpired: isTempLockExpired(u, nowDate),
    deletedAt: u.deletedAt ? u.deletedAt.toISOString() : null,
    deletedById: u.deletedById ?? null,
    deletedByName: u.deletedById
      ? extra?.actorNameById?.get(u.deletedById) ?? null
      : null,
    deletedReason: u.deletedReason ?? null,
    deletedOriginalUsername: u.deletedOriginalUsername ?? null,
    deletedOriginalEmail: u.deletedOriginalEmail ?? null,
    deletedOriginalPhone: u.deletedOriginalPhone ?? null,
    purgeAt: purgeDate ? purgeDate.toISOString() : null,
    trashDaysRemaining,
    isPrimaryAdmin: Boolean(
      u.role === "ADMIN" && extra?.primaryAdminIds?.has(u.id)
    ),
    premiumBonusCoins: u.premiumBonusCoins,
    adminBonusCoins: u.adminBonusCoins,
    isTestAccount: u.isTestAccount,
    showOnLeaderboard: u.showOnLeaderboard,
    nickname: u.nickname?.trim() || null,
    isOnline: isUserOnline(u.lastActiveAt, u.lastOfflineAt, nowMs, u.role),
    lastActiveAt: u.lastActiveAt ? u.lastActiveAt.toISOString() : null,
    lastActivePath: sanitizePresencePath(u.lastActivePath),
    createdAt: u.createdAt.toISOString(),
    approvedAt: u.approvedAt ? u.approvedAt.toISOString() : null,
    enrollments: u.enrollments,
    managedClasses: u.managedClasses,
    _count: u._count,
  };
}

export function matchesAdminUserQuery(
  candidate: {
    fullName: string;
    username: string;
    email: string | null;
    phone: string | null;
    major: string | null;
    enrollments: Array<{ class: { code: string; name: string } }>;
    managedClasses: Array<{ code: string; name: string }>;
  },
  normalizedQuery: string,
  digitQuery: string
): boolean {
  const haystack = normalizeAdminSearchText(
    [
      candidate.fullName,
      candidate.username,
      candidate.email || "",
      candidate.phone || "",
      candidate.major || "",
      ...candidate.enrollments.map((e) => `${e.class.code} ${e.class.name}`),
      ...candidate.managedClasses.map((c) => `${c.code} ${c.name}`),
    ].join(" ")
  );

  if (haystack.includes(normalizedQuery)) {
    return true;
  }

  if (digitQuery.length >= 3 && candidate.phone) {
    const phoneDigits = candidate.phone.replace(/\D/g, "");
    if (phoneDigits.includes(digitQuery)) {
      return true;
    }
  }

  return false;
}

export function extractPhoneSearchDigits(rawQuery: string): string {
  const trimmed = rawQuery.trim();
  if (!trimmed || !/^[+\d\s.()-]+$/.test(trimmed)) {
    return "";
  }
  return trimmed.replace(/\D/g, "");
}

const VI_ACCENT_SRC =
  "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ";
const VI_ACCENT_DST =
  "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd";

function sqlFoldVietnamese(expr: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`translate(lower(COALESCE(${expr}, '')), ${VI_ACCENT_SRC}, ${VI_ACCENT_DST})`;
}

function buildSqlBaseConditions(
  filters: Pick<
    ParsedAdminUsersFilters,
    "role" | "status" | "major" | "classId" | "tier" | "online"
  >,
  nowMs: number
): Prisma.Sql[] {
  const conds: Prisma.Sql[] = [];
  const nowDate = new Date(nowMs);
  if (filters.role) {
    conds.push(Prisma.sql`u."role" = ${filters.role}::"Role"`);
  }
  if (filters.status === "TRASH") {
    conds.push(Prisma.sql`u."deletedAt" IS NOT NULL`);
  } else {
    conds.push(Prisma.sql`u."deletedAt" IS NULL`);
    if (filters.status) {
      conds.push(Prisma.sql`u."status" = ${filters.status}::"UserStatus"`);
    }
  }
  if (filters.major === ADMIN_USERS_NO_MAJOR_FILTER) {
    conds.push(Prisma.sql`(u."major" IS NULL OR btrim(u."major") = '')`);
  } else if (filters.major) {
    conds.push(
      Prisma.sql`lower(btrim(COALESCE(u."major", ''))) = lower(${filters.major})`
    );
  }
  if (filters.classId) {
    conds.push(Prisma.sql`(
      EXISTS (
        SELECT 1 FROM "ClassEnrollment" ce
        WHERE ce."studentId" = u."id" AND ce."classId" = ${filters.classId}
      )
      OR EXISTS (
        SELECT 1 FROM "Class" mc
        WHERE mc."teacherId" = u."id" AND mc."id" = ${filters.classId}
      )
    )`);
  }
  if (filters.tier === "premium") {
    conds.push(
      Prisma.sql`(u."isPremium" = true AND (u."premiumExpiresAt" IS NULL OR u."premiumExpiresAt" > ${nowDate}))`
    );
  } else if (filters.tier === "standard") {
    conds.push(
      Prisma.sql`(u."isPremium" = false OR (u."premiumExpiresAt" IS NOT NULL AND u."premiumExpiresAt" <= ${nowDate}))`
    );
  }

  if (filters.online === "online") {
    const regularCutoff = new Date(nowMs - ONLINE_WINDOW_MS);
    const adminCutoff = new Date(nowMs - ADMIN_ONLINE_WINDOW_MS);
    conds.push(Prisma.sql`(
      u."lastOfflineAt" IS NULL
      AND (
        (u."role" = 'ADMIN'::"Role" AND u."lastActiveAt" >= ${adminCutoff})
        OR (u."role" <> 'ADMIN'::"Role" AND u."lastActiveAt" >= ${regularCutoff})
      )
    )`);
  } else if (filters.online === "offline") {
    const regularCutoff = new Date(nowMs - ONLINE_WINDOW_MS);
    const adminCutoff = new Date(nowMs - ADMIN_ONLINE_WINDOW_MS);
    conds.push(Prisma.sql`(
      u."lastActiveAt" IS NULL
      OR u."lastOfflineAt" IS NOT NULL
      OR (u."role" = 'ADMIN'::"Role" AND u."lastActiveAt" < ${adminCutoff})
      OR (u."role" <> 'ADMIN'::"Role" AND u."lastActiveAt" < ${regularCutoff})
    )`);
  }
  return conds;
}

async function resolveActorNamesMap(
  rows: SelectedAdminUserRow[]
): Promise<Map<string, string>> {
  const actorIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.lockedById, r.deletedById])
        .filter((id): id is string => Boolean(id))
    )
  );
  if (actorIds.length === 0) return new Map();
  const actors = await prisma.user.findMany({
    where: { id: { in: actorIds } },
    select: {
      id: true,
      fullName: true,
      username: true,
      deletedOriginalUsername: true,
    },
  });
  return new Map(
    actors.map((a) => [
      a.id,
      `${a.fullName} (${a.deletedOriginalUsername || a.username})`,
    ])
  );
}

export async function queryAdminUsersList(
  filters: ParsedAdminUsersFilters & { includePending?: boolean }
): Promise<{
  users: AdminUserRow[];
  pendingUsers: AdminUserRow[];
  totalCount: number;
  overallCount: number;
  trashCount: number;
  page: number;
  totalPages: number;
  pageSize: number;
}> {
  const nowDate = new Date();
  // Tự mở khóa ngay các tài khoản đã hết thời hạn khóa (truy vấn theo composite index <1ms)
  await reconcileExpiredLockedUsers(nowDate).catch(() => 0);
  if (filters.status === "TRASH") {
    await purgeExpiredTrashedUsers({ now: nowDate }).catch(() => null);
  }

  const nowMs = nowDate.getTime();
  const baseWhere = buildBaseAdminUsersWhere(filters, nowMs);
  const normalizedQuery = normalizeAdminSearchText(filters.q);
  const digitQuery = extractPhoneSearchDigits(filters.q);

  const [overallCount, trashCount, pendingRaw, primaryAdminIds] = await Promise.all([
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.user.count({ where: { deletedAt: { not: null } } }),
    filters.includePending
      ? prisma.user.findMany({
          where: ADMIN_ACTIONABLE_PENDING_USER_WHERE,
          orderBy: { createdAt: "desc" },
          select: ADMIN_USERS_ROW_SELECT,
        })
      : Promise.resolve([] as SelectedAdminUserRow[]),
    getPrimaryAdminIds(),
  ]);

  const pendingUsers = pendingRaw.map((u) =>
    serializeAdminUserRow(u, nowMs, { primaryAdminIds })
  );

  if (!normalizedQuery) {
    const totalCount = await prisma.user.count({ where: baseWhere });
    const totalPages = Math.max(1, Math.ceil(totalCount / filters.pageSize));
    const safePage = Math.min(filters.page, totalPages);

    const rows = await prisma.user.findMany({
      where: baseWhere,
      orderBy:
        filters.status === "TRASH"
          ? [{ deletedAt: "desc" }]
          : [{ role: "asc" }, { createdAt: "desc" }],
      skip: (safePage - 1) * filters.pageSize,
      take: filters.pageSize,
      select: ADMIN_USERS_ROW_SELECT,
    });
    const actorNameById = await resolveActorNamesMap(rows);

    return {
      users: rows.map((u) =>
        serializeAdminUserRow(u, nowMs, { primaryAdminIds, actorNameById })
      ),
      pendingUsers,
      totalCount,
      overallCount,
      trashCount,
      page: safePage,
      totalPages,
      pageSize: filters.pageSize,
    };
  }

  // Tìm kiếm trực tiếp trên TOÀN BỘ bảng User trong PostgreSQL (không bị cắt ở 500 hay 2000 người đầu)
  const sqlBaseConds = buildSqlBaseConditions(filters, nowMs);
  const baseClause =
    sqlBaseConds.length > 0
      ? Prisma.sql`AND ${Prisma.join(sqlBaseConds, " AND ")}`
      : Prisma.empty;

  const isSingleTokenQuery = Boolean(normalizedQuery) && !/\s/.test(normalizedQuery);
  const exactMatches = isSingleTokenQuery
    ? await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT u."id"
        FROM "User" u
        WHERE (
          ${sqlFoldVietnamese(Prisma.sql`u."username"`)} = ${normalizedQuery}
          OR ${sqlFoldVietnamese(Prisma.sql`u."deletedOriginalUsername"`)} = ${normalizedQuery}
        )
        ${baseClause}
        ORDER BY u."role" ASC, u."createdAt" DESC
        LIMIT 50
      `
    : [];

  let totalCount = 0;
  let safePage = 1;
  let totalPages = 1;
  let pageIds: string[] = [];

  if (exactMatches.length > 0) {
    totalCount = exactMatches.length;
    totalPages = Math.max(1, Math.ceil(totalCount / filters.pageSize));
    safePage = Math.min(filters.page, totalPages);
    const startIdx = (safePage - 1) * filters.pageSize;
    pageIds = exactMatches
      .slice(startIdx, startIdx + filters.pageSize)
      .map((r) => r.id);
  } else {
    const likePattern = `%${normalizedQuery.replace(/[\\%_]/g, "\\$&")}%`;
    const phoneCond =
      digitQuery.length >= 3
        ? Prisma.sql`OR regexp_replace(COALESCE(u."phone", ''), '[^0-9]', '', 'g') LIKE ${`%${digitQuery}%`} OR regexp_replace(COALESCE(u."deletedOriginalPhone", ''), '[^0-9]', '', 'g') LIKE ${`%${digitQuery}%`}`
        : Prisma.empty;

    const searchCond = Prisma.sql`(
      ${sqlFoldVietnamese(Prisma.sql`u."fullName"`)} LIKE ${likePattern} ESCAPE '\\'
      OR ${sqlFoldVietnamese(Prisma.sql`u."username"`)} LIKE ${likePattern} ESCAPE '\\'
      OR ${sqlFoldVietnamese(Prisma.sql`u."deletedOriginalUsername"`)} LIKE ${likePattern} ESCAPE '\\'
      OR ${sqlFoldVietnamese(Prisma.sql`u."email"`)} LIKE ${likePattern} ESCAPE '\\'
      OR ${sqlFoldVietnamese(Prisma.sql`u."deletedOriginalEmail"`)} LIKE ${likePattern} ESCAPE '\\'
      OR ${sqlFoldVietnamese(Prisma.sql`u."phone"`)} LIKE ${likePattern} ESCAPE '\\'
      OR ${sqlFoldVietnamese(Prisma.sql`u."deletedOriginalPhone"`)} LIKE ${likePattern} ESCAPE '\\'
      OR ${sqlFoldVietnamese(Prisma.sql`u."major"`)} LIKE ${likePattern} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM "ClassEnrollment" ce
        JOIN "Class" c ON c."id" = ce."classId"
        WHERE ce."studentId" = u."id"
          AND (
            ${sqlFoldVietnamese(Prisma.sql`c."code"`)} LIKE ${likePattern} ESCAPE '\\'
            OR ${sqlFoldVietnamese(Prisma.sql`c."name"`)} LIKE ${likePattern} ESCAPE '\\'
          )
      )
      OR EXISTS (
        SELECT 1
        FROM "Class" mc
        WHERE mc."teacherId" = u."id"
          AND (
            ${sqlFoldVietnamese(Prisma.sql`mc."code"`)} LIKE ${likePattern} ESCAPE '\\'
            OR ${sqlFoldVietnamese(Prisma.sql`mc."name"`)} LIKE ${likePattern} ESCAPE '\\'
          )
      )
      ${phoneCond}
    )`;

    const countRows = await prisma.$queryRaw<Array<{ total: number }>>`
      SELECT COUNT(*)::int AS "total"
      FROM "User" u
      WHERE ${searchCond}
      ${baseClause}
    `;
    totalCount = Number(countRows[0]?.total) || 0;
    totalPages = Math.max(1, Math.ceil(totalCount / filters.pageSize));
    safePage = Math.min(filters.page, totalPages);
    const offset = (safePage - 1) * filters.pageSize;

    if (totalCount > 0) {
      const idRows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT u."id"
        FROM "User" u
        WHERE ${searchCond}
        ${baseClause}
        ORDER BY u."role" ASC, u."createdAt" DESC
        LIMIT ${filters.pageSize}
        OFFSET ${offset}
      `;
      pageIds = idRows.map((r) => r.id);
    }
  }

  if (pageIds.length === 0) {
    return {
      users: [],
      pendingUsers,
      totalCount,
      overallCount,
      trashCount,
      page: safePage,
      totalPages,
      pageSize: filters.pageSize,
    };
  }

  const pageRows = await prisma.user.findMany({
    where: { id: { in: pageIds } },
    select: ADMIN_USERS_ROW_SELECT,
  });

  const rowMap = new Map(pageRows.map((row) => [row.id, row]));
  const orderedRows = pageIds
    .map((id) => rowMap.get(id))
    .filter((row): row is SelectedAdminUserRow => Boolean(row));
  const actorNameById = await resolveActorNamesMap(orderedRows);

  return {
    users: orderedRows.map((u) =>
      serializeAdminUserRow(u, nowMs, { primaryAdminIds, actorNameById })
    ),
    pendingUsers,
    totalCount,
    overallCount,
    trashCount,
    page: safePage,
    totalPages,
    pageSize: filters.pageSize,
  };
}
