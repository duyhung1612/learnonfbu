import crypto from "crypto";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { DiligenceSource, Gender, Prisma, PrismaClient } from "@prisma/client";
import { isEffectivePremium } from "@/lib/account-tier";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "./app-settings";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "./cache-tags";
import { getReqUserDiligenceSum } from "./layout-request-cache";
import { buildActionableReviewCardWhere } from "./review-counts";
import {
  AVATAR_ITEM_BY_KEY,
  AVATAR_MILESTONE_META,
  calculateAvatarShopCoins,
  resolveDisplayGender,
  resolveEffectiveEquippedCharacter,
} from "./avatar-shop";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "./dashboard-analytics";
import { sanitizeGuestDisplayName } from "./mask-pii";

import {
  DAILY_DILIGENCE_CAP,
  MONTHLY_BUG_REPORT_LIMIT,
  BUG_REPORT_BONUS_POINTS,
  STREAK_MILESTONES,
} from "./gamification-constants";
export {
  DAILY_DILIGENCE_CAP,
  MONTHLY_BUG_REPORT_LIMIT,
  BUG_REPORT_BONUS_POINTS,
  STREAK_MILESTONES,
};

export function getEffectiveStreak(
  currentStreak: number,
  lastStudyDate: string | null,
  todayKey = getTodayVietnamDateKey()
): number {
  if (!currentStreak || !lastStudyDate) return 0;
  const yesterdayKey = shiftVietnamDateKey(todayKey, -1);
  if (lastStudyDate === todayKey || lastStudyDate === yesterdayKey) {
    return currentStreak;
  }
  return 0;
}

export function buildVisibleReviewCardWhere(
  userId: string,
  now = new Date()
): Prisma.ReviewCardWhereInput {
  return {
    userId,
    exam: {
      deletedAt: null,
      status: { in: ["PUBLISHED", "CLOSED"] },
      OR: [
        { revealMode: { not: "EXAM_AFTER_CLOSE" } },
        { closeAt: null },
        { closeAt: { lte: now } },
      ],
    },
  };
}

export const getReqDueReviewCount = cache(
  async (userId: string): Promise<number> => {
    return prisma.reviewCard
      .count({
        where: buildActionableReviewCardWhere(userId, new Date()),
      })
      .catch(() => 0);
  }
);

export const DILIGENCE_SOURCE_LABELS: Record<DiligenceSource, string> = {
  PRACTICE: "Ôn tập",
  EXAM: "Kiểm tra",
  ON_TIME: "Nộp đúng hạn",
  REVIEW: "Ôn thẻ hôm nay",
  BUG_REPORT: "Báo lỗi được duyệt",
  STREAK_BONUS: "Thưởng / Quà tặng",
};

export interface AntiCheatFlagItem {
  code: "SPEED_TOO_FAST" | "TAB_SWITCH_HIGH" | "TAB_SWITCH_WARN";
  severity: "RED" | "AMBER";
  message: string;
}

export function computeAttemptAntiCheatFlags(params: {
  durationSeconds: number;
  totalQuestions: number;
  tabSwitchCount: number;
}): AntiCheatFlagItem[] {
  const flags: AntiCheatFlagItem[] = [];
  const { durationSeconds, totalQuestions, tabSwitchCount } = params;

  if (totalQuestions > 0 && durationSeconds >= 0) {
    const avgSec = durationSeconds / totalQuestions;
    const isTooFastLarge = totalQuestions >= 20 && avgSec < 8;
    const isTooFastSmall = totalQuestions >= 5 && avgSec < 3.5;

    if (isTooFastLarge || isTooFastSmall) {
      const mins = Math.max(1, Math.round(durationSeconds / 60));
      flags.push({
        code: "SPEED_TOO_FAST",
        severity: "RED",
        message: `Làm quá nhanh: ${totalQuestions} câu trong ${
          durationSeconds >= 60 ? `${mins} phút` : `${durationSeconds} giây`
        } (~${avgSec.toFixed(1)}s/câu)`,
      });
    }
  }

  if (tabSwitchCount >= 3) {
    flags.push({
      code: "TAB_SWITCH_HIGH",
      severity: "RED",
      message: `Chuyển tab / rời cửa sổ ${tabSwitchCount} lần`,
    });
  } else if (tabSwitchCount > 0) {
    flags.push({
      code: "TAB_SWITCH_WARN",
      severity: "AMBER",
      message: `Phát hiện chuyển tab ${tabSwitchCount} lần`,
    });
  }

  return flags;
}

type DbLike = Prisma.TransactionClient | PrismaClient;

export async function touchStudentStreak(
  db: DbLike,
  userId: string,
  dateKey = getTodayVietnamDateKey()
) {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: {
      currentStreak: true,
      longestStreak: true,
      lastStudyDate: true,
    },
  });
  if (!u) return { currentStreak: 0, longestStreak: 0 };
  if (u.lastStudyDate === dateKey) {
    return {
      currentStreak: u.currentStreak,
      longestStreak: u.longestStreak,
    };
  }

  const yesterdayKey = shiftVietnamDateKey(dateKey, -1);
  const nextStreak = u.lastStudyDate === yesterdayKey ? u.currentStreak + 1 : 1;
  const nextLongest = Math.max(u.longestStreak, nextStreak);

  await db.user.update({
    where: { id: userId },
    data: {
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      lastStudyDate: dateKey,
    },
  });

  return { currentStreak: nextStreak, longestStreak: nextLongest };
}

export async function awardDiligencePoints(
  db: DbLike,
  params: {
    userId: string;
    source: DiligenceSource;
    points: number;
    refId?: string;
    note?: string;
    dateKey?: string;
    updateStreak?: boolean;
  }
): Promise<{ awarded: number; cappedOut: boolean }> {
  const dateKey = params.dateKey || getTodayVietnamDateKey();
  const monthKey = dateKey.slice(0, 7);

  if (params.refId) {
    const existing = await db.diligenceLog.findFirst({
      where: {
        userId: params.userId,
        source: params.source,
        refId: params.refId,
      },
      select: { id: true },
    });
    if (existing) {
      return { awarded: 0, cappedOut: false };
    }
  }

  if ("$queryRaw" in db) {
    await db.$queryRaw`SELECT id FROM "User" WHERE id = ${params.userId} FOR UPDATE`;
  }

  if (params.source === "BUG_REPORT") {
    const monthlyCount = await db.diligenceLog.count({
      where: {
        userId: params.userId,
        monthKey,
        source: "BUG_REPORT",
      },
    });
    if (monthlyCount >= MONTHLY_BUG_REPORT_LIMIT) {
      return { awarded: 0, cappedOut: true };
    }
  }

  const dayAggregate = await db.diligenceLog.aggregate({
    where: { userId: params.userId, dateKey },
    _sum: { points: true },
  });
  const usedToday = dayAggregate._sum.points ?? 0;
  const remainingToday = Math.max(0, DAILY_DILIGENCE_CAP - usedToday);
  const grant = Math.min(Math.max(0, Math.round(params.points)), remainingToday);

  if (params.updateStreak) {
    await touchStudentStreak(db, params.userId, dateKey);
  }

  if (grant <= 0) {
    return { awarded: 0, cappedOut: true };
  }

  try {
    await db.diligenceLog.create({
      data: {
        userId: params.userId,
        source: params.source,
        points: grant,
        refId: params.refId || null,
        note: params.note || null,
        dateKey,
        monthKey,
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return { awarded: 0, cappedOut: false };
    }
    throw err;
  }

  return { awarded: grant, cappedOut: grant < params.points };
}

export async function syncAttemptReviewCards(
  db: DbLike,
  params: {
    userId: string;
    examId: string;
    language: string;
    results: Array<{ questionId: string; isCorrect: boolean }>;
    unsureQuestionIds?: string[];
  }
) {
  if (params.results.length === 0) return;

  const unsureSet = new Set(params.unsureQuestionIds ?? []);
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const qIds = params.results.map((r) => r.questionId);

  const existingList = await db.reviewCard.findMany({
    where: {
      userId: params.userId,
      questionId: { in: qIds },
    },
    select: {
      questionId: true,
      repetition: true,
      intervalDays: true,
      isUnsure: true,
    },
  });
  const existingByQ = new Map(existingList.map((c) => [c.questionId, c]));

  // Gom toàn bộ thẻ ôn tập (tạo mới + cập nhật) thành 1 câu SQL UPSERT duy nhất thay vì N lệnh UPDATE rời rạc
  const valueTuples: Prisma.Sql[] = [];
  const seenQIds = new Set<string>();

  for (const item of params.results) {
    if (seenQIds.has(item.questionId)) continue;
    seenQIds.add(item.questionId);
    const isUnsure = unsureSet.has(item.questionId);
    const existing = existingByQ.get(item.questionId);

    const nextRep = existing
      ? item.isCorrect
        ? existing.repetition + 1
        : 0
      : item.isCorrect
      ? 1
      : 0;
    const nextInterval = !existing
      ? 1
      : !item.isCorrect
      ? 1
      : nextRep === 1
      ? 1
      : nextRep === 2
      ? 3
      : nextRep === 3
      ? 7
      : nextRep === 4
      ? 14
      : Math.min(30, existing.intervalDays * 2);
    // Câu sai hoặc chưa chắc đưa thẳng vào hàng đợi ôn tập hôm nay ngay lập tức
    const nextDate = !existing
      ? !item.isCorrect || isUnsure
        ? now
        : tomorrow
      : !item.isCorrect || isUnsure
      ? now
      : new Date(now.getTime() + nextInterval * 24 * 60 * 60 * 1000);
    const nextIsUnsure = existing ? (isUnsure ? true : existing.isUnsure) : isUnsure;

    valueTuples.push(
      Prisma.sql`(
        ${crypto.randomUUID()},
        ${params.userId},
        ${item.questionId},
        ${params.examId},
        ${params.language},
        ${nextRep}::integer,
        ${nextInterval}::integer,
        ${nextDate}::timestamptz,
        ${item.isCorrect}::boolean,
        ${nextIsUnsure}::boolean,
        ${now}::timestamptz,
        ${now}::timestamptz
      )`
    );
  }

  if (valueTuples.length > 0) {
    await db.$executeRaw(Prisma.sql`
      INSERT INTO "ReviewCard" (
        "id",
        "userId",
        "questionId",
        "examId",
        "language",
        "repetition",
        "intervalDays",
        "nextReviewAt",
        "lastResultCorrect",
        "isUnsure",
        "createdAt",
        "updatedAt"
      )
      VALUES ${Prisma.join(valueTuples)}
      ON CONFLICT ("userId", "questionId") DO UPDATE SET
        "language" = EXCLUDED."language",
        "repetition" = EXCLUDED."repetition",
        "intervalDays" = EXCLUDED."intervalDays",
        "nextReviewAt" = EXCLUDED."nextReviewAt",
        "lastResultCorrect" = EXCLUDED."lastResultCorrect",
        "isUnsure" = ("ReviewCard"."isUnsure" OR EXCLUDED."isUnsure"),
        "updatedAt" = EXCLUDED."updatedAt"
    `);
  }
}

export type LeaderboardPeriod = "month" | "week" | "all";
export type LeaderboardSortBy = "diligence" | "avg";

export interface LeaderboardBadgeItem {
  key: string;
  label: string;
  icon: string;
  tone: "gold" | "emerald" | "orange" | "indigo" | "amber" | "sky";
}

export interface LeaderboardTitleInfo {
  label: string;
  icon: string;
  tier: "mythic" | "gold" | "silver" | "bronze" | "elite" | "rising";
}

function buildStudentLeaderboardBadges(params: {
  isPremium: boolean;
  longestStreak: number;
  allTimeDiligencePoints: number;
  allTimeExamsCompleted: number;
  allTimeAbove8: number;
  allTimeAbove9: number;
  monthlyWins: Array<{ monthKey: string; rank: number }>;
}): LeaderboardBadgeItem[] {
  const badges: LeaderboardBadgeItem[] = [];

  if (params.isPremium) {
    badges.push({
      key: "badge_premium",
      label: "Premium VIP",
      icon: "👑",
      tone: "amber",
    });
  }

  for (const win of params.monthlyWins.slice(0, 2)) {
    const [, mm = win.monthKey] = win.monthKey.split("-");
    badges.push({
      key: `badge_award_${win.monthKey}_${win.rank}`,
      label: `Top ${win.rank} · T${mm}`,
      icon: "🏆",
      tone: "gold",
    });
  }

  if (params.allTimeAbove9 >= 5) {
    badges.push({
      key: "badge_above_9",
      label: "≥9đ ×5",
      icon: "🌟",
      tone: "amber",
    });
  } else if (params.allTimeAbove8 >= 10) {
    badges.push({
      key: "badge_above_8",
      label: ">8đ ×10",
      icon: "🏅",
      tone: "indigo",
    });
  }

  if (params.longestStreak >= 100) {
    badges.push({
      key: "badge_streak_100",
      label: "Chuỗi 100n",
      icon: "🔥",
      tone: "orange",
    });
  } else if (params.longestStreak >= 30) {
    badges.push({
      key: "badge_streak_30",
      label: "Chuỗi 30n",
      icon: "🔥",
      tone: "orange",
    });
  } else if (params.longestStreak >= 14) {
    badges.push({
      key: "badge_streak_14",
      label: "Chuỗi 14n",
      icon: "🔥",
      tone: "orange",
    });
  } else if (params.longestStreak >= 7) {
    badges.push({
      key: "badge_streak_7",
      label: "Chuỗi 7n",
      icon: "🔥",
      tone: "emerald",
    });
  }

  if (params.allTimeDiligencePoints >= 500) {
    badges.push({
      key: "badge_diligence_500",
      label: "500 Chăm",
      icon: "💎",
      tone: "sky",
    });
  }

  if (params.allTimeExamsCompleted >= 20) {
    badges.push({
      key: "badge_exams_20",
      label: "20 bài",
      icon: "📚",
      tone: "emerald",
    });
  }

  return badges;
}

function resolveStudentLeaderboardTitle(params: {
  rank: number;
  examAvgScore: number;
  bestExamScore: number;
  completedExamsCount: number;
  diligencePoints: number;
  currentStreak: number;
  longestStreak: number;
  allTimeDiligencePoints: number;
  monthlyWinsCount: number;
}): LeaderboardTitleInfo {
  const hasActivity =
    params.completedExamsCount > 0 ||
    params.diligencePoints > 0 ||
    params.bestExamScore > 0;

  if (hasActivity && params.rank === 1) {
    return { label: "Trạng Nguyên FBU", icon: "👑", tier: "gold" };
  }
  if (hasActivity && params.rank === 2) {
    return { label: "Bảng Nhãn FBU", icon: "🥈", tier: "silver" };
  }
  if (hasActivity && params.rank === 3) {
    return { label: "Thám Hoa FBU", icon: "🥉", tier: "bronze" };
  }
  if (params.examAvgScore >= 9.5 && params.completedExamsCount >= 2) {
    return { label: "Thủ Khoa Huyền Thoại", icon: "💠", tier: "mythic" };
  }
  if (
    params.monthlyWinsCount > 0 ||
    (params.examAvgScore >= 8.5 && params.completedExamsCount >= 1)
  ) {
    return { label: "Học Bá FBU", icon: "🌟", tier: "elite" };
  }
  if (params.allTimeDiligencePoints >= 500 || params.longestStreak >= 30) {
    return { label: "Chiến Thần Chăm Chỉ", icon: "🔥", tier: "elite" };
  }
  if (params.currentStreak >= 7 || params.examAvgScore >= 7.5) {
    return { label: "Tinh Anh Chăm Chỉ", icon: "⚡", tier: "rising" };
  }
  if (params.completedExamsCount > 0 || params.allTimeDiligencePoints > 0) {
    return { label: "Tân Binh Bứt Phá", icon: "📘", tier: "rising" };
  }
  return { label: "Thành Viên FBU", icon: "🌱", tier: "rising" };
}

export function canFinalizeMonthKey(
  monthKey: string,
  now = new Date()
): boolean {
  const vnToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const currentMonth = vnToday.slice(0, 7);
  if (currentMonth > monthKey) return true;
  if (currentMonth < monthKey) return false;
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return false;
  }
  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const currentDay = Number(vnToday.slice(8, 10));
  return currentDay >= lastDayOfMonth;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const LEADERBOARD_PREHYDRATE_VISIBLE = 25;
const LEADERBOARD_PREHYDRATE_OVERALL = 10;

async function hydrateLeaderboardProfiles(params: {
  entries: Array<{
    userId: string;
    fullName: string;
    isPremium: boolean;
    gender: Gender;
    longestStreak: number;
    allTimeDiligencePoints: number;
    allTimeExamsCompleted: number;
    allTimeAbove8: number;
    allTimeAbove9: number;
  }>;
  userIds: string[];
  premiumEnabled: boolean;
}) {
  const uniqueIds = Array.from(new Set(params.userIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return new Map<
      string,
      {
        avatarUrl: string | null;
        gender: Gender;
        equippedCharacter: Record<string, string>;
        classes: string[];
      }
    >();
  }

  const [profileRows, purchaseRows] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: uniqueIds } },
      select: {
        id: true,
        fullName: true,
        avatarUrl: true,
        isPremium: true,
        premiumExpiresAt: true,
        gender: true,
        equippedCharacter: true,
        enrollments: {
          select: { class: { select: { id: true, code: true } } },
        },
      },
    }),
    prisma.userAvatarPurchase.findMany({
      where: { userId: { in: uniqueIds } },
      select: { userId: true, itemId: true },
    }),
  ]);

  const entryById = new Map(params.entries.map((e) => [e.userId, e]));
  const purchasesByUser = new Map<string, Set<string>>();
  for (const pr of purchaseRows) {
    const set = purchasesByUser.get(pr.userId) ?? new Set<string>();
    set.add(pr.itemId);
    purchasesByUser.set(pr.userId, set);
  }

  const hydrated = new Map<
    string,
    {
      avatarUrl: string | null;
      gender: Gender;
      equippedCharacter: Record<string, string>;
      classes: string[];
    }
  >();

  for (const row of profileRows) {
    const entry = entryById.get(row.id);
    const effectiveIsPremium = entry
      ? Boolean(params.premiumEnabled && entry.isPremium)
      : isEffectivePremium(row, params.premiumEnabled);
    const displayGender = resolveDisplayGender(
      row.gender,
      entry?.fullName ?? row.fullName,
      row.equippedCharacter
    );
    const milestonePurchasedSet = purchasesByUser.get(row.id);
    const unlockedCheckKeys: string[] = [];
    if (row.equippedCharacter && typeof row.equippedCharacter === "object") {
      for (const k of Object.values(row.equippedCharacter as Record<string, unknown>)) {
        if (typeof k !== "string") continue;
        const meta = AVATAR_ITEM_BY_KEY.get(k);
        if (!meta?.milestone) {
          unlockedCheckKeys.push(k);
          continue;
        }
        if (milestonePurchasedSet?.has(k)) {
          unlockedCheckKeys.push(k);
          continue;
        }
        if (!entry) continue;
        const m = meta.milestone;
        const target = AVATAR_MILESTONE_META[m].target;
        const curVal =
          m === "EXAMS_COMPLETED_20"
            ? entry.allTimeExamsCompleted
            : m === "EXAMS_ABOVE_8_10"
            ? entry.allTimeAbove8
            : m === "EXAMS_ABOVE_9_5"
            ? entry.allTimeAbove9
            : m === "STREAK_14_DAYS"
            ? entry.longestStreak
            : entry.allTimeDiligencePoints;
        if (curVal >= target) {
          unlockedCheckKeys.push(k);
        }
      }
    }
    const resolvedEquip = resolveEffectiveEquippedCharacter(
      row.equippedCharacter,
      displayGender,
      {
        allowPremiumItems: effectiveIsPremium,
        unlockedKeys: unlockedCheckKeys,
      }
    );
    hydrated.set(row.id, {
      avatarUrl: row.avatarUrl,
      gender: displayGender,
      equippedCharacter: resolvedEquip as unknown as Record<string, string>,
      classes: row.enrollments.map((e) => e.class.code),
    });
  }

  return hydrated;
}

const getCachedLeaderboardCore = unstable_cache(
  async (
    period: LeaderboardPeriod,
    sortBy: LeaderboardSortBy,
    classIdKey: string
  ) => {
    const classId = classIdKey || undefined;
    const todayKey = getTodayVietnamDateKey();
    const yesterdayKey = shiftVietnamDateKey(todayKey, -1);
    const monthKey = todayKey.slice(0, 7);
    const monthLike = `${monthKey}-%`;
    const sevenDaysAgoKey = shiftVietnamDateKey(todayKey, -6);

    const [settings, students, awards] = await Promise.all([
      getAppSettings(),
      prisma.user.findMany({
        where: {
          role: "STUDENT",
          status: "ACTIVE",
          isTestAccount: false,
          deletedAt: null,
          ...(classId ? { enrollments: { some: { classId } } } : {}),
        },
        select: {
          id: true,
          fullName: true,
          username: true,
          isPremium: true,
          premiumExpiresAt: true,
          showOnLeaderboard: true,
          nickname: true,
          nicknameColor: true,
          nicknameSparkle: true,
          nicknameIcon: true,
          gender: true,
          currentStreak: true,
          longestStreak: true,
          lastStudyDate: true,
        },
      }),
      prisma.monthlyAward.findMany({
        where: { monthKey },
        orderBy: { rank: "asc" },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              username: true,
              avatarUrl: true,
              isPremium: true,
              premiumExpiresAt: true,
              showOnLeaderboard: true,
              nickname: true,
              nicknameColor: true,
              nicknameSparkle: true,
              nicknameIcon: true,
              gender: true,
              equippedCharacter: true,
            },
          },
        },
      }),
    ]);

    const studentIds = students.map((s) => s.id);
    const userScopeSql = (alias: string) =>
      classId
        ? Prisma.sql`${Prisma.raw(alias)}."id" IN (${Prisma.join(studentIds)}) AND ${Prisma.raw(alias)}."deletedAt" IS NULL`
        : Prisma.sql`${Prisma.raw(alias)}."role" = 'STUDENT' AND ${Prisma.raw(alias)}."status" = 'ACTIVE' AND ${Prisma.raw(alias)}."isTestAccount" = false AND ${Prisma.raw(alias)}."deletedAt" IS NULL`;

    const logInPeriodSql =
      period === "all"
        ? Prisma.sql`TRUE`
        : period === "week"
        ? Prisma.sql`dl."dateKey" >= ${sevenDaysAgoKey} AND dl."dateKey" <= ${todayKey}`
        : Prisma.sql`dl."dateKey" LIKE ${monthLike}`;

    const attDateExpr = Prisma.sql`to_char(COALESCE(a."submittedAt", a."startedAt") AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`;
    const attInPeriodSql =
      period === "all"
        ? Prisma.sql`TRUE`
        : period === "week"
        ? Prisma.sql`${attDateExpr} >= ${sevenDaysAgoKey} AND ${attDateExpr} <= ${todayKey}`
        : Prisma.sql`${attDateExpr} LIKE ${monthLike}`;

    const attFinalizedSql = Prisma.sql`(a."essayGradingStatus" IS NULL OR a."essayGradingStatus" = 'TEACHER_FINALIZED')`;

    const [
      diligenceAggRows,
      attemptAllTimeRows,
      attemptPeriodRows,
      activitySummaryRows,
      allMonthlyAwards,
    ] =
      studentIds.length > 0
        ? await Promise.all([
            prisma.$queryRaw<
              Array<{
                userId: string;
                allTimePoints: number;
                total: number;
                practice: number;
                exam: number;
                onTime: number;
                review: number;
                bug: number;
                streakBonus: number;
                lastLogDateKey: string | null;
              }>
            >(Prisma.sql`
              SELECT
                dl."userId" AS "userId",
                COALESCE(SUM(dl."points"), 0)::int AS "allTimePoints",
                COALESCE(SUM(dl."points") FILTER (WHERE ${logInPeriodSql}), 0)::int AS "total",
                COALESCE(SUM(dl."points") FILTER (WHERE ${logInPeriodSql} AND dl."source" = 'PRACTICE'), 0)::int AS "practice",
                COALESCE(SUM(dl."points") FILTER (WHERE ${logInPeriodSql} AND dl."source" = 'EXAM'), 0)::int AS "exam",
                COALESCE(SUM(dl."points") FILTER (WHERE ${logInPeriodSql} AND dl."source" = 'ON_TIME'), 0)::int AS "onTime",
                COALESCE(SUM(dl."points") FILTER (WHERE ${logInPeriodSql} AND dl."source" = 'REVIEW'), 0)::int AS "review",
                COALESCE(SUM(dl."points") FILTER (WHERE ${logInPeriodSql} AND dl."source" = 'BUG_REPORT'), 0)::int AS "bug",
                COALESCE(SUM(dl."points") FILTER (WHERE ${logInPeriodSql} AND dl."source" = 'STREAK_BONUS'), 0)::int AS "streakBonus",
                MAX(dl."dateKey") FILTER (WHERE ${logInPeriodSql}) AS "lastLogDateKey"
              FROM "DiligenceLog" dl
              INNER JOIN "User" u ON u."id" = dl."userId"
              WHERE ${userScopeSql("u")}
              GROUP BY dl."userId"
            `),
            prisma.$queryRaw<
              Array<{
                studentId: string;
                completed: number;
                above8: number;
                above9: number;
              }>
            >(Prisma.sql`
              SELECT
                a."studentId" AS "studentId",
                COUNT(*)::int AS "completed",
                COUNT(*) FILTER (WHERE ${attFinalizedSql} AND a."score" IS NOT NULL AND a."score" > 8)::int AS "above8",
                COUNT(*) FILTER (WHERE ${attFinalizedSql} AND a."score" IS NOT NULL AND a."score" >= 9)::int AS "above9"
              FROM "Attempt" a
              INNER JOIN "User" u ON u."id" = a."studentId"
              WHERE ${userScopeSql("u")}
                AND a."deletedAt" IS NULL
                AND a."status" IN ('SUBMITTED', 'AUTO_SUBMITTED')
              GROUP BY a."studentId"
            `),
            prisma.$queryRaw<
              Array<{
                studentId: string;
                completedExamsCount: number;
                submittedAttemptsCount: number;
                totalCorrect: number;
                totalQuestions: number;
                examTotalScore: number;
                scoredExamCount: number;
                bestExamScore: number;
                lastActivityAtMs: number;
              }>
            >(Prisma.sql`
              WITH per_exam AS (
                SELECT
                  a."studentId" AS "studentId",
                  a."examId" AS "examId",
                  COUNT(*)::int AS "attCnt",
                  COALESCE(SUM(COALESCE(a."correctCount", 0)), 0)::int AS "correctSum",
                  COALESCE(SUM(COALESCE(a."totalQuestions", 0)), 0)::int AS "totalQSum",
                  MAX(LEAST(10::double precision, GREATEST(0::double precision, a."score"))) FILTER (WHERE a."score" IS NOT NULL) AS "bestScore",
                  MAX(EXTRACT(EPOCH FROM COALESCE(a."submittedAt", a."startedAt")) * 1000)::double precision AS "lastMs"
                FROM "Attempt" a
                INNER JOIN "User" u ON u."id" = a."studentId"
                WHERE ${userScopeSql("u")}
                  AND a."deletedAt" IS NULL
                  AND a."status" IN ('SUBMITTED', 'AUTO_SUBMITTED')
                  AND ${attFinalizedSql}
                  AND ${attInPeriodSql}
                GROUP BY a."studentId", a."examId"
              )
              SELECT
                "studentId",
                COUNT(*)::int AS "completedExamsCount",
                COALESCE(SUM("attCnt"), 0)::int AS "submittedAttemptsCount",
                COALESCE(SUM("correctSum"), 0)::int AS "totalCorrect",
                COALESCE(SUM("totalQSum"), 0)::int AS "totalQuestions",
                COALESCE(SUM("bestScore") FILTER (WHERE "bestScore" IS NOT NULL), 0)::double precision AS "examTotalScore",
                COUNT("bestScore")::int AS "scoredExamCount",
                COALESCE(MAX("bestScore"), 0)::double precision AS "bestExamScore",
                COALESCE(MAX("lastMs"), 0)::double precision AS "lastActivityAtMs"
              FROM per_exam
              GROUP BY "studentId"
            `),
            prisma.$queryRaw<
              Array<{
                userId: string;
                streak: number;
                periodActiveDays: number;
              }>
            >(Prisma.sql`
              WITH all_dates AS (
                SELECT u."id" AS "userId", u."lastStudyDate"::date AS "dt", FALSE AS "countsForPeriod"
                FROM "User" u
                WHERE ${userScopeSql("u")}
                  AND u."currentStreak" > 0
                  AND u."lastStudyDate" IS NOT NULL
                  AND u."lastStudyDate" ~ '^\\d{4}-\\d{2}-\\d{2}$'
                UNION
                SELECT dl."userId" AS "userId", dl."dateKey"::date AS "dt", TRUE AS "countsForPeriod"
                FROM "DiligenceLog" dl
                INNER JOIN "User" u ON u."id" = dl."userId"
                WHERE ${userScopeSql("u")}
                  AND dl."dateKey" ~ '^\\d{4}-\\d{2}-\\d{2}$'
                UNION
                SELECT a."studentId" AS "userId",
                  (COALESCE(a."submittedAt", a."startedAt") AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS "dt",
                  TRUE AS "countsForPeriod"
                FROM "Attempt" a
                INNER JOIN "User" u ON u."id" = a."studentId"
                WHERE ${userScopeSql("u")}
                  AND a."deletedAt" IS NULL
                  AND a."status" IN ('SUBMITTED', 'AUTO_SUBMITTED')
                  AND ${attFinalizedSql}
              ),
              distinct_dates AS (
                SELECT "userId", "dt", BOOL_OR("countsForPeriod") AS "countsForPeriod"
                FROM all_dates
                GROUP BY "userId", "dt"
              ),
              period_days AS (
                SELECT
                  "userId",
                  COUNT(*) FILTER (
                    WHERE "countsForPeriod"
                      AND ${
                        period === "all"
                          ? Prisma.sql`TRUE`
                          : period === "week"
                          ? Prisma.sql`"dt" >= ${sevenDaysAgoKey}::date AND "dt" <= ${todayKey}::date`
                          : Prisma.sql`to_char("dt", 'YYYY-MM') = ${monthKey}`
                      }
                  )::int AS "periodActiveDays"
                FROM distinct_dates
                GROUP BY "userId"
              ),
              numbered AS (
                SELECT
                  "userId",
                  "dt",
                  ("dt" - (ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "dt" ASC))::int) AS "grp"
                FROM distinct_dates
                WHERE "dt" <= ${todayKey}::date
              ),
              anchors AS (
                SELECT DISTINCT ON ("userId") "userId", "grp"
                FROM numbered
                WHERE "dt" IN (${todayKey}::date, ${yesterdayKey}::date)
                ORDER BY "userId", "dt" DESC
              ),
              streaks AS (
                SELECT n."userId", COUNT(*)::int AS "streak"
                FROM numbered n
                INNER JOIN anchors a ON a."userId" = n."userId" AND a."grp" = n."grp"
                GROUP BY n."userId"
              )
              SELECT
                COALESCE(pd."userId", st."userId") AS "userId",
                COALESCE(st."streak", 0)::int AS "streak",
                COALESCE(pd."periodActiveDays", 0)::int AS "periodActiveDays"
              FROM period_days pd
              FULL OUTER JOIN streaks st ON st."userId" = pd."userId"
            `),
            prisma.monthlyAward.findMany({
              where: {
                ...(classId
                  ? { userId: { in: studentIds } }
                  : {
                      user: {
                        role: "STUDENT",
                        status: "ACTIVE",
                        isTestAccount: false,
                      },
                    }),
                awardedById: { not: null },
              },
              orderBy: [{ monthKey: "desc" }, { rank: "asc" }],
              select: {
                userId: true,
                monthKey: true,
                rank: true,
              },
            }),
          ])
        : [[], [], [], [], []];

    const monthlyWinsByUser = new Map<
      string,
      Array<{ monthKey: string; rank: number }>
    >();
    for (const mw of allMonthlyAwards) {
      const arr = monthlyWinsByUser.get(mw.userId) ?? [];
      arr.push({ monthKey: mw.monthKey, rank: mw.rank });
      monthlyWinsByUser.set(mw.userId, arr);
    }

    const diligenceByUser = new Map(diligenceAggRows.map((r) => [r.userId, r]));
    const allTimeAttByUser = new Map(
      attemptAllTimeRows.map((r) => [r.studentId, r])
    );
    const periodAttByUser = new Map(
      attemptPeriodRows.map((r) => [r.studentId, r])
    );
    const activityByUser = new Map(
      activitySummaryRows.map((r) => [r.userId, r])
    );

    const baseRanked = students
      .map((s) => {
        const dl = diligenceByUser.get(s.id);
        const stats = {
          total: Number(dl?.total) || 0,
          practice: Number(dl?.practice) || 0,
          exam: Number(dl?.exam) || 0,
          onTime: Number(dl?.onTime) || 0,
          review: Number(dl?.review) || 0,
          bug: Number(dl?.bug) || 0,
          streakBonus: Number(dl?.streakBonus) || 0,
        };
        const allTimeDiligence = Number(dl?.allTimePoints) || 0;
        const es = periodAttByUser.get(s.id);
        const completedExamsCount = Number(es?.completedExamsCount) || 0;
        const scoredExamCount = Number(es?.scoredExamCount) || 0;
        const examTotalScore = round2(Number(es?.examTotalScore) || 0);
        const examAvgScore =
          scoredExamCount > 0 ? round2(examTotalScore / scoredExamCount) : 0;
        const bestExamScore =
          scoredExamCount > 0 ? round2(Number(es?.bestExamScore) || 0) : 0;
        const totalQuestions = Number(es?.totalQuestions) || 0;
        const totalCorrect = Number(es?.totalCorrect) || 0;
        const accuracyPercent =
          totalQuestions > 0
            ? Math.round((totalCorrect / totalQuestions) * 100)
            : 0;

        const act = activityByUser.get(s.id);
        const effectiveStreak = Number(act?.streak) || 0;
        const periodActiveDaysCount = Number(act?.periodActiveDays) || 0;
        const logLastMs = dl?.lastLogDateKey
          ? Date.parse(`${dl.lastLogDateKey}T12:00:00+07:00`) || 0
          : 0;
        const attLastMs = Number(es?.lastActivityAtMs) || 0;
        const lastActivityAtMs = Math.max(logLastMs, attLastMs);

        const weightedExamAvg =
          scoredExamCount === 0
            ? 0
            : round2((examTotalScore + 2 * 5) / (scoredExamCount + 2));

        const displayGender = resolveDisplayGender(s.gender, s.fullName, null);
        const effectiveIsPremium = isEffectivePremium(s, settings.premiumEnabled);
        const allTimeSt = allTimeAttByUser.get(s.id) ?? {
          completed: 0,
          above8: 0,
          above9: 0,
        };
        const monthlyWins = monthlyWinsByUser.get(s.id) ?? [];
        const resolvedLongestStreak = Math.max(s.longestStreak, effectiveStreak);

        return {
          userId: s.id,
          fullName: s.fullName,
          username: s.username,
          avatarUrl: null as string | null,
          isPremium: effectiveIsPremium,
          showOnLeaderboard: s.showOnLeaderboard,
          nickname: s.nickname?.trim() || null,
          nicknameColor: effectiveIsPremium ? s.nicknameColor || null : null,
          nicknameSparkle: effectiveIsPremium ? Boolean(s.nicknameSparkle) : false,
          nicknameIcon: effectiveIsPremium ? s.nicknameIcon || null : null,
          gender: displayGender,
          equippedCharacter: resolveEffectiveEquippedCharacter(
            null,
            displayGender,
            { allowPremiumItems: effectiveIsPremium, unlockedKeys: [] }
          ) as unknown as Record<string, string>,
          classes: [] as string[],
          isHydrated: false,
          currentStreak: effectiveStreak,
          longestStreak: resolvedLongestStreak,
          activeDaysCount: periodActiveDaysCount,
          diligencePoints: stats.total,
          allTimeDiligencePoints: allTimeDiligence,
          allTimeExamsCompleted: Number(allTimeSt.completed) || 0,
          allTimeAbove8: Number(allTimeSt.above8) || 0,
          allTimeAbove9: Number(allTimeSt.above9) || 0,
          breakdown: stats,
          examTotalScore,
          examAvgScore,
          weightedExamAvg,
          bestExamScore,
          completedExamsCount,
          submittedAttemptsCount: Number(es?.submittedAttemptsCount) || 0,
          accuracyPercent,
          lastActivityAtMs,
          badges: buildStudentLeaderboardBadges({
            isPremium: effectiveIsPremium,
            longestStreak: resolvedLongestStreak,
            allTimeDiligencePoints: allTimeDiligence,
            allTimeExamsCompleted: Number(allTimeSt.completed) || 0,
            allTimeAbove8: Number(allTimeSt.above8) || 0,
            allTimeAbove9: Number(allTimeSt.above9) || 0,
            monthlyWins,
          }),
          monthlyWinsCount: monthlyWins.length,
        };
      })
      .sort((a, b) => {
        const aActive =
          a.completedExamsCount > 0 ||
          a.submittedAttemptsCount > 0 ||
          a.diligencePoints > 0
            ? 1
            : 0;
        const bActive =
          b.completedExamsCount > 0 ||
          b.submittedAttemptsCount > 0 ||
          b.diligencePoints > 0
            ? 1
            : 0;
        if (bActive !== aActive) return bActive - aActive;

        if (sortBy === "avg") {
          const aHasExam = a.completedExamsCount > 0 ? 1 : 0;
          const bHasExam = b.completedExamsCount > 0 ? 1 : 0;
          if (bHasExam !== aHasExam) return bHasExam - aHasExam;
          if (b.weightedExamAvg !== a.weightedExamAvg) {
            return b.weightedExamAvg - a.weightedExamAvg;
          }
          if (b.examAvgScore !== a.examAvgScore) {
            return b.examAvgScore - a.examAvgScore;
          }
          if (b.completedExamsCount !== a.completedExamsCount) {
            return b.completedExamsCount - a.completedExamsCount;
          }
          if (b.accuracyPercent !== a.accuracyPercent) {
            return b.accuracyPercent - a.accuracyPercent;
          }
          if (b.diligencePoints !== a.diligencePoints) {
            return b.diligencePoints - a.diligencePoints;
          }
          if (b.submittedAttemptsCount !== a.submittedAttemptsCount) {
            return b.submittedAttemptsCount - a.submittedAttemptsCount;
          }
          if (b.currentStreak !== a.currentStreak) {
            return b.currentStreak - a.currentStreak;
          }
          if (b.lastActivityAtMs !== a.lastActivityAtMs) {
            return b.lastActivityAtMs - a.lastActivityAtMs;
          }
        } else {
          if (b.diligencePoints !== a.diligencePoints) {
            return b.diligencePoints - a.diligencePoints;
          }
          if (b.weightedExamAvg !== a.weightedExamAvg) {
            return b.weightedExamAvg - a.weightedExamAvg;
          }
          if (b.examAvgScore !== a.examAvgScore) {
            return b.examAvgScore - a.examAvgScore;
          }
          if (b.completedExamsCount !== a.completedExamsCount) {
            return b.completedExamsCount - a.completedExamsCount;
          }
          if (b.accuracyPercent !== a.accuracyPercent) {
            return b.accuracyPercent - a.accuracyPercent;
          }
          if (b.currentStreak !== a.currentStreak) {
            return b.currentStreak - a.currentStreak;
          }
          if (b.activeDaysCount !== a.activeDaysCount) {
            return b.activeDaysCount - a.activeDaysCount;
          }
          if (b.lastActivityAtMs !== a.lastActivityAtMs) {
            return b.lastActivityAtMs - a.lastActivityAtMs;
          }
        }

        const nameCmp = a.fullName.localeCompare(b.fullName, "vi");
        if (nameCmp !== 0) return nameCmp;
        return a.username.localeCompare(b.username);
      });

    // Chỉ tải avatarUrl, equippedCharacter, lớp học và lịch sử mua vật phẩm cho Top 25 công khai + Top 10 tổng thể + bằng khen tháng
    const prehydrateIds = [
      ...baseRanked
        .filter((e) => e.showOnLeaderboard)
        .slice(0, LEADERBOARD_PREHYDRATE_VISIBLE)
        .map((e) => e.userId),
      ...baseRanked
        .slice(0, LEADERBOARD_PREHYDRATE_OVERALL)
        .map((e) => e.userId),
      ...awards.map((aw) => aw.userId),
    ];
    const hydratedProfiles = await hydrateLeaderboardProfiles({
      entries: baseRanked,
      userIds: prehydrateIds,
      premiumEnabled: settings.premiumEnabled,
    });

    const ranked = baseRanked.map((entry, idx) => {
      const profile = hydratedProfiles.get(entry.userId);
      return {
        ...entry,
        avatarUrl: profile?.avatarUrl ?? null,
        gender: profile?.gender ?? entry.gender,
        equippedCharacter:
          profile?.equippedCharacter ?? entry.equippedCharacter,
        classes: profile?.classes ?? entry.classes,
        isHydrated: Boolean(profile),
        rank: idx + 1,
        bonusPoints:
          idx === 0
            ? settings.top1BonusPoints
            : idx === 1
            ? settings.top2BonusPoints
            : idx === 2
            ? settings.top3BonusPoints
            : 0,
        title: resolveStudentLeaderboardTitle({
          rank: idx + 1,
          examAvgScore: entry.examAvgScore,
          bestExamScore: entry.bestExamScore,
          completedExamsCount: entry.completedExamsCount,
          diligencePoints: entry.diligencePoints,
          currentStreak: entry.currentStreak,
          longestStreak: entry.longestStreak,
          allTimeDiligencePoints: entry.allTimeDiligencePoints,
          monthlyWinsCount: entry.monthlyWinsCount,
        }),
      };
    });

    const isCurrentMonth = monthKey === todayKey.slice(0, 7);
    const isOfficiallyFinalized =
      awards.some((aw) => Boolean(aw.awardedById)) ||
      (!isCurrentMonth && awards.length > 0);
    const canFinalizeMonth = canFinalizeMonthKey(monthKey);
    const rankedByUserId = new Map(ranked.map((r) => [r.userId, r]));
    const honorPreviewIds = awards
      .filter((aw) => !aw.awardedById && isCurrentMonth && period !== "month")
      .map((aw) => aw.userId);
    const honorMonthPointsMap = new Map<string, number>();
    if (honorPreviewIds.length > 0) {
      const grouped = await prisma.diligenceLog.groupBy({
        by: ["userId"],
        where: {
          userId: { in: honorPreviewIds },
          dateKey: { startsWith: `${monthKey}-` },
        },
        _sum: { points: true },
      });
      for (const row of grouped) {
        honorMonthPointsMap.set(row.userId, row._sum.points ?? 0);
      }
    }

    return {
      monthKey,
      period,
      sortBy,
      settings,
      isOfficiallyFinalized,
      canFinalizeMonth,
      ranked,
      awards: awards.map((aw) => {
        const isHonorPreview = !aw.awardedById && isCurrentMonth;
        const syncedDiligencePoints = isHonorPreview
          ? period === "month"
            ? rankedByUserId.get(aw.userId)?.diligencePoints ?? aw.diligencePoints
            : honorMonthPointsMap.get(aw.userId) ?? aw.diligencePoints
          : aw.diligencePoints;
        const hydratedAward = hydratedProfiles.get(aw.userId);
        return {
          ...aw,
          diligencePoints: syncedDiligencePoints,
          isHonorPreview,
          user: {
            ...aw.user,
            isPremium: isEffectivePremium(aw.user, settings.premiumEnabled),
            showOnLeaderboard: aw.user.showOnLeaderboard,
            nickname: aw.user.nickname?.trim() || null,
            nicknameColor: isEffectivePremium(aw.user, settings.premiumEnabled)
              ? aw.user.nicknameColor || null
              : null,
            nicknameSparkle: isEffectivePremium(aw.user, settings.premiumEnabled)
              ? Boolean(aw.user.nicknameSparkle)
              : false,
            nicknameIcon: isEffectivePremium(aw.user, settings.premiumEnabled)
              ? aw.user.nicknameIcon || null
              : null,
            equippedCharacter:
              hydratedAward?.equippedCharacter ??
              (aw.user.equippedCharacter &&
              typeof aw.user.equippedCharacter === "object"
                ? (resolveEffectiveEquippedCharacter(
                    aw.user.equippedCharacter,
                    aw.user.gender,
                    {
                      allowPremiumItems: isEffectivePremium(
                        aw.user,
                        settings.premiumEnabled
                      ),
                      unlockedKeys: [],
                    }
                  ) as unknown as Record<string, string>)
                : aw.user.equippedCharacter),
          },
        };
      }),
    };
  },
  ["leaderboard-core-v8"],
  {
    revalidate: CACHE_TTL_SECONDS.leaderboard,
    tags: [CACHE_TAGS.leaderboard],
  }
);

export async function getLeaderboardData(params: {
  period: LeaderboardPeriod;
  sortBy?: LeaderboardSortBy;
  classId?: string;
  currentUserId?: string;
  hydratePage?: number;
  hydratePageSize?: number;
}) {
  const sortBy: LeaderboardSortBy =
    params.sortBy === "avg" ? "avg" : "diligence";
  const core = await getCachedLeaderboardCore(
    params.period,
    sortBy,
    params.classId || ""
  );

  // Chỉ tải bổ sung hồ sơ hiển thị (avatarUrl/equippedCharacter/classes) cho những dòng nằm ngoài Top 25 được yêu cầu (ví dụ GV mở trang 2+)
  const extraIds: string[] = [];
  if (params.currentUserId) {
    const mineRaw = core.ranked.find((r) => r.userId === params.currentUserId);
    if (mineRaw && !mineRaw.isHydrated) extraIds.push(mineRaw.userId);
  }
  if (params.hydratePage && params.hydratePageSize) {
    const safeSize = Math.min(50, Math.max(1, Math.floor(params.hydratePageSize)));
    const safePage = Math.max(1, Math.floor(params.hydratePage));
    const offset = (safePage - 1) * safeSize;
    for (const r of core.ranked.slice(offset, offset + safeSize)) {
      if (!r.isHydrated) extraIds.push(r.userId);
    }
  }

  let ranked = core.ranked;
  if (extraIds.length > 0) {
    const extraProfiles = await hydrateLeaderboardProfiles({
      entries: core.ranked,
      userIds: extraIds,
      premiumEnabled: core.settings.premiumEnabled,
    });
    ranked = core.ranked.map((r) => {
      const profile = extraProfiles.get(r.userId);
      if (!profile) return r;
      return {
        ...r,
        avatarUrl: profile.avatarUrl,
        gender: profile.gender,
        equippedCharacter: profile.equippedCharacter,
        classes: profile.classes,
        isHydrated: true,
      };
    });
  }

  const mine = params.currentUserId
    ? ranked.find((r) => r.userId === params.currentUserId) || null
    : null;

  return {
    ...core,
    ranked,
    mine,
  };
}

export const LEADERBOARD_TOP_LIMIT = 20;

export type LeaderboardViewerRole = "GUEST" | "STUDENT" | "TEACHER" | "ADMIN";

function hasLeaderboardActivity(entry: {
  completedExamsCount: number;
  submittedAttemptsCount: number;
  diligencePoints: number;
}): boolean {
  return (
    entry.completedExamsCount > 0 ||
    entry.submittedAttemptsCount > 0 ||
    entry.diligencePoints > 0
  );
}

/**
 * Xây dựng danh sách công khai đã loại bỏ sinh viên tắt "Hiển thị tên trên Bảng Phong Thần"
 * và đánh lại thứ hạng 1..N để người xếp sau được đẩy lên lấp đủ Top 20.
 */
export function buildPublicVisibleRanking<
  TData extends Awaited<ReturnType<typeof getLeaderboardData>>
>(data: TData): TData["ranked"] {
  const settings = data.settings;
  return data.ranked
    .filter((entry) => entry.showOnLeaderboard)
    .map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
      bonusPoints:
        idx === 0
          ? settings.top1BonusPoints
          : idx === 1
          ? settings.top2BonusPoints
          : idx === 2
          ? settings.top3BonusPoints
          : 0,
      title: resolveStudentLeaderboardTitle({
        rank: idx + 1,
        examAvgScore: entry.examAvgScore,
        bestExamScore: entry.bestExamScore,
        completedExamsCount: entry.completedExamsCount,
        diligencePoints: entry.diligencePoints,
        currentStreak: entry.currentStreak,
        longestStreak: entry.longestStreak,
        allTimeDiligencePoints: entry.allTimeDiligencePoints,
        monthlyWinsCount: entry.monthlyWinsCount,
      }),
    }));
}

/**
 * Lấy hạng hiển thị nhất quán cho chính sinh viên đó trên Hồ sơ / Tiến độ / Bảng Phong Thần:
 * - Nếu đang bật hiển thị công khai: khớp với thứ hạng trên bảng công khai (đã đẩy người sau lên).
 * - Nếu đang tắt hiển thị công khai: vẫn thấy hạng tổng thể thật của chính mình (không bị mất hạng).
 */
export function resolveOwnLeaderboardEntry<
  TData extends Awaited<ReturnType<typeof getLeaderboardData>>
>(data: TData, viewerUserId: string): TData["ranked"][number] | null {
  if (!viewerUserId) return null;
  const overallMine = data.ranked.find((r) => r.userId === viewerUserId) ?? null;
  if (!overallMine) return null;
  if (!overallMine.showOnLeaderboard) return overallMine;
  const visibleMatch = buildPublicVisibleRanking(data).find(
    (r) => r.userId === viewerUserId
  );
  return visibleMatch ?? overallMine;
}

export function buildLeaderboardViewerPayload<
  TData extends Awaited<ReturnType<typeof getLeaderboardData>>
>(params: {
  data: TData;
  viewerUserId: string;
  viewerRole?: LeaderboardViewerRole;
  topN?: number;
  page?: number;
  pageSize?: number;
}) {
  const viewerRole: LeaderboardViewerRole = params.viewerRole ?? "GUEST";
  const isStaff = viewerRole === "TEACHER" || viewerRole === "ADMIN";
  const isGuest = viewerRole === "GUEST";

  const stripInternalFields = (entry: TData["ranked"][number]) => {
    const {
      isHydrated: _ih,
      allTimeExamsCompleted: _aec,
      allTimeAbove8: _aa8,
      allTimeAbove9: _aa9,
      ...publicSafe
    } = entry as TData["ranked"][number] & {
      isHydrated?: boolean;
      allTimeExamsCompleted?: number;
      allTimeAbove8?: number;
      allTimeAbove9?: number;
    };
    void _ih;
    void _aec;
    void _aa8;
    void _aa9;
    return publicSafe;
  };

  // Giảng viên/Admin luôn thấy cả họ tên thật + MSV + biệt danh để quản lý, chống mạo danh
  const mapStaffEntry = (entry: TData["ranked"][number]) => ({
    ...stripInternalFields(entry),
    username: entry.username,
  });

  if (isStaff) {
    const effectivePageSize = Math.min(
      50,
      Math.max(1, Math.floor(params.pageSize ?? params.topN ?? LEADERBOARD_TOP_LIMIT))
    );
    const totalCount = params.data.ranked.length;
    const activeCount = params.data.ranked.filter(hasLeaderboardActivity).length;
    const hiddenCount = params.data.ranked.filter((r) => !r.showOnLeaderboard).length;
    const totalPages = Math.max(1, Math.ceil(totalCount / effectivePageSize));
    const safePage = Math.min(
      Math.max(1, Math.floor(params.page ?? 1)),
      totalPages
    );
    const offset = (safePage - 1) * effectivePageSize;
    const pageRanked = params.data.ranked
      .slice(offset, offset + effectivePageSize)
      .map(mapStaffEntry);
    const topThree = params.data.ranked.slice(0, 3).map(mapStaffEntry);
    const mine = params.data.mine ? mapStaffEntry(params.data.mine) : null;
    const awards = params.data.awards.map((aw) => ({
      ...aw,
      user: {
        ...aw.user,
        username: aw.user.username,
      },
    }));

    return {
      monthKey: params.data.monthKey,
      period: params.data.period,
      sortBy: params.data.sortBy,
      settings: params.data.settings,
      isOfficiallyFinalized: params.data.isOfficiallyFinalized,
      canFinalizeMonth: viewerRole === "TEACHER" && params.data.canFinalizeMonth,
      topThree,
      ranked: pageRanked,
      mine,
      awards,
      totalCount,
      activeCount,
      hiddenCount,
      page: safePage,
      totalPages,
      pageSize: effectivePageSize,
    };
  }

  // Khách & Sinh viên: khóa cứng Top 20 người cho phép hiển thị, không phân trang, không lộ tổng sĩ số (883) hay người ẩn tên
  const visibleAll = buildPublicVisibleRanking(params.data);
  const visibleTop20 = visibleAll.slice(0, LEADERBOARD_TOP_LIMIT);

  const sanitizePublicEntry = (entry: TData["ranked"][number]) => {
    const isSelf = Boolean(params.viewerUserId) && entry.userId === params.viewerUserId;
    const clean = stripInternalFields(entry);
    return {
      ...clean,
      fullName: isSelf ? clean.fullName : sanitizeGuestDisplayName(clean.fullName),
      nickname: clean.nickname
        ? isSelf
          ? clean.nickname
          : sanitizeGuestDisplayName(clean.nickname)
        : null,
      username: "",
      classes: isGuest ? [] : clean.classes,
      showOnLeaderboard: true,
    };
  };

  const maskedTop20 = visibleTop20.map(sanitizePublicEntry);
  const topThree = maskedTop20.slice(0, 3);
  const ownRaw = isGuest
    ? null
    : resolveOwnLeaderboardEntry(params.data, params.viewerUserId);
  const mine = ownRaw
    ? {
        ...stripInternalFields(ownRaw),
        username: ownRaw.username,
      }
    : null;
  const awards = params.data.awards
    .filter((aw) => aw.user.showOnLeaderboard)
    .map((aw) => {
      const isSelf = Boolean(params.viewerUserId) && aw.user.id === params.viewerUserId;
      return {
        ...aw,
        user: {
          ...aw.user,
          fullName: isSelf ? aw.user.fullName : sanitizeGuestDisplayName(aw.user.fullName),
          nickname: aw.user.nickname
            ? isSelf
              ? aw.user.nickname
              : sanitizeGuestDisplayName(aw.user.nickname)
            : null,
          username: "",
          showOnLeaderboard: true,
        },
      };
    });

  return {
    monthKey: params.data.monthKey,
    period: params.data.period,
    sortBy: params.data.sortBy,
    settings: params.data.settings,
    isOfficiallyFinalized: params.data.isOfficiallyFinalized,
    canFinalizeMonth: false,
    topThree,
    ranked: maskedTop20,
    mine,
    awards,
    totalCount: maskedTop20.length,
    activeCount: maskedTop20.filter(hasLeaderboardActivity).length,
    hiddenCount: 0,
    page: 1,
    totalPages: 1,
    pageSize: LEADERBOARD_TOP_LIMIT,
  };
}

export async function buildStudentProgressSummary(userId: string) {
  const todayKey = getTodayVietnamDateKey();
  const startHeatmapKey = shiftVietnamDateKey(todayKey, -111); // 16 tuần = 112 ngày
  const sevenDaysAgoDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const now = new Date();

  const [
    user,
    enrollments,
    attempts,
    diligence16Weeks,
    reviewStatsRows,
    recentAnswers7dAgg,
    todayPointsAgg,
    totalDiligencePoints,
    skillAccuracyRows,
  ] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        currentStreak: true,
        longestStreak: true,
        lastStudyDate: true,
        spentVirtualCoins: true,
        premiumBonusCoins: true,
        adminBonusCoins: true,
      },
    }),
    prisma.classEnrollment.findMany({
      where: { studentId: userId },
      select: { classId: true },
    }),
    prisma.attempt.findMany({
      where: {
        studentId: userId,
        deletedAt: null,
        status: { not: "IN_PROGRESS" },
      },
      select: { examId: true, score: true, essayGradingStatus: true },
    }),
    prisma.diligenceLog.findMany({
      where: {
        userId,
        dateKey: { gte: startHeatmapKey, lte: todayKey },
      },
      select: { dateKey: true, points: true },
    }),
    prisma.$queryRaw<
      Array<{
        total: number;
        due: number;
        wrong: number;
        unsure: number;
        reviewed7d: number;
        reviewed7dCorrect: number;
      }>
    >(Prisma.sql`
      SELECT
        COUNT(*)::int AS "total",
        COUNT(*) FILTER (
          WHERE rc."lastResultCorrect" = false
            OR rc."isUnsure" = true
            OR rc."nextReviewAt" <= ${now}
        )::int AS "due",
        COUNT(*) FILTER (WHERE rc."lastResultCorrect" = false)::int AS "wrong",
        COUNT(*) FILTER (WHERE rc."isUnsure" = true)::int AS "unsure",
        COUNT(*) FILTER (WHERE rc."lastReviewedAt" >= ${sevenDaysAgoDate})::int AS "reviewed7d",
        COUNT(*) FILTER (
          WHERE rc."lastReviewedAt" >= ${sevenDaysAgoDate}
            AND rc."lastResultCorrect" = true
        )::int AS "reviewed7dCorrect"
      FROM "ReviewCard" rc
      INNER JOIN "Exam" e ON e."id" = rc."examId"
      WHERE rc."userId" = ${userId}
        AND e."deletedAt" IS NULL
        AND e."status" IN ('PUBLISHED', 'CLOSED')
        AND (
          e."revealMode" <> 'EXAM_AFTER_CLOSE'
          OR e."closeAt" IS NULL
          OR e."closeAt" <= ${now}
        )
    `).catch(() => []),
    prisma.$queryRaw<Array<{ total: number; correct: number }>>(Prisma.sql`
      SELECT
        COUNT(*)::int AS "total",
        COUNT(*) FILTER (WHERE aa."isCorrect" = true)::int AS "correct"
      FROM "AttemptAnswer" aa
      INNER JOIN "Attempt" a ON a."id" = aa."attemptId"
      WHERE a."studentId" = ${userId}
        AND a."deletedAt" IS NULL
        AND aa."answeredAt" >= ${sevenDaysAgoDate}
        AND aa."isCorrect" IS NOT NULL
    `),
    prisma.diligenceLog.aggregate({
      where: { userId, dateKey: todayKey },
      _sum: { points: true },
    }),
    getReqUserDiligenceSum(userId),
    prisma.$queryRaw<
      Array<{ questionType: string; total: number; correct: number }>
    >(Prisma.sql`
      SELECT
        q."questionType"::text AS "questionType",
        COUNT(*)::int AS "total",
        COUNT(*) FILTER (WHERE aa."isCorrect" = true)::int AS "correct"
      FROM "AttemptAnswer" aa
      INNER JOIN "Attempt" a ON a."id" = aa."attemptId"
      INNER JOIN "Question" q ON q."id" = aa."questionId"
      WHERE a."studentId" = ${userId}
        AND a."deletedAt" IS NULL
        AND a."status" <> 'IN_PROGRESS'
        AND aa."isCorrect" IS NOT NULL
      GROUP BY q."questionType"
    `).catch(() => []),
  ]);

  const classIds = enrollments.map((e) => e.classId);
  const completedUniqueExamIds = new Set(attempts.map((a) => a.examId));
  const completedAssignedIds = Array.from(completedUniqueExamIds);

  const assignedStatsRows = await prisma.$queryRaw<
    Array<{ assignedCount: number; completedInAssignedCount: number }>
  >(Prisma.sql`
    SELECT
      COUNT(*)::int AS "assignedCount",
      ${
        completedAssignedIds.length > 0
          ? Prisma.sql`COUNT(*) FILTER (WHERE e."id" IN (${Prisma.join(completedAssignedIds)}))::int`
          : Prisma.sql`0::int`
      } AS "completedInAssignedCount"
    FROM "Exam" e
    WHERE e."deletedAt" IS NULL
      AND e."status" IN ('PUBLISHED', 'CLOSED')
      AND (
        EXISTS (
          SELECT 1 FROM "ExamStudent" es
          WHERE es."examId" = e."id" AND es."studentId" = ${userId}
        )
        ${
          classIds.length > 0
            ? Prisma.sql`OR EXISTS (
                SELECT 1 FROM "ExamClass" ec
                WHERE ec."examId" = e."id" AND ec."classId" IN (${Prisma.join(classIds)})
              )`
            : Prisma.empty
        }
      )
  `);
  const assignedExamsCount = Number(assignedStatsRows[0]?.assignedCount) || 0;
  const completedInAssignedCount =
    Number(assignedStatsRows[0]?.completedInAssignedCount) || 0;
  const treePercent =
    assignedExamsCount > 0
      ? Math.min(
          100,
          Math.round((completedInAssignedCount / assignedExamsCount) * 100)
        )
      : 0;

  let treeStage: "SEED" | "LEAVES" | "BUD" | "BLOOM" = "SEED";
  let treeLabel = "Hạt mầm · Mới khởi động";
  let treeDescription =
    assignedExamsCount === 0
      ? "Bạn chưa có bài kiểm tra nào được giao trong lớp. Hoàn thành bài được giao để Cây Tri Thức phát triển!"
      : "Làm bài đầu tiên để Cây Tri Thức mọc những chiếc lá xanh đầu tiên!";
  if (assignedExamsCount > 0 && treePercent >= 90) {
    treeStage = "BLOOM";
    treeLabel = "Nở hoa rực rỡ · Hoàn thành xuất sắc";
    treeDescription = "Bạn đã chinh phục gần như toàn bộ bài tập & Mini Test được giao!";
  } else if (assignedExamsCount > 0 && treePercent >= 60) {
    treeStage = "BUD";
    treeLabel = "Đơm nụ · Tăng tốc về đích";
    treeDescription = `Đã hoàn thành ${completedInAssignedCount}/${assignedExamsCount} bài được giao. Cố thêm chút nữa để cây nở hoa!`;
  } else if (
    assignedExamsCount > 0 &&
    (treePercent >= 25 || completedInAssignedCount >= 1)
  ) {
    treeStage = "LEAVES";
    treeLabel = "Đang ra lá · Duy trì đều đặn";
    treeDescription = `Đã hoàn thành ${completedInAssignedCount}/${assignedExamsCount} bài được giao. Tiếp tục giữ nhịp mỗi ngày nhé!`;
  }

  // Heatmap 112 ngày
  const dailyMap = new Map<string, number>();
  for (const log of diligence16Weeks) {
    dailyMap.set(log.dateKey, (dailyMap.get(log.dateKey) || 0) + log.points);
  }
  const heatmapDays: Array<{ dateKey: string; label: string; points: number }> = [];
  for (let i = 0; i < 112; i++) {
    const dk = shiftVietnamDateKey(startHeatmapKey, i);
    const [, mm, dd] = dk.split("-");
    heatmapDays.push({
      dateKey: dk,
      label: `${dd}/${mm}`,
      points: dailyMap.get(dk) || 0,
    });
  }

  // Tỉ lệ nhớ 7 ngày (đã gộp tổng hợp ngay trong PostgreSQL)
  const rcAgg = reviewStatsRows[0];
  const learnedItemsCount = Number(rcAgg?.total) || 0;
  const dueReviewCount = Number(rcAgg?.due) || 0;
  const wrongReviewCount = Number(rcAgg?.wrong) || 0;
  const unsureReviewCount = Number(rcAgg?.unsure) || 0;
  const recentReviewed7dTotal = Number(rcAgg?.reviewed7d) || 0;
  const recentReviewed7dCorrect = Number(rcAgg?.reviewed7dCorrect) || 0;

  const ansAgg = recentAnswers7dAgg[0];
  const ansTotal7d = Number(ansAgg?.total) || 0;
  const ansCorrect7d = Number(ansAgg?.correct) || 0;
  const retentionNumerator = ansCorrect7d + recentReviewed7dCorrect;
  const retentionTotal = ansTotal7d + recentReviewed7dTotal;
  const retentionRate7d =
    retentionTotal > 0 ? Math.round((retentionNumerator / retentionTotal) * 100) : null;

  const finalizedScores = attempts
    .filter(
      (a) =>
        typeof a.score === "number" &&
        Number.isFinite(a.score) &&
        (!a.essayGradingStatus || a.essayGradingStatus === "TEACHER_FINALIZED")
    )
    .map((a) => a.score as number);
  const averageScore =
    finalizedScores.length > 0
      ? Math.round(
          (finalizedScores.reduce((sum, val) => sum + val, 0) /
            finalizedScores.length) *
            100
        ) / 100
      : null;

  const coins = calculateAvatarShopCoins({
    earnedFromStudyCoins: totalDiligencePoints,
    premiumBonusCoins: user?.premiumBonusCoins ?? 0,
    adminBonusCoins: user?.adminBonusCoins ?? 0,
    spentVirtualCoins: user?.spentVirtualCoins ?? 0,
  });

  const last14DaysSeries = heatmapDays.slice(-14);

  const SKILL_LABEL_MAP: Record<string, string> = {
    MULTIPLE_CHOICE: "Trắc nghiệm",
    READING: "Đọc hiểu",
    LISTENING: "Nghe hiểu",
    MATCHING: "Nối cặp",
    ESSAY: "Tự luận",
  };
  const skillAccuracy = skillAccuracyRows
    .map((r) => ({
      type: r.questionType,
      label: SKILL_LABEL_MAP[r.questionType] || r.questionType,
      total: Number(r.total) || 0,
      correct: Number(r.correct) || 0,
      percent:
        Number(r.total) > 0
          ? Math.round(((Number(r.correct) || 0) / Number(r.total)) * 100)
          : 0,
    }))
    .filter((s) => s.total > 0);

  return {
    currentStreak: getEffectiveStreak(
      user?.currentStreak ?? 0,
      user?.lastStudyDate ?? null,
      todayKey
    ),
    longestStreak: user?.longestStreak ?? 0,
    todayDiligencePoints: todayPointsAgg._sum.points ?? 0,
    totalDiligencePoints,
    availableCoins: coins.availableCoins,
    averageScore,
    scoredAttemptsCount: finalizedScores.length,
    completedExamsCount: completedUniqueExamIds.size,
    assignedExamsCount,
    completedAttemptsCount: attempts.length,
    learnedItemsCount,
    dueReviewCount,
    wrongReviewCount,
    unsureReviewCount,
    last14DaysSeries,
    skillAccuracy,
    retentionRate7d,
    retentionSampleCount: retentionTotal,
    treePercent,
    treeStage,
    treeLabel,
    treeDescription,
    heatmapDays,
  };
}
