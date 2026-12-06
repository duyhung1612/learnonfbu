import { DiligenceSource, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "./app-settings";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "./dashboard-analytics";

export const DAILY_DILIGENCE_CAP = 100;
export const MONTHLY_BUG_REPORT_LIMIT = 5;
export const BUG_REPORT_BONUS_POINTS = 10;
export const STREAK_MILESTONES = [7, 30, 100] as const;

export const DILIGENCE_SOURCE_LABELS: Record<DiligenceSource, string> = {
  PRACTICE: "Ôn tập",
  EXAM: "Kiểm tra",
  ON_TIME: "Nộp đúng hạn",
  REVIEW: "Ôn thẻ hôm nay",
  BUG_REPORT: "Báo lỗi được duyệt",
  STREAK_BONUS: "Khác",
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

  return { awarded: grant, cappedOut: grant < params.points };
}

export async function syncAttemptReviewCards(
  db: DbLike,
  params: {
    userId: string;
    examId: string;
    language: string;
    results: Array<{ questionId: string; isCorrect: boolean }>;
  }
) {
  if (params.results.length === 0) return;

  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const qIds = params.results.map((r) => r.questionId);

  const existingList = await db.reviewCard.findMany({
    where: {
      userId: params.userId,
      questionId: { in: qIds },
    },
  });
  const existingByQ = new Map(existingList.map((c) => [c.questionId, c]));

  const toCreate: Prisma.ReviewCardCreateManyInput[] = [];
  const toUpdateOps: Array<Promise<unknown>> = [];

  for (const item of params.results) {
    const existing = existingByQ.get(item.questionId);
    if (!existing) {
      toCreate.push({
        userId: params.userId,
        questionId: item.questionId,
        examId: params.examId,
        language: params.language,
        repetition: item.isCorrect ? 1 : 0,
        intervalDays: 1,
        // Câu sai đưa thẳng vào hàng đợi ôn tập hôm nay ngay lập tức
        nextReviewAt: item.isCorrect ? tomorrow : now,
        lastResultCorrect: item.isCorrect,
      });
    } else {
      const nextRep = item.isCorrect ? existing.repetition + 1 : 0;
      const nextInterval = !item.isCorrect
        ? 1
        : nextRep === 1
        ? 1
        : nextRep === 2
        ? 3
        : nextRep === 3
        ? 7
        : Math.min(30, existing.intervalDays * 2);
      const nextDate = item.isCorrect
        ? new Date(now.getTime() + nextInterval * 24 * 60 * 60 * 1000)
        : now;

      toUpdateOps.push(
        db.reviewCard.update({
          where: { id: existing.id },
          data: {
            language: params.language,
            repetition: nextRep,
            intervalDays: nextInterval,
            nextReviewAt: nextDate,
            lastResultCorrect: item.isCorrect,
          },
        })
      );
    }
  }

  if (toCreate.length > 0) {
    await db.reviewCard.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
  }
  if (toUpdateOps.length > 0) {
    await Promise.all(toUpdateOps);
  }
}

export async function getLeaderboardData(params: {
  period: "month" | "week";
  classId?: string;
  currentUserId?: string;
}) {
  const todayKey = getTodayVietnamDateKey();
  const monthKey = todayKey.slice(0, 7);
  const sevenDaysAgoKey = shiftVietnamDateKey(todayKey, -6);

  const [settings, students, logs, awards] = await Promise.all([
    getAppSettings(),
    prisma.user.findMany({
      where: {
        role: "STUDENT",
        status: "ACTIVE",
        ...(params.classId
          ? { enrollments: { some: { classId: params.classId } } }
          : {}),
      },
      select: {
        id: true,
        fullName: true,
        username: true,
        avatarUrl: true,
        currentStreak: true,
        longestStreak: true,
        enrollments: {
          select: { class: { select: { id: true, code: true } } },
        },
      },
    }),
    prisma.diligenceLog.findMany({
      where:
        params.period === "week"
          ? { dateKey: { gte: sevenDaysAgoKey, lte: todayKey } }
          : { monthKey },
      select: {
        userId: true,
        source: true,
        points: true,
      },
    }),
    prisma.monthlyAward.findMany({
      where: { monthKey },
      orderBy: { rank: "asc" },
      include: {
        user: { select: { id: true, fullName: true, username: true, avatarUrl: true } },
      },
    }),
  ]);

  const pointsByUser = new Map<
    string,
    {
      total: number;
      practice: number;
      exam: number;
      onTime: number;
      review: number;
      bug: number;
    }
  >();

  for (const log of logs) {
    const cur = pointsByUser.get(log.userId) || {
      total: 0,
      practice: 0,
      exam: 0,
      onTime: 0,
      review: 0,
      bug: 0,
    };
    cur.total += log.points;
    if (log.source === "PRACTICE") cur.practice += log.points;
    else if (log.source === "EXAM") cur.exam += log.points;
    else if (log.source === "ON_TIME") cur.onTime += log.points;
    else if (log.source === "REVIEW") cur.review += log.points;
    else if (log.source === "BUG_REPORT") cur.bug += log.points;
    pointsByUser.set(log.userId, cur);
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
      };
      return {
        userId: s.id,
        fullName: s.fullName,
        username: s.username,
        avatarUrl: s.avatarUrl,
        classes: s.enrollments.map((e) => e.class.code),
        currentStreak: s.currentStreak,
        longestStreak: s.longestStreak,
        diligencePoints: stats.total,
        breakdown: stats,
      };
    })
    .sort((a, b) => {
      if (b.diligencePoints !== a.diligencePoints) {
        return b.diligencePoints - a.diligencePoints;
      }
      if (b.currentStreak !== a.currentStreak) {
        return b.currentStreak - a.currentStreak;
      }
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
    }));

  const mine = params.currentUserId
    ? ranked.find((r) => r.userId === params.currentUserId) || null
    : null;

  return {
    monthKey,
    period: params.period,
    settings,
    ranked,
    mine,
    awards,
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
    reviewCards,
    dueReviewCount,
    recentAnswers7d,
    todayPointsAgg,
    allTimePointsAgg,
  ] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        currentStreak: true,
        longestStreak: true,
        lastStudyDate: true,
      },
    }),
    prisma.classEnrollment.findMany({
      where: { studentId: userId },
      select: { classId: true },
    }),
    prisma.attempt.findMany({
      where: { studentId: userId, status: { not: "IN_PROGRESS" } },
      select: { examId: true, score: true },
    }),
    prisma.diligenceLog.findMany({
      where: {
        userId,
        dateKey: { gte: startHeatmapKey, lte: todayKey },
      },
      select: { dateKey: true, points: true },
    }),
    prisma.reviewCard.findMany({
      where: { userId },
      select: { id: true, lastResultCorrect: true, lastReviewedAt: true },
    }),
    prisma.reviewCard.count({
      where: { userId, nextReviewAt: { lte: now } },
    }),
    prisma.attemptAnswer.findMany({
      where: {
        attempt: { studentId: userId },
        answeredAt: { gte: sevenDaysAgoDate },
        isCorrect: { not: null },
      },
      select: { isCorrect: true },
    }),
    prisma.diligenceLog.aggregate({
      where: { userId, dateKey: todayKey },
      _sum: { points: true },
    }),
    prisma.diligenceLog.aggregate({
      where: { userId },
      _sum: { points: true },
    }),
  ]);

  const classIds = enrollments.map((e) => e.classId);
  const assignedExamsCount = await prisma.exam.count({
    where: {
      status: { in: ["PUBLISHED", "CLOSED"] },
      OR: [
        ...(classIds.length > 0
          ? [{ allowedClasses: { some: { classId: { in: classIds } } } }]
          : []),
        { allowedStudents: { some: { studentId: userId } } },
      ],
    },
  });

  const completedUniqueExamIds = new Set(attempts.map((a) => a.examId));
  const denominator = Math.max(assignedExamsCount, completedUniqueExamIds.size, 1);
  const treePercent = Math.min(
    100,
    Math.round((completedUniqueExamIds.size / denominator) * 100)
  );

  let treeStage: "SEED" | "LEAVES" | "BUD" | "BLOOM" = "SEED";
  let treeLabel = "Hạt mầm · Mới khởi động";
  let treeDescription = "Làm bài đầu tiên để Cây Tri Thức mọc những chiếc lá xanh đầu tiên!";
  if (treePercent >= 90) {
    treeStage = "BLOOM";
    treeLabel = "Nở hoa rực rỡ · Hoàn thành xuất sắc";
    treeDescription = "Bạn đã chinh phục gần như toàn bộ bài tập & Mini Test được giao!";
  } else if (treePercent >= 60) {
    treeStage = "BUD";
    treeLabel = "Đơm nụ · Tăng tốc về đích";
    treeDescription = `Đã hoàn thành ${completedUniqueExamIds.size}/${assignedExamsCount} bài. Cố thêm chút nữa để cây nở hoa!`;
  } else if (treePercent >= 25 || completedUniqueExamIds.size >= 1) {
    treeStage = "LEAVES";
    treeLabel = "Đang ra lá · Duy trì đều đặn";
    treeDescription = `Đã hoàn thành ${completedUniqueExamIds.size}/${Math.max(assignedExamsCount, completedUniqueExamIds.size)} bài. Tiếp tục giữ nhịp mỗi ngày nhé!`;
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

  // Tỉ lệ nhớ 7 ngày
  const recentReviewed7d = reviewCards.filter(
    (c) => c.lastReviewedAt && c.lastReviewedAt >= sevenDaysAgoDate
  );
  const retentionNumerator =
    recentAnswers7d.filter((a) => a.isCorrect === true).length +
    recentReviewed7d.filter((c) => c.lastResultCorrect === true).length;
  const retentionTotal = recentAnswers7d.length + recentReviewed7d.length;
  const retentionRate7d =
    retentionTotal > 0 ? Math.round((retentionNumerator / retentionTotal) * 100) : 100;

  return {
    currentStreak: user?.currentStreak ?? 0,
    longestStreak: user?.longestStreak ?? 0,
    todayDiligencePoints: todayPointsAgg._sum.points ?? 0,
    totalDiligencePoints: allTimePointsAgg._sum.points ?? 0,
    completedExamsCount: completedUniqueExamIds.size,
    assignedExamsCount,
    completedAttemptsCount: attempts.length,
    learnedItemsCount: reviewCards.length,
    dueReviewCount,
    retentionRate7d,
    retentionSampleCount: retentionTotal,
    treePercent,
    treeStage,
    treeLabel,
    treeDescription,
    heatmapDays,
  };
}
