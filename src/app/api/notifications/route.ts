import { NextResponse } from "next/server";
import { guardApiLite } from "@/lib/auth/api-guard";
import { getReqLayoutUserSummary } from "@/lib/layout-request-cache";
import { getActiveAnnouncementsForUser } from "@/lib/announcements-server";

export async function GET() {
  const guard = await guardApiLite(["ADMIN", "TEACHER", "STUDENT"], {
    allowForcePasswordChange: true,
  });
  if (!guard.ok) return guard.response;

  const [summary, announcementPayload] = await Promise.all([
    getReqLayoutUserSummary(guard.user.id, guard.user.role),
    getActiveAnnouncementsForUser({
      userId: guard.user.id,
      role: guard.user.role,
    }),
  ]);

  return NextResponse.json(
    {
      notifications: summary.notifications,
      unreadPersonalNotificationCount: summary.unreadPersonalNotificationCount,
      unreadFeedbackReplyCount: summary.unreadFeedbackReplyCount,
      announcements: announcementPayload.items,
      unreadAnnouncementCount: announcementPayload.unreadCount,
      bellActionItems: summary.bellActionItems,
      ...(summary.workCounts ? { workCounts: summary.workCounts } : {}),
      ...(guard.user.role === "ADMIN"
        ? { adminInboxCount: summary.adminInboxCount }
        : {}),
      ...(guard.user.role === "TEACHER"
        ? { teacherOrderCount: summary.teacherOrderCount }
        : {}),
      ...(guard.user.role === "STUDENT"
        ? { dueReviewCount: summary.dueReviewCount }
        : {}),
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
