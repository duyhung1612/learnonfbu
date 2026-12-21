import crypto from "crypto";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { DiligenceSource, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "./app-settings";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "./cache-tags";
import { getReqUserDiligenceSum } from "./layout-request-cache";
import {
  AVATAR_ITEM_BY_KEY,
  AVATAR_MILESTONE_META,
  calculateAvatarShopCoins,
  resolveDisplayGender,
  resolveEffectiveEquippedCharacter,
} from "./avatar-shop";
import {
  getTodayVietnamDateKey,
  getVietnamDateKey,
  shiftVietnamDateKey,
} from "./dashboard-analytics";
import { sanitizeGuestDisplayName } from "./mask-pii";

export const DAILY_DILIGENCE_CAP = 100;
export const MONTHLY_BUG_REPORT_LIMIT = 5;
export const BUG_REPORT_BONUS_POINTS = 10;
export const STREAK_MILESTONES = [7, 30, 100] as const;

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
        where: {
          ...buildVisibleReviewCardWhere(userId),
          nextReviewAt: { lte: new Date() },
        },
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
  if (
    params.bestExamScore > 10 ||
    params.examAvgScore > 10 ||
    (params.examAvgScore >= 9.5 && params.completedExamsCount >= 2)
  ) {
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

function isDateKeyInPeriod(
  dateKey: string,
  period: LeaderboardPeriod,
  todayKey: string,
  monthKey: string,
  sevenDaysAgoKey: string
): boolean {
  if (period === "all") return true;
  if (period === "week") {
    return dateKey >= sevenDaysAgoKey && dateKey <= todayKey;
  }
  return dateKey.slice(0, 7) === monthKey;
}

function computeStreakFromDates(
  dates: Set<string>,
  todayKey: string,
  yesterdayKey: string
): number {
  let cursor = dates.has(todayKey)
    ? todayKey
    : dates.has(yesterdayKey)
    ? yesterdayKey
    : null;
  if (!cursor) return 0;

  let streak = 0;
  while (cursor && dates.has(cursor)) {
    streak += 1;
    cursor = shiftVietnamDateKey(cursor, -1);
  }
  return streak;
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
    const sevenDaysAgoKey = shiftVietnamDateKey(todayKey, -6);

    const [settings, students, awards] = await Promise.all([
      getAppSettings(),
      prisma.user.findMany({
        where: {
          role: "STUDENT",
          status: "ACTIVE",
          isTestAccount: false,
          ...(classId ? { enrollments: { some: { classId } } } : {}),
        },
      select: {
        id: true,
        fullName: true,
        username: true,
        avatarUrl: true,
        isPremium: true,
        showOnLeaderboard: true,
        nickname: true,
        nicknameColor: true,
        nicknameSparkle: true,
        nicknameIcon: true,
        gender: true,
        equippedCharacter: true,
        currentStreak: true,
        longestStreak: true,
        lastStudyDate: true,
        enrollments: {
          select: { class: { select: { id: true, code: true } } },
        },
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
  const studentFilterRelation = {
    role: "STUDENT" as const,
    status: "ACTIVE" as const,
    isTestAccount: false,
  };
  const [logs, attempts, allMonthlyAwards, milestonePurchases] =
    studentIds.length > 0
      ? await Promise.all([
          prisma.diligenceLog.findMany({
            where: classId
              ? { userId: { in: studentIds } }
              : { user: studentFilterRelation },
            select: {
              userId: true,
              source: true,
              points: true,
              dateKey: true,
            },
          }),
          prisma.attempt.findMany({
            where: {
              ...(classId
                ? { studentId: { in: studentIds } }
                : { student: studentFilterRelation }),
              deletedAt: null,
              status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] },
            },
            orderBy: { startedAt: "asc" },
            select: {
              studentId: true,
              examId: true,
              score: true,
              correctCount: true,
              totalQuestions: true,
              essayGradingStatus: true,
              startedAt: true,
              submittedAt: true,
            },
          }),
          prisma.monthlyAward.findMany({
            where: {
              ...(classId
                ? { userId: { in: studentIds } }
                : { user: studentFilterRelation }),
              awardedById: { not: null },
            },
            orderBy: [{ monthKey: "desc" }, { rank: "asc" }],
            select: {
              userId: true,
              monthKey: true,
              rank: true,
            },
          }),
          prisma.userAvatarPurchase.findMany({
            where: {
              userId: { in: studentIds },
            },
            select: { userId: true, itemId: true },
          }),
        ])
      : [[], [], [], []];

  const milestonePurchasesByUser = new Map<string, Set<string>>();
  for (const mp of milestonePurchases) {
    const set = milestonePurchasesByUser.get(mp.userId) ?? new Set<string>();
    set.add(mp.itemId);
    milestonePurchasesByUser.set(mp.userId, set);
  }

  const monthlyWinsByUser = new Map<
    string,
    Array<{ monthKey: string; rank: number }>
  >();
  for (const mw of allMonthlyAwards) {
    const arr = monthlyWinsByUser.get(mw.userId) ?? [];
    arr.push({ monthKey: mw.monthKey, rank: mw.rank });
    monthlyWinsByUser.set(mw.userId, arr);
  }

  const allTimeDiligenceByUser = new Map<string, number>();
  const allTimeAttemptStatsByUser = new Map<
    string,
    { completed: number; above8: number; above9: number }
  >();

  const allTimeActivityDatesByUser = new Map<string, Set<string>>();
  const periodActivityDatesByUser = new Map<string, Set<string>>();
  const lastActivityAtMsByUser = new Map<string, number>();
  const pointsByUser = new Map<
    string,
    {
      total: number;
      practice: number;
      exam: number;
      onTime: number;
      review: number;
      bug: number;
      streakBonus: number;
    }
  >();

  const ensureDateSet = (map: Map<string, Set<string>>, userId: string) => {
    let set = map.get(userId);
    if (!set) {
      set = new Set<string>();
      map.set(userId, set);
    }
    return set;
  };

  const bumpLastActivity = (userId: string, tsMs: number) => {
    if (!Number.isFinite(tsMs) || tsMs <= 0) return;
    const prev = lastActivityAtMsByUser.get(userId) ?? 0;
    if (tsMs > prev) lastActivityAtMsByUser.set(userId, tsMs);
  };

  const ensureBreakdown = (userId: string) => {
    let cur = pointsByUser.get(userId);
    if (!cur) {
      cur = {
        total: 0,
        practice: 0,
        exam: 0,
        onTime: 0,
        review: 0,
        bug: 0,
        streakBonus: 0,
      };
      pointsByUser.set(userId, cur);
    }
    return cur;
  };

  for (const s of students) {
    if (s.currentStreak > 0 && s.lastStudyDate) {
      ensureDateSet(allTimeActivityDatesByUser, s.id).add(s.lastStudyDate);
    }
  }

  for (const log of logs) {
    ensureDateSet(allTimeActivityDatesByUser, log.userId).add(log.dateKey);
    allTimeDiligenceByUser.set(
      log.userId,
      (allTimeDiligenceByUser.get(log.userId) ?? 0) + log.points
    );

    if (
      !isDateKeyInPeriod(
        log.dateKey,
        period,
        todayKey,
        monthKey,
        sevenDaysAgoKey
      )
    ) {
      continue;
    }

    ensureDateSet(periodActivityDatesByUser, log.userId).add(log.dateKey);
    bumpLastActivity(
      log.userId,
      Date.parse(`${log.dateKey}T12:00:00+07:00`) || 0
    );

    const cur = ensureBreakdown(log.userId);
    cur.total += log.points;
    if (log.source === "PRACTICE") cur.practice += log.points;
    else if (log.source === "EXAM") cur.exam += log.points;
    else if (log.source === "ON_TIME") cur.onTime += log.points;
    else if (log.source === "REVIEW") cur.review += log.points;
    else if (log.source === "BUG_REPORT") cur.bug += log.points;
    else if (log.source === "STREAK_BONUS") cur.streakBonus += log.points;
  }

  const examStatsByUser = new Map<
    string,
    {
      bestScoreByExam: Map<string, number>;
      bestExamScore: number;
      qualifiedAttemptsCount: number;
      uniqueExamIds: Set<string>;
      submittedAttemptsCount: number;
      totalCorrect: number;
      totalQuestions: number;
    }
  >();

  for (const att of attempts) {
    const eventTime = att.submittedAt ?? att.startedAt;
    const dateKey = getVietnamDateKey(eventTime);
    ensureDateSet(allTimeActivityDatesByUser, att.studentId).add(dateKey);

    const allTimeSt = allTimeAttemptStatsByUser.get(att.studentId) ?? {
      completed: 0,
      above8: 0,
      above9: 0,
    };
    allTimeSt.completed += 1;
    const isFinalizedEssay =
      !att.essayGradingStatus || att.essayGradingStatus === "TEACHER_FINALIZED";
    if (isFinalizedEssay && typeof att.score === "number" && Number.isFinite(att.score)) {
      if (att.score > 8) allTimeSt.above8 += 1;
      if (att.score >= 9) allTimeSt.above9 += 1;
    }
    allTimeAttemptStatsByUser.set(att.studentId, allTimeSt);

    // Chưa chốt Tự luận thì không tính vào điểm trung bình / thành tích bài kiểm tra (R1.4)
    if (!isFinalizedEssay) {
      continue;
    }

    const inPeriod = isDateKeyInPeriod(
      dateKey,
      period,
      todayKey,
      monthKey,
      sevenDaysAgoKey
    );

    if (!inPeriod) continue;

    ensureDateSet(periodActivityDatesByUser, att.studentId).add(dateKey);
    bumpLastActivity(att.studentId, eventTime.getTime());

    let es = examStatsByUser.get(att.studentId);
    if (!es) {
      es = {
        bestScoreByExam: new Map<string, number>(),
        bestExamScore: 0,
        qualifiedAttemptsCount: 0,
        uniqueExamIds: new Set<string>(),
        submittedAttemptsCount: 0,
        totalCorrect: 0,
        totalQuestions: 0,
      };
      examStatsByUser.set(att.studentId, es);
    }
    es.submittedAttemptsCount += 1;
    es.uniqueExamIds.add(att.examId);
    es.totalCorrect += att.correctCount ?? 0;
    es.totalQuestions += att.totalQuestions ?? 0;

    if (typeof att.score === "number" && Number.isFinite(att.score)) {
      const prevBest = es.bestScoreByExam.get(att.examId);
      if (prevBest === undefined || att.score > prevBest) {
        es.bestScoreByExam.set(att.examId, att.score);
      }
      if (att.score > es.bestExamScore) {
        es.bestExamScore = att.score;
      }
      if (att.score >= 5) {
        es.qualifiedAttemptsCount += 1;
      }
    }
  }

  const ranked = students
    .map((s) => {
      const stats = pointsByUser.get(s.id) || {
        total: 0,
        practice: 0,
        exam: 0,
        onTime: 0,
        review: 0,
        bug: 0,
        streakBonus: 0,
      };
      const es = examStatsByUser.get(s.id);
      const bestScores = es ? Array.from(es.bestScoreByExam.values()) : [];
      const completedExamsCount = es ? es.uniqueExamIds.size : 0;
      const scoredExamCount = bestScores.length;
      const examTotalScore = round2(
        bestScores.reduce((acc, v) => acc + v, 0)
      );
      const examAvgScore =
        scoredExamCount > 0 ? round2(examTotalScore / scoredExamCount) : 0;
      const bestExamScore =
        scoredExamCount > 0 ? round2(es?.bestExamScore ?? Math.max(...bestScores)) : 0;
      const accuracyPercent =
        es && es.totalQuestions > 0
          ? Math.round((es.totalCorrect / es.totalQuestions) * 100)
          : 0;

      const allTimeDateSet = allTimeActivityDatesByUser.get(s.id) || new Set<string>();
      const periodDateSet = periodActivityDatesByUser.get(s.id) || new Set<string>();
      const effectiveStreak = computeStreakFromDates(
        allTimeDateSet,
        todayKey,
        yesterdayKey
      );
      const periodActiveDaysCount = periodDateSet.size;
      const lastActivityAtMs = lastActivityAtMsByUser.get(s.id) ?? 0;

      const weightedExamAvg =
        scoredExamCount === 0
          ? 0
          : examAvgScore > 10
          ? examAvgScore
          : round2((examTotalScore + 2 * 5) / (scoredExamCount + 2));

      const displayGender = resolveDisplayGender(
        s.gender,
        s.fullName,
        s.equippedCharacter
      );

      const effectiveIsPremium = Boolean(settings.premiumEnabled && s.isPremium);
      const allTimeDiligence = allTimeDiligenceByUser.get(s.id) ?? 0;
      const allTimeSt = allTimeAttemptStatsByUser.get(s.id) ?? {
        completed: 0,
        above8: 0,
        above9: 0,
      };
      const monthlyWins = monthlyWinsByUser.get(s.id) ?? [];
      const resolvedLongestStreak = Math.max(s.longestStreak, effectiveStreak);
      const milestonePurchasedSet = milestonePurchasesByUser.get(s.id);
      const unlockedCheckKeys: string[] = [];
      if (s.equippedCharacter && typeof s.equippedCharacter === "object") {
        for (const k of Object.values(s.equippedCharacter as Record<string, unknown>)) {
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
          const m = meta.milestone;
          const target = AVATAR_MILESTONE_META[m].target;
          const curVal =
            m === "EXAMS_COMPLETED_20"
              ? allTimeSt.completed
              : m === "EXAMS_ABOVE_8_10"
              ? allTimeSt.above8
              : m === "EXAMS_ABOVE_9_5"
              ? allTimeSt.above9
              : m === "STREAK_14_DAYS"
              ? resolvedLongestStreak
              : allTimeDiligence;
          if (curVal >= target) {
            unlockedCheckKeys.push(k);
          }
        }
      }
      const resolvedEquip = resolveEffectiveEquippedCharacter(
        s.equippedCharacter,
        displayGender,
        {
          allowPremiumItems: effectiveIsPremium,
          unlockedKeys: unlockedCheckKeys,
        }
      );

      return {
        userId: s.id,
        fullName: s.fullName,
        username: s.username,
        avatarUrl: s.avatarUrl,
        isPremium: effectiveIsPremium,
        showOnLeaderboard: s.showOnLeaderboard,
        nickname: s.nickname?.trim() || null,
        nicknameColor: effectiveIsPremium ? s.nicknameColor || null : null,
        nicknameSparkle: effectiveIsPremium ? Boolean(s.nicknameSparkle) : false,
        nicknameIcon: effectiveIsPremium ? s.nicknameIcon || null : null,
        gender: displayGender,
        equippedCharacter: resolvedEquip as unknown as Record<string, string>,
        classes: s.enrollments.map((e) => e.class.code),
        currentStreak: effectiveStreak,
        longestStreak: resolvedLongestStreak,
        activeDaysCount: periodActiveDaysCount,
        diligencePoints: stats.total,
        allTimeDiligencePoints: allTimeDiligence,
        breakdown: stats,
        examTotalScore,
        examAvgScore,
        weightedExamAvg,
        bestExamScore,
        completedExamsCount,
        submittedAttemptsCount: es?.submittedAttemptsCount ?? 0,
        accuracyPercent,
        lastActivityAtMs,
        badges: buildStudentLeaderboardBadges({
          isPremium: effectiveIsPremium,
          longestStreak: resolvedLongestStreak,
          allTimeDiligencePoints: allTimeDiligence,
          allTimeExamsCompleted: allTimeSt.completed,
          allTimeAbove8: allTimeSt.above8,
          allTimeAbove9: allTimeSt.above9,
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
        // Mặc định xếp theo Điểm Chăm -> Điểm TB điều chỉnh -> Điểm TB tốt nhất -> số đề -> tỷ lệ đúng -> chuỗi -> số ngày học -> hoạt động gần nhất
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
    })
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
        return {
          ...aw,
          diligencePoints: syncedDiligencePoints,
          isHonorPreview,
          user: {
            ...aw.user,
            isPremium: Boolean(settings.premiumEnabled && aw.user.isPremium),
            showOnLeaderboard: aw.user.showOnLeaderboard,
            nickname: aw.user.nickname?.trim() || null,
            nicknameColor:
              settings.premiumEnabled && aw.user.isPremium
                ? aw.user.nicknameColor || null
                : null,
            nicknameSparkle:
              settings.premiumEnabled && aw.user.isPremium
                ? Boolean(aw.user.nicknameSparkle)
                : false,
            nicknameIcon:
              settings.premiumEnabled && aw.user.isPremium
                ? aw.user.nicknameIcon || null
                : null,
            equippedCharacter:
              aw.user.equippedCharacter &&
              typeof aw.user.equippedCharacter === "object"
                ? (resolveEffectiveEquippedCharacter(
                    aw.user.equippedCharacter,
                    aw.user.gender,
                    {
                      allowPremiumItems: Boolean(
                        settings.premiumEnabled && aw.user.isPremium
                      ),
                      unlockedKeys: (() => {
                        const r = rankedByUserId.get(aw.userId);
                        if (r) return Object.values(r.equippedCharacter);
                        const mp = milestonePurchasesByUser.get(aw.userId);
                        return Object.values(
                          aw.user.equippedCharacter as Record<string, unknown>
                        ).filter((val): val is string => {
                          if (typeof val !== "string") return false;
                          const meta = AVATAR_ITEM_BY_KEY.get(val);
                          if (!meta?.milestone) return true;
                          return Boolean(mp?.has(val));
                        });
                      })(),
                    }
                  ) as unknown as Record<string, string>)
                : aw.user.equippedCharacter,
          },
        };
      }),
    };
  },
  ["leaderboard-core-v6"],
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
}) {
  const sortBy: LeaderboardSortBy =
    params.sortBy === "avg" ? "avg" : "diligence";
  const core = await getCachedLeaderboardCore(
    params.period,
    sortBy,
    params.classId || ""
  );

  const mine = params.currentUserId
    ? core.ranked.find((r) => r.userId === params.currentUserId) || null
    : null;

  return {
    ...core,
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
 * Xây dựng danh sách công khai đã loại bỏ học sinh tắt "Hiển thị tên trên Bảng Phong Thần"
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
 * Lấy hạng hiển thị nhất quán cho chính học sinh đó trên Hồ sơ / Tiến độ / Bảng Phong Thần:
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

  // Giáo viên/Admin luôn thấy cả họ tên thật + MSV + biệt danh để quản lý, chống mạo danh
  const mapStaffEntry = (entry: TData["ranked"][number]) => ({
    ...entry,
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

  // Khách & Học sinh: khóa cứng Top 20 người cho phép hiển thị, không phân trang, không lộ tổng sĩ số (883) hay người ẩn tên
  const visibleAll = buildPublicVisibleRanking(params.data);
  const visibleTop20 = visibleAll.slice(0, LEADERBOARD_TOP_LIMIT);

  const sanitizePublicEntry = (entry: TData["ranked"][number]) => {
    const isSelf = Boolean(params.viewerUserId) && entry.userId === params.viewerUserId;
    return {
      ...entry,
      fullName: isSelf ? entry.fullName : sanitizeGuestDisplayName(entry.fullName),
      nickname: entry.nickname
        ? isSelf
          ? entry.nickname
          : sanitizeGuestDisplayName(entry.nickname)
        : null,
      username: "",
      classes: isGuest ? [] : entry.classes,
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
        ...ownRaw,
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
        COUNT(*) FILTER (WHERE rc."nextReviewAt" <= ${now})::int AS "due",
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
