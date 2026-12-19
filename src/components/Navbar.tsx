import { Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { calculateAvatarShopCoins } from "@/lib/avatar-shop";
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
  averageScore?: number | null;
  diligencePoints?: number;
  availableCoins?: number;
}

export async function Navbar({
  user,
  supportEnabled = true,
}: {
  user: NavbarUser | null;
  supportEnabled?: boolean;
}) {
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

  const coinUserPromise = user?.id
    ? prisma.user
        .findUnique({
          where: { id: user.id },
          select: {
            isPremium: true,
            currentStreak: true,
            lastStudyDate: true,
            spentVirtualCoins: true,
            premiumBonusCoins: true,
            adminBonusCoins: true,
          },
        })
        .catch(() => null)
    : Promise.resolve(null);

  const diligenceSumPromise = user?.id
    ? prisma.diligenceLog
        .aggregate({
          where: { userId: user.id },
          _sum: { points: true },
        })
        .catch(() => ({ _sum: { points: 0 } }))
    : Promise.resolve({ _sum: { points: 0 } });

  if (user?.role === "STUDENT" && user.id) {
    const [count, userStatsRow, diligenceAgg, scoreAgg, unreadFeedbackCount] =
      await Promise.all([
        prisma.reviewCard
          .count({
            where: {
              ...buildVisibleReviewCardWhere(user.id),
              nextReviewAt: { lte: new Date() },
            },
          })
          .catch(() => 0),
        coinUserPromise,
        diligenceSumPromise,
        prisma.attempt
          .aggregate({
            where: {
              studentId: user.id,
              deletedAt: null,
              status: { not: "IN_PROGRESS" },
              score: { not: null },
              OR: [
                { essayGradingStatus: null },
                { essayGradingStatus: "TEACHER_FINALIZED" },
              ],
            },
            _avg: { score: true },
          })
          .catch(() => ({ _avg: { score: null } })),
        unreadFeedbackPromise,
      ]);
    dueReviewCount = count;
    unreadFeedbackReplyCount = unreadFeedbackCount;
    const earnedStudyCoins = diligenceAgg._sum.points ?? 0;
    const coins = calculateAvatarShopCoins({
      earnedFromStudyCoins: earnedStudyCoins,
      premiumBonusCoins: userStatsRow?.premiumBonusCoins ?? 0,
      adminBonusCoins: userStatsRow?.adminBonusCoins ?? 0,
      spentVirtualCoins: userStatsRow?.spentVirtualCoins ?? 0,
    });
    const rawAvg = scoreAgg._avg.score;
    const averageScore =
      typeof rawAvg === "number" && Number.isFinite(rawAvg)
        ? Math.round(rawAvg * 100) / 100
        : null;
    effectiveUser = {
      ...user,
      isPremium: Boolean(user.isPremium),
      currentStreak: getEffectiveStreak(
        userStatsRow?.currentStreak ?? user.currentStreak ?? 0,
        userStatsRow?.lastStudyDate ?? user.lastStudyDate ?? null
      ),
      averageScore,
      diligencePoints: coins.studyEarnedCoins,
      availableCoins: coins.availableCoins,
    };
  } else if (user?.role === "ADMIN" && user.id) {
    const [
      pendingOrders,
      newSupport,
      newFeedback,
      unreadFeedbackCount,
      userStatsRow,
      diligenceAgg,
    ] = await Promise.all([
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
      coinUserPromise,
      diligenceSumPromise,
    ]);
    adminInboxCount = pendingOrders + newSupport + newFeedback;
    unreadFeedbackReplyCount = unreadFeedbackCount;
    const coins = calculateAvatarShopCoins({
      earnedFromStudyCoins: diligenceAgg._sum.points ?? 0,
      premiumBonusCoins: userStatsRow?.premiumBonusCoins ?? 0,
      adminBonusCoins: userStatsRow?.adminBonusCoins ?? 0,
      spentVirtualCoins: userStatsRow?.spentVirtualCoins ?? 0,
    });
    effectiveUser = {
      ...user,
      currentStreak: getEffectiveStreak(
        userStatsRow?.currentStreak ?? user.currentStreak ?? 0,
        userStatsRow?.lastStudyDate ?? user.lastStudyDate ?? null
      ),
      diligencePoints: coins.studyEarnedCoins,
      availableCoins: coins.availableCoins,
    };
  } else if (user?.role === "TEACHER" && user.id) {
    const [orderCount, unreadFeedbackCount, userStatsRow, diligenceAgg] =
      await Promise.all([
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
        coinUserPromise,
        diligenceSumPromise,
      ]);
    teacherOrderCount = orderCount;
    unreadFeedbackReplyCount = unreadFeedbackCount;
    const coins = calculateAvatarShopCoins({
      earnedFromStudyCoins: diligenceAgg._sum.points ?? 0,
      premiumBonusCoins: userStatsRow?.premiumBonusCoins ?? 0,
      adminBonusCoins: userStatsRow?.adminBonusCoins ?? 0,
      spentVirtualCoins: userStatsRow?.spentVirtualCoins ?? 0,
    });
    effectiveUser = {
      ...user,
      currentStreak: getEffectiveStreak(
        userStatsRow?.currentStreak ?? user.currentStreak ?? 0,
        userStatsRow?.lastStudyDate ?? user.lastStudyDate ?? null
      ),
      diligencePoints: coins.studyEarnedCoins,
      availableCoins: coins.availableCoins,
    };
  }

  return (
    <NavbarClient
      user={effectiveUser}
      dueReviewCount={dueReviewCount}
      adminInboxCount={adminInboxCount}
      teacherOrderCount={teacherOrderCount}
      unreadFeedbackReplyCount={unreadFeedbackReplyCount}
      supportEnabled={supportEnabled}
    />
  );
}
