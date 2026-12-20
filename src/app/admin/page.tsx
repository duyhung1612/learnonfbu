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
import { getCachedStudentStatusCounts } from "@/lib/shared-cached-queries";
import {
  buildDailySubmissionSeriesFromCounts,
  getThirtyDaysAgoDate,
  getTodayVietnamDateKey,
} from "@/lib/dashboard-analytics";
import {
  type AdminDashboardAnalyticsData,
  buildDailyCountSeries,
  buildDailyOrderSeries,
  buildHourlyActivity,
  buildScoreDistribution,
  buildTopClassItems,
  buildTopExamItems,
  truncateChartLabel,
} from "@/lib/admin-dashboard-analytics";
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
  const todayKey = getTodayVietnamDateKey();

  const [
    studentCounts,
    teacherCount,
    classCount,
    publicClassCount,
    examCount,
    recentLogs,
    dailySubmissionsRaw,
    topExamsRaw,
    topClassesRaw,
    attemptScoreStatsRaw,
    hourlyAttemptsRaw,
    studentSignups30dRaw,
    classEnrollmentsRaw,
    dailyOrders30dRaw,
    pendingOrdersCount,
    userStatusGroups,
    premiumStudentCount,
    examStatusGroups,
    feedbackStatusGroups,
    supportStatusGroups,
    pendingApprovalStatsRaw,
    testSummary,
  ] = await Promise.all([
    getCachedStudentStatusCounts(),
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
    prisma.$queryRaw<Array<{ dateKey: string; cnt: number }>>(Prisma.sql`
      SELECT
        TO_CHAR(a."submittedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "dateKey",
        COUNT(*)::int AS cnt
      FROM "Attempt" a
      INNER JOIN "User" u ON u."id" = a."studentId"
      WHERE a."deletedAt" IS NULL
        AND a."status" <> 'IN_PROGRESS'
        AND a."submittedAt" >= ${thirtyDaysAgo}
        AND u."isTestAccount" = false
      GROUP BY 1
    `),
    prisma.$queryRaw<
      Array<{
        id: string;
        title: string;
        shareCode: string;
        questionCount: number;
        attemptCount: number;
        submittedCount: number;
      }>
    >(Prisma.sql`
      SELECT
        e."id",
        e."title",
        e."shareCode",
        (SELECT COUNT(*)::int FROM "Question" q WHERE q."examId" = e."id") AS "questionCount",
        COALESCE(ac."attemptCount", 0)::int AS "attemptCount",
        COALESCE(ac."submittedCount", 0)::int AS "submittedCount"
      FROM "Exam" e
      LEFT JOIN (
        SELECT
          a."examId",
          COUNT(*)::int AS "attemptCount",
          COUNT(*) FILTER (WHERE a."status" <> 'IN_PROGRESS')::int AS "submittedCount"
        FROM "Attempt" a
        INNER JOIN "User" u ON u."id" = a."studentId"
        WHERE a."deletedAt" IS NULL
          AND u."isTestAccount" = false
        GROUP BY a."examId"
      ) ac ON ac."examId" = e."id"
      WHERE e."deletedAt" IS NULL
      ORDER BY COALESCE(ac."submittedCount", 0) DESC, COALESCE(ac."attemptCount", 0) DESC, e."createdAt" DESC
      LIMIT 5
    `),
    prisma.$queryRaw<
      Array<{
        id: string;
        code: string;
        name: string;
        studentCount: number;
        attemptCount: number;
        submittedCount: number;
      }>
    >(Prisma.sql`
      WITH valid_attempts AS (
        SELECT a."id", a."examId", a."studentId", a."status"
        FROM "Attempt" a
        INNER JOIN "Exam" e ON e."id" = a."examId"
        INNER JOIN "User" u ON u."id" = a."studentId"
        WHERE a."deletedAt" IS NULL
          AND e."deletedAt" IS NULL
          AND u."isTestAccount" = false
      ),
      exam_class_counts AS (
        SELECT ec."examId", COUNT(*)::int AS class_cnt
        FROM "ExamClass" ec
        GROUP BY ec."examId"
      ),
      class_attempts AS (
        SELECT
          ec."classId",
          COUNT(DISTINCT va."id")::int AS "attemptCount",
          COUNT(DISTINCT va."id") FILTER (WHERE va."status" <> 'IN_PROGRESS')::int AS "submittedCount"
        FROM valid_attempts va
        INNER JOIN "ExamClass" ec ON ec."examId" = va."examId"
        INNER JOIN exam_class_counts ecc ON ecc."examId" = va."examId"
        WHERE ecc.class_cnt = 1
           OR EXISTS (
             SELECT 1
             FROM "ClassEnrollment" ce
             WHERE ce."classId" = ec."classId"
               AND ce."studentId" = va."studentId"
           )
        GROUP BY ec."classId"
      )
      SELECT
        c."id",
        c."code",
        c."name",
        (
          SELECT COUNT(*)::int
          FROM "ClassEnrollment" ce
          INNER JOIN "User" su ON su."id" = ce."studentId"
          WHERE ce."classId" = c."id"
            AND su."role" = 'STUDENT'
            AND su."status" = 'ACTIVE'
            AND su."isTestAccount" = false
        ) AS "studentCount",
        COALESCE(ca."attemptCount", 0)::int AS "attemptCount",
        COALESCE(ca."submittedCount", 0)::int AS "submittedCount"
      FROM "Class" c
      LEFT JOIN class_attempts ca ON ca."classId" = c."id"
      ORDER BY COALESCE(ca."submittedCount", 0) DESC, COALESCE(ca."attemptCount", 0) DESC, c."createdAt" DESC
      LIMIT 5
    `),
    prisma.$queryRaw<
      Array<{
        submittedCount: number;
        avgScore: number | null;
        below5: number;
        b5to6_5: number;
        b6_5to8: number;
        b8to9: number;
        b9to10: number;
      }>
    >(Prisma.sql`
      SELECT
        COUNT(*)::int AS "submittedCount",
        AVG(a."score")::float8 AS "avgScore",
        COUNT(*) FILTER (WHERE a."score" IS NOT NULL AND a."score" < 5)::int AS "below5",
        COUNT(*) FILTER (WHERE a."score" IS NOT NULL AND a."score" >= 5 AND a."score" < 6.5)::int AS "b5to6_5",
        COUNT(*) FILTER (WHERE a."score" IS NOT NULL AND a."score" >= 6.5 AND a."score" < 8)::int AS "b6_5to8",
        COUNT(*) FILTER (WHERE a."score" IS NOT NULL AND a."score" >= 8 AND a."score" < 9)::int AS "b8to9",
        COUNT(*) FILTER (WHERE a."score" IS NOT NULL AND a."score" >= 9)::int AS "b9to10"
      FROM "Attempt" a
      INNER JOIN "User" u ON u."id" = a."studentId"
      WHERE a."deletedAt" IS NULL
        AND a."status" <> 'IN_PROGRESS'
        AND u."isTestAccount" = false
    `),
    prisma.$queryRaw<Array<{ hourVn: number; cnt: number }>>(Prisma.sql`
      SELECT
        EXTRACT(HOUR FROM (a."startedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS "hourVn",
        COUNT(*)::int AS cnt
      FROM "Attempt" a
      INNER JOIN "User" u ON u."id" = a."studentId"
      WHERE a."deletedAt" IS NULL
        AND a."startedAt" >= ${thirtyDaysAgo}
        AND u."isTestAccount" = false
      GROUP BY 1
      ORDER BY 1
    `),
    prisma.$queryRaw<Array<{ dateKey: string; cnt: number }>>(Prisma.sql`
      SELECT
        TO_CHAR(u."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "dateKey",
        COUNT(*)::int AS cnt
      FROM "User" u
      WHERE u."role" = 'STUDENT'
        AND u."isTestAccount" = false
        AND u."createdAt" >= ${thirtyDaysAgo}
      GROUP BY 1
    `),
    prisma.$queryRaw<
      Array<{
        id: string;
        code: string;
        name: string;
        studentCount: number;
        examCount: number;
      }>
    >(Prisma.sql`
      SELECT
        c."id",
        c."code",
        c."name",
        (
          SELECT COUNT(*)::int
          FROM "ClassEnrollment" ce
          INNER JOIN "User" u ON u."id" = ce."studentId"
          WHERE ce."classId" = c."id"
            AND u."role" = 'STUDENT'
            AND u."status" = 'ACTIVE'
            AND u."isTestAccount" = false
        ) AS "studentCount",
        (
          SELECT COUNT(*)::int
          FROM "ExamClass" ec
          INNER JOIN "Exam" e ON e."id" = ec."examId"
          WHERE ec."classId" = c."id"
            AND e."deletedAt" IS NULL
        ) AS "examCount"
      FROM "Class" c
      ORDER BY "studentCount" DESC, c."code" ASC
      LIMIT 8
    `),
    prisma
      .$queryRaw<
        Array<{ dateKey: string; orderCount: number; revenueVnd: number }>
      >(Prisma.sql`
        SELECT
          TO_CHAR(o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "dateKey",
          COUNT(*)::int AS "orderCount",
          COALESCE(SUM(o."amountVnd"), 0)::float8 AS "revenueVnd"
        FROM "ClassMaterialOrder" o
        WHERE o."status" = 'CONFIRMED'
          AND o."createdAt" >= ${thirtyDaysAgo}
        GROUP BY 1
      `)
      .catch(() => []),
    prisma.classMaterialOrder
      .count({ where: { status: "PENDING" } })
      .catch(() => 0),
    prisma.user.groupBy({
      by: ["status"],
      where: { isTestAccount: false },
      _count: { _all: true },
    }),
    prisma.user.count({
      where: {
        role: "STUDENT",
        status: "ACTIVE",
        isTestAccount: false,
        isPremium: true,
      },
    }),
    prisma.exam.groupBy({
      by: ["status"],
      where: { deletedAt: null },
      _count: { _all: true },
    }),
    prisma.feedbackReport
      .groupBy({
        by: ["status"],
        _count: { _all: true },
      })
      .catch(() => []),
    prisma.supportMessage
      .groupBy({
        by: ["status"],
        _count: { _all: true },
      })
      .catch(() => []),
    prisma
      .$queryRaw<
        Array<{
          pendingEnrollments: number;
          pendingApprovalOrders: number;
          sourceReviewUsers: number;
          sourceReviewEnrollments: number;
        }>
      >(Prisma.sql`
        SELECT
          (SELECT COUNT(*)::int FROM "ClassEnrollment" WHERE "approvalStatus" = 'PENDING') AS "pendingEnrollments",
          (SELECT COUNT(*)::int FROM "ClassMaterialOrder" WHERE "approvalStatus" = 'PENDING' AND "status" <> 'CANCELLED') AS "pendingApprovalOrders",
          (SELECT COUNT(*)::int FROM "User" WHERE "needsSourceReview" = true) AS "sourceReviewUsers",
          (SELECT COUNT(*)::int FROM "ClassEnrollment" WHERE "needsSourceReview" = true) AS "sourceReviewEnrollments"
      `)
      .catch(() => [
        {
          pendingEnrollments: 0,
          pendingApprovalOrders: 0,
          sourceReviewUsers: 0,
          sourceReviewEnrollments: 0,
        },
      ]),
    getTestAccountStatsSummary(),
  ]);

  const pendingCount = studentCounts.pendingCount;
  const studentCount = studentCounts.activeCount;
  const approvalStats = pendingApprovalStatsRaw[0] ?? {
    pendingEnrollments: 0,
    pendingApprovalOrders: 0,
    sourceReviewUsers: 0,
    sourceReviewEnrollments: 0,
  };
  const totalSourceReviewCount =
    (Number(approvalStats.sourceReviewUsers) || 0) +
    (Number(approvalStats.sourceReviewEnrollments) || 0);
  const totalPendingApprovals =
    pendingCount +
    (Number(approvalStats.pendingEnrollments) || 0) +
    (Number(approvalStats.pendingApprovalOrders) || 0);

  const submissionCountMap = new Map<string, number>();
  for (const row of dailySubmissionsRaw) {
    submissionCountMap.set(row.dateKey, Number(row.cnt) || 0);
  }
  const series30Days = buildDailySubmissionSeriesFromCounts(
    submissionCountMap,
    30
  );

  const topExams = buildTopExamItems(
    topExamsRaw.map((e) => ({
      id: e.id,
      title: e.title,
      shareCode: e.shareCode,
      questionCount: Number(e.questionCount) || 0,
      attemptCount: Number(e.attemptCount) || 0,
      submittedCount: Number(e.submittedCount) || 0,
    })),
    testSummary.testAttemptsByExamId
  );

  const topClasses = buildTopClassItems(
    topClassesRaw.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      studentCount: Number(c.studentCount) || 0,
      attemptCount: Number(c.attemptCount) || 0,
      submittedCount: Number(c.submittedCount) || 0,
    }))
  );

  const scoreStats = attemptScoreStatsRaw[0];
  const attemptCount = Number(scoreStats?.submittedCount) || 0;
  const avgScoreRaw =
    scoreStats?.avgScore !== null && scoreStats?.avgScore !== undefined
      ? Number(scoreStats.avgScore)
      : null;
  const scoreDistribution = buildScoreDistribution(
    [
      { band: "below5", cnt: Number(scoreStats?.below5) || 0 },
      { band: "5to6_5", cnt: Number(scoreStats?.b5to6_5) || 0 },
      { band: "6_5to8", cnt: Number(scoreStats?.b6_5to8) || 0 },
      { band: "8to9", cnt: Number(scoreStats?.b8to9) || 0 },
      { band: "9to10", cnt: Number(scoreStats?.b9to10) || 0 },
    ],
    avgScoreRaw
  );

  const hourlyActivity = buildHourlyActivity(
    hourlyAttemptsRaw.map((r) => ({
      hourVn: Number(r.hourVn) || 0,
      cnt: Number(r.cnt) || 0,
    }))
  );

  const signupCountMap = new Map<string, number>();
  for (const row of studentSignups30dRaw) {
    signupCountMap.set(row.dateKey, Number(row.cnt) || 0);
  }
  const studentGrowthSeries = buildDailyCountSeries(
    signupCountMap,
    30,
    todayKey
  );
  const totalNew30d = studentGrowthSeries.reduce((s, p) => s + p.count, 0);
  const newToday =
    studentGrowthSeries[studentGrowthSeries.length - 1]?.count ?? 0;

  const classEnrollments = classEnrollmentsRaw.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    shortName: truncateChartLabel(`${c.code} - ${c.name}`, 26),
    studentCount: Number(c.studentCount) || 0,
    examCount: Number(c.examCount) || 0,
    href: "/admin/classes",
  }));

  const orderMap = new Map<string, { orderCount: number; revenueVnd: number }>();
  for (const row of dailyOrders30dRaw) {
    orderMap.set(row.dateKey, {
      orderCount: Number(row.orderCount) || 0,
      revenueVnd: Number(row.revenueVnd) || 0,
    });
  }
  const orderSeries = buildDailyOrderSeries(orderMap, 30, todayKey);
  const totalConfirmedOrders30d = orderSeries.reduce(
    (s, p) => s + p.orderCount,
    0
  );
  const totalRevenue30d = orderSeries.reduce((s, p) => s + p.revenueVnd, 0);

  // Cơ cấu tài khoản
  const userStatusMap = new Map<string, number>();
  for (const g of userStatusGroups) {
    userStatusMap.set(g.status, Number(g._count._all) || 0);
  }
  const userActive = userStatusMap.get("ACTIVE") || 0;
  const userPending = userStatusMap.get("PENDING") || 0;
  const userLocked = userStatusMap.get("LOCKED") || 0;

  // Cơ cấu bài kiểm tra
  const examStatusMap = new Map<string, number>();
  for (const g of examStatusGroups) {
    examStatusMap.set(g.status, Number(g._count._all) || 0);
  }
  const examPublished = examStatusMap.get("PUBLISHED") || 0;
  const examDraft = examStatusMap.get("DRAFT") || 0;
  const examClosed = examStatusMap.get("CLOSED") || 0;

  // Cơ cấu Góp ý & CSKH
  const fbMap = new Map<string, number>();
  for (const g of feedbackStatusGroups) {
    fbMap.set(g.status, Number(g._count._all) || 0);
  }
  const spMap = new Map<string, number>();
  for (const g of supportStatusGroups) {
    spMap.set(g.status, Number(g._count._all) || 0);
  }
  const supportNew = (fbMap.get("NEW") || 0) + (spMap.get("NEW") || 0);
  const supportInProgress =
    (fbMap.get("IN_PROGRESS") || 0) + (spMap.get("REPLIED") || 0);
  const supportResolved =
    (fbMap.get("RESOLVED") || 0) +
    (fbMap.get("EXPLAINED") || 0) +
    (spMap.get("RESOLVED") || 0);
  const supportRejected = fbMap.get("REJECTED") || 0;

  const analyticsData: AdminDashboardAnalyticsData = {
    todayKey,
    series30Days,
    topExams,
    topClasses,
    scoreDistribution,
    hourlyActivity,
    studentGrowth30d: {
      series: studentGrowthSeries,
      totalNew30d,
      newToday,
    },
    classEnrollments,
    orders30d: {
      series: orderSeries,
      totalConfirmedOrders30d,
      totalRevenue30d,
      pendingOrdersCount: Number(pendingOrdersCount) || 0,
    },
    breakdowns: {
      users: {
        total: userActive + userPending + userLocked,
        premiumCount: Number(premiumStudentCount) || 0,
        slices: [
          {
            key: "ACTIVE",
            label: "Hoạt động",
            count: userActive,
            color: "#10b981",
          },
          {
            key: "PENDING",
            label: "Chờ duyệt",
            count: userPending,
            color: "#f59e0b",
          },
          {
            key: "LOCKED",
            label: "Đã khóa",
            count: userLocked,
            color: "#ef4444",
          },
        ],
      },
      exams: {
        total: examPublished + examDraft + examClosed,
        slices: [
          {
            key: "PUBLISHED",
            label: "Đang mở",
            count: examPublished,
            color: "#2563eb",
          },
          {
            key: "DRAFT",
            label: "Bản nháp",
            count: examDraft,
            color: "#f59e0b",
          },
          {
            key: "CLOSED",
            label: "Đã đóng",
            count: examClosed,
            color: "#64748b",
          },
        ],
      },
      support: {
        total: supportNew + supportInProgress + supportResolved + supportRejected,
        unhandledCount: supportNew,
        slices: [
          {
            key: "NEW",
            label: "Chờ xử lý",
            count: supportNew,
            color: "#ef4444",
          },
          {
            key: "IN_PROGRESS",
            label: "Đang xử lý",
            count: supportInProgress,
            color: "#f59e0b",
          },
          {
            key: "RESOLVED",
            label: "Đã giải quyết",
            count: supportResolved,
            color: "#10b981",
          },
          {
            key: "REJECTED",
            label: "Từ chối",
            count: supportRejected,
            color: "#64748b",
          },
        ],
      },
    },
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
                Quản lý tài khoản theo MSSV, lớp học, toàn bộ bài kiểm tra và nhật ký truy cập.
              </p>
            </div>
            <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:flex sm:flex-wrap sm:gap-2.5">
              <Link
                href="/admin/approvals"
                className="inline-flex items-center justify-center rounded-xl bg-amber-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition-all duration-150 hover:bg-amber-700 active:scale-[0.97]"
              >
                Trung tâm duyệt
                {totalPendingApprovals > 0 ? ` (${totalPendingApprovals})` : ""}
              </Link>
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

          {(totalPendingApprovals > 0 || totalSourceReviewCount > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <div className="space-y-0.5">
                {totalPendingApprovals > 0 ? (
                  <div>
                    Có{" "}
                    {pendingCount > 0 && (
                      <>
                        <strong>{pendingCount} tài khoản</strong>
                      </>
                    )}
                    {Number(approvalStats.pendingEnrollments) > 0 && (
                      <>
                        {pendingCount > 0 ? " · " : ""}
                        <strong>{approvalStats.pendingEnrollments} yêu cầu vào lớp</strong>
                      </>
                    )}
                    {Number(approvalStats.pendingApprovalOrders) > 0 && (
                      <>
                        {pendingCount > 0 || Number(approvalStats.pendingEnrollments) > 0
                          ? " · "
                          : ""}
                        <strong>{approvalStats.pendingApprovalOrders} đơn đăng ký</strong>
                      </>
                    )}{" "}
                    đang <strong>chờ duyệt</strong>.
                  </div>
                ) : (
                  <div>Hiện không có tài khoản hoặc yêu cầu vào lớp mới đang chờ duyệt.</div>
                )}
                {totalSourceReviewCount > 0 && (
                  <div className="text-xs text-amber-900">
                    Danh sách chờ kiểm tra nguồn dữ liệu cũ:{" "}
                    <strong>{approvalStats.sourceReviewUsers} tài khoản</strong> ·{" "}
                    <strong>{approvalStats.sourceReviewEnrollments} lượt vào lớp</strong>.
                  </div>
                )}
              </div>
              <Link
                href="/admin/approvals"
                className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-amber-800 active:scale-[0.97]"
              >
                Mở trang Duyệt &amp; Kiểm tra nguồn →
              </Link>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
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
