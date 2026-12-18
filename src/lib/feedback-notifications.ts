import type { Prisma } from "@prisma/client";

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
 * Gộp thông báo phản hồi góp ý bị trùng cùng refId (giữ bản mới nhất),
 * đảm bảo không hiện 2 thẻ nổi trùng cho cùng một góp ý.
 */
export function dedupeActiveNotifications<
  T extends { id: string; type: string; refId?: string | null }
>(rows: T[]): T[] {
  const seenFeedbackRefIds = new Set<string>();
  const result: T[] = [];
  for (const row of rows) {
    if (isFeedbackReplyNotificationType(row.type) && row.refId) {
      if (seenFeedbackRefIds.has(row.refId)) continue;
      seenFeedbackRefIds.add(row.refId);
    }
    result.push(row);
  }
  return result;
}
