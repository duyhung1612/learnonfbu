import Link from "next/link";
import {
  Award,
  BookOpenCheck,
  FileUp,
  Film,
  MessageSquareWarning,
  SlidersHorizontal,
  Trophy,
} from "lucide-react";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { PageFadeIn } from "@/components/MotionPrimitives";
import { DashboardStatCard } from "@/components/DashboardStatCard";
import { DeferredTeacherDashboardCharts } from "@/components/DeferredTeacherDashboardCharts";
import {
  buildDailySubmissionSeriesFromCounts,
  getThirtyDaysAgoDate,
  getTodayVietnamDateKey,
} from "@/lib/dashboard-analytics";
import {
  buildDailyOrderSeries,
  buildHourlyActivity,
  buildScoreDistribution,
  buildTopClassItems,
  buildTopExamItems,
  truncateChartLabel,
} from "@/lib/admin-dashboard-analytics";
import {
  buildExamAvgScoreItems,
  type TeacherDashboardAnalyticsData,
} from "@/lib/teacher-dashboard-analytics";
import { getCachedStudentStatusCounts } from "@/lib/shared-cached-queries";
import { buildBuyerNameEmailLookup } from "@/lib/batch-access";
import { extractEmailFromContact } from "@/lib/email";
import { getTestAccountStatsSummary } from "@/lib/test-account-stats";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import {
  TeacherDashboardOrdersBanner,
  type TeacherDashboardOrderItem,
} from "@/components/TeacherDashboardOrdersBanner";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Bảng điều khiển Giảng viên",
  description: "Tổng quan bài kiểm tra, lượt nộp, góp ý và hoạt động lớp học.",
  canonicalPath: "/teacher",
  noIndex: true,
});

const VN_ORDER_TIME_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatOrderTimeVn(date: Date): string {
  const parts = VN_ORDER_TIME_FORMATTER.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

export default async function TeacherDashboardPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";
  const thirtyDaysAgo = getThirtyDaysAgoDate();
  const todayKey = getTodayVietnamDateKey();

  const examWhere: {
    deletedAt: null;
    OR?: Array<{ creatorId?: string; collaborators?: { some: { teacherId: string } } }>;
  } = isAdmin
    ? { deletedAt: null }
    : {
        deletedAt: null,
        OR: [
          { creatorId: user.id },
          { collaborators: { some: { teacherId: user.id } } },
        ],
      };

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const teacherOrderScope = isAdmin
    ? {}
    : {
        OR: [
          { class: { teacherId: user.id } },
          { extraClass: { teacherId: user.id } },
        ],
      };

  const now = new Date();
  const in72h = new Date(now.getTime() + 1000 * 60 * 60 * 72);
  const teacherExamFilterSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`AND (
        e."creatorId" = ${user.id}
        OR EXISTS (
          SELECT 1 FROM "ExamCollaborator" ec
          WHERE ec."examId" = e."id" AND ec."teacherId" = ${user.id}
        )
      )`;
  const teacherClassFilterSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`WHERE c."teacherId" = ${user.id}`;
  const teacherOrderSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`AND (c."teacherId" = ${user.id} OR ec."teacherId" = ${user.id})`;

  const [
    totalExamsCount,
    closingSoonCount,
    topExamsRaw,
    topClassesRaw,
    dailyCountsRaw,
    scoreStatsRaw,
    hourlyAttemptsRaw,
    classEnrollmentsRaw,
    examAvgScoresRaw,
    dailyOrders30dRaw,
    examStatusGroups,
    feedbackStatusGroups,
    studentCounts,
    pendingOrdersCount,
    pendingOrders,
    recentConfirmedOrders,
    pendingApprovalCounts,
    testSummary,
  ] = await Promise.all([
    prisma.exam.count({ where: examWhere }),
    prisma.exam.count({
      where: {
        ...examWhere,
        status: "PUBLISHED",
        closeAt: { gt: now, lte: in72h },
      },
    }),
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
        ${teacherExamFilterSql}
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
      ${teacherClassFilterSql}
      ORDER BY COALESCE(ca."submittedCount", 0) DESC, COALESCE(ca."attemptCount", 0) DESC, c."createdAt" DESC
      LIMIT 5
    `),
    prisma.$queryRaw<Array<{ dateKey: string; cnt: number }>>(Prisma.sql`
      SELECT
        TO_CHAR(a."submittedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "dateKey",
        COUNT(*)::int AS cnt
      FROM "Attempt" a
      INNER JOIN "Exam" e ON e."id" = a."examId"
      INNER JOIN "User" u ON u."id" = a."studentId"
      WHERE a."deletedAt" IS NULL
        AND e."deletedAt" IS NULL
        AND a."status" <> 'IN_PROGRESS'
        AND a."submittedAt" >= ${thirtyDaysAgo}
        AND u."isTestAccount" = false
        ${teacherExamFilterSql}
      GROUP BY 1
    `),
    prisma.$queryRaw<
      Array<{
        avgScore: number | null;
        below5: number;
        b5to6_5: number;
        b6_5to8: number;
        b8to9: number;
        b9to10: number;
      }>
    >(Prisma.sql`
      SELECT
        AVG(a."score")::float8 AS "avgScore",
        COUNT(*) FILTER (WHERE a."score" < 5)::int AS "below5",
        COUNT(*) FILTER (WHERE a."score" >= 5 AND a."score" < 6.5)::int AS "b5to6_5",
        COUNT(*) FILTER (WHERE a."score" >= 6.5 AND a."score" < 8)::int AS "b6_5to8",
        COUNT(*) FILTER (WHERE a."score" >= 8 AND a."score" < 9)::int AS "b8to9",
        COUNT(*) FILTER (WHERE a."score" >= 9)::int AS "b9to10"
      FROM "Attempt" a
      INNER JOIN "Exam" e ON e."id" = a."examId"
      INNER JOIN "User" u ON u."id" = a."studentId"
      WHERE a."deletedAt" IS NULL
        AND e."deletedAt" IS NULL
        AND a."status" <> 'IN_PROGRESS'
        AND a."score" IS NOT NULL
        AND u."isTestAccount" = false
        ${teacherExamFilterSql}
    `),
    prisma.$queryRaw<Array<{ hourVn: number; cnt: number }>>(Prisma.sql`
      SELECT
        EXTRACT(HOUR FROM (a."startedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS "hourVn",
        COUNT(*)::int AS cnt
      FROM "Attempt" a
      INNER JOIN "Exam" e ON e."id" = a."examId"
      INNER JOIN "User" u ON u."id" = a."studentId"
      WHERE a."deletedAt" IS NULL
        AND e."deletedAt" IS NULL
        AND a."startedAt" >= ${thirtyDaysAgo}
        AND u."isTestAccount" = false
        ${teacherExamFilterSql}
      GROUP BY 1
      ORDER BY 1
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
      ${teacherClassFilterSql}
      ORDER BY "studentCount" DESC, c."code" ASC
      LIMIT 8
    `),
    prisma.$queryRaw<
      Array<{
        id: string;
        title: string;
        shareCode: string;
        avgScore: number;
        gradedCount: number;
        passCount: number;
      }>
    >(Prisma.sql`
      SELECT
        e."id",
        e."title",
        e."shareCode",
        AVG(a."score")::float8 AS "avgScore",
        COUNT(a."id")::int AS "gradedCount",
        COUNT(a."id") FILTER (WHERE a."score" >= 5)::int AS "passCount"
      FROM "Exam" e
      INNER JOIN "Attempt" a ON a."examId" = e."id"
      INNER JOIN "User" u ON u."id" = a."studentId"
      WHERE e."deletedAt" IS NULL
        AND a."deletedAt" IS NULL
        AND a."status" <> 'IN_PROGRESS'
        AND a."score" IS NOT NULL
        AND u."isTestAccount" = false
        ${teacherExamFilterSql}
      GROUP BY e."id", e."title", e."shareCode", e."createdAt"
      ORDER BY COUNT(a."id") DESC, e."createdAt" DESC
      LIMIT 6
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
        INNER JOIN "Class" c ON c."id" = o."classId"
        LEFT JOIN "Class" ec ON ec."id" = o."extraClassId"
        WHERE o."status" = 'CONFIRMED'
          AND o."createdAt" >= ${thirtyDaysAgo}
          ${teacherOrderSql}
        GROUP BY 1
      `)
      .catch(() => []),
    prisma.exam.groupBy({
      by: ["status"],
      where: examWhere,
      _count: { _all: true },
    }),
    prisma.feedbackReport
      .groupBy({
        by: ["status"],
        _count: { _all: true },
      })
      .catch(() => []),
    getCachedStudentStatusCounts(),
    prisma.classMaterialOrder
      .count({
        where: {
          status: "PENDING",
          ...teacherOrderScope,
        },
      })
      .catch(() => 0),
    prisma.classMaterialOrder
      .findMany({
        where: {
          status: "PENDING",
          ...teacherOrderScope,
        },
        orderBy: [{ paymentConfirmed: "desc" }, { createdAt: "desc" }],
        take: 10,
        select: {
          id: true,
          orderCode: true,
          classId: true,
          extraClassId: true,
          buyerName: true,
          buyerContact: true,
          studentCode: true,
          amountVnd: true,
          paymentConfirmed: true,
          billFileKey: true,
          createdAt: true,
          class: { select: { code: true, name: true, teacherId: true } },
          extraClass: { select: { code: true, teacherId: true } },
        },
      })
      .catch(() => []),
    prisma.classMaterialOrder
      .findMany({
        where: {
          status: "CONFIRMED",
          createdAt: { gte: sevenDaysAgo },
          ...teacherOrderScope,
        },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: {
          id: true,
          orderCode: true,
          classId: true,
          extraClassId: true,
          buyerName: true,
          buyerContact: true,
          studentCode: true,
          amountVnd: true,
          billFileKey: true,
          createdAt: true,
          class: { select: { code: true, name: true, teacherId: true } },
          extraClass: { select: { code: true, teacherId: true } },
        },
      })
      .catch(() => []),
    Promise.all([
      prisma.user
        .count({
          where: {
            role: "STUDENT",
            status: "PENDING",
            ...(isAdmin
              ? {}
              : { enrollments: { some: { class: { teacherId: user.id } } } }),
          },
        })
        .catch(() => 0),
      prisma.classEnrollment
        .count({
          where: {
            approvalStatus: "PENDING",
            ...(isAdmin ? {} : { class: { teacherId: user.id } }),
          },
        })
        .catch(() => 0),
      prisma.classMaterialOrder
        .count({
          where: {
            approvalStatus: "PENDING",
            status: { in: ["PENDING", "CONFIRMED"] },
            ...teacherOrderScope,
          },
        })
        .catch(() => 0),
    ]),
    getTestAccountStatsSummary(),
  ]);
  const studentCount = studentCounts.activeCount;

  const buyerNameLookup = await buildBuyerNameEmailLookup(prisma, [
    ...pendingOrders,
    ...recentConfirmedOrders,
  ]);
  const resolveOrderBuyerDisplay = (ord: {
    buyerName: string;
    buyerContact: string;
  }) => {
    if (ord.buyerName && ord.buyerName !== "Khách chờ thanh toán") {
      return ord.buyerName;
    }
    const email = extractEmailFromContact(ord.buyerContact)?.toLowerCase();
    return (email ? buyerNameLookup.get(email) : null) || ord.buyerName;
  };

  const pendingOrderItems: TeacherDashboardOrderItem[] = pendingOrders.map(
    (ord) => ({
      id: ord.id,
      orderCode: ord.orderCode,
      targetClassId:
        isAdmin || ord.class.teacherId === user.id
          ? ord.classId
          : ord.extraClassId || ord.classId,
      classCode: ord.class.code,
      extraClassCode: ord.extraClass?.code ?? null,
      buyerDisplayName: resolveOrderBuyerDisplay(ord),
      buyerContact: ord.buyerContact,
      studentCode: ord.studentCode,
      amountVnd: ord.amountVnd,
      paymentConfirmed: ord.paymentConfirmed,
      hasBill: Boolean(ord.billFileKey),
      createdAtLabel: formatOrderTimeVn(ord.createdAt),
    })
  );

  const recentConfirmedOrderItems: TeacherDashboardOrderItem[] =
    recentConfirmedOrders.map((ord) => ({
      id: ord.id,
      orderCode: ord.orderCode,
      targetClassId:
        isAdmin || ord.class.teacherId === user.id
          ? ord.classId
          : ord.extraClassId || ord.classId,
      classCode: ord.class.code,
      extraClassCode: ord.extraClass?.code ?? null,
      buyerDisplayName: resolveOrderBuyerDisplay(ord),
      buyerContact: ord.buyerContact,
      studentCode: ord.studentCode,
      amountVnd: ord.amountVnd,
      paymentConfirmed: true,
      hasBill: Boolean(ord.billFileKey),
      createdAtLabel: formatOrderTimeVn(ord.createdAt),
    }));

  const dailyCountMap = new Map<string, number>();
  for (const row of dailyCountsRaw) {
    dailyCountMap.set(row.dateKey, Number(row.cnt) || 0);
  }
  const series30Days = buildDailySubmissionSeriesFromCounts(dailyCountMap, 30);
  const submitted7dCount = series30Days
    .slice(-7)
    .reduce((sum, pt) => sum + pt.count, 0);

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

  const teacherScoreStats = scoreStatsRaw[0];
  const avgScoreRaw =
    teacherScoreStats?.avgScore !== null &&
    teacherScoreStats?.avgScore !== undefined
      ? Number(teacherScoreStats.avgScore)
      : null;
  const scoreDistribution = buildScoreDistribution(
    [
      { band: "below5", cnt: Number(teacherScoreStats?.below5) || 0 },
      { band: "5to6_5", cnt: Number(teacherScoreStats?.b5to6_5) || 0 },
      { band: "6_5to8", cnt: Number(teacherScoreStats?.b6_5to8) || 0 },
      { band: "8to9", cnt: Number(teacherScoreStats?.b8to9) || 0 },
      { band: "9to10", cnt: Number(teacherScoreStats?.b9to10) || 0 },
    ],
    avgScoreRaw
  );

  const hourlyActivity = buildHourlyActivity(
    hourlyAttemptsRaw.map((r) => ({
      hourVn: Number(r.hourVn) || 0,
      cnt: Number(r.cnt) || 0,
    }))
  );

  const classEnrollments = classEnrollmentsRaw.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    shortName: truncateChartLabel(`${c.code} - ${c.name}`, 26),
    studentCount: Number(c.studentCount) || 0,
    examCount: Number(c.examCount) || 0,
    href: `/teacher/classes?classId=${encodeURIComponent(c.id)}`,
  }));

  const examAvgScores = buildExamAvgScoreItems(
    examAvgScoresRaw.map((r) => ({
      id: r.id,
      title: r.title,
      shareCode: r.shareCode,
      avgScore: Number(r.avgScore) || 0,
      gradedCount: Number(r.gradedCount) || 0,
      passCount: Number(r.passCount) || 0,
    }))
  );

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

  // Cơ cấu bài kiểm tra
  const examStatusMap = new Map<string, number>();
  for (const g of examStatusGroups) {
    examStatusMap.set(g.status, Number(g._count._all) || 0);
  }
  const examPublished = examStatusMap.get("PUBLISHED") || 0;
  const examDraft = examStatusMap.get("DRAFT") || 0;
  const examClosed = examStatusMap.get("CLOSED") || 0;

  // Cơ cấu góp ý & báo lỗi
  const fbMap = new Map<string, number>();
  for (const g of feedbackStatusGroups) {
    fbMap.set(g.status, Number(g._count._all) || 0);
  }
  const fbNew = fbMap.get("NEW") || 0;
  const fbInProgress = fbMap.get("IN_PROGRESS") || 0;
  const fbResolved = (fbMap.get("RESOLVED") || 0) + (fbMap.get("EXPLAINED") || 0);
  const fbRejected = fbMap.get("REJECTED") || 0;

  const analyticsData: TeacherDashboardAnalyticsData = {
    todayKey,
    series30Days,
    topExams,
    topClasses,
    scoreDistribution,
    hourlyActivity,
    classEnrollments,
    examAvgScores,
    orders30d: {
      series: orderSeries,
      totalConfirmedOrders30d,
      totalRevenue30d,
      pendingOrdersCount: Number(pendingOrdersCount) || 0,
    },
    breakdowns: {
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
      feedback: {
        total: fbNew + fbInProgress + fbResolved + fbRejected,
        unhandledCount: fbNew,
        slices: [
          {
            key: "NEW",
            label: "Chờ xử lý",
            count: fbNew,
            color: "#ef4444",
          },
          {
            key: "IN_PROGRESS",
            label: "Đang xử lý",
            count: fbInProgress,
            color: "#f59e0b",
          },
          {
            key: "RESOLVED",
            label: "Đã giải quyết",
            count: fbResolved,
            color: "#10b981",
          },
          {
            key: "REJECTED",
            label: "Từ chối",
            count: fbRejected,
            color: "#64748b",
          },
        ],
      },
    },
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-24 sm:px-6">
        <PageFadeIn className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-2xl font-bold text-slate-900">
              Xin chào, {user.fullName}
            </h1>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <Link
                href={isAdmin ? "/admin/approvals" : "/teacher/approvals"}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-amber-700 active:scale-[0.97] sm:w-auto"
              >
                <span>
                  Duyệt yêu cầu
                  {pendingApprovalCounts[0] +
                    pendingApprovalCounts[1] +
                    pendingApprovalCounts[2] >
                  0
                    ? ` (${
                        pendingApprovalCounts[0] +
                        pendingApprovalCounts[1] +
                        pendingApprovalCounts[2]
                      })`
                    : ""}
                </span>
              </Link>
              <Link
                href="/teacher/upload"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] sm:w-auto"
              >
                <FileUp className="h-4 w-4" />
                <span>Upload tài liệu tạo bài mới</span>
              </Link>
            </div>
          </div>

          {pendingApprovalCounts[0] +
            pendingApprovalCounts[1] +
            pendingApprovalCounts[2] >
            0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <div>
                Có <strong>{pendingApprovalCounts[0]} tài khoản</strong> ·{" "}
                <strong>{pendingApprovalCounts[1]} yêu cầu vào lớp</strong> ·{" "}
                <strong>{pendingApprovalCounts[2]} đơn chờ duyệt</strong> thuộc phạm vi bạn phụ trách.
              </div>
              <Link
                href={isAdmin ? "/admin/approvals" : "/teacher/approvals"}
                className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Mở trang Duyệt →
              </Link>
            </div>
          )}

          <TeacherDashboardOrdersBanner
            pendingOrdersCount={pendingOrdersCount}
            pendingOrders={pendingOrderItems}
            recentConfirmedOrders={recentConfirmedOrderItems}
          />

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <DashboardStatCard
              index={0}
              href="/teacher/exams"
              title="Bài đã tạo"
              value={totalExamsCount}
              sublabel="Quản lý danh sách bài"
              tone="blue"
              icon="book"
            />
            <DashboardStatCard
              index={1}
              href="/teacher/students"
              title="Học sinh"
              value={studentCount}
              sublabel={
                testSummary.testAccountCount > 0
                  ? `HS thật (đã tách ${testSummary.testAccountCount} TK Test)`
                  : "Tài khoản đang hoạt động"
              }
              tone="emerald"
              icon="users"
            />
            <DashboardStatCard
              index={2}
              href="/teacher/submissions?days=7"
              title="Lượt nộp gần đây"
              value={submitted7dCount}
              sublabel={
                testSummary.totalTestAttempts > 0
                  ? "7 ngày qua (đã tách TK Test)"
                  : "Trong 7 ngày qua"
              }
              tone="purple"
              icon="check"
            />
            <DashboardStatCard
              index={3}
              href="/teacher/exams?filter=closing72h"
              title="Bài sắp đóng (72h)"
              value={closingSoonCount}
              sublabel="trong 72 giờ tới"
              tone="amber"
              icon="clock"
            />
          </div>

          <TestAccountExclusionNotice
            summary={testSummary}
            scopeLabel="bảng điều khiển giáo viên"
          />

          <DeferredTeacherDashboardCharts data={analyticsData} />

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3.5 text-xs font-bold uppercase tracking-wide text-slate-500">
              Công cụ giảng dạy &amp; thi đua lớp học
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  href: "/teacher/classes/summary",
                  title: "Tổng hợp Điểm Chăm theo lớp",
                  desc: "Xem xếp hạng, điểm TB và xuất file Excel từng lớp",
                  icon: Award,
                  tone: "border-amber-200/80 bg-amber-50/50 hover:border-amber-300",
                  iconBox: "bg-amber-100 text-amber-700",
                },
                {
                  href: "/leaderboard",
                  title: "Bảng Phong Thần & Bằng khen",
                  desc: "Theo dõi thi đua và chốt thưởng Top 3 hàng tháng",
                  icon: Trophy,
                  tone: "border-blue-200/80 bg-blue-50/50 hover:border-blue-300",
                  iconBox: "bg-blue-100 text-blue-700",
                },
                {
                  href: "/teacher/feedback",
                  title: "Duyệt Góp ý & Báo lỗi câu hỏi",
                  desc: "Phản hồi góp ý và cộng điểm thưởng báo lỗi đúng",
                  icon: MessageSquareWarning,
                  tone: "border-purple-200/80 bg-purple-50/50 hover:border-purple-300",
                  iconBox: "bg-purple-100 text-purple-700",
                },
                {
                  href: "/media",
                  title: "Kho link giải trí & File nghe",
                  desc: "Quản lý link nhạc/phim gợi ý và xem danh sách file nghe đã tải",
                  icon: Film,
                  tone: "border-indigo-200/80 bg-indigo-50/50 hover:border-indigo-300",
                  iconBox: "bg-indigo-100 text-indigo-700",
                },
                {
                  href: "/study-method",
                  title: "Cách học & Lời cô gửi các em",
                  desc: "Cập nhật phương pháp ôn tập và lời nhắn động viên",
                  icon: BookOpenCheck,
                  tone: "border-rose-200/80 bg-rose-50/50 hover:border-rose-300",
                  iconBox: "bg-rose-100 text-rose-700",
                },
                {
                  href: "/teacher/settings",
                  title: "Cấu hình Top 3 & Premium",
                  desc: "Điều chỉnh điểm thưởng, giao diện và chế độ nâng cao",
                  icon: SlidersHorizontal,
                  tone: "border-slate-200 bg-slate-50/70 hover:border-slate-300",
                  iconBox: "bg-slate-200 text-slate-700",
                },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <Link
                    key={tool.href}
                    href={tool.href}
                    className={`group flex h-full items-start gap-3 rounded-2xl border p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm ${tool.tone}`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105 ${tool.iconBox}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-slate-900">
                        {tool.title}
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">
                        {tool.desc}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        </PageFadeIn>
      </main>
    </div>
  );
}
