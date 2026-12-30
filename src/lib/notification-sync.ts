import type { BellActionItem, BellWorkCounts } from "@/lib/bell-notifications";

export type LiveWorkCounts = BellWorkCounts;

export interface LiveBellSummaryPayload {
  issuedAt?: number;
  adminInboxCount?: number;
  teacherOrderCount?: number;
  dueReviewCount?: number;
  unreadFeedbackReplyCount?: number;
  unreadPersonalNotificationCount?: number;
  bellActionItems?: BellActionItem[];
  workCounts?: Partial<LiveWorkCounts>;
  dismissedNotificationIds?: string[];
}

export function dispatchAnnouncementRead(payload: {
  id: string;
  readAt?: string | null;
  ackedAt?: string | null;
  ack?: boolean;
}): void {
  if (typeof window === "undefined" || !payload.id) return;
  window.dispatchEvent(
    new CustomEvent("fbu-announcement-read", { detail: payload })
  );
}

export function dispatchNotificationSummary(
  summary?: LiveBellSummaryPayload | null
): void {
  if (typeof window === "undefined" || !summary) return;
  const payload: LiveBellSummaryPayload = {
    ...summary,
    issuedAt:
      typeof summary.issuedAt === "number" && Number.isFinite(summary.issuedAt)
        ? summary.issuedAt
        : Date.now(),
  };
  window.dispatchEvent(
    new CustomEvent("fbu-notifications-updated", { detail: payload })
  );
  if (Array.isArray(summary.dismissedNotificationIds)) {
    for (const id of summary.dismissedNotificationIds) {
      if (typeof id === "string" && id) {
        window.dispatchEvent(
          new CustomEvent("fbu-notification-dismissed", { detail: { id } })
        );
      }
    }
  }
}
