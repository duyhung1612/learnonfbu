import Link from "next/link";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import {
  formatAccessLogActionLabel,
  formatAccessLogDetail,
} from "@/lib/access-log-labels";
import { DefaultPasswordBanner } from "@/components/DefaultPasswordBanner";
import { PageFadeIn } from "@/components/MotionPrimitives";
import { DashboardStatCard } from "@/components/DashboardStatCard";
import { DeferredAdminDashboardCharts } from "@/components/DeferredAdminDashboardCharts";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";
import { type AdminDashboardAnalyticsData } from "@/lib/admin-dashboard-analytics";
import { loadAdminDashboardRangeData } from "@/lib/admin-dashboard-server";
import { getTestAccountStatsSummaryRealtime } from "@/lib/test-account-stats";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import { AdminRecentLogsSection } from "@/components/AdminRecentLogsSection";
import {
  getActionablePendingOrderCondSql,
  getStandalonePendingEnrollmentCondSql,
} from "@/lib/pending-orders-sql";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tổng quan Quản trị",
  description: "Bảng điều khiển Quản trị viên Learn on FBU.",
  canonicalPath: "/admin",
  noIndex: true,
});

export default async function AdminDashboardPage() {
  const user = await requireRole(["ADMIN"]);
  const todayKey = getTodayVietnamDateKey();
  const default7dFrom = shiftVietnamDateKey(todayKey, -6);

  const [
    studentStatusGroups,
    teacherCount,
    classCount,
    publicClassCount,
    examCount,
    attemptCount,
    recentLogs,
    defaultRange,
    pendingApprovalStatsRaw,
    testSummary,
  ] = await Promise.all([
    prisma.user.groupBy({
      by: ["status"],
      where: { role: "STUDENT", isTestAccount: false, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.user.count({ where: { role: "TEACHER", status: "ACTIVE", deletedAt: null } }),
    prisma.class.count(),
    prisma.class.count({
      where: {
        isOpen: true,
        OR: [
          { materials: { some: { isVisible: true } } },
          {
            examAssignments: {
              some: {
                exam: {
                  deletedAt: null,
                  status: { in: ["PUBLISHED", "CLOSED"] },
                },
              },
            },
          },
        ],
      },
    }),
    prisma.exam.count({ where: { deletedAt: null } }),
    prisma.attempt.count({
      where: {
        deletedAt: null,
        status: { not: "IN_PROGRESS" },
        exam: { deletedAt: null },
        student: { isTestAccount: false, deletedAt: null },
      },
    }),
    prisma.accessLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        createdAt: true,
        username: true,
        action: true,
        detail: true,
        ipAddress: true,
      },
    }),
    loadAdminDashboardRangeData({
      userId: user.id,
      fromKey: default7dFrom,
      toKey: todayKey,
    }),
    prisma
      .$queryRaw<
        Array<{
          pendingEnrollments: number;
          pendingApprovalOrders: number;
        }>
      >(Prisma.sql`
        SELECT
          (
            SELECT COUNT(*)::int
            FROM "ClassEnrollment" ce
            INNER JOIN "User" u ON u."id" = ce."studentId"
            WHERE ${getStandalonePendingEnrollmentCondSql()}
          ) AS "pendingEnrollments",
          (
            SELECT COUNT(*)::int
            FROM "ClassMaterialOrder" o
            WHERE ${getActionablePendingOrderCondSql()}
          ) AS "pendingApprovalOrders"
      `)
      .catch(() => [
        {
          pendingEnrollments: 0,
          pendingApprovalOrders: 0,
        },
      ]),
    getTestAccountStatsSummaryRealtime(),
  ]);

  let studentCount = 0;
  let pendingCount = 0;
  for (const row of studentStatusGroups) {
    if (row.status === "ACTIVE") studentCount = row._count._all;
    else if (row.status === "PENDING") pendingCount = row._count._all;
  }
  const approvalStats = pendingApprovalStatsRaw[0] ?? {
    pendingEnrollments: 0,
    pendingApprovalOrders: 0,
  };
  const totalPendingClassRequests =
    (Number(approvalStats.pendingEnrollments) || 0) +
    (Number(approvalStats.pendingApprovalOrders) || 0);

  const analyticsData: AdminDashboardAnalyticsData = {
    todayKey,
    defaultRange,
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-24 sm:px-6">
        <PageFadeIn className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Bảng điều khiển Quản trị viên
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Quản lý tài khoản theo MSV, lớp học, toàn bộ bài kiểm tra và nhật ký truy cập.
              </p>
            </div>
            <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:flex sm:flex-wrap sm:gap-2.5">
              <Link
                href="/admin/users"
                className="inline-flex items-center justify-center rounded-xl bg-blue-700 px-4 py-2.5 text-center text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
              >
                + Quản lý &amp; Import tài khoản
              </Link>
              <Link
                href="/admin/classes"
                className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
              >
                Quản lý lớp
              </Link>
            </div>
          </div>

          {user.isDefaultPassword && <DefaultPasswordBanner />}

          {(pendingCount > 0 || totalPendingClassRequests > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <div>
                Có{" "}
                {pendingCount > 0 && (
                  <strong>{pendingCount} tài khoản sinh viên</strong>
                )}
                {totalPendingClassRequests > 0 && (
                  <>
                    {pendingCount > 0 ? " · " : ""}
                    <strong>{totalPendingClassRequests} yêu cầu/đơn vào lớp</strong>
                  </>
                )}{" "}
                đang <strong>chờ duyệt</strong>.
              </div>
              <div className="flex flex-wrap gap-2">
                {pendingCount > 0 && (
                  <Link
                    href="/admin/users?status=PENDING"
                    className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-amber-800 active:scale-[0.97]"
                  >
                    Duyệt tài khoản →
                  </Link>
                )}
                {totalPendingClassRequests > 0 && (
                  <Link
                    href="/teacher/classes"
                    className="rounded-xl border border-amber-400 bg-white px-4 py-2 text-xs font-semibold text-amber-900 transition-all duration-150 hover:bg-amber-100 active:scale-[0.97]"
                  >
                    Duyệt đơn lớp →
                  </Link>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <DashboardStatCard
              index={0}
              href="/admin/users?role=STUDENT&status=ACTIVE"
              title="Sinh viên"
              value={studentCount}
              sublabel={[
                "Đang hoạt động",
                pendingCount > 0 ? `+${pendingCount} chờ duyệt` : "",
                testSummary.testAccountCount > 0
                  ? `${testSummary.testAccountCount} TK test`
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
              tone="blue"
              icon="users"
            />
            <DashboardStatCard
              index={1}
              href="/admin/users?role=TEACHER"
              title="Giảng viên"
              value={teacherCount}
              sublabel="Tài khoản giảng dạy"
              tone="emerald"
              icon="teacher"
            />
            <DashboardStatCard
              index={2}
              href="/admin/classes"
              title="Lớp học phần"
              value={classCount}
              sublabel={
                publicClassCount < classCount
                  ? `${publicClassCount} công khai · ${classCount - publicClassCount} chưa công khai`
                  : "Tất cả đang công khai"
              }
              tone="amber"
              icon="class"
            />
            <DashboardStatCard
              index={3}
              href="/admin/exams"
              title="Bài kiểm tra"
              value={examCount}
              sublabel={
                testSummary.totalTestAttempts > 0
                  ? `${attemptCount} lượt thật (+${testSummary.totalTestAttempts} test)`
                  : `${attemptCount} lượt đã nộp`
              }
              tone="purple"
              icon="book"
            />
          </div>

          <TestAccountExclusionNotice
            summary={testSummary}
            scopeLabel="bảng điều khiển Admin"
          />

          <DeferredAdminDashboardCharts data={analyticsData} />

          <AdminRecentLogsSection
            logs={recentLogs.map((log) => ({
              id: log.id,
              createdAt: log.createdAt.toISOString(),
              username: log.username,
              actionLabel: formatAccessLogActionLabel(log.action),
              detailText: formatAccessLogDetail(log.detail, log.ipAddress) || "",
            }))}
          />
        </PageFadeIn>
      </main>
    </div>
  );
}
