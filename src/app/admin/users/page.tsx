import { after } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { getCachedClassesLite } from "@/lib/shared-cached-queries";
import { buildPageMetadata } from "@/lib/seo";
import { AdminUsersClient } from "@/components/AdminUsersClient";
import { BellSummarySync } from "@/components/BellSummarySync";
import { DefaultPasswordBanner } from "@/components/DefaultPasswordBanner";
import {
  buildLiveBellSummaryFromWorkCounts,
  queryAdminWorkCounts,
} from "@/lib/layout-request-cache";
import {
  AUTO_PASSWORD_RESET_DETAIL_PREFIX,
  getPendingPasswordResetSince,
} from "@/lib/pending-orders-sql";
import { FBU_MAJOR_OPTIONS } from "@/lib/admin-user-shared";
import {
  ADMIN_USERS_ROW_SELECT,
  parseAdminUsersFilters,
  queryAdminUsersList,
  serializeAdminUserRow,
} from "@/lib/admin-users-query";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Quản lý Tài khoản",
  description: "Quản lý tài khoản sinh viên, giảng viên và duyệt tài khoản mới.",
  canonicalPath: "/admin/users",
  noIndex: true,
});

const USERS_PAGE_SIZE = 25;

function getServerNowMs(): number {
  return new Date().getTime();
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    role?: string;
    status?: string;
    major?: string;
    classId?: string;
    tier?: string;
    online?: string;
    q?: string;
    highlightUser?: string;
    page?: string;
  }>;
}) {
  const sevenDaysAgo = getPendingPasswordResetSince();
  const [user, resolvedParams] = await Promise.all([
    requireRole(["ADMIN"]),
    searchParams,
  ]);

  const filters = parseAdminUsersFilters({
    role: resolvedParams.role,
    status: resolvedParams.status,
    major: resolvedParams.major,
    classId: resolvedParams.classId,
    tier: resolvedParams.tier,
    online: resolvedParams.online,
    q: resolvedParams.q,
    page: resolvedParams.page,
    pageSize: USERS_PAGE_SIZE,
  });

  const [listResult, classes, recentResetLogs, distinctMajorRows, workCounts] = await Promise.all([
    queryAdminUsersList({
      ...filters,
      includePending: true,
    }),
    getCachedClassesLite(),
    prisma.accessLog.findMany({
      where: {
        action: "PASSWORD_RESET_REQUEST",
        createdAt: { gte: sevenDaysAgo },
        NOT: {
          detail: { startsWith: AUTO_PASSWORD_RESET_DETAIL_PREFIX },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        userId: true,
        username: true,
        action: true,
        detail: true,
        createdAt: true,
      },
    }),
    prisma.user.findMany({
      where: { major: { not: null }, deletedAt: null },
      distinct: ["major"],
      select: { major: true },
    }),
    queryAdminWorkCounts().catch(() => null),
  ]);

  const seenMajors = new Set<string>();
  const majorOptions: string[] = [];
  for (const item of FBU_MAJOR_OPTIONS) {
    const key = item.trim().toLowerCase();
    if (!seenMajors.has(key)) {
      seenMajors.add(key);
      majorOptions.push(item);
    }
  }
  const extraMajors: string[] = [];
  for (const row of distinctMajorRows) {
    const val = (row.major || "").trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (!seenMajors.has(key)) {
      seenMajors.add(key);
      extraMajors.push(val);
    }
  }
  extraMajors.sort((a, b) => a.localeCompare(b, "vi"));
  majorOptions.push(...extraMajors);

  const resetUserIds = Array.from(
    new Set(
      recentResetLogs
        .map((l) => l.userId)
        .filter((id): id is string => Boolean(id))
    )
  );
  const resetUsernames = Array.from(
    new Set(
      recentResetLogs
        .map((l) => l.username)
        .filter((u): u is string => Boolean(u))
    )
  );

  const nowMs = getServerNowMs();
  const fiveMinAgo = new Date(nowMs - 5 * 60 * 1000);
  const touchAdmin = () =>
    prisma.user
      .updateMany({
        where: {
          id: user.id,
          OR: [
            { lastActiveAt: null },
            { lastOfflineAt: { not: null } },
            { lastActiveAt: { lt: fiveMinAgo } },
          ],
        },
        data: { lastActiveAt: new Date(nowMs), lastOfflineAt: null },
      })
      .catch(() => null);
  try {
    after(touchAdmin);
  } catch {
    void touchAdmin();
  }

  const resetUsernamesUpper = new Set(resetUsernames.map((u) => u.toUpperCase()));
  const resetMatchedRaw =
    resetUserIds.length > 0 || resetUsernames.length > 0
      ? await prisma.user.findMany({
          where: {
            deletedAt: null,
            OR: [
              ...(resetUserIds.length > 0 ? [{ id: { in: resetUserIds } }] : []),
              ...(resetUsernames.length > 0
                ? [{ username: { in: Array.from(new Set([...resetUsernames, ...resetUsernamesUpper])) } }]
                : []),
            ],
          },
          select: ADMIN_USERS_ROW_SELECT,
        })
      : [];

  const resetMatchedUsers = resetMatchedRaw.map((u) =>
    serializeAdminUserRow(u, nowMs)
  );

  const serializedResetRequests = recentResetLogs
    .map((l) => {
      const logUsernameUpper = (l.username || "").trim().toUpperCase();
      const matchedUser =
        (l.userId
          ? resetMatchedUsers.find((u) => u.id === l.userId)
          : undefined) ||
        resetMatchedUsers.find(
          (u) => u.username.toUpperCase() === logUsernameUpper
        ) ||
        null;
      const isAutoSentDetail = (l.detail || "").startsWith(
        "Đã tự động sinh mật khẩu tạm"
      );
      const requestStatus: "PENDING" | "COMPLETED" | "CANCELLED" =
        l.action === "PASSWORD_RESET_REQUEST_DONE" || isAutoSentDetail
          ? "COMPLETED"
          : l.action === "PASSWORD_RESET_REQUEST_CANCELLED"
          ? "CANCELLED"
          : "PENDING";
      return {
        id: l.id,
        userId: l.userId,
        username: l.username || "—",
        detail: l.detail || "Yêu cầu cấp lại mật khẩu",
        createdAt: l.createdAt.toISOString(),
        requestStatus,
        matchedUser,
      };
    })
    .filter((r) => r.requestStatus === "PENDING");

  const bellSyncSummary = workCounts
    ? buildLiveBellSummaryFromWorkCounts(
        "ADMIN",
        {
          ...workCounts,
          pendingUsers: listResult.pendingUsers.length,
          pendingPasswordResets: serializedResetRequests.length,
        },
        nowMs
      )
    : null;

  return (
    <div className="flex-1 flex flex-col bg-slate-50 overflow-x-hidden">
      <BellSummarySync summary={bellSyncSummary} />
      <main className="mx-auto w-full min-w-0 max-w-[1640px] flex-1 px-3 pt-8 pb-24 sm:px-4 lg:px-5">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý tài khoản người dùng
          </h1>
        </div>

        {user.isDefaultPassword && <DefaultPasswordBanner className="mb-6" />}

        <AdminUsersClient
          initialUsers={listResult.users}
          pendingUsers={listResult.pendingUsers}
          classes={classes.map((c) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            isOpen: c.isOpen,
            teacherId: c.teacherId,
            teacherName: c.teacher?.fullName ?? null,
          }))}
          currentAdminId={user.id}
          initialRoleFilter={filters.role}
          initialStatusFilter={filters.status}
          initialMajorFilter={filters.major}
          majorOptions={majorOptions}
          initialClassFilter={filters.classId}
          initialTierFilter={filters.tier}
          initialOnlineFilter={filters.online}
          initialSearch={filters.q}
          highlightUser={resolvedParams.highlightUser || ""}
          page={listResult.page}
          totalPages={listResult.totalPages}
          totalUsersCount={listResult.totalCount}
          overallUsersCount={listResult.overallCount}
          trashCount={listResult.trashCount}
          pageSize={USERS_PAGE_SIZE}
          recentResetRequests={serializedResetRequests}
        />
      </main>
    </div>
  );
}
