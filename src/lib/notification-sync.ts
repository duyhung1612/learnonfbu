import type { BellActionItem, BellWorkCounts } from "@/lib/bell-notifications";

export type LiveWorkCounts = BellWorkCounts;

export interface LiveBellSummaryPayload {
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
  window.dispatchEvent(
    new CustomEvent("fbu-notifications-updated", { detail: summary })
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
