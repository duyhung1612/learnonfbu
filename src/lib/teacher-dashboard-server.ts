import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  buildHourlyActivity,
  buildScoreDistribution,
  buildTopClassItems,
  buildTopExamItems,
  truncateChartLabel,
} from "@/lib/admin-dashboard-analytics";
import {
  buildDailyOrderSeriesForRange,
  buildDailySubmissionSeriesFromCountsForRange,
  buildExamAvgScoreItems,
  type TeacherDashboardRangeData,
} from "@/lib/teacher-dashboard-analytics";
import { buildTeacherFeedbackScopeWhere } from "@/lib/feedback-notifications";

interface SubmittedAggRow {
  dailyCounts: Array<{ dateKey: string; cnt: number }> | null;
  scoreStats: {
    avgScore: number | null;
    below5: number;
    b5to6_5: number;
    b6_5to8: number;
    b8to9: number;
    b9to10: number;
  } | null;
  totalGradedExams: number;
  examAvgScores: Array<{
    id: string;
    title: string;
    shareCode: string;
    avgScore: number;
    gradedCount: number;
    passCount: number;
  }> | null;
}

interface TopActivityAggRow {
  totalExamAttempts: number;
  totalExamSubmitted: number;
  totalClassAttempts: number;
  totalClassSubmitted: number;
  topExams: Array<{
    id: string;
    title: string;
    shareCode: string;
    questionCount: number;
    attemptCount: number;
    submittedCount: number;
    testAttemptCount: number;
  }> | null;
  topClasses: Array<{
    id: string;
    code: string;
    name: string;
    studentCount: number;
    attemptCount: number;
    submittedCount: number;
  }> | null;
}

interface ClassEnrollmentAggRow {
  totalNewStudents: number;
  items: Array<{
    id: string;
    code: string;
    name: string;
    newStudentCount: number;
    totalStudentCount: number;
    examCount: number;
  }> | null;
}

export async function loadTeacherDashboardRangeData(params: {
  userId: string;
  isAdmin: boolean;
  fromKey: string;
  toKey: string;
}): Promise<TeacherDashboardRangeData> {
  const { userId, isAdmin, fromKey, toKey } = params;
  const startUtc = new Date(`${fromKey}T00:00:00.000+07:00`);
  const endUtc = new Date(`${toKey}T23:59:59.999+07:00`);

  const teacherExamFilterSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`AND (
        e."creatorId" = ${userId}
        OR EXISTS (
          SELECT 1 FROM "ExamCollaborator" ec
          WHERE ec."examId" = e."id" AND ec."teacherId" = ${userId}
        )
      )`;

  const teacherClassWhereSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`WHERE c."teacherId" = ${userId}`;

  const teacherClassAndSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`AND c."teacherId" = ${userId}`;

  const teacherOrderSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`AND (c."teacherId" = ${userId} OR ec."teacherId" = ${userId})`;

  const examWhere: {
    deletedAt: null;
    createdAt: { gte: Date; lte: Date };
    OR?: Array<{
      creatorId?: string;
      collaborators?: { some: { teacherId: string } };
    }>;
  } = isAdmin
    ? { deletedAt: null, createdAt: { gte: startUtc, lte: endUtc } }
    : {
        deletedAt: null,
        createdAt: { gte: startUtc, lte: endUtc },
        OR: [
          { creatorId: userId },
          { collaborators: { some: { teacherId: userId } } },
        ],
      };

  const [
    submittedAggRows,
    hourlyAttemptsRaw,
    topActivityRows,
    classEnrollmentAggRows,
    dailyOrdersRaw,
    examStatusGroups,
    feedbackStatusGroups,
  ] = await Promise.all([
    // 1. Gộp Lượt nộp theo ngày + Phổ điểm + Điểm TB theo đề trong 1 lượt quét
    prisma.$queryRaw<SubmittedAggRow[]>(Prisma.sql`
      WITH submitted_in_range AS (
        SELECT
          a."examId",
          e."title",
          e."shareCode",
          e."createdAt" AS "examCreatedAt",
          a."submittedAt",
          a."score"
        FROM "Attempt" a
        INNER JOIN "Exam" e ON e."id" = a."examId"
        INNER JOIN "User" u ON u."id" = a."studentId"
        WHERE a."deletedAt" IS NULL
          AND e."deletedAt" IS NULL
          AND u."deletedAt" IS NULL
          AND a."status" <> 'IN_PROGRESS'
          AND a."submittedAt" >= ${startUtc}
          AND a."submittedAt" <= ${endUtc}
          AND u."isTestAccount" = false
          AND u."deletedAt" IS NULL
          ${teacherExamFilterSql}
      ),
      daily AS (
        SELECT
          TO_CHAR("submittedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "dateKey",
          COUNT(*)::int AS cnt
        FROM submitted_in_range
        GROUP BY 1
      ),
      scores AS (
        SELECT
          AVG("score")::float8 AS "avgScore",
          COUNT(*) FILTER (WHERE "score" < 5)::int AS "below5",
          COUNT(*) FILTER (WHERE "score" >= 5 AND "score" < 6.5)::int AS "b5to6_5",
          COUNT(*) FILTER (WHERE "score" >= 6.5 AND "score" < 8)::int AS "b6_5to8",
          COUNT(*) FILTER (WHERE "score" >= 8 AND "score" < 9)::int AS "b8to9",
          COUNT(*) FILTER (WHERE "score" >= 9)::int AS "b9to10"
        FROM submitted_in_range
        WHERE "score" IS NOT NULL
      ),
      by_exam AS (
        SELECT
          "examId" AS id,
          "title",
          "shareCode",
          AVG("score")::float8 AS "avgScore",
          COUNT(*)::int AS "gradedCount",
          COUNT(*) FILTER (WHERE "score" >= 5)::int AS "passCount",
          "examCreatedAt"
        FROM submitted_in_range
        WHERE "score" IS NOT NULL
        GROUP BY "examId", "title", "shareCode", "examCreatedAt"
      )
      SELECT
        COALESCE((SELECT json_agg(row_to_json(d)) FROM daily d), '[]'::json) AS "dailyCounts",
        (SELECT row_to_json(s) FROM scores s) AS "scoreStats",
        (SELECT COUNT(*)::int FROM by_exam) AS "totalGradedExams",
        COALESCE(
          (
            SELECT json_agg(row_to_json(te))
            FROM (
              SELECT id, "title", "shareCode", "avgScore", "gradedCount", "passCount"
              FROM by_exam
              ORDER BY "gradedCount" DESC, "examCreatedAt" DESC
              LIMIT 6
            ) te
          ),
          '[]'::json
        ) AS "examAvgScores"
    `),

    // 2. Khung giờ sinh viên bắt đầu làm bài (giờ Việt Nam)
    prisma.$queryRaw<Array<{ hourVn: number; cnt: number }>>(Prisma.sql`
      SELECT
        EXTRACT(HOUR FROM (a."startedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS "hourVn",
        COUNT(*)::int AS cnt
      FROM "Attempt" a
      INNER JOIN "Exam" e ON e."id" = a."examId"
      INNER JOIN "User" u ON u."id" = a."studentId"
      WHERE a."deletedAt" IS NULL
        AND e."deletedAt" IS NULL
        AND a."startedAt" >= ${startUtc}
        AND a."startedAt" <= ${endUtc}
        AND u."isTestAccount" = false
        AND u."deletedAt" IS NULL
        ${teacherExamFilterSql}
      GROUP BY 1
      ORDER BY 1
    `),

    // 3. Gộp Top bài kiểm tra sôi nổi nhất + Top lớp học phần sôi nổi nhất + tổng thực tế
    prisma.$queryRaw<TopActivityAggRow[]>(Prisma.sql`
      WITH activity_in_range AS (
        SELECT
          a."id",
          a."examId",
          a."studentId",
          a."status",
          u."isTestAccount"
        FROM "Attempt" a
        INNER JOIN "Exam" e ON e."id" = a."examId"
        INNER JOIN "User" u ON u."id" = a."studentId"
        WHERE a."deletedAt" IS NULL
          AND e."deletedAt" IS NULL
          AND u."deletedAt" IS NULL
          ${teacherExamFilterSql}
          AND (
            (a."status" <> 'IN_PROGRESS' AND a."submittedAt" >= ${startUtc} AND a."submittedAt" <= ${endUtc})
            OR (a."status" = 'IN_PROGRESS' AND a."startedAt" >= ${startUtc} AND a."startedAt" <= ${endUtc})
            OR (a."status" <> 'IN_PROGRESS' AND a."submittedAt" IS NULL AND a."startedAt" >= ${startUtc} AND a."startedAt" <= ${endUtc})
          )
      ),
      exam_stats AS (
        SELECT
          e."id",
          e."title",
          e."shareCode",
          e."createdAt",
          (SELECT COUNT(*)::int FROM "Question" q WHERE q."examId" = e."id") AS "questionCount",
          COUNT(ar."id") FILTER (WHERE ar."isTestAccount" = false)::int AS "attemptCount",
          COUNT(ar."id") FILTER (WHERE ar."isTestAccount" = false AND ar."status" <> 'IN_PROGRESS')::int AS "submittedCount",
          COUNT(ar."id") FILTER (WHERE ar."isTestAccount" = true)::int AS "testAttemptCount"
        FROM activity_in_range ar
        INNER JOIN "Exam" e ON e."id" = ar."examId"
        GROUP BY e."id", e."title", e."shareCode", e."createdAt"
        HAVING COUNT(ar."id") FILTER (WHERE ar."isTestAccount" = false) > 0
      ),
      real_attempts AS (
        SELECT "id", "examId", "studentId", "status"
        FROM activity_in_range
        WHERE "isTestAccount" = false
      ),
      exam_class_counts AS (
        SELECT ec."examId", COUNT(*)::int AS class_cnt
        FROM "ExamClass" ec
        GROUP BY ec."examId"
      ),
      matched_class_attempts AS (
        SELECT
          ec."classId",
          ra."id" AS "attemptId",
          ra."status"
        FROM real_attempts ra
        INNER JOIN "ExamClass" ec ON ec."examId" = ra."examId"
        INNER JOIN exam_class_counts ecc ON ecc."examId" = ra."examId"
        INNER JOIN "Class" c ON c."id" = ec."classId"
        WHERE (
          ecc.class_cnt = 1
          OR EXISTS (
            SELECT 1
            FROM "ClassEnrollment" ce
            WHERE ce."classId" = ec."classId"
              AND ce."studentId" = ra."studentId"
              AND ce."approvalStatus" = 'APPROVED'
          )
        )
        ${teacherClassAndSql}
      ),
      distinct_class_attempts AS (
        SELECT DISTINCT "attemptId", "status"
        FROM matched_class_attempts
      ),
      class_stats AS (
        SELECT
          c."id",
          c."code",
          c."name",
          c."createdAt",
          (
            SELECT COUNT(*)::int
            FROM "ClassEnrollment" ce
            INNER JOIN "User" su ON su."id" = ce."studentId"
            WHERE ce."classId" = c."id"
              AND ce."approvalStatus" = 'APPROVED'
              AND su."role" = 'STUDENT'
              AND su."status" = 'ACTIVE'
              AND su."isTestAccount" = false
              AND su."deletedAt" IS NULL
          ) AS "studentCount",
          COUNT(DISTINCT mca."attemptId")::int AS "attemptCount",
          COUNT(DISTINCT mca."attemptId") FILTER (WHERE mca."status" <> 'IN_PROGRESS')::int AS "submittedCount"
        FROM matched_class_attempts mca
        INNER JOIN "Class" c ON c."id" = mca."classId"
        GROUP BY c."id", c."code", c."name", c."createdAt"
      )
      SELECT
        COALESCE((SELECT SUM("attemptCount")::int FROM exam_stats), 0)::int AS "totalExamAttempts",
        COALESCE((SELECT SUM("submittedCount")::int FROM exam_stats), 0)::int AS "totalExamSubmitted",
        COALESCE((SELECT COUNT(*)::int FROM distinct_class_attempts), 0)::int AS "totalClassAttempts",
        COALESCE((SELECT COUNT(*) FILTER (WHERE "status" <> 'IN_PROGRESS')::int FROM distinct_class_attempts), 0)::int AS "totalClassSubmitted",
        COALESCE(
          (
            SELECT json_agg(row_to_json(te))
            FROM (
              SELECT id, "title", "shareCode", "questionCount", "attemptCount", "submittedCount", "testAttemptCount"
              FROM exam_stats
              ORDER BY "submittedCount" DESC, "attemptCount" DESC, "createdAt" DESC
              LIMIT 5
            ) te
          ),
          '[]'::json
        ) AS "topExams",
        COALESCE(
          (
            SELECT json_agg(row_to_json(tc))
            FROM (
              SELECT id, "code", "name", "studentCount", "attemptCount", "submittedCount"
              FROM class_stats
              ORDER BY "submittedCount" DESC, "attemptCount" DESC, "createdAt" DESC
              LIMIT 5
            ) tc
          ),
          '[]'::json
        ) AS "topClasses"
    `),

    // 4. Sinh viên mới vào lớp trong khoảng ngày (kèm tổng sĩ số hiện tại ở tooltip)
    prisma.$queryRaw<ClassEnrollmentAggRow[]>(Prisma.sql`
      WITH class_enrollment_stats AS (
        SELECT
          c."id",
          c."code",
          c."name",
          COUNT(ce."id") FILTER (
            WHERE ce."approvalStatus" = 'APPROVED'
              AND u."id" IS NOT NULL
              AND COALESCE(ce."approvedAt", ce."createdAt") >= ${startUtc}
              AND COALESCE(ce."approvedAt", ce."createdAt") <= ${endUtc}
          )::int AS "newStudentCount",
          COUNT(ce."id") FILTER (
            WHERE ce."approvalStatus" = 'APPROVED'
              AND u."id" IS NOT NULL
          )::int AS "totalStudentCount",
          (
            SELECT COUNT(*)::int
            FROM "ExamClass" ec
            INNER JOIN "Exam" e ON e."id" = ec."examId"
            WHERE ec."classId" = c."id"
              AND e."deletedAt" IS NULL
          ) AS "examCount"
        FROM "Class" c
        LEFT JOIN "ClassEnrollment" ce ON ce."classId" = c."id"
        LEFT JOIN "User" u
          ON u."id" = ce."studentId"
          AND u."role" = 'STUDENT'
          AND u."status" = 'ACTIVE'
          AND u."isTestAccount" = false
          AND u."deletedAt" IS NULL
        ${teacherClassWhereSql}
        GROUP BY c."id", c."code", c."name"
      )
      SELECT
        COALESCE((SELECT SUM("newStudentCount")::int FROM class_enrollment_stats), 0)::int AS "totalNewStudents",
        COALESCE(
          (
            SELECT json_agg(row_to_json(ces))
            FROM (
              SELECT id, "code", "name", "newStudentCount", "totalStudentCount", "examCount"
              FROM class_enrollment_stats
              WHERE "newStudentCount" > 0
              ORDER BY "newStudentCount" DESC, "code" ASC
              LIMIT 8
            ) ces
          ),
          '[]'::json
        ) AS "items"
    `),

    // 5. Đơn mua học phần đã duyệt trong khoảng ngày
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
          AND o."createdAt" >= ${startUtc}
          AND o."createdAt" <= ${endUtc}
          ${teacherOrderSql}
        GROUP BY 1
      `)
      .catch(() => []),

    // 6. Cơ cấu bài kiểm tra tạo mới trong khoảng ngày
    prisma.exam.groupBy({
      by: ["status"],
      where: examWhere,
      _count: { _all: true },
    }),

    // 7. Góp ý & Báo lỗi gửi trong khoảng ngày (đúng phạm vi phụ trách của giảng viên)
    prisma.feedbackReport
      .groupBy({
        by: ["status"],
        where: {
          createdAt: { gte: startUtc, lte: endUtc },
          ...(isAdmin ? {} : buildTeacherFeedbackScopeWhere(userId)),
        },
        _count: { _all: true },
      })
      .catch(() => []),
  ]);

  const submittedAgg = submittedAggRows[0];
  const dailyCountMap = new Map<string, number>();
  for (const row of submittedAgg?.dailyCounts ?? []) {
    dailyCountMap.set(row.dateKey, Number(row.cnt) || 0);
  }
  const submissionSeries = buildDailySubmissionSeriesFromCountsForRange(
    dailyCountMap,
    fromKey,
    toKey
  );
  const submissionTotal = submissionSeries.reduce((s, p) => s + p.count, 0);

  const scoreStats = submittedAgg?.scoreStats;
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

  const examAvgScores = buildExamAvgScoreItems(
    (submittedAgg?.examAvgScores ?? []).map((r) => ({
      id: r.id,
      title: r.title,
      shareCode: r.shareCode,
      avgScore: Number(r.avgScore) || 0,
      gradedCount: Number(r.gradedCount) || 0,
      passCount: Number(r.passCount) || 0,
    }))
  );

  const hourlyRaw = buildHourlyActivity(
    hourlyAttemptsRaw.map((r) => ({
      hourVn: Number(r.hourVn) || 0,
      cnt: Number(r.cnt) || 0,
    }))
  );

  const topAgg = topActivityRows[0];
  const testAttemptsByExamId: Record<string, number> = {};
  for (const row of topAgg?.topExams ?? []) {
    const cnt = Number(row.testAttemptCount) || 0;
    if (cnt > 0) testAttemptsByExamId[row.id] = cnt;
  }

  const topExams = buildTopExamItems(
    (topAgg?.topExams ?? []).map((e) => ({
      id: e.id,
      title: e.title,
      shareCode: e.shareCode,
      questionCount: Number(e.questionCount) || 0,
      attemptCount: Number(e.attemptCount) || 0,
      submittedCount: Number(e.submittedCount) || 0,
    })),
    testAttemptsByExamId
  );

  const topClasses = buildTopClassItems(
    (topAgg?.topClasses ?? []).map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      studentCount: Number(c.studentCount) || 0,
      attemptCount: Number(c.attemptCount) || 0,
      submittedCount: Number(c.submittedCount) || 0,
    }))
  );

  const enrollmentAgg = classEnrollmentAggRows[0];
  const classEnrollmentItems = (enrollmentAgg?.items ?? []).map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    shortName: truncateChartLabel(`${c.code} - ${c.name}`, 26),
    studentCount: Number(c.newStudentCount) || 0,
    totalStudentCount: Number(c.totalStudentCount) || 0,
    examCount: Number(c.examCount) || 0,
    href: `/teacher/classes?classId=${encodeURIComponent(c.id)}`,
  }));

  const orderMap = new Map<string, { orderCount: number; revenueVnd: number }>();
  for (const row of dailyOrdersRaw) {
    orderMap.set(row.dateKey, {
      orderCount: Number(row.orderCount) || 0,
      revenueVnd: Number(row.revenueVnd) || 0,
    });
  }
  const orderSeries = buildDailyOrderSeriesForRange(orderMap, fromKey, toKey);
  const totalConfirmedOrders = orderSeries.reduce(
    (sum, pt) => sum + pt.orderCount,
    0
  );
  const totalRevenue = orderSeries.reduce((sum, pt) => sum + pt.revenueVnd, 0);

  const examStatusMap = new Map<string, number>();
  for (const g of examStatusGroups) {
    examStatusMap.set(g.status, Number(g._count._all) || 0);
  }
  const examPublished = examStatusMap.get("PUBLISHED") || 0;
  const examDraft = examStatusMap.get("DRAFT") || 0;
  const examClosed = examStatusMap.get("CLOSED") || 0;
  const examTotal = examPublished + examDraft + examClosed;
  const publishedPercent =
    examTotal > 0 ? Math.round((examPublished / examTotal) * 100) : 0;

  const fbMap = new Map<string, number>();
  for (const g of feedbackStatusGroups) {
    fbMap.set(g.status, Number(g._count._all) || 0);
  }
  const fbNew = fbMap.get("NEW") || 0;
  const fbInProgress = fbMap.get("IN_PROGRESS") || 0;
  const fbResolved = (fbMap.get("RESOLVED") || 0) + (fbMap.get("EXPLAINED") || 0);
  const fbRejected = fbMap.get("REJECTED") || 0;
  const fbTotal = fbNew + fbInProgress + fbResolved + fbRejected;
  const resolvedPercent =
    fbTotal > 0 ? Math.round((fbResolved / fbTotal) * 100) : 0;

  return {
    fromKey,
    toKey,
    submissions: {
      series: submissionSeries,
      total: submissionTotal,
    },
    topActivity: {
      exams: topExams,
      classes: topClasses,
      totalExamAttempts: Number(topAgg?.totalExamAttempts) || 0,
      totalExamSubmitted: Number(topAgg?.totalExamSubmitted) || 0,
      totalClassAttempts: Number(topAgg?.totalClassAttempts) || 0,
      totalClassSubmitted: Number(topAgg?.totalClassSubmitted) || 0,
    },
    scoreDistribution,
    hourlyActivity: {
      slots: hourlyRaw.slots,
      totalAttempts: hourlyRaw.totalAttempts30d,
      peakSlot: hourlyRaw.peakSlot,
      peakCount: hourlyRaw.peakCount,
    },
    classEnrollments: {
      items: classEnrollmentItems,
      totalNewStudents: Number(enrollmentAgg?.totalNewStudents) || 0,
    },
    examAvgScores: {
      items: examAvgScores,
      totalGradedExams: Number(submittedAgg?.totalGradedExams) || 0,
    },
    orders: {
      series: orderSeries,
      totalConfirmedOrders,
      totalRevenue,
    },
    examBreakdown: {
      total: examTotal,
      publishedPercent,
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
    feedbackBreakdown: {
      total: fbTotal,
      resolvedPercent,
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
  };
}
