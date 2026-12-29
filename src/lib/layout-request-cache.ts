import { cache } from "react";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  buildUnreadFeedbackReplyWhere,
  dedupeActiveNotifications,
} from "@/lib/feedback-notifications";
import {
  buildBellActionItems,
  type BellActionItem,
} from "@/lib/bell-notifications";
import {
  getActionablePendingOrderCondSql,
  getPendingPasswordResetCondSql,
  getStandalonePendingEnrollmentCondSql,
  getStudentActivePendingEnrollmentCondSql,
} from "@/lib/pending-orders-sql";
import type {
  LiveBellSummaryPayload,
  LiveWorkCounts,
} from "@/lib/notification-sync";

export interface LayoutGiftNotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  amountCoins: number | null;
  note: string | null;
  actionUrl: string | null;
  refId: string | null;
  createdAt: string;
}

export interface LayoutUserSummary {
  notifications: LayoutGiftNotificationItem[];
  unreadFeedbackReplyCount: number;
  diligenceSum: number;
  hasInProgressAttempt: boolean;
  dueReviewCount: number;
  averageScore: number | null;
  adminInboxCount: number;
  teacherOrderCount: number;
  bellActionItems: BellActionItem[];
  workCounts?: Partial<LiveWorkCounts>;
}

interface RawNotificationJsonRow {
  id: string;
  type: string;
  title: string;
  message: string;
  amountCoins: number | null;
  note: string | null;
  actionUrl: string | null;
  refId: string | null;
  createdAt: string;
}

function parseNotificationsJson(raw: unknown): LayoutGiftNotificationItem[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const rows: LayoutGiftNotificationItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Partial<RawNotificationJsonRow>;
    if (typeof r.id !== "string" || typeof r.type !== "string") continue;
    const createdIso =
      typeof r.createdAt === "string"
        ? new Date(r.createdAt).toISOString()
        : new Date().toISOString();
    rows.push({
      id: r.id,
      type: r.type,
      title: typeof r.title === "string" ? r.title : "",
      message: typeof r.message === "string" ? r.message : "",
      amountCoins: typeof r.amountCoins === "number" ? r.amountCoins : null,
      note: typeof r.note === "string" ? r.note : null,
      actionUrl: typeof r.actionUrl === "string" ? r.actionUrl : null,
      refId: typeof r.refId === "string" ? r.refId : null,
      createdAt: createdIso,
    });
  }
  return dedupeActiveNotifications(rows);
}

const EMPTY_LAYOUT_SUMMARY: LayoutUserSummary = {
  notifications: [],
  unreadFeedbackReplyCount: 0,
  diligenceSum: 0,
  hasInProgressAttempt: false,
  dueReviewCount: 0,
  averageScore: null,
  adminInboxCount: 0,
  teacherOrderCount: 0,
  bellActionItems: [],
};

/**
 * Gộp toàn bộ truy vấn realtime dùng chung giữa RootLayout và Navbar thành 1 câu SQL duy nhất
 * trong phạm vi 1 HTTP request (React cache, tuyệt đối không dùng chung giữa các user).
 * Cắt từ 6–7 lần gọi DB xuống còn 1 lần gọi DB mỗi lượt tải trang.
 */
export const getReqLayoutUserSummary = cache(
  async (userId: string, role: Role): Promise<LayoutUserSummary> => {
    const now = new Date();
    try {
      if (role === "STUDENT") {
        const rows = await prisma.$queryRaw<
          Array<{
            notificationsJson: unknown;
            unreadFeedbackReplyCount: number;
            diligenceSum: number;
            hasInProgressAttempt: boolean;
            dueReviewCount: number;
            averageScore: number | null;
            studentPendingEnrollments: number;
          }>
        >(Prisma.sql`
          SELECT
            COALESCE(
              (
                SELECT json_agg(n)
                FROM (
                  SELECT
                    "id",
                    "type",
                    "title",
                    "message",
                    "amountCoins",
                    "note",
                    "actionUrl",
                    "refId",
                    "createdAt"
                  FROM "UserNotification"
                  WHERE "userId" = ${userId} AND "dismissedAt" IS NULL
                  ORDER BY "createdAt" DESC
                  LIMIT 20
                ) n
              ),
              '[]'::json
            ) AS "notificationsJson",
            (
              SELECT COUNT(*)::int
              FROM "FeedbackReport" fr
              INNER JOIN "User" r ON r."id" = fr."repliedById"
              WHERE fr."userId" = ${userId}
                AND fr."studentSeenReplyAt" IS NULL
                AND fr."teacherReply" IS NOT NULL
                AND fr."teacherReply" <> ''
                AND fr."repliedById" <> ${userId}
                AND r."role" IN ('ADMIN', 'TEACHER')
            ) AS "unreadFeedbackReplyCount",
            COALESCE(
              (
                SELECT SUM("points")::int
                FROM "DiligenceLog"
                WHERE "userId" = ${userId}
              ),
              0
            ) AS "diligenceSum",
            EXISTS (
              SELECT 1
              FROM "Attempt"
              WHERE "studentId" = ${userId}
                AND "status" = 'IN_PROGRESS'
                AND "deletedAt" IS NULL
                AND "expiresAt" > ${now}
            ) AS "hasInProgressAttempt",
            (
              SELECT COUNT(*)::int
              FROM "ReviewCard" rc
              INNER JOIN "Exam" e ON e."id" = rc."examId"
              WHERE rc."userId" = ${userId}
                AND rc."nextReviewAt" <= ${now}
                AND e."deletedAt" IS NULL
                AND e."status" IN ('PUBLISHED', 'CLOSED')
                AND (
                  e."revealMode" <> 'EXAM_AFTER_CLOSE'
                  OR e."closeAt" IS NULL
                  OR e."closeAt" <= ${now}
                )
            ) AS "dueReviewCount",
            (
              SELECT AVG("score")::double precision
              FROM "Attempt"
              WHERE "studentId" = ${userId}
                AND "deletedAt" IS NULL
                AND "status" <> 'IN_PROGRESS'
                AND "score" IS NOT NULL
                AND (
                  "essayGradingStatus" IS NULL
                  OR "essayGradingStatus" = 'TEACHER_FINALIZED'
                )
            ) AS "averageScore",
            (
              SELECT COUNT(*)::int
              FROM "ClassEnrollment" ce
              WHERE ce."studentId" = ${userId}
                AND ${getStudentActivePendingEnrollmentCondSql()}
            ) AS "studentPendingEnrollments"
        `);
        const row = rows[0];
        if (!row) return EMPTY_LAYOUT_SUMMARY;
        const rawAvg = row.averageScore;
        const dueReviewCount = Number(row.dueReviewCount) || 0;
        const studentPendingEnrollments = Number(row.studentPendingEnrollments) || 0;
        const workCounts: LiveWorkCounts = {
          pendingOrders: 0,
          pendingEnrollments: 0,
          newFeedback: 0,
          newSupport: 0,
          pendingUsers: 0,
          pendingPasswordResets: 0,
          toeicIssues: 0,
          studentPendingEnrollments,
          dueReviewCount,
        };
        return {
          notifications: parseNotificationsJson(row.notificationsJson),
          unreadFeedbackReplyCount: Number(row.unreadFeedbackReplyCount) || 0,
          diligenceSum: Number(row.diligenceSum) || 0,
          hasInProgressAttempt: Boolean(row.hasInProgressAttempt),
          dueReviewCount,
          averageScore:
            typeof rawAvg === "number" && Number.isFinite(rawAvg)
              ? Math.round(rawAvg * 100) / 100
              : null,
          adminInboxCount: 0,
          teacherOrderCount: 0,
          bellActionItems: buildBellActionItems("STUDENT", workCounts),
          workCounts,
        };
      }

      if (role === "ADMIN") {
        const rows = await prisma.$queryRaw<
          Array<{
            notificationsJson: unknown;
            unreadFeedbackReplyCount: number;
            diligenceSum: number;
            pendingOrders: number;
            pendingEnrollments: number;
            newFeedback: number;
            newSupport: number;
            pendingUsers: number;
            pendingPasswordResets: number;
            toeicIssues: number;
          }>
        >(Prisma.sql`
          SELECT
            COALESCE(
              (
                SELECT json_agg(n)
                FROM (
                  SELECT
                    "id",
                    "type",
                    "title",
                    "message",
                    "amountCoins",
                    "note",
                    "actionUrl",
                    "refId",
                    "createdAt"
                  FROM "UserNotification"
                  WHERE "userId" = ${userId} AND "dismissedAt" IS NULL
                  ORDER BY "createdAt" DESC
                  LIMIT 20
                ) n
              ),
              '[]'::json
            ) AS "notificationsJson",
            (
              SELECT COUNT(*)::int
              FROM "FeedbackReport" fr
              INNER JOIN "User" r ON r."id" = fr."repliedById"
              WHERE fr."userId" = ${userId}
                AND fr."studentSeenReplyAt" IS NULL
                AND fr."teacherReply" IS NOT NULL
                AND fr."teacherReply" <> ''
                AND fr."repliedById" <> ${userId}
                AND r."role" IN ('ADMIN', 'TEACHER')
            ) AS "unreadFeedbackReplyCount",
            COALESCE(
              (
                SELECT SUM("points")::int
                FROM "DiligenceLog"
                WHERE "userId" = ${userId}
              ),
              0
            ) AS "diligenceSum",
            (
              SELECT COUNT(*)::int
              FROM "ClassMaterialOrder" o
              WHERE ${getActionablePendingOrderCondSql()}
            ) AS "pendingOrders",
            (
              SELECT COUNT(*)::int
              FROM "ClassEnrollment" ce
              INNER JOIN "User" u ON u."id" = ce."studentId"
              WHERE ${getStandalonePendingEnrollmentCondSql()}
            ) AS "pendingEnrollments",
            (
              SELECT COUNT(*)::int
              FROM "FeedbackReport"
              WHERE "status" = 'NEW'
            ) AS "newFeedback",
            (
              SELECT COUNT(*)::int
              FROM "SupportMessage"
              WHERE "status" = 'NEW'
            ) AS "newSupport",
            (
              SELECT COUNT(*)::int
              FROM "User"
              WHERE "role" = 'STUDENT'
                AND "status" = 'PENDING'
                AND "isTestAccount" = false
                AND "deletedAt" IS NULL
            ) AS "pendingUsers",
            (
              SELECT COUNT(*)::int
              FROM "AccessLog"
              WHERE ${getPendingPasswordResetCondSql()}
            ) AS "pendingPasswordResets",
            (
              SELECT COUNT(*)::int
              FROM "ToeicOrder"
              WHERE "toeicStatus" IN ('NEEDS_SUPPORT', 'WRONG_AMOUNT', 'EMAIL_FAILED')
            ) AS "toeicIssues"
        `);
        const row = rows[0];
        if (!row) return EMPTY_LAYOUT_SUMMARY;
        const pendingOrders = Number(row.pendingOrders) || 0;
        const pendingEnrollments = Number(row.pendingEnrollments) || 0;
        const newFeedback = Number(row.newFeedback) || 0;
        const newSupport = Number(row.newSupport) || 0;
        const pendingUsers = Number(row.pendingUsers) || 0;
        const pendingPasswordResets = Number(row.pendingPasswordResets) || 0;
        const toeicIssues = Number(row.toeicIssues) || 0;
        const workCounts: LiveWorkCounts = {
          pendingOrders,
          pendingEnrollments,
          newFeedback,
          newSupport,
          pendingUsers,
          pendingPasswordResets,
          toeicIssues,
          studentPendingEnrollments: 0,
          dueReviewCount: 0,
        };
        return {
          notifications: parseNotificationsJson(row.notificationsJson),
          unreadFeedbackReplyCount: Number(row.unreadFeedbackReplyCount) || 0,
          diligenceSum: Number(row.diligenceSum) || 0,
          hasInProgressAttempt: false,
          dueReviewCount: 0,
          averageScore: null,
          adminInboxCount: pendingOrders + newSupport + newFeedback + toeicIssues,
          teacherOrderCount: 0,
          bellActionItems: buildBellActionItems("ADMIN", workCounts),
          workCounts,
        };
      }

      // TEACHER
      const rows = await prisma.$queryRaw<
        Array<{
          notificationsJson: unknown;
          unreadFeedbackReplyCount: number;
          diligenceSum: number;
          teacherOrderCount: number;
          pendingEnrollments: number;
          pendingUsers: number;
          newFeedback: number;
        }>
      >(Prisma.sql`
        SELECT
          COALESCE(
            (
              SELECT json_agg(n)
              FROM (
                SELECT
                  "id",
                  "type",
                  "title",
                  "message",
                  "amountCoins",
                  "note",
                  "actionUrl",
                  "refId",
                  "createdAt"
                FROM "UserNotification"
                WHERE "userId" = ${userId} AND "dismissedAt" IS NULL
                ORDER BY "createdAt" DESC
                LIMIT 20
              ) n
            ),
            '[]'::json
          ) AS "notificationsJson",
          (
            SELECT COUNT(*)::int
            FROM "FeedbackReport" fr
            INNER JOIN "User" r ON r."id" = fr."repliedById"
            WHERE fr."userId" = ${userId}
              AND fr."studentSeenReplyAt" IS NULL
              AND fr."teacherReply" IS NOT NULL
              AND fr."teacherReply" <> ''
              AND fr."repliedById" <> ${userId}
              AND r."role" IN ('ADMIN', 'TEACHER')
          ) AS "unreadFeedbackReplyCount",
          COALESCE(
            (
              SELECT SUM("points")::int
              FROM "DiligenceLog"
              WHERE "userId" = ${userId}
            ),
            0
          ) AS "diligenceSum",
          (
            SELECT COUNT(*)::int
            FROM "ClassMaterialOrder" o
            LEFT JOIN "Class" c1 ON c1."id" = o."classId"
            LEFT JOIN "Class" c2 ON c2."id" = o."extraClassId"
            WHERE ${getActionablePendingOrderCondSql()}
              AND (c1."teacherId" = ${userId} OR c2."teacherId" = ${userId})
          ) AS "teacherOrderCount",
          (
            SELECT COUNT(*)::int
            FROM "ClassEnrollment" ce
            INNER JOIN "Class" c ON c."id" = ce."classId"
            INNER JOIN "User" u ON u."id" = ce."studentId"
            WHERE ${getStandalonePendingEnrollmentCondSql()}
              AND c."teacherId" = ${userId}
          ) AS "pendingEnrollments",
          (
            SELECT COUNT(*)::int
            FROM "User" u
            WHERE u."role" = 'STUDENT'
              AND u."status" = 'PENDING'
              AND u."isTestAccount" = false
              AND u."deletedAt" IS NULL
              AND EXISTS (
                SELECT 1
                FROM "ClassEnrollment" ce
                INNER JOIN "Class" c ON c."id" = ce."classId"
                WHERE ce."studentId" = u."id" AND c."teacherId" = ${userId}
              )
          ) AS "pendingUsers",
          (
            SELECT COUNT(*)::int
            FROM "FeedbackReport" fr
            INNER JOIN "Exam" ex ON ex."id" = fr."examId"
            WHERE fr."status" = 'NEW'
              AND (
                ex."creatorId" = ${userId}
                OR EXISTS (
                  SELECT 1
                  FROM "ExamCollaborator" ec
                  WHERE ec."examId" = ex."id" AND ec."teacherId" = ${userId}
                )
              )
          ) AS "newFeedback"
      `);
      const row = rows[0];
      if (!row) return EMPTY_LAYOUT_SUMMARY;
      const teacherOrderCount = Number(row.teacherOrderCount) || 0;
      const pendingEnrollments = Number(row.pendingEnrollments) || 0;
      const pendingUsers = Number(row.pendingUsers) || 0;
      const newFeedback = Number(row.newFeedback) || 0;
      const workCounts: LiveWorkCounts = {
        pendingOrders: teacherOrderCount,
        pendingEnrollments,
        newFeedback,
        newSupport: 0,
        pendingUsers,
        pendingPasswordResets: 0,
        toeicIssues: 0,
        studentPendingEnrollments: 0,
        dueReviewCount: 0,
      };
      return {
        notifications: parseNotificationsJson(row.notificationsJson),
        unreadFeedbackReplyCount: Number(row.unreadFeedbackReplyCount) || 0,
        diligenceSum: Number(row.diligenceSum) || 0,
        hasInProgressAttempt: false,
        dueReviewCount: 0,
        averageScore: null,
        adminInboxCount: 0,
        teacherOrderCount: teacherOrderCount + pendingEnrollments,
        bellActionItems: buildBellActionItems("TEACHER", workCounts),
        workCounts,
      };
    } catch {
      return EMPTY_LAYOUT_SUMMARY;
    }
  }
);

/**
 * Deduplicate per-request DB counts shared between RootLayout, Navbar, and page components.
 * Strictly scoped to a single request lifecycle (never shared across users).
 */
export const getReqUnreadFeedbackReplyCount = cache(
  async (userId: string): Promise<number> => {
    return prisma.feedbackReport
      .count({ where: buildUnreadFeedbackReplyWhere(userId) })
      .catch(() => 0);
  }
);

export const getReqUserDiligenceSum = cache(
  async (userId: string): Promise<number> => {
    const agg = await prisma.diligenceLog
      .aggregate({
        where: { userId },
        _sum: { points: true },
      })
      .catch(() => ({ _sum: { points: 0 } }));
    return agg._sum.points ?? 0;
  }
);

/**
 * Nguồn SQL duy nhất (không bọc React.cache) để đếm toàn bộ công việc cần xử lý của Admin.
 * Dùng chung cho /admin/feedback SSR và trả kèm JSON sau mỗi mutation.
 */
export async function queryAdminWorkCounts(): Promise<LiveWorkCounts> {
  const rows = await prisma.$queryRaw<
    Array<{
      pendingOrders: number;
      pendingEnrollments: number;
      newFeedback: number;
      newSupport: number;
      pendingUsers: number;
      pendingPasswordResets: number;
      toeicIssues: number;
    }>
  >(Prisma.sql`
    SELECT
      (
        SELECT COUNT(*)::int
        FROM "ClassMaterialOrder" o
        WHERE ${getActionablePendingOrderCondSql()}
      ) AS "pendingOrders",
      (
        SELECT COUNT(*)::int
        FROM "ClassEnrollment" ce
        INNER JOIN "User" u ON u."id" = ce."studentId"
        WHERE ${getStandalonePendingEnrollmentCondSql()}
      ) AS "pendingEnrollments",
      (
        SELECT COUNT(*)::int
        FROM "FeedbackReport"
        WHERE "status" = 'NEW'
      ) AS "newFeedback",
      (
        SELECT COUNT(*)::int
        FROM "SupportMessage"
        WHERE "status" = 'NEW'
      ) AS "newSupport",
      (
        SELECT COUNT(*)::int
        FROM "User"
        WHERE "role" = 'STUDENT'
          AND "status" = 'PENDING'
          AND "isTestAccount" = false
          AND "deletedAt" IS NULL
      ) AS "pendingUsers",
      (
        SELECT COUNT(*)::int
        FROM "AccessLog"
        WHERE ${getPendingPasswordResetCondSql()}
      ) AS "pendingPasswordResets",
      (
        SELECT COUNT(*)::int
        FROM "ToeicOrder"
        WHERE "toeicStatus" IN ('NEEDS_SUPPORT', 'WRONG_AMOUNT', 'EMAIL_FAILED')
      ) AS "toeicIssues"
  `);
  const row = rows[0];
  return {
    pendingOrders: Number(row?.pendingOrders) || 0,
    pendingEnrollments: Number(row?.pendingEnrollments) || 0,
    newFeedback: Number(row?.newFeedback) || 0,
    newSupport: Number(row?.newSupport) || 0,
    pendingUsers: Number(row?.pendingUsers) || 0,
    pendingPasswordResets: Number(row?.pendingPasswordResets) || 0,
    toeicIssues: Number(row?.toeicIssues) || 0,
    studentPendingEnrollments: 0,
    dueReviewCount: 0,
  };
}

/**
 * Đọc tươi số đếm chuông & badge menu ngay sau khi 1 mutation vừa cập nhật DB.
 * Tuyệt đối không ném lỗi để tránh làm hỏng kết quả API chính.
 */
export async function getLiveBellWorkSummary(
  userId: string,
  role: Role,
  options?: { dismissedNotificationIds?: string[] }
): Promise<LiveBellSummaryPayload> {
  const dismissedNotificationIds = options?.dismissedNotificationIds?.filter(
    (id): id is string => typeof id === "string" && id.length > 0
  );
  const dismissedPatch =
    dismissedNotificationIds && dismissedNotificationIds.length > 0
      ? { dismissedNotificationIds }
      : {};

  try {
    if (role === "ADMIN") {
      const workCounts = await queryAdminWorkCounts();
      return {
        adminInboxCount:
          workCounts.pendingOrders +
          workCounts.newSupport +
          workCounts.newFeedback +
          workCounts.toeicIssues,
        bellActionItems: buildBellActionItems("ADMIN", workCounts),
        workCounts,
        ...dismissedPatch,
      };
    }

    if (role === "TEACHER") {
      const rows = await prisma.$queryRaw<
        Array<{
          teacherOrderCount: number;
          pendingEnrollments: number;
          pendingUsers: number;
          newFeedback: number;
        }>
      >(Prisma.sql`
        SELECT
          (
            SELECT COUNT(*)::int
            FROM "ClassMaterialOrder" o
            LEFT JOIN "Class" c1 ON c1."id" = o."classId"
            LEFT JOIN "Class" c2 ON c2."id" = o."extraClassId"
            WHERE ${getActionablePendingOrderCondSql()}
              AND (c1."teacherId" = ${userId} OR c2."teacherId" = ${userId})
          ) AS "teacherOrderCount",
          (
            SELECT COUNT(*)::int
            FROM "ClassEnrollment" ce
            INNER JOIN "Class" c ON c."id" = ce."classId"
            INNER JOIN "User" u ON u."id" = ce."studentId"
            WHERE ${getStandalonePendingEnrollmentCondSql()}
              AND c."teacherId" = ${userId}
          ) AS "pendingEnrollments",
          (
            SELECT COUNT(*)::int
            FROM "User" u
            WHERE u."role" = 'STUDENT'
              AND u."status" = 'PENDING'
              AND u."isTestAccount" = false
              AND u."deletedAt" IS NULL
              AND EXISTS (
                SELECT 1
                FROM "ClassEnrollment" ce
                INNER JOIN "Class" c ON c."id" = ce."classId"
                WHERE ce."studentId" = u."id" AND c."teacherId" = ${userId}
              )
          ) AS "pendingUsers",
          (
            SELECT COUNT(*)::int
            FROM "FeedbackReport" fr
            INNER JOIN "Exam" ex ON ex."id" = fr."examId"
            WHERE fr."status" = 'NEW'
              AND (
                ex."creatorId" = ${userId}
                OR EXISTS (
                  SELECT 1
                  FROM "ExamCollaborator" ec
                  WHERE ec."examId" = ex."id" AND ec."teacherId" = ${userId}
                )
              )
          ) AS "newFeedback"
      `);
      const row = rows[0];
      const teacherOrderCount = Number(row?.teacherOrderCount) || 0;
      const pendingEnrollments = Number(row?.pendingEnrollments) || 0;
      const pendingUsers = Number(row?.pendingUsers) || 0;
      const newFeedback = Number(row?.newFeedback) || 0;
      const workCounts: LiveWorkCounts = {
        pendingOrders: teacherOrderCount,
        pendingEnrollments,
        newFeedback,
        newSupport: 0,
        pendingUsers,
        pendingPasswordResets: 0,
        toeicIssues: 0,
        studentPendingEnrollments: 0,
        dueReviewCount: 0,
      };
      return {
        teacherOrderCount: teacherOrderCount + pendingEnrollments,
        bellActionItems: buildBellActionItems("TEACHER", workCounts),
        workCounts,
        ...dismissedPatch,
      };
    }

    if (role === "STUDENT") {
      const now = new Date();
      const rows = await prisma.$queryRaw<
        Array<{
          dueReviewCount: number;
          studentPendingEnrollments: number;
        }>
      >(Prisma.sql`
        SELECT
          (
            SELECT COUNT(*)::int
            FROM "ReviewCard" rc
            INNER JOIN "Exam" e ON e."id" = rc."examId"
            WHERE rc."userId" = ${userId}
              AND rc."nextReviewAt" <= ${now}
              AND e."deletedAt" IS NULL
              AND e."status" IN ('PUBLISHED', 'CLOSED')
              AND (
                e."revealMode" <> 'EXAM_AFTER_CLOSE'
                OR e."closeAt" IS NULL
                OR e."closeAt" <= ${now}
              )
          ) AS "dueReviewCount",
          (
            SELECT COUNT(*)::int
            FROM "ClassEnrollment" ce
            WHERE ce."studentId" = ${userId}
              AND ${getStudentActivePendingEnrollmentCondSql()}
          ) AS "studentPendingEnrollments"
      `);
      const row = rows[0];
      const dueReviewCount = Number(row?.dueReviewCount) || 0;
      const studentPendingEnrollments =
        Number(row?.studentPendingEnrollments) || 0;
      const workCounts: LiveWorkCounts = {
        pendingOrders: 0,
        pendingEnrollments: 0,
        newFeedback: 0,
        newSupport: 0,
        pendingUsers: 0,
        pendingPasswordResets: 0,
        toeicIssues: 0,
        studentPendingEnrollments,
        dueReviewCount,
      };
      return {
        dueReviewCount,
        bellActionItems: buildBellActionItems("STUDENT", workCounts),
        workCounts,
        ...dismissedPatch,
      };
    }

    return dismissedPatch;
  } catch {
    return dismissedPatch;
  }
}

/**
 * Gỡ các thông báo ADMIN_PASSWORD_RESET_MISMATCH chưa đọc của tài khoản vừa được xử lý quên mật khẩu
 * (cấp mật khẩu tạm hoặc hủy yêu cầu). Trả về danh sách id thuộc actorAdminId để gỡ tức thì trên UI.
 */
export async function dismissAdminPasswordResetNotifications(
  usernames: Array<string | null | undefined>,
  actorAdminId: string
): Promise<string[]> {
  try {
    const cleanSet = new Set<string>();
    for (const raw of usernames) {
      const trimmed = (raw || "").trim();
      if (!trimmed) continue;
      cleanSet.add(trimmed);
      cleanSet.add(trimmed.toUpperCase());
    }
    const targets = Array.from(cleanSet);
    if (targets.length === 0) return [];

    const matched = await prisma.userNotification.findMany({
      where: {
        type: "ADMIN_PASSWORD_RESET_MISMATCH",
        dismissedAt: null,
        OR: targets.map((u) => ({
          refId: {
            startsWith: `pwd_reset_mismatch:${u}:`,
            mode: "insensitive" as const,
          },
        })),
      },
      select: { id: true, userId: true },
    });

    if (matched.length === 0) return [];

    await prisma.userNotification.updateMany({
      where: { id: { in: matched.map((m) => m.id) } },
      data: { dismissedAt: new Date() },
    });

    return matched
      .filter((m) => m.userId === actorAdminId)
      .map((m) => m.id);
  } catch {
    return [];
  }
}
