import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { getAppSettings } from "@/lib/app-settings";
import { getActiveAnnouncementsForUser } from "@/lib/announcements-server";
import { getReqLayoutUserSummary } from "@/lib/layout-request-cache";
import {
  computeUnifiedNavBadges,
  isRedundantBellUserNotificationType,
} from "@/lib/bell-notifications";
import { isFeedbackReplyNotificationType } from "@/lib/feedback-notifications";
import { loadPendingWorkDetailsForUser } from "@/lib/all-notifications-server";
import {
  normalizeOptionalRoleTerminology,
  normalizeRoleTerminologyForDisplay,
} from "@/lib/role-terminology";
import {
  extractIdentifierFromNotification,
  getNotificationCategory,
  resolveNotificationTargetUrl,
} from "@/lib/notification-links";
import {
  AllNotificationsClient,
  type ArchiveNotificationRow,
} from "@/components/AllNotificationsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tất cả thông báo",
  description:
    "Xem đồng bộ toàn bộ việc cần xử lý và lịch sử thông báo của tài khoản: đã đọc, chưa đọc, tìm kiếm, lọc theo loại và mở đúng mục chi tiết.",
  canonicalPath: "/notifications",
  noIndex: true,
});

export default async function AllNotificationsPage() {
  const user = await requireUser();

  const [personalRows, announcementPayload, layoutSummary, settings] =
    await Promise.all([
      prisma.userNotification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 300,
        select: {
          id: true,
          type: true,
          title: true,
          message: true,
          amountCoins: true,
          note: true,
          actionUrl: true,
          refId: true,
          dismissedAt: true,
          createdAt: true,
        },
      }),
      getActiveAnnouncementsForUser({
        userId: user.id,
        role: user.role,
      }).catch(() => ({ items: [], unreadCount: 0, urgentUnreadIds: [] })),
      getReqLayoutUserSummary(user.id, user.role),
      getAppSettings().catch(() => ({
        profileCheckEnabled: true,
        profileCheckVersion: 1,
      })),
    ]);

  const activeProfileCheckVersion = Math.max(
    1,
    settings.profileCheckVersion ?? 1
  );
  const needsProfileCheck = Boolean(
    settings.profileCheckEnabled !== false &&
      (user.profileVerifiedVersion ?? 0) < activeProfileCheckVersion
  );

  const pendingWorkResult = await loadPendingWorkDetailsForUser({
    userId: user.id,
    role: user.role,
    workCounts: layoutSummary.workCounts,
    unreadFeedbackReplyCount: layoutSummary.unreadFeedbackReplyCount,
    needsProfileCheck,
  });

  const activeOrderIdSet = new Set(pendingWorkResult.activeOrderIds);
  const activeFeedbackIdSet = new Set(pendingWorkResult.activeFeedbackIds);
  const activeSupportTicketCodeSet = new Set(
    pendingWorkResult.activeSupportTicketCodes
  );
  const activePendingUsernameSet = new Set(
    pendingWorkResult.activePendingUsernames
  );
  const activePasswordResetUsernameSet = new Set(
    pendingWorkResult.activePasswordResetUsernames
  );
  const activeEnrollmentClassCodeSet = new Set(
    pendingWorkResult.activeEnrollmentClassCodes
  );
  const unreadFeedbackReportIdSet = new Set(
    pendingWorkResult.unreadFeedbackReportIds
  );

  const seenActiveDedupKeys = new Set<string>();

  const personalItems: ArchiveNotificationRow[] = personalRows.map((n) => {
    const title = normalizeRoleTerminologyForDisplay(n.title);
    const message = normalizeRoleTerminologyForDisplay(n.message);
    const note = normalizeOptionalRoleTerminology(n.note);
    const resolvedUrl = resolveNotificationTargetUrl(
      {
        type: n.type,
        title,
        message,
        actionUrl: n.actionUrl,
        refId: n.refId,
      },
      user.role
    );
    const isRedundant = isRedundantBellUserNotificationType(n.type);
    const isFeedbackReply = isFeedbackReplyNotificationType(n.type);
    const ids = extractIdentifierFromNotification({
      type: n.type,
      title,
      message,
      refId: n.refId,
    });

    let syncBadgeMode: ArchiveNotificationRow["syncBadgeMode"] = "STANDARD";
    let isRead = Boolean(n.dismissedAt);
    let countedInBell = false;

    if (isFeedbackReply) {
      const stillUnreadReply = Boolean(
        n.refId && unreadFeedbackReportIdSet.has(n.refId)
      );
      if (stillUnreadReply) {
        syncBadgeMode = "PENDING_WORK";
        isRead = false;
      } else {
        syncBadgeMode = "STANDARD";
        isRead = true;
      }
      countedInBell = false;
    } else if (isRedundant) {
      let stillPending = false;
      if (n.type === "ADMIN_NEW_ORDER" || n.type === "TEACHER_NEW_ORDER") {
        const orderId = n.refId?.startsWith("order:")
          ? n.refId.slice("order:".length)
          : n.refId || "";
        stillPending = Boolean(orderId && activeOrderIdSet.has(orderId));
      } else if (
        n.type === "ADMIN_NEW_FEEDBACK" ||
        n.type === "TEACHER_NEW_FEEDBACK"
      ) {
        stillPending = Boolean(n.refId && activeFeedbackIdSet.has(n.refId));
      } else if (n.type === "ADMIN_NEW_SUPPORT") {
        stillPending = Boolean(
          ids.ticketCode && activeSupportTicketCodeSet.has(ids.ticketCode)
        );
      } else if (n.type === "ADMIN_PASSWORD_RESET_MISMATCH") {
        stillPending = Boolean(
          ids.username && activePasswordResetUsernameSet.has(ids.username)
        );
      } else if (
        n.type === "ADMIN_REGISTER_PENDING" ||
        n.type === "TEACHER_REGISTER_PENDING"
      ) {
        stillPending = Boolean(
          ids.username && activePendingUsernameSet.has(ids.username)
        );
      } else if (n.type === "CLASS_ENROLL_PENDING") {
        stillPending = Boolean(
          (ids.classCode && activeEnrollmentClassCodeSet.has(ids.classCode)) ||
            activeEnrollmentClassCodeSet.size > 0
        );
      }
      syncBadgeMode = stillPending ? "PENDING_WORK" : "LOG_ONLY";
      isRead = !stillPending;
      countedInBell = false;
    } else {
      if (!isRead) {
        const dedupKey = n.refId ? `${n.type}:${n.refId}` : `${n.type}:${n.id}`;
        if (!seenActiveDedupKeys.has(dedupKey)) {
          seenActiveDedupKeys.add(dedupKey);
          countedInBell = true;
        }
      }
    }

    return {
      id: n.id,
      source: "PERSONAL",
      type: n.type,
      category: getNotificationCategory(n.type),
      title,
      message,
      note,
      amountCoins: n.amountCoins,
      targetUrl: resolvedUrl,
      isRead,
      readAt: n.dismissedAt ? n.dismissedAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
      canDelete: true,
      countedInBell,
      syncBadgeMode,
      feedbackReportId: isFeedbackReply ? n.refId ?? undefined : undefined,
    };
  });

  const announcementItems: ArchiveNotificationRow[] =
    announcementPayload.items.map((a) => ({
      id: `ann:${a.id}`,
      announcementId: a.id,
      source: "ANNOUNCEMENT",
      type: "ANNOUNCEMENT",
      category: "ANNOUNCEMENT",
      title: normalizeRoleTerminologyForDisplay(a.title),
      message: normalizeRoleTerminologyForDisplay(a.content),
      note: null,
      amountCoins: null,
      targetUrl: a.ctaUrl || null,
      ctaLabel: a.ctaLabel
        ? normalizeRoleTerminologyForDisplay(a.ctaLabel)
        : null,
      isRead: !a.isUnread,
      readAt: a.readAt || a.ackedAt || null,
      createdAt: a.createdAt,
      canDelete: false,
      priority: a.priority,
      requireAck: a.requireAck,
      ackedAt: a.ackedAt,
      countedInBell: a.isUnread,
      syncBadgeMode: "STANDARD",
    }));

  const combined = [...personalItems, ...announcementItems].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const initialBadges = computeUnifiedNavBadges({
    role: user.role,
    actionItems: layoutSummary.bellActionItems,
    unreadAnnouncementCount: announcementPayload.unreadCount,
    userNotificationCount: layoutSummary.unreadPersonalNotificationCount,
    unreadFeedbackReplyCount: layoutSummary.unreadFeedbackReplyCount,
    needsProfileCheck,
  });

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-5xl flex-1 px-3 pt-6 pb-28 sm:px-6 sm:pt-8 sm:pb-20 space-y-5">
        <AllNotificationsClient
          userId={user.id}
          initialItems={combined}
          initialPendingWork={pendingWorkResult.items}
          initialBellActionItems={layoutSummary.bellActionItems}
          initialBadges={initialBadges}
          userRole={user.role}
        />
      </main>
    </div>
  );
}
