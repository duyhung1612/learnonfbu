import { Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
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
}

export async function Navbar({ user }: { user: NavbarUser | null }) {
  let dueReviewCount = 0;
  let adminInboxCount = 0;
  let teacherOrderCount = 0;
  let unreadFeedbackReplyCount = 0;
  let effectiveUser = user;
  if (user?.role === "STUDENT" && user.id) {
    const [count, streakRow, unreadFeedbackCount] = await Promise.all([
      prisma.reviewCard
        .count({
          where: {
            ...buildVisibleReviewCardWhere(user.id),
            nextReviewAt: { lte: new Date() },
          },
        })
        .catch(() => 0),
      prisma.user
        .findUnique({
          where: { id: user.id },
          select: { isPremium: true, currentStreak: true, lastStudyDate: true },
        })
        .catch(() => null),
      prisma.feedbackReport
        .count({
          where: {
            userId: user.id,
            studentSeenReplyAt: null,
            teacherReply: { not: null },
            NOT: { teacherReply: "" },
            replier: { role: "ADMIN" },
          },
        })
        .catch(() => 0),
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
    const [pendingOrders, newSupport, newFeedback] = await Promise.all([
      prisma.classMaterialOrder
        .count({ where: { status: "PENDING" } })
        .catch(() => 0),
      prisma.supportMessage
        .count({ where: { status: "NEW" } })
        .catch(() => 0),
      prisma.feedbackReport
        .count({ where: { status: "NEW" } })
        .catch(() => 0),
    ]);
    adminInboxCount = pendingOrders + newSupport + newFeedback;
  } else if (user?.role === "TEACHER" && user.id) {
    teacherOrderCount = await prisma.classMaterialOrder
      .count({
        where: {
          status: "PENDING",
          OR: [
            { class: { teacherId: user.id } },
            { extraClass: { teacherId: user.id } },
          ],
        },
      })
      .catch(() => 0);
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
