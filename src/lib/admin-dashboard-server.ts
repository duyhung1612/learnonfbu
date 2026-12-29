import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  type AdminDashboardRangeData,
  buildDailyCountSeriesForRange,
} from "@/lib/admin-dashboard-analytics";
import { loadTeacherDashboardRangeData } from "@/lib/teacher-dashboard-server";

export async function loadAdminDashboardRangeData(params: {
  userId: string;
  fromKey: string;
  toKey: string;
}): Promise<AdminDashboardRangeData> {
  const { userId, fromKey, toKey } = params;
  const startUtc = new Date(`${fromKey}T00:00:00.000+07:00`);
  const endUtc = new Date(`${toKey}T23:59:59.999+07:00`);

  const [
    baseRange,
    studentSignupsRaw,
    userStatusGroups,
    premiumStudentCount,
    supportStatusGroups,
  ] = await Promise.all([
    // Tái sử dụng toàn bộ truy vấn gộp SQL đã tối ưu (Lượt nộp, Top đề/lớp, Phổ điểm, Khung giờ, Sinh viên mới theo lớp, Đơn mua, Cơ cấu bài KT, Góp ý)
    loadTeacherDashboardRangeData({
      userId,
      isAdmin: true,
      fromKey,
      toKey,
    }),

    // Sinh viên đăng ký mới theo ngày trong khoảng ngày
    prisma.$queryRaw<Array<{ dateKey: string; cnt: number }>>(Prisma.sql`
      SELECT
        TO_CHAR(u."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "dateKey",
        COUNT(*)::int AS cnt
      FROM "User" u
      WHERE u."role" = 'STUDENT'
        AND u."isTestAccount" = false
        AND u."deletedAt" IS NULL
        AND u."createdAt" >= ${startUtc}
        AND u."createdAt" <= ${endUtc}
      GROUP BY 1
    `),

    // Cơ cấu tài khoản tạo mới trong khoảng ngày
    prisma.user.groupBy({
      by: ["status"],
      where: {
        isTestAccount: false,
        deletedAt: null,
        createdAt: { gte: startUtc, lte: endUtc },
      },
      _count: { _all: true },
    }),

    // Số sinh viên Premium đang hoạt động trong khoảng ngày
    prisma.user.count({
      where: {
        role: "STUDENT",
        status: "ACTIVE",
        isTestAccount: false,
        deletedAt: null,
        isPremium: true,
        OR: [
          { premiumExpiresAt: null },
          { premiumExpiresAt: { gt: new Date() } },
        ],
        createdAt: { gte: startUtc, lte: endUtc },
      },
    }),

    // Phiếu hỗ trợ CSKH trong khoảng ngày (cộng gộp với FeedbackReport từ baseRange)
    prisma.supportMessage
      .groupBy({
        by: ["status"],
        where: {
          createdAt: { gte: startUtc, lte: endUtc },
        },
        _count: { _all: true },
      })
      .catch(() => []),
  ]);

  const signupMap = new Map<string, number>();
  for (const row of studentSignupsRaw) {
    signupMap.set(row.dateKey, Number(row.cnt) || 0);
  }
  const studentGrowthSeries = buildDailyCountSeriesForRange(
    signupMap,
    fromKey,
    toKey
  );
  const studentGrowthTotal = studentGrowthSeries.reduce(
    (sum, pt) => sum + pt.count,
    0
  );

  // Cơ cấu tài khoản
  const userStatusMap = new Map<string, number>();
  for (const g of userStatusGroups) {
    userStatusMap.set(g.status, Number(g._count._all) || 0);
  }
  const userActive = userStatusMap.get("ACTIVE") || 0;
  const userPending = userStatusMap.get("PENDING") || 0;
  const userLocked = userStatusMap.get("LOCKED") || 0;
  const userTotal = userActive + userPending + userLocked;
  const activePercent =
    userTotal > 0 ? Math.round((userActive / userTotal) * 100) : 0;

  // Cộng gộp Góp ý (FeedbackReport từ baseRange) + CSKH (SupportMessage)
  const fbSliceCount = (key: string) =>
    baseRange.feedbackBreakdown.slices.find((s) => s.key === key)?.count || 0;
  const spMap = new Map<string, number>();
  for (const g of supportStatusGroups) {
    spMap.set(g.status, Number(g._count._all) || 0);
  }
  const supportNew = fbSliceCount("NEW") + (spMap.get("NEW") || 0);
  const supportInProgress =
    fbSliceCount("IN_PROGRESS") + (spMap.get("REPLIED") || 0);
  const supportResolved =
    fbSliceCount("RESOLVED") + (spMap.get("RESOLVED") || 0);
  const supportRejected = fbSliceCount("REJECTED");
  const supportTotal =
    supportNew + supportInProgress + supportResolved + supportRejected;
  const resolvedPercent =
    supportTotal > 0 ? Math.round((supportResolved / supportTotal) * 100) : 0;

  return {
    fromKey,
    toKey,
    submissions: baseRange.submissions,
    studentGrowth: {
      series: studentGrowthSeries,
      total: studentGrowthTotal,
    },
    topActivity: baseRange.topActivity,
    scoreDistribution: baseRange.scoreDistribution,
    hourlyActivity: baseRange.hourlyActivity,
    classEnrollments: {
      items: baseRange.classEnrollments.items.map((item) => ({
        ...item,
        href: "/admin/classes",
      })),
      totalNewStudents: baseRange.classEnrollments.totalNewStudents,
    },
    orders: baseRange.orders,
    userBreakdown: {
      total: userTotal,
      activePercent,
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
    examBreakdown: baseRange.examBreakdown,
    supportBreakdown: {
      total: supportTotal,
      resolvedPercent,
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
  };
}
