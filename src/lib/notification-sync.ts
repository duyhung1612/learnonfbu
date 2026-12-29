import type { BellActionItem, BellWorkCounts } from "@/lib/bell-notifications";

export type LiveWorkCounts = BellWorkCounts;

export interface LiveBellSummaryPayload {
  issuedAt?: number;
  adminInboxCount?: number;
  teacherOrderCount?: number;
  dueReviewCount?: number;
  unreadFeedbackReplyCount?: number;
  bellActionItems?: BellActionItem[];
  workCounts?: Partial<LiveWorkCounts>;
  dismissedNotificationIds?: string[];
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
