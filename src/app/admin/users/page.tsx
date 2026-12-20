import Link from "next/link";
import { after } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { getCachedClassesLite } from "@/lib/shared-cached-queries";
import { buildPageMetadata } from "@/lib/seo";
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

  const [listResult, classes, recentResetLogs] = await Promise.all([
    queryAdminUsersList({
      ...filters,
      includePending: true,
    }),
    getCachedClassesLite(),
    prisma.accessLog.findMany({
      where: {
        action: "PASSWORD_RESET_REQUEST",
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
  ]);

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

  return (
    <div className="flex-1 flex flex-col bg-slate-50 overflow-x-hidden">
      <main className="mx-auto w-full min-w-0 max-w-[1640px] flex-1 px-3 pt-8 pb-24 sm:px-4 lg:px-5">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý tài khoản người dùng
          </h1>
          <Link
            href="/admin/approvals"
            className="inline-flex items-center justify-center rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-amber-700"
          >
            Mở Trung tâm Duyệt &amp; Kiểm tra nguồn →
          </Link>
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
