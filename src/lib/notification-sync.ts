import type { BellActionItem } from "@/lib/bell-notifications";

export interface LiveWorkCounts {
  pendingOrders: number;
  pendingEnrollments: number;
  newFeedback: number;
  newSupport: number;
  pendingUsers: number;
  pendingPasswordResets: number;
  toeicIssues: number;
}

export interface LiveBellSummaryPayload {
  adminInboxCount?: number;
  teacherOrderCount?: number;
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
