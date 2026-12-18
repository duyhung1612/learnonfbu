import { Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { buildUnreadFeedbackReplyWhere } from "@/lib/feedback-notifications";
import {
  buildVisibleReviewCardWhere,
  getEffectiveStreak,
} from "@/lib/gamification";
import { NavbarClient } from "./NavbarClient";

export interface NavbarUser {
  id?: string;
  fullName: string;
  username: string;
  role: Role;
  isDefaultPassword?: boolean;
  isPremium?: boolean;
  avatarUrl?: string | null;
  currentStreak?: number;
  lastStudyDate?: string | null;
}

export async function Navbar({ user }: { user: NavbarUser | null }) {
  let dueReviewCount = 0;
  let adminInboxCount = 0;
  let teacherOrderCount = 0;
  let unreadFeedbackReplyCount = 0;
  let effectiveUser = user;

  const unreadFeedbackPromise = user?.id
    ? prisma.feedbackReport
        .count({ where: buildUnreadFeedbackReplyWhere(user.id) })
        .catch(() => 0)
    : Promise.resolve(0);

  if (user?.role === "STUDENT" && user.id) {
    const hasInlineStreak =
      typeof user.currentStreak === "number" &&
      user.lastStudyDate !== undefined;
    const [count, streakRow, unreadFeedbackCount] = await Promise.all([
      prisma.reviewCard
        .count({
          where: {
            ...buildVisibleReviewCardWhere(user.id),
            nextReviewAt: { lte: new Date() },
          },
        })
        .catch(() => 0),
      hasInlineStreak
        ? Promise.resolve({
            isPremium: Boolean(user.isPremium),
            currentStreak: user.currentStreak as number,
            lastStudyDate: user.lastStudyDate ?? null,
          })
        : prisma.user
            .findUnique({
              where: { id: user.id },
              select: {
                isPremium: true,
                currentStreak: true,
                lastStudyDate: true,
              },
            })
            .catch(() => null),
      unreadFeedbackPromise,
    ]);
    dueReviewCount = count;
    unreadFeedbackReplyCount = unreadFeedbackCount;
    if (streakRow) {
      effectiveUser = {
        ...user,
        isPremium: streakRow.isPremium,
        currentStreak: getEffectiveStreak(
          streakRow.currentStreak,
          streakRow.lastStudyDate
        ),
      };
    }
  } else if (user?.role === "ADMIN") {
    const [pendingOrders, newSupport, newFeedback, unreadFeedbackCount] =
      await Promise.all([
        prisma.classMaterialOrder
          .count({ where: { status: "PENDING" } })
          .catch(() => 0),
        prisma.supportMessage
          .count({ where: { status: "NEW" } })
          .catch(() => 0),
        prisma.feedbackReport
          .count({ where: { status: "NEW" } })
          .catch(() => 0),
        unreadFeedbackPromise,
      ]);
    adminInboxCount = pendingOrders + newSupport + newFeedback;
    unreadFeedbackReplyCount = unreadFeedbackCount;
  } else if (user?.role === "TEACHER" && user.id) {
    const [orderCount, unreadFeedbackCount] = await Promise.all([
      prisma.classMaterialOrder
        .count({
          where: {
            status: "PENDING",
            OR: [
              { class: { teacherId: user.id } },
              { extraClass: { teacherId: user.id } },
            ],
          },
        })
        .catch(() => 0),
      unreadFeedbackPromise,
    ]);
    teacherOrderCount = orderCount;
    unreadFeedbackReplyCount = unreadFeedbackCount;
  }

  return (
    <NavbarClient
      user={effectiveUser}
      dueReviewCount={dueReviewCount}
      adminInboxCount={adminInboxCount}
      teacherOrderCount={teacherOrderCount}
      unreadFeedbackReplyCount={unreadFeedbackReplyCount}
    />
  );
}
