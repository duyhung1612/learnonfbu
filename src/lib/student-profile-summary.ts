import { Role } from "@prisma/client";
import { isEffectivePremium } from "@/lib/account-lifecycle";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "@/lib/app-settings";
import { buildAvatarShopState } from "@/lib/avatar-shop-server";
import { resolveStudentDailyMaxAttempts, getVietnamDayBoundsUtc } from "@/lib/daily-attempts";
import { isEnglishClass } from "@/lib/exam-meta";
import { loadUserSloganSettingsBundle } from "@/lib/slogans-server";
import {
  buildStudentProgressSummary,
  getEffectiveStreak,
  getLeaderboardData,
  resolveOwnLeaderboardEntry,
} from "@/lib/gamification";

export interface ProfileClassMembershipItem {
  id: string;
  code: string;
  name: string;
  expiresAt: string | null;
  batchName: string | null;
}

export interface ProfileRecentAttemptItem {
  id: string;
  examId: string;
  examTitle: string;
  language: string;
  submittedAt: string | null;
  score: number | null;
  waitingEssayFinalization: boolean;
  classIds: string[];
}

export interface ProfileClassRecentAttemptsGroup {
  key: string;
  classId: string | null;
  code: string;
  name: string;
  isOther: boolean;
  totalCount: number;
  attempts: ProfileRecentAttemptItem[];
}

const RECENT_ATTEMPTS_PER_CLASS_LIMIT = 15;
const RECENT_ATTEMPTS_PREFETCH_LIMIT = 150;
const OTHER_CLASS_HISTORY_KEY = "__OTHER__";

function mapRecentAttempt(a: {
  id: string;
  examId: string;
  submittedAt: Date | null;
  score: number | null;
  essayGradingStatus: string | null;
  exam: {
    id: string;
    title: string;
    language: string;
    allowedClasses: Array<{ classId: string }>;
  };
}): ProfileRecentAttemptItem {
  const waitingEssayFinalization =
    Boolean(a.essayGradingStatus) &&
    a.essayGradingStatus !== "TEACHER_FINALIZED";
  return {
    id: a.id,
    examId: a.examId,
    examTitle: a.exam.title,
    language: a.exam.language,
    submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
    score: waitingEssayFinalization ? null : a.score,
    waitingEssayFinalization,
    classIds: a.exam.allowedClasses.map((ac) => ac.classId),
  };
}

export async function loadPersonalProfileViewData(params: {
  userId: string;
  role: Role;
}) {
  const isStudent = params.role === "STUDENT";
  const now = new Date();
  const todayBounds = getVietnamDayBoundsUtc(now);

  const [
    dbUser,
    appSettings,
    shopState,
    progress,
    leaderboard,
    awards,
    recentAttempts,
    submittedCountsByExam,
    scoredAttemptsAgg,
    todayAttemptsGrouped,
    managedExamsCount,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: params.userId },
      select: {
        id: true,
        fullName: true,
        username: true,
        email: true,
        phone: true,
        major: true,
        profileVerifiedVersion: true,
        profileVerifiedAt: true,
        reduceMotion: true,
        emailNotificationsEnabled: true,
        showOnLeaderboard: true,
        nickname: true,
        nicknameUpdatedAt: true,
        nicknameColor: true,
        nicknameSparkle: true,
        nicknameIcon: true,
        preferredShuffleQuestions: true,
        preferredShuffleChoices: true,
        sloganEnabled: true,
        sloganMode: true,
        sloganTemplateId: true,
        sloganCustomText: true,
        sloganSpeedMode: true,
        role: true,
        isPremium: true,
        premiumGrantedAt: true,
        premiumExpiresAt: true,
        gender: true,
        avatarUrl: true,
        currentStreak: true,
        longestStreak: true,
        lastStudyDate: true,
        createdAt: true,
        approvedAt: true,
        enrollments: {
          orderBy: [{ createdAt: "asc" }],
          select: {
            expiresAt: true,
            batch: { select: { name: true } },
            class: { select: { id: true, code: true, name: true } },
          },
        },
      },
    }),
    getAppSettings(),
    buildAvatarShopState(params.userId),
    isStudent
      ? buildStudentProgressSummary(params.userId)
      : Promise.resolve({
          todayDiligencePoints: 0,
          totalDiligencePoints: 0,
          completedAttemptsCount: 0,
          completedExamsCount: 0,
          assignedExamsCount: 0,
        }),
    isStudent
      ? getLeaderboardData({ period: "month", currentUserId: params.userId })
      : Promise.resolve({ mine: null }),
    isStudent
      ? prisma.monthlyAward.findMany({
          where: { userId: params.userId },
          orderBy: { monthKey: "desc" },
          select: {
            id: true,
            monthKey: true,
            rank: true,
            diligencePoints: true,
            bonusPoints: true,
          },
        })
      : Promise.resolve([]),
    isStudent
      ? prisma.attempt.findMany({
          where: {
            studentId: params.userId,
            deletedAt: null,
            status: { not: "IN_PROGRESS" },
          },
          orderBy: { submittedAt: "desc" },
          take: RECENT_ATTEMPTS_PREFETCH_LIMIT,
          select: {
            id: true,
            examId: true,
            submittedAt: true,
            score: true,
            essayGradingStatus: true,
            exam: {
              select: {
                id: true,
                title: true,
                language: true,
                allowedClasses: { select: { classId: true } },
              },
            },
          },
        })
      : Promise.resolve([]),
    isStudent
      ? prisma.attempt.groupBy({
          by: ["examId"],
          where: {
            studentId: params.userId,
            deletedAt: null,
            status: { not: "IN_PROGRESS" },
          },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    isStudent
      ? prisma.attempt.aggregate({
          where: {
            studentId: params.userId,
            deletedAt: null,
            status: { not: "IN_PROGRESS" },
            score: { not: null },
            OR: [
              { essayGradingStatus: null },
              { essayGradingStatus: "TEACHER_FINALIZED" },
            ],
          },
          _avg: { score: true },
          _count: { score: true },
        })
      : Promise.resolve({ _avg: { score: null }, _count: { score: 0 } }),
    isStudent
      ? prisma.attempt.groupBy({
          by: ["examId"],
          where: {
            studentId: params.userId,
            deletedAt: null,
            startedAt: {
              gte: todayBounds.startUtc,
              lt: todayBounds.nextDayStartUtc,
            },
          },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    !isStudent
      ? prisma.exam.count({ where: { creatorId: params.userId, deletedAt: null } })
      : Promise.resolve(0),
  ]);

  const activeEnrollments = dbUser.enrollments.filter(
    (e) => !e.expiresAt || e.expiresAt > now
  );
  const currentClasses: ProfileClassMembershipItem[] = activeEnrollments.map(
    (e) => ({
      id: e.class.id,
      code: e.class.code,
      name: e.class.name,
      expiresAt: e.expiresAt ? e.expiresAt.toISOString() : null,
      batchName: e.batch?.name ?? null,
    })
  );
  const englishClasses: ProfileClassMembershipItem[] = currentClasses.filter(
    (cls) => isEnglishClass({ code: cls.code, name: cls.name })
  );

  const rawAvg = scoredAttemptsAgg._avg.score;
  const scoredAttemptsCount = scoredAttemptsAgg._count.score;
  const averageScore =
    scoredAttemptsCount > 0 &&
    typeof rawAvg === "number" &&
    Number.isFinite(rawAvg)
      ? Math.round(rawAvg * 100) / 100
      : null;

  const effectiveIsPremium = isStudent
    ? isEffectivePremium(dbUser, Boolean(appSettings.premiumEnabled), now)
    : false;
  const dailyLimitPerExam = resolveStudentDailyMaxAttempts(effectiveIsPremium, {
    freeDailyMaxAttempts: appSettings.freeStudentDailyMaxAttempts,
    premiumDailyMaxAttempts: appSettings.premiumStudentDailyMaxAttempts,
  });
  const todayDistinctExamsCount = todayAttemptsGrouped.length;
  const todayAttemptsUsed = todayAttemptsGrouped.reduce(
    (sum, row) => sum + row._count._all,
    0
  );
  const activeClassIds = currentClasses.map((c) => c.id);
  const activeClassIdSet = new Set(activeClassIds);
  const attemptedExamIds = submittedCountsByExam.map((r) => r.examId);

  const [sloganSettings, examClassesForCounts] = await Promise.all([
    loadUserSloganSettingsBundle({
      id: dbUser.id,
      role: dbUser.role,
      username: dbUser.username,
      email: dbUser.email,
      phone: dbUser.phone,
      sloganEnabled: dbUser.sloganEnabled,
      sloganMode: dbUser.sloganMode,
      sloganTemplateId: dbUser.sloganTemplateId,
      sloganCustomText: dbUser.sloganCustomText,
      sloganSpeedMode: dbUser.sloganSpeedMode,
    }),
    isStudent && attemptedExamIds.length > 0
      ? prisma.examClass.findMany({
          where: { examId: { in: attemptedExamIds } },
          select: { examId: true, classId: true },
        })
      : Promise.resolve([]),
  ]);

  const mappedPrefetchedAttempts = recentAttempts.map(mapRecentAttempt);
  const recentAttemptsByClass: ProfileClassRecentAttemptsGroup[] = [];

  if (isStudent) {
    const examClassIdsMap = new Map<string, string[]>();
    for (const row of examClassesForCounts) {
      const list = examClassIdsMap.get(row.examId);
      if (list) list.push(row.classId);
      else examClassIdsMap.set(row.examId, [row.classId]);
    }

    const classTotals = new Map<string, number>();
    const classExamIds = new Map<string, string[]>();
    const bucketAttempts = new Map<string, ProfileRecentAttemptItem[]>();
    for (const cid of activeClassIds) {
      classTotals.set(cid, 0);
      classExamIds.set(cid, []);
      bucketAttempts.set(cid, []);
    }
    let otherTotal = 0;
    const otherExamIds: string[] = [];
    bucketAttempts.set(OTHER_CLASS_HISTORY_KEY, []);

    for (const row of submittedCountsByExam) {
      const assignedIds = examClassIdsMap.get(row.examId) ?? [];
      const matchedActive = assignedIds.filter((cid) => activeClassIdSet.has(cid));
      if (matchedActive.length > 0) {
        for (const cid of matchedActive) {
          classTotals.set(cid, (classTotals.get(cid) ?? 0) + row._count._all);
          classExamIds.get(cid)!.push(row.examId);
        }
      } else {
        otherTotal += row._count._all;
        otherExamIds.push(row.examId);
      }
    }

    for (const item of mappedPrefetchedAttempts) {
      const matchedActive = item.classIds.filter((cid) => activeClassIdSet.has(cid));
      if (matchedActive.length > 0) {
        for (const cid of matchedActive) {
          const list = bucketAttempts.get(cid);
          if (list && list.length < RECENT_ATTEMPTS_PER_CLASS_LIMIT) {
            list.push(item);
          }
        }
      } else {
        const list = bucketAttempts.get(OTHER_CLASS_HISTORY_KEY)!;
        if (list.length < RECENT_ATTEMPTS_PER_CLASS_LIMIT) {
          list.push(item);
        }
      }
    }

    const missingBuckets: Array<{ key: string; examIds: string[] }> = [];
    for (const cid of activeClassIds) {
      const total = classTotals.get(cid) ?? 0;
      const currentList = bucketAttempts.get(cid) ?? [];
      if (currentList.length < Math.min(total, RECENT_ATTEMPTS_PER_CLASS_LIMIT)) {
        missingBuckets.push({ key: cid, examIds: classExamIds.get(cid) ?? [] });
      }
    }
    const otherList = bucketAttempts.get(OTHER_CLASS_HISTORY_KEY) ?? [];
    if (otherList.length < Math.min(otherTotal, RECENT_ATTEMPTS_PER_CLASS_LIMIT)) {
      missingBuckets.push({ key: OTHER_CLASS_HISTORY_KEY, examIds: otherExamIds });
    }

    if (missingBuckets.length > 0) {
      const refetched = await Promise.all(
        missingBuckets.map(async (bucket) => {
          if (bucket.examIds.length === 0) {
            return { key: bucket.key, items: [] as ProfileRecentAttemptItem[] };
          }
          const rows = await prisma.attempt.findMany({
            where: {
              studentId: params.userId,
              deletedAt: null,
              status: { not: "IN_PROGRESS" },
              examId: { in: bucket.examIds },
            },
            orderBy: { submittedAt: "desc" },
            take: RECENT_ATTEMPTS_PER_CLASS_LIMIT,
            select: {
              id: true,
              examId: true,
              submittedAt: true,
              score: true,
              essayGradingStatus: true,
              exam: {
                select: {
                  id: true,
                  title: true,
                  language: true,
                  allowedClasses: { select: { classId: true } },
                },
              },
            },
          });
          return { key: bucket.key, items: rows.map(mapRecentAttempt) };
        })
      );
      for (const entry of refetched) {
        bucketAttempts.set(entry.key, entry.items);
      }
    }

    for (const cls of currentClasses) {
      recentAttemptsByClass.push({
        key: cls.id,
        classId: cls.id,
        code: cls.code,
        name: cls.name,
        isOther: false,
        totalCount: classTotals.get(cls.id) ?? 0,
        attempts: bucketAttempts.get(cls.id) ?? [],
      });
    }
    if (otherTotal > 0) {
      recentAttemptsByClass.push({
        key: OTHER_CLASS_HISTORY_KEY,
        classId: null,
        code: "Khác",
        name: "Bài chung / lớp cũ / giao trực tiếp",
        isOther: true,
        totalCount: otherTotal,
        attempts: bucketAttempts.get(OTHER_CLASS_HISTORY_KEY) ?? [],
      });
    }
  }

  return {
    sloganSettings,
    user: {
      id: dbUser.id,
      fullName: dbUser.fullName,
      username: dbUser.username,
      email: dbUser.email,
      phone: dbUser.phone,
      major: dbUser.major,
      profileVerifiedVersion: dbUser.profileVerifiedVersion,
      profileVerifiedAt: dbUser.profileVerifiedAt
        ? dbUser.profileVerifiedAt.toISOString()
        : null,
      profileCheckEnabled: appSettings.profileCheckEnabled,
      profileCheckVersion: appSettings.profileCheckVersion,
      needsProfileCheck:
        Boolean(appSettings.profileCheckEnabled) &&
        dbUser.profileVerifiedVersion < Math.max(1, appSettings.profileCheckVersion || 1),
      reduceMotion: dbUser.reduceMotion,
      emailNotificationsEnabled: dbUser.emailNotificationsEnabled,
      showOnLeaderboard: dbUser.showOnLeaderboard,
      nickname: dbUser.nickname?.trim() || null,
      nicknameUpdatedAt: dbUser.nicknameUpdatedAt
        ? dbUser.nicknameUpdatedAt.toISOString()
        : null,
      nicknameColor: dbUser.nicknameColor || null,
      nicknameSparkle: Boolean(dbUser.nicknameSparkle),
      nicknameIcon: dbUser.nicknameIcon || null,
      preferredShuffleQuestions: Boolean(dbUser.preferredShuffleQuestions),
      preferredShuffleChoices: Boolean(dbUser.preferredShuffleChoices),
      role: dbUser.role,
      isPremium: effectiveIsPremium,
      premiumGrantedAt: dbUser.premiumGrantedAt
        ? dbUser.premiumGrantedAt.toISOString()
        : null,
      premiumExpiresAt: dbUser.premiumExpiresAt
        ? dbUser.premiumExpiresAt.toISOString()
        : null,
      premiumSystemEnabled: appSettings.premiumEnabled,
      gender: dbUser.gender,
      avatarUrl: dbUser.avatarUrl,
      currentStreak: getEffectiveStreak(
        dbUser.currentStreak,
        dbUser.lastStudyDate
      ),
      longestStreak: dbUser.longestStreak,
      createdAt: dbUser.createdAt.toISOString(),
      approvedAt: dbUser.approvedAt ? dbUser.approvedAt.toISOString() : null,
      classes: currentClasses.map((c) => c.code),
      currentClasses,
      englishClasses,
    },
    shop: shopState,
    managedExamsCount,
    progress: {
      todayDiligencePoints: progress.todayDiligencePoints,
      totalDiligencePoints: progress.totalDiligencePoints,
      completedAttemptsCount: progress.completedAttemptsCount,
      completedExamsCount: progress.completedExamsCount,
      assignedExamsCount: progress.assignedExamsCount,
      todayAttemptsUsed,
      todayExamsAttemptedCount: todayDistinctExamsCount,
      dailyLimitPerExam,
      averageScore,
      scoredAttemptsCount,
    },
    myRank: isStudent && "ranked" in leaderboard
      ? resolveOwnLeaderboardEntry(leaderboard, params.userId)?.rank ?? null
      : null,
    awards,
    recentAttempts: mappedPrefetchedAttempts.slice(0, RECENT_ATTEMPTS_PER_CLASS_LIMIT),
    recentAttemptsByClass,
  };
}
