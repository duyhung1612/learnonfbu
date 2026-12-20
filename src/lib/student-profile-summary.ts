import { Role } from "@prisma/client";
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
} from "@/lib/gamification";

export interface ProfileClassMembershipItem {
  id: string;
  code: string;
  name: string;
  expiresAt: string | null;
  batchName: string | null;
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
        sloganEnabled: true,
        sloganMode: true,
        sloganTemplateId: true,
        sloganCustomText: true,
        sloganSpeedMode: true,
        role: true,
        isPremium: true,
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
          take: 15,
          select: {
            id: true,
            examId: true,
            submittedAt: true,
            score: true,
            essayGradingStatus: true,
            exam: { select: { id: true, title: true, language: true } },
          },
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
    ? Boolean(dbUser.isPremium)
    : false;
  const dailyLimitPerExam = resolveStudentDailyMaxAttempts(effectiveIsPremium);
  const todayDistinctExamsCount = todayAttemptsGrouped.length;
  const todayAttemptsUsed = todayAttemptsGrouped.reduce(
    (sum, row) => sum + row._count._all,
    0
  );
  const sloganSettings = await loadUserSloganSettingsBundle({
    id: dbUser.id,
    role: dbUser.role,
    fullName: dbUser.fullName,
    username: dbUser.username,
    email: dbUser.email,
    phone: dbUser.phone,
    currentStreak: dbUser.currentStreak,
    lastStudyDate: dbUser.lastStudyDate,
    sloganEnabled: dbUser.sloganEnabled,
    sloganMode: dbUser.sloganMode,
    sloganTemplateId: dbUser.sloganTemplateId,
    sloganCustomText: dbUser.sloganCustomText,
    sloganSpeedMode: dbUser.sloganSpeedMode,
  });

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
      role: dbUser.role,
      isPremium: effectiveIsPremium,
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
    myRank: leaderboard.mine?.rank ?? null,
    awards,
    recentAttempts: recentAttempts.map((a) => ({
      id: a.id,
      examId: a.examId,
      examTitle: a.exam.title,
      language: a.exam.language,
      submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
      score:
        a.essayGradingStatus && a.essayGradingStatus !== "TEACHER_FINALIZED"
          ? null
          : a.score,
      waitingEssayFinalization:
        Boolean(a.essayGradingStatus) &&
        a.essayGradingStatus !== "TEACHER_FINALIZED",
    })),
  };
}
