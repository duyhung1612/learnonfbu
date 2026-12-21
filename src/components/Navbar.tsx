import { Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { calculateAvatarShopCoins } from "@/lib/avatar-shop";
import { getReqLayoutUserSummary } from "@/lib/layout-request-cache";
import { getEffectiveStreak } from "@/lib/gamification";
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

  if (user?.id && baseUser) {
    // Tái sử dụng cùng 1 truy vấn SQL đã được React cache trong RootLayout (0 query thừa!)
    const [summary, userStatsRow] = await Promise.all([
      getReqLayoutUserSummary(user.id, user.role),
      !hasCoinFieldsFromSession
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
        : Promise.resolve({
            isPremium: Boolean(user.isPremium),
            currentStreak: user.currentStreak ?? 0,
            lastStudyDate: user.lastStudyDate ?? null,
            spentVirtualCoins: user.spentVirtualCoins ?? 0,
            premiumBonusCoins: user.premiumBonusCoins ?? 0,
            adminBonusCoins: user.adminBonusCoins ?? 0,
          }),
    ]);

    unreadFeedbackReplyCount = summary.unreadFeedbackReplyCount;
    const coins = calculateAvatarShopCoins({
      earnedFromStudyCoins: summary.diligenceSum,
      premiumBonusCoins: userStatsRow?.premiumBonusCoins ?? 0,
      adminBonusCoins: userStatsRow?.adminBonusCoins ?? 0,
      spentVirtualCoins: userStatsRow?.spentVirtualCoins ?? 0,
    });
    const effectiveStreak = getEffectiveStreak(
      userStatsRow?.currentStreak ?? user.currentStreak ?? 0,
      userStatsRow?.lastStudyDate ?? user.lastStudyDate ?? null
    );

    if (user.role === "STUDENT") {
      dueReviewCount = summary.dueReviewCount;
      effectiveUser = {
        ...baseUser,
        isPremium: Boolean(user.isPremium),
        currentStreak: effectiveStreak,
        averageScore: summary.averageScore,
        diligencePoints: coins.studyEarnedCoins,
        availableCoins: coins.availableCoins,
      };
    } else if (user.role === "ADMIN") {
      adminInboxCount = summary.adminInboxCount;
      effectiveUser = {
        ...baseUser,
        currentStreak: effectiveStreak,
        diligencePoints: coins.studyEarnedCoins,
        availableCoins: coins.availableCoins,
      };
    } else if (user.role === "TEACHER") {
      teacherOrderCount = summary.teacherOrderCount;
      effectiveUser = {
        ...baseUser,
        currentStreak: effectiveStreak,
        diligencePoints: coins.studyEarnedCoins,
        availableCoins: coins.availableCoins,
      };
    }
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
