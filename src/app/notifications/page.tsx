import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { getActiveAnnouncementsForUser } from "@/lib/announcements-server";
import {
  normalizeOptionalRoleTerminology,
  normalizeRoleTerminologyForDisplay,
} from "@/lib/role-terminology";
import {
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
    "Lưu trữ toàn bộ thông báo của tài khoản: đã đọc, chưa đọc, tìm kiếm, lọc theo loại và mở đúng mục chi tiết.",
  canonicalPath: "/notifications",
  noIndex: true,
});

export default async function AllNotificationsPage() {
  const user = await requireUser();

  const [personalRows, announcementPayload] = await Promise.all([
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
  ]);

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
      isRead: Boolean(n.dismissedAt),
      readAt: n.dismissedAt ? n.dismissedAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
      canDelete: true,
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
    }));

  const combined = [...personalItems, ...announcementItems].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-5xl flex-1 px-3 pt-6 pb-28 sm:px-6 sm:pt-8 sm:pb-20 space-y-5">
        <AllNotificationsClient
          initialItems={combined}
          userRole={user.role}
        />
      </main>
    </div>
  );
}
