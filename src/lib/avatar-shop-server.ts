import { getAppSettings } from "@/lib/app-settings";
import { isEffectivePremium } from "@/lib/account-lifecycle";
import { prisma } from "@/lib/db/prisma";
import {
  AVATAR_ITEM_BY_KEY,
  AVATAR_MILESTONE_META,
  AVATAR_SHOP_CATALOG,
  calculateAvatarShopCoins,
  getActiveSeasons,
  MilestoneKey,
  MilestoneProgress,
  resolveEffectiveEquippedCharacter,
} from "@/lib/avatar-shop";

export async function computeUserMilestones(params: {
  userId: string;
  currentStreak: number;
  longestStreak: number;
  totalEarnedCoins: number;
}): Promise<Record<MilestoneKey, MilestoneProgress>> {
  const rows = await prisma.$queryRaw<
    Array<{
      completed: number;
      above8: number;
      above9: number;
    }>
  >`
    SELECT
      COUNT(*)::int AS "completed",
      COUNT(*) FILTER (
        WHERE ("essayGradingStatus" IS NULL OR "essayGradingStatus" = 'TEACHER_FINALIZED')
          AND "score" IS NOT NULL
          AND "score" > 8
      )::int AS "above8",
      COUNT(*) FILTER (
        WHERE ("essayGradingStatus" IS NULL OR "essayGradingStatus" = 'TEACHER_FINALIZED')
          AND "score" IS NOT NULL
          AND "score" >= 9
      )::int AS "above9"
    FROM "Attempt"
    WHERE "studentId" = ${params.userId}
      AND "deletedAt" IS NULL
      AND "status" <> 'IN_PROGRESS'
  `;

  const examsCompleted = Number(rows[0]?.completed) || 0;
  const examsAbove8 = Number(rows[0]?.above8) || 0;
  const examsAbove9 = Number(rows[0]?.above9) || 0;
  const bestStreak = Math.max(params.currentStreak, params.longestStreak);

  const buildEntry = (
    key: MilestoneKey,
    currentVal: number
  ): MilestoneProgress => {
    const meta = AVATAR_MILESTONE_META[key];
    return {
      current: currentVal,
      target: meta.target,
      achieved: currentVal >= meta.target,
      label: meta.label,
      shortLabel: meta.shortLabel,
      unit: meta.unit,
    };
  };

  return {
    EXAMS_ABOVE_8_10: buildEntry("EXAMS_ABOVE_8_10", examsAbove8),
    EXAMS_ABOVE_9_5: buildEntry("EXAMS_ABOVE_9_5", examsAbove9),
    STREAK_14_DAYS: buildEntry("STREAK_14_DAYS", bestStreak),
    EXAMS_COMPLETED_20: buildEntry("EXAMS_COMPLETED_20", examsCompleted),
    DILIGENCE_500_POINTS: buildEntry(
      "DILIGENCE_500_POINTS",
      params.totalEarnedCoins
    ),
  };
}

/**
 * Tải trạng thái Xu Chăm, mốc học tập, mùa mở bán, vật phẩm đã mở khóa và trang bị nhân vật.
 * Tách khỏi App Router `route.ts` để tuân thủ quy chuẩn Next.js Route Handler exports.
 */
export async function buildAvatarShopState(userId: string) {
  const [appSettings, user, earnedAgg, purchases] = await Promise.all([
    getAppSettings().catch(() => null),
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        isPremium: true,
        premiumExpiresAt: true,
        gender: true,
        spentVirtualCoins: true,
        premiumBonusCoins: true,
        adminBonusCoins: true,
        equippedCharacter: true,
        currentStreak: true,
        longestStreak: true,
      },
    }),
    prisma.diligenceLog.aggregate({
      where: { userId },
      _sum: { points: true },
    }),
    prisma.userAvatarPurchase.findMany({
      where: { userId },
      select: { itemId: true, pricePaid: true },
    }),
  ]);
  const effectiveIsPremium = isEffectivePremium(
    user,
    Boolean(appSettings?.premiumEnabled)
  );

  const coinSummary = calculateAvatarShopCoins({
    earnedFromStudyCoins: earnedAgg._sum.points ?? 0,
    premiumBonusCoins: user.premiumBonusCoins,
    adminBonusCoins: user.adminBonusCoins,
    spentVirtualCoins: user.spentVirtualCoins,
  });
  const milestones = await computeUserMilestones({
    userId,
    currentStreak: user.currentStreak,
    longestStreak: user.longestStreak,
    // Mốc 500 Điểm Chăm chỉ tính điểm tích từ học tập, không cộng quà Xu Premium
    totalEarnedCoins: coinSummary.studyEarnedCoins,
  });
  const activeSeasons = getActiveSeasons();

  const defaultKeys = AVATAR_SHOP_CATALOG.filter(
    (i) => i.isDefault || (i.priceCoins === 0 && !i.milestone && !i.premiumOnly)
  ).map((i) => i.key);
  const milestoneUnlockedKeys = AVATAR_SHOP_CATALOG.filter(
    (i) => i.milestone && milestones[i.milestone]?.achieved
  ).map((i) => i.key);

  const isStaff = user.role !== "STUDENT";
  const purchaseSources: Record<string, { source: "PURCHASED" | "GRANTED"; pricePaid: number }> = {};
  for (const p of purchases) {
    purchaseSources[p.itemId] = {
      source: p.pricePaid > 0 ? "PURCHASED" : "GRANTED",
      pricePaid: p.pricePaid,
    };
  }
  const unlockedKeys = isStaff
    ? AVATAR_SHOP_CATALOG.map((i) => i.key)
    : Array.from(
        new Set([
          ...defaultKeys,
          ...milestoneUnlockedKeys,
          ...purchases.map((p) => p.itemId),
        ])
      );

  const effectiveEquipped = resolveEffectiveEquippedCharacter(
    user.equippedCharacter,
    user.gender,
    {
      allowPremiumItems: effectiveIsPremium || isStaff,
      unlockedKeys: isStaff ? undefined : unlockedKeys,
    }
  );

  return {
    studyEarnedCoins: coinSummary.studyEarnedCoins,
    premiumBonusCoins: coinSummary.premiumBonusCoins,
    adminBonusCoins: coinSummary.adminBonusCoins,
    totalEarnedCoins: coinSummary.totalEarnedCoins,
    spentCoins: coinSummary.spentCoins,
    availableCoins: coinSummary.availableCoins,
    staffFreeUnlock: isStaff,
    isPremium: effectiveIsPremium,
    gender: user.gender,
    equippedCharacter: effectiveEquipped,
    unlockedKeys,
    purchaseSources,
    activeSeasons,
    milestones,
    catalog: AVATAR_SHOP_CATALOG,
  };
}

/**
 * Kiểm tra quyền sở hữu thật (mua/cấp trong UserAvatarPurchase hoặc đạt mốc)
 * cho các trang hiển thị nhanh (Trang chủ HS, Ôn tập, Phòng thi) mà không xóa DB.
 */
export async function resolveStudentEffectiveEquippedCharacter(params: {
  userId: string;
  equippedCharacter: unknown;
  gender: "MALE" | "FEMALE" | "UNSPECIFIED";
  isPremium: boolean;
  currentStreak: number;
  longestStreak: number;
  knownDiligenceSum?: number;
}) {
  const safeGender = params.gender === "FEMALE" ? "FEMALE" : "MALE";
  const candidate = resolveEffectiveEquippedCharacter(
    params.equippedCharacter,
    safeGender,
    { allowPremiumItems: params.isPremium }
  );
  const milestoneKeys = Array.from(
    new Set(
      Object.values(candidate).filter((k) => {
        const meta = AVATAR_ITEM_BY_KEY.get(k);
        return Boolean(meta?.milestone);
      })
    )
  );
  if (milestoneKeys.length === 0) {
    return candidate;
  }

  const [purchases, earnedPoints] = await Promise.all([
    prisma.userAvatarPurchase.findMany({
      where: { userId: params.userId, itemId: { in: milestoneKeys } },
      select: { itemId: true },
    }),
    typeof params.knownDiligenceSum === "number"
      ? Promise.resolve(params.knownDiligenceSum)
      : prisma.diligenceLog
          .aggregate({
            where: { userId: params.userId },
            _sum: { points: true },
          })
          .then((agg) => agg._sum.points ?? 0),
  ]);
  const ownedSet = new Set(purchases.map((p) => p.itemId));
  const needsMilestoneCheck = milestoneKeys.some((k) => !ownedSet.has(k));
  const milestones = needsMilestoneCheck
    ? await computeUserMilestones({
        userId: params.userId,
        currentStreak: params.currentStreak,
        longestStreak: params.longestStreak,
        totalEarnedCoins: earnedPoints,
      })
    : null;

  const unlockedForCandidates: string[] = [];
  for (const key of Object.values(candidate)) {
    const meta = AVATAR_ITEM_BY_KEY.get(key);
    if (!meta?.milestone) {
      unlockedForCandidates.push(key);
      continue;
    }
    if (ownedSet.has(key) || (milestones && milestones[meta.milestone]?.achieved)) {
      unlockedForCandidates.push(key);
    }
  }

  return resolveEffectiveEquippedCharacter(
    params.equippedCharacter,
    safeGender,
    {
      allowPremiumItems: params.isPremium,
      unlockedKeys: unlockedForCandidates,
    }
  );
}
