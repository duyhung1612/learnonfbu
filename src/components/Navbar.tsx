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
  spentVirtualCoins?: number;
  premiumBonusCoins?: number;
  adminBonusCoins?: number;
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
  let pendingApprovalCount = 0;
  let unreadFeedbackReplyCount = 0;

  // Tách các trường Xu nội bộ khỏi prop truyền xuống Client Component, tái sử dụng dữ liệu từ getCurrentUser()
  const baseUser: NavbarUser | null = user
    ? {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        role: user.role,
        isDefaultPassword: user.isDefaultPassword,
        isPremium: user.isPremium,
        avatarUrl: user.avatarUrl,
        currentStreak: user.currentStreak,
        lastStudyDate: user.lastStudyDate,
      }
    : null;
  let effectiveUser = baseUser;

  const hasCoinFieldsFromSession =
    typeof user?.spentVirtualCoins === "number" &&
    typeof user?.premiumBonusCoins === "number" &&
    typeof user?.adminBonusCoins === "number";

  const unreadFeedbackPromise = user?.id
    ? prisma.feedbackReport
        .count({ where: buildUnreadFeedbackReplyWhere(user.id) })
        .catch(() => 0)
    : Promise.resolve(0);

  // Chỉ truy vấn lại bảng User nếu caller không truyền dữ liệu Xu từ getCurrentUser()
  const coinUserPromise =
    user?.id && !hasCoinFieldsFromSession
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
      : Promise.resolve(
          user
            ? {
                isPremium: Boolean(user.isPremium),
                currentStreak: user.currentStreak ?? 0,
                lastStudyDate: user.lastStudyDate ?? null,
                spentVirtualCoins: user.spentVirtualCoins ?? 0,
                premiumBonusCoins: user.premiumBonusCoins ?? 0,
                adminBonusCoins: user.adminBonusCoins ?? 0,
              }
            : null
        );

  const diligenceSumPromise = user?.id
    ? prisma.diligenceLog
        .aggregate({
          where: { userId: user.id },
          _sum: { points: true },
        })
        .catch(() => ({ _sum: { points: 0 } }))
    : Promise.resolve({ _sum: { points: 0 } });

  if (user?.role === "STUDENT" && user.id && baseUser) {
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
      ...baseUser,
      isPremium: Boolean(user.isPremium),
      currentStreak: getEffectiveStreak(
        userStatsRow?.currentStreak ?? user.currentStreak ?? 0,
        userStatsRow?.lastStudyDate ?? user.lastStudyDate ?? null
      ),
      averageScore,
      diligencePoints: coins.studyEarnedCoins,
      availableCoins: coins.availableCoins,
    };
  } else if (user?.role === "ADMIN" && user.id && baseUser) {
    // Gộp 3 câu đếm huy hiệu Góp ý & CSKH Admin + đếm chờ duyệt thành 1 câu SQL duy nhất
    const [inboxRows, unreadFeedbackCount, userStatsRow, diligenceAgg] =
      await Promise.all([
        prisma
          .$queryRaw<Array<{ total: number; approvals: number }>>`
            SELECT
              (
                (SELECT COUNT(*)::int FROM "ClassMaterialOrder" WHERE "status" = 'PENDING') +
                (SELECT COUNT(*)::int FROM "SupportMessage" WHERE "status" = 'NEW') +
                (SELECT COUNT(*)::int FROM "FeedbackReport" WHERE "status" = 'NEW')
              )::int AS "total",
              (
                (SELECT COUNT(*)::int FROM "User" WHERE "role" = 'STUDENT' AND "status" = 'PENDING') +
                (SELECT COUNT(*)::int FROM "ClassEnrollment" WHERE "approvalStatus" = 'PENDING') +
                (SELECT COUNT(*)::int FROM "ClassMaterialOrder" WHERE "approvalStatus" = 'PENDING' AND "status" <> 'CANCELLED')
              )::int AS "approvals"
          `
          .catch(() => [{ total: 0, approvals: 0 }]),
        unreadFeedbackPromise,
        coinUserPromise,
        diligenceSumPromise,
      ]);
    adminInboxCount = Number(inboxRows[0]?.total) || 0;
    pendingApprovalCount = Number(inboxRows[0]?.approvals) || 0;
    unreadFeedbackReplyCount = unreadFeedbackCount;
    const coins = calculateAvatarShopCoins({
      earnedFromStudyCoins: diligenceAgg._sum.points ?? 0,
      premiumBonusCoins: userStatsRow?.premiumBonusCoins ?? 0,
      adminBonusCoins: userStatsRow?.adminBonusCoins ?? 0,
      spentVirtualCoins: userStatsRow?.spentVirtualCoins ?? 0,
    });
    effectiveUser = {
      ...baseUser,
      currentStreak: getEffectiveStreak(
        userStatsRow?.currentStreak ?? user.currentStreak ?? 0,
        userStatsRow?.lastStudyDate ?? user.lastStudyDate ?? null
      ),
      diligencePoints: coins.studyEarnedCoins,
      availableCoins: coins.availableCoins,
    };
  } else if (user?.role === "TEACHER" && user.id && baseUser) {
    const [orderCount, teacherApprovals, unreadFeedbackCount, userStatsRow, diligenceAgg] =
      await Promise.all([
        prisma.classMaterialOrder
          .count({
            where: {
              status: { in: ["PENDING", "CONFIRMED"] },
              approvalStatus: "PENDING",
              OR: [
                { class: { teacherId: user.id } },
                { extraClass: { teacherId: user.id } },
              ],
            },
          })
          .catch(() => 0),
        Promise.all([
          prisma.classEnrollment
            .count({
              where: {
                approvalStatus: "PENDING",
                class: { teacherId: user.id },
              },
            })
            .catch(() => 0),
          prisma.user
            .count({
              where: {
                role: "STUDENT",
                status: "PENDING",
                enrollments: { some: { class: { teacherId: user.id } } },
              },
            })
            .catch(() => 0),
        ]),
        unreadFeedbackPromise,
        coinUserPromise,
        diligenceSumPromise,
      ]);
    teacherOrderCount = orderCount;
    pendingApprovalCount =
      orderCount + teacherApprovals[0] + teacherApprovals[1];
    unreadFeedbackReplyCount = unreadFeedbackCount;
    const coins = calculateAvatarShopCoins({
      earnedFromStudyCoins: diligenceAgg._sum.points ?? 0,
      premiumBonusCoins: userStatsRow?.premiumBonusCoins ?? 0,
      adminBonusCoins: userStatsRow?.adminBonusCoins ?? 0,
      spentVirtualCoins: userStatsRow?.spentVirtualCoins ?? 0,
    });
    effectiveUser = {
      ...baseUser,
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
      pendingApprovalCount={pendingApprovalCount}
      unreadFeedbackReplyCount={unreadFeedbackReplyCount}
      supportEnabled={supportEnabled}
    />
  );
}
