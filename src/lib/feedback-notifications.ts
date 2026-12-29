import { Prisma } from "@prisma/client";

export const ADMIN_FEEDBACK_REPLY_TYPE = "ADMIN_FEEDBACK_REPLY" as const;
export const TEACHER_FEEDBACK_REPLY_TYPE = "TEACHER_FEEDBACK_REPLY" as const;

export const FEEDBACK_REPLY_NOTIFICATION_TYPES = [
  ADMIN_FEEDBACK_REPLY_TYPE,
  TEACHER_FEEDBACK_REPLY_TYPE,
] as const;

export function isFeedbackReplyNotificationType(type: string): boolean {
  return (
    type === ADMIN_FEEDBACK_REPLY_TYPE || type === TEACHER_FEEDBACK_REPLY_TYPE
  );
}

export function normalizeFeedbackReplyText(
  raw: string | null | undefined
): string {
  return (raw || "").replace(/\r\n/g, "\n").trim();
}

export function buildUnreadFeedbackReplyWhere(
  userId: string
): Prisma.FeedbackReportWhereInput {
  return {
    userId,
    studentSeenReplyAt: null,
    teacherReply: { not: null },
    NOT: { teacherReply: "" },
    repliedById: { not: userId },
    replier: { role: { in: ["ADMIN", "TEACHER"] } },
  };
}

/**
 * Nguồn lọc duy nhất cho phạm vi Góp ý & Báo lỗi thuộc trách nhiệm của 1 Giảng viên.
 * Khớp 100% giữa Chuông, Menu, Bảng điều khiển (/teacher), trang duyệt góp ý (/teacher/feedback),
 * GET /api/feedback?scope=manage và quyền xử lý PATCH /api/feedback/[id]:
 * - Nếu báo lỗi gắn bài kiểm tra (examId != null): bài do GV tạo hoặc được chia sẻ quyền cộng tác.
 * - Nếu góp ý chung (examId == null): sinh viên gửi thuộc lớp học phần do GV phụ trách.
 */
export function buildTeacherFeedbackScopeWhere(
  teacherId: string
): Prisma.FeedbackReportWhereInput {
  return {
    OR: [
      {
        examId: { not: null },
        exam: {
          OR: [
            { creatorId: teacherId },
            { collaborators: { some: { teacherId } } },
          ],
        },
      },
      {
        examId: null,
        user: {
          enrollments: {
            some: {
              class: { teacherId },
            },
          },
        },
      },
    ],
  };
}

/**
 * Điều kiện SQL tương đương 100% với buildTeacherFeedbackScopeWhere.
 * Dùng trong truy vấn tổng hợp Chuông & Badge của Giảng viên (layout-request-cache.ts).
 */
export function getTeacherFeedbackScopeCondSql(
  teacherId: string,
  alias = "fr"
): Prisma.Sql {
  const fr = Prisma.raw(alias);
  return Prisma.sql`(
    (
      ${fr}."examId" IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM "Exam" ex
        WHERE ex."id" = ${fr}."examId"
          AND (
            ex."creatorId" = ${teacherId}
            OR EXISTS (
              SELECT 1
              FROM "ExamCollaborator" ec
              WHERE ec."examId" = ex."id" AND ec."teacherId" = ${teacherId}
            )
          )
      )
    )
    OR (
      ${fr}."examId" IS NULL
      AND EXISTS (
        SELECT 1
        FROM "ClassEnrollment" ce_fb
        INNER JOIN "Class" c_fb ON c_fb."id" = ce_fb."classId"
        WHERE ce_fb."studentId" = ${fr}."userId"
          AND c_fb."teacherId" = ${teacherId}
      )
    )
  )`;
}

/**
 * Gộp thông báo bị trùng cùng loại và cùng refId (giữ bản mới nhất),
 * đảm bảo không hiện 2 thẻ nổi trùng cho cùng một sự kiện.
 */
export function dedupeActiveNotifications<
  T extends { id: string; type: string; refId?: string | null }
>(rows: T[]): T[] {
  const seenRefKeys = new Set<string>();
  const result: T[] = [];
  for (const row of rows) {
    if (row.refId) {
      const key = `${row.type}:${row.refId}`;
      if (seenRefKeys.has(key)) continue;
      seenRefKeys.add(key);
    }
    result.push(row);
  }
  return result;
}
