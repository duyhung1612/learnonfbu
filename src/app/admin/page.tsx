import Link from "next/link";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import {
  formatAccessLogActionLabel,
  formatAccessLogDetail,
} from "@/lib/access-log-labels";
import { DefaultPasswordBanner } from "@/components/DefaultPasswordBanner";
import { PageFadeIn } from "@/components/MotionPrimitives";
import {
  DashboardAnalyticsCharts,
  DashboardStatCard,
} from "@/components/DashboardWidgets";
import {
  buildDailySubmissionSeries,
  buildLatestExamChartItems,
  getThirtyDaysAgoDate,
} from "@/lib/dashboard-analytics";
import { getTestAccountStatsSummary } from "@/lib/test-account-stats";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import { AdminRecentLogsSection } from "@/components/AdminRecentLogsSection";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tổng quan Quản trị",
  description: "Bảng điều khiển Quản trị viên Learn on FBU.",
  canonicalPath: "/admin",
  noIndex: true,
});

export default async function AdminDashboardPage() {
  const user = await requireRole(["ADMIN"]);
  const thirtyDaysAgo = getThirtyDaysAgoDate();

  const [
    pendingCount,
    pendingOrderCount,
    newSupportCount,
    newFeedbackCount,
    studentCount,
    teacherCount,
    classCount,
    publicClassCount,
    examCount,
    attemptCount,
    recentLogs,
    submittedAttempts30d,
    latestExams,
    testSummary,
  ] = await Promise.all([
    prisma.user.count({ where: { role: "STUDENT", status: "PENDING" } }),
    prisma.classMaterialOrder
      .count({ where: { status: "PENDING" } })
      .catch(() => 0),
    prisma.supportMessage
      .count({ where: { status: "NEW" } })
      .catch(() => 0),
    prisma.feedbackReport
      .count({ where: { status: "NEW" } })
      .catch(() => 0),
    prisma.user.count({
      where: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
    }),
    prisma.user.count({ where: { role: "TEACHER", status: "ACTIVE" } }),
    prisma.class.count(),
    prisma.class.count({
      where: {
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
        student: { isTestAccount: false },
      },
    }),
    prisma.accessLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.attempt.findMany({
      where: {
        deletedAt: null,
        status: { not: "IN_PROGRESS" },
        submittedAt: { gte: thirtyDaysAgo },
        student: { isTestAccount: false },
      },
      select: { submittedAt: true },
    }),
    prisma.exam.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: {
        _count: {
          select: {
            questions: true,
            attempts: {
              where: { deletedAt: null, student: { isTestAccount: false } },
            },
          },
        },
      },
    }),
    getTestAccountStatsSummary(),
  ]);

  const series30Days = buildDailySubmissionSeries(submittedAttempts30d, 30);
  const latestExamsChart = buildLatestExamChartItems(
    latestExams,
    testSummary.testAttemptsByExamId
  );

  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <PageFadeIn className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Bảng điều khiển Quản trị viên
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Quản lý tài khoản theo MSSV, lớp học, toàn bộ bài kiểm tra và nhật ký truy cập.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/admin/online"
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 transition-all duration-150 hover:bg-emerald-100 active:scale-[0.97]"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Trực tuyến (Online/Offline)
              </Link>
              <Link
                href="/admin/users"
                className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
              >
                + Quản lý & Import tài khoản
              </Link>
              <Link
                href="/admin/classes"
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
              >
                Quản lý lớp
              </Link>
            </div>
          </div>

          {user.isDefaultPassword && <DefaultPasswordBanner />}

          {pendingCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <div>
                Có <strong>{pendingCount} tài khoản sinh viên</strong> mới tự đăng ký đang{" "}
                <strong>chờ duyệt</strong>.
              </div>
              <Link
                href="/admin/users"
                className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-amber-800 active:scale-[0.97]"
              >
                Xem & Duyệt ngay →
              </Link>
            </div>
          )}

          {(pendingOrderCount > 0 || newSupportCount > 0 || newFeedbackCount > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50/90 p-4 text-sm text-rose-950">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-600 animate-pulse" />
                <div>
                  Hộp thư Góp ý &amp; CSKH đang có{" "}
                  {pendingOrderCount > 0 && (
                    <strong>{pendingOrderCount} đơn mua lớp chờ duyệt</strong>
                  )}
                  {pendingOrderCount > 0 && (newSupportCount > 0 || newFeedbackCount > 0) && " · "}
                  {newSupportCount > 0 && (
                    <strong>{newSupportCount} tin nhắn CSKH mới</strong>
                  )}
                  {newSupportCount > 0 && newFeedbackCount > 0 && " · "}
                  {newFeedbackCount > 0 && (
                    <strong className="text-red-700">
                      {newFeedbackCount} góp ý / báo lỗi mới
                    </strong>
                  )}
                  .
                </div>
              </div>
              <Link
                href={
                  newFeedbackCount > 0 && pendingOrderCount === 0 && newSupportCount === 0
                    ? "/admin/feedback?tab=feedback&status=NEW"
                    : "/admin/feedback"
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition-all duration-150 hover:bg-red-700 active:scale-[0.97]"
              >
                <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                <span>Xem ngay →</span>
              </Link>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <DashboardStatCard
              index={0}
              href="/admin/users?role=STUDENT&status=ACTIVE"
              title="Học sinh"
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
              title="Giáo viên"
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

          <DashboardAnalyticsCharts
            series30Days={series30Days}
            latestExams={latestExamsChart}
            viewAllHref="/admin/exams"
          />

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
