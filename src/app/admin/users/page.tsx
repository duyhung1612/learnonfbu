import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import { AdminUsersClient } from "@/components/AdminUsersClient";
import { DefaultPasswordBanner } from "@/components/DefaultPasswordBanner";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";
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

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    role?: string;
    status?: string;
    classId?: string;
    tier?: string;
    online?: string;
    q?: string;
    page?: string;
  }>;
}) {
  const sevenDaysAgo = new Date(
    `${shiftVietnamDateKey(getTodayVietnamDateKey(), -6)}T00:00:00.000+07:00`
  );
  const [user, resolvedParams] = await Promise.all([
    requireRole(["ADMIN"]),
    searchParams,
  ]);

  const filters = parseAdminUsersFilters({
    role: resolvedParams.role,
    status: resolvedParams.status,
    classId: resolvedParams.classId,
    tier: resolvedParams.tier,
    online: resolvedParams.online,
    q: resolvedParams.q,
    page: resolvedParams.page,
    pageSize: USERS_PAGE_SIZE,
  });

  const [listResult, classes, recentResetLogs, roleBreakdown] = await Promise.all([
    queryAdminUsersList({
      ...filters,
      includePending: true,
    }),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        isOpen: true,
        teacherId: true,
        teacher: { select: { fullName: true } },
      },
    }),
    prisma.accessLog.findMany({
      where: {
        action: {
          in: [
            "PASSWORD_RESET_REQUEST",
            "PASSWORD_RESET_REQUEST_DONE",
            "PASSWORD_RESET_REQUEST_CANCELLED",
          ],
        },
        createdAt: { gte: sevenDaysAgo },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        userId: true,
        username: true,
        action: true,
        detail: true,
        createdAt: true,
      },
    }),
    Promise.all([
      prisma.user.count({
        where: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
      }),
      prisma.user.count({ where: { role: "STUDENT", status: "PENDING" } }),
      prisma.user.count({ where: { role: "STUDENT", status: "LOCKED" } }),
      prisma.user.count({ where: { role: "STUDENT", isTestAccount: true } }),
      prisma.user.count({ where: { role: "TEACHER" } }),
      prisma.user.count({ where: { role: "ADMIN" } }),
    ]),
  ]);

  const [
    activeStudentsCount,
    pendingStudentsCount,
    lockedStudentsCount,
    testStudentsCount,
    teachersTotalCount,
    adminsTotalCount,
  ] = roleBreakdown;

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

  const nowMs = Date.now();
  await prisma.user
    .update({
      where: { id: user.id },
      data: { lastActiveAt: new Date(nowMs), lastOfflineAt: null },
      select: { id: true },
    })
    .catch(() => null);

  const resetUsernamesUpper = new Set(resetUsernames.map((u) => u.toUpperCase()));
  const resetMatchedRaw =
    resetUserIds.length > 0 || resetUsernames.length > 0
      ? await prisma.user.findMany({
          where: {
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

  const serializedResetRequests = recentResetLogs.map((l) => {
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
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 overflow-x-hidden">
      <Navbar user={user} />
      <main className="mx-auto w-full min-w-0 max-w-[1640px] flex-1 px-3 py-8 sm:px-4 lg:px-5">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý tài khoản người dùng
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tổng <strong className="text-slate-900">{listResult.overallCount} tài khoản</strong>:{" "}
            {activeStudentsCount} SV hoạt động
            {pendingStudentsCount > 0 ? ` · ${pendingStudentsCount} SV chờ duyệt` : ""}
            {lockedStudentsCount > 0 ? ` · ${lockedStudentsCount} SV khóa` : ""}
            {testStudentsCount > 0 ? ` · ${testStudentsCount} TK test` : ""}
            {` · ${teachersTotalCount} GV · ${adminsTotalCount} QTV`}
          </p>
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
          initialClassFilter={filters.classId}
          initialTierFilter={filters.tier}
          initialOnlineFilter={filters.online}
          initialSearch={filters.q}
          page={listResult.page}
          totalPages={listResult.totalPages}
          totalUsersCount={listResult.totalCount}
          overallUsersCount={listResult.overallCount}
          pageSize={USERS_PAGE_SIZE}
          recentResetRequests={serializedResetRequests}
        />
      </main>
    </div>
  );
}
