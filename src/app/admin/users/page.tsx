import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { AdminUsersClient, type AdminUserRow } from "@/components/AdminUsersClient";
import { DefaultPasswordBanner } from "@/components/DefaultPasswordBanner";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";

export const dynamic = "force-dynamic";

const USERS_PAGE_SIZE = 25;

const USER_ROW_SELECT = {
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
  premiumBonusCoins: true,
  adminBonusCoins: true,
  isTestAccount: true,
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

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    role?: string;
    status?: string;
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

  const initialRoleFilter =
    resolvedParams.role === "STUDENT" ||
    resolvedParams.role === "TEACHER" ||
    resolvedParams.role === "ADMIN"
      ? resolvedParams.role
      : "";
  const initialStatusFilter =
    resolvedParams.status === "PENDING" ||
    resolvedParams.status === "ACTIVE" ||
    resolvedParams.status === "LOCKED"
      ? resolvedParams.status
      : "";
  const q = (resolvedParams.q || "").trim();

  const rawPage = Number(resolvedParams.page);
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const where: Prisma.UserWhereInput = {
    ...(initialRoleFilter ? { role: initialRoleFilter } : {}),
    ...(initialStatusFilter ? { status: initialStatusFilter } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" } },
            { username: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
            { major: { contains: q, mode: "insensitive" } },
            {
              enrollments: {
                some: { class: { code: { contains: q, mode: "insensitive" } } },
              },
            },
            {
              managedClasses: {
                some: { code: { contains: q, mode: "insensitive" } },
              },
            },
          ],
        }
      : {}),
  };

  const [totalUsersCount, pendingUsersRaw, classes, recentResetLogs] =
    await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where: { status: "PENDING" },
        orderBy: { createdAt: "desc" },
        select: USER_ROW_SELECT,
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
          action: "PASSWORD_RESET_REQUEST",
          createdAt: { gte: sevenDaysAgo },
        },
        orderBy: { createdAt: "desc" },
        take: 15,
        select: {
          id: true,
          userId: true,
          username: true,
          detail: true,
          createdAt: true,
        },
      }),
    ]);

  const totalPages = Math.max(1, Math.ceil(totalUsersCount / USERS_PAGE_SIZE));
  const safePage = Math.min(requestedPage, totalPages);

  const resetUserIds = Array.from(
    new Set(recentResetLogs.map((l) => l.userId).filter((id): id is string => Boolean(id)))
  );
  const resetUsernames = Array.from(
    new Set(recentResetLogs.map((l) => l.username).filter((u): u is string => Boolean(u)))
  );

  const [pagedUsersRaw, resetMatchedRaw] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
      skip: (safePage - 1) * USERS_PAGE_SIZE,
      take: USERS_PAGE_SIZE,
      select: USER_ROW_SELECT,
    }),
    resetUserIds.length > 0 || resetUsernames.length > 0
      ? prisma.user.findMany({
          where: {
            OR: [
              ...(resetUserIds.length > 0 ? [{ id: { in: resetUserIds } }] : []),
              ...(resetUsernames.length > 0
                ? [{ username: { in: resetUsernames } }]
                : []),
            ],
          },
          select: USER_ROW_SELECT,
        })
      : Promise.resolve([]),
  ]);

  const serializeRow = (u: (typeof pagedUsersRaw)[number]): AdminUserRow => ({
    ...u,
    createdAt: u.createdAt.toISOString(),
    approvedAt: u.approvedAt ? u.approvedAt.toISOString() : null,
  });

  const serializedUsers = pagedUsersRaw.map(serializeRow);
  const serializedPendingUsers = pendingUsersRaw.map(serializeRow);
  const resetMatchedUsers = resetMatchedRaw.map(serializeRow);

  const serializedResetRequests = recentResetLogs.map((l) => {
    const matchedUser =
      (l.userId
        ? resetMatchedUsers.find((u) => u.id === l.userId)
        : undefined) ||
      resetMatchedUsers.find((u) => u.username === l.username) ||
      null;
    return {
      id: l.id,
      userId: l.userId,
      username: l.username || "—",
      detail: l.detail || "Yêu cầu cấp lại mật khẩu",
      createdAt: l.createdAt.toISOString(),
      matchedUser,
    };
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý tài khoản người dùng
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tạo tài khoản lẻ hoặc import hàng loạt bằng Excel/CSV; khóa/mở tài
            khoản và đặt lại mật khẩu khi sinh viên quên.
          </p>
        </div>

        {user.isDefaultPassword && <DefaultPasswordBanner className="mb-6" />}

        <AdminUsersClient
          initialUsers={serializedUsers}
          pendingUsers={serializedPendingUsers}
          classes={classes.map((c) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            isOpen: c.isOpen,
            teacherId: c.teacherId,
            teacherName: c.teacher?.fullName ?? null,
          }))}
          currentAdminId={user.id}
          initialRoleFilter={initialRoleFilter}
          initialStatusFilter={initialStatusFilter}
          initialSearch={q}
          page={safePage}
          totalPages={totalPages}
          totalUsersCount={totalUsersCount}
          pageSize={USERS_PAGE_SIZE}
          recentResetRequests={serializedResetRequests}
        />
      </main>
    </div>
  );
}
