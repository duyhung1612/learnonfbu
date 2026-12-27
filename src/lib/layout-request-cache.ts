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
              FROM "ClassEnrollment"
              WHERE "studentId" = ${userId}
                AND "approvalStatus" = 'PENDING'
            ) AS "studentPendingEnrollments"
        `);
        const row = rows[0];
        if (!row) return EMPTY_LAYOUT_SUMMARY;
        const rawAvg = row.averageScore;
        const studentPendingEnrollments = Number(row.studentPendingEnrollments) || 0;
        return {
          notifications: parseNotificationsJson(row.notificationsJson),
          unreadFeedbackReplyCount: Number(row.unreadFeedbackReplyCount) || 0,
          diligenceSum: Number(row.diligenceSum) || 0,
          hasInProgressAttempt: Boolean(row.hasInProgressAttempt),
          dueReviewCount: Number(row.dueReviewCount) || 0,
          averageScore:
            typeof rawAvg === "number" && Number.isFinite(rawAvg)
              ? Math.round(rawAvg * 100) / 100
              : null,
          adminInboxCount: 0,
          teacherOrderCount: 0,
          bellActionItems: buildBellActionItems("STUDENT", {
            studentPendingEnrollments,
          }),
        };
      }

      if (role === "ADMIN") {
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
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
              WHERE o."approvalStatus" = 'PENDING'
                AND o."status" <> 'CANCELLED'
                AND NOT EXISTS (SELECT 1 FROM "ToeicOrder" t WHERE t."orderId" = o."id")
            ) AS "pendingOrders",
            (
              SELECT COUNT(*)::int
              FROM "ClassEnrollment" ce
              INNER JOIN "User" u ON u."id" = ce."studentId"
              WHERE ce."approvalStatus" = 'PENDING'
                AND u."isTestAccount" = false
                AND u."deletedAt" IS NULL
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
              WHERE "action" = 'PASSWORD_RESET_REQUEST'
                AND "createdAt" >= ${sevenDaysAgo}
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
        return {
          notifications: parseNotificationsJson(row.notificationsJson),
          unreadFeedbackReplyCount: Number(row.unreadFeedbackReplyCount) || 0,
          diligenceSum: Number(row.diligenceSum) || 0,
          hasInProgressAttempt: false,
          dueReviewCount: 0,
          averageScore: null,
          adminInboxCount: pendingOrders + newSupport + newFeedback,
          teacherOrderCount: 0,
          bellActionItems: buildBellActionItems("ADMIN", {
            pendingOrders,
            pendingEnrollments,
            newFeedback,
            newSupport,
            pendingUsers,
            pendingPasswordResets,
            toeicIssues,
          }),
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
            WHERE o."status" IN ('PENDING', 'CONFIRMED')
              AND o."approvalStatus" = 'PENDING'
              AND NOT EXISTS (SELECT 1 FROM "ToeicOrder" t WHERE t."orderId" = o."id")
              AND (c1."teacherId" = ${userId} OR c2."teacherId" = ${userId})
          ) AS "teacherOrderCount",
          (
            SELECT COUNT(*)::int
            FROM "ClassEnrollment" ce
            INNER JOIN "Class" c ON c."id" = ce."classId"
            INNER JOIN "User" u ON u."id" = ce."studentId"
            WHERE ce."approvalStatus" = 'PENDING'
              AND u."isTestAccount" = false
              AND u."deletedAt" IS NULL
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
      return {
        notifications: parseNotificationsJson(row.notificationsJson),
        unreadFeedbackReplyCount: Number(row.unreadFeedbackReplyCount) || 0,
        diligenceSum: Number(row.diligenceSum) || 0,
        hasInProgressAttempt: false,
        dueReviewCount: 0,
        averageScore: null,
        adminInboxCount: 0,
        teacherOrderCount,
        bellActionItems: buildBellActionItems("TEACHER", {
          pendingOrders: teacherOrderCount,
          pendingEnrollments,
          pendingUsers,
          newFeedback,
        }),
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
