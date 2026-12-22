import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import { resolveExamCoverUrl } from "@/lib/exam-cover";
import {
  getStudentExtraAttemptsMap,
  isEnrollmentExpired,
} from "@/lib/batch-queries";
import { summarizeDailyAttempts } from "@/lib/daily-attempts";
import { getAppSettings } from "@/lib/app-settings";

export async function GET() {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const studentId = guard.user.id;
  const enrollments = await prisma.classEnrollment.findMany({
    where: { studentId, approvalStatus: "APPROVED" },
    select: {
      classId: true,
      expiresAt: true,
      batch: { select: { endsAt: true, isActive: true } },
    },
  });
  const classIds = enrollments.map((e) => e.classId);
  const now = new Date();
  const activeClassIdSet = new Set(
    enrollments.filter((e) => !isEnrollmentExpired(e, now)).map((e) => e.classId)
  );

  const exams = await prisma.exam.findMany({
    where: {
      deletedAt: null,
      status: { in: ["PUBLISHED", "CLOSED"] },
      OR: [
        ...(classIds.length > 0
          ? [{ allowedClasses: { some: { classId: { in: classIds } } } }]
          : []),
        { allowedStudents: { some: { studentId } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      subject: true,
      language: true,
      description: true,
      coverImageUrl: true,
      updatedAt: true,
      durationMinutes: true,
      maxAttempts: true,
      displayMode: true,
      revealMode: true,
      antiCheatMode: true,
      blockCopyPaste: true,
      shuffleQuestions: true,
      shuffleChoices: true,
      isMiniTest: true,
      openAt: true,
      closeAt: true,
      status: true,
      shareCode: true,
      allowedClasses: {
        select: { class: { select: { id: true, code: true, name: true } } },
      },
      allowedStudents: {
        where: { studentId },
        select: { studentId: true },
      },
      _count: { select: { questions: true } },
      attempts: {
        where: { studentId, deletedAt: null },
        orderBy: { attemptNumber: "desc" },
        select: {
          id: true,
          status: true,
          startedAt: true,
          expiresAt: true,
          score: true,
          attemptNumber: true,
          essayGradingStatus: true,
        },
      },
    },
  });

  const [extraAttemptsMap, appSettings] = await Promise.all([
    getStudentExtraAttemptsMap(
      studentId,
      exams.map((e) => e.id),
      prisma,
      now
    ),
    getAppSettings().catch(() => null),
  ]);

  const formatted = await Promise.all(
    exams.map(async (exam) => {
      // Tự chốt lượt làm hết giờ nếu còn treo IN_PROGRESS
      const attempts = await Promise.all(
        exam.attempts.map(async (att) => {
          if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
            const finalized = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
            return finalized ?? att;
          }
          return att;
        })
      );

      const extraAttempts = extraAttemptsMap.get(exam.id) ?? 0;
      const daily = summarizeDailyAttempts({
        attempts,
        baseMaxAttempts: exam.maxAttempts,
        extraAttempts,
        isPremium: guard.user.isPremium,
        freeDailyMaxAttempts: appSettings?.freeStudentDailyMaxAttempts,
        premiumDailyMaxAttempts: appSettings?.premiumStudentDailyMaxAttempts,
        now,
      });
      const effectiveMaxAttempts = daily.dailyMaxAttempts;
      const isPremiumAttemptBoost = guard.user.isPremium;
      const isDirect = exam.allowedStudents.length > 0;
      const hasActiveClass = exam.allowedClasses.some((ac) =>
        activeClassIdSet.has(ac.class.id)
      );
      const isBatchExpired = !isDirect && !hasActiveClass && enrollments.length > 0;

      const submittedAttempts = attempts.filter((a) => a.status !== "IN_PROGRESS");
      const activeAttempt = attempts.find((a) => a.status === "IN_PROGRESS");
      const isUpcoming = Boolean(exam.openAt && now < exam.openAt);
      const isClosedByTime = Boolean(exam.closeAt && now >= exam.closeAt);
      const isClosed = exam.status === "CLOSED" || isClosedByTime;
      const exhaustedAttempts = daily.exhaustedToday;

      let category: "OPEN" | "UPCOMING" | "CLOSED" | "COMPLETED" = "OPEN";
      if (isUpcoming && !isClosed) {
        category = "UPCOMING";
      } else if (isClosed) {
        category = submittedAttempts.length > 0 ? "COMPLETED" : "CLOSED";
      } else if (exhaustedAttempts) {
        category = "COMPLETED";
      } else {
        category = "OPEN";
      }

      const bestScore = submittedAttempts
        .filter(
          (a) =>
            !a.essayGradingStatus ||
            a.essayGradingStatus === "TEACHER_FINALIZED"
        )
        .map((a) => a.score)
        .filter((s): s is number => s !== null)
        .reduce<number | null>((max, cur) => (max === null || cur > max ? cur : max), null);

      return {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        language: exam.language,
        description: exam.description,
        coverImageUrl: resolveExamCoverUrl({
          examId: exam.id,
          updatedAt: exam.updatedAt,
          coverImageUrl: exam.coverImageUrl,
          title: exam.title,
          subject: exam.subject,
          revealMode: exam.revealMode,
          isMiniTest: exam.isMiniTest,
        }),
        creatorName: "",
        classNames: exam.allowedClasses.map((ac) => ac.class.code),
        durationMinutes: exam.durationMinutes,
        maxAttempts: effectiveMaxAttempts,
        dailyMaxAttempts: daily.dailyMaxAttempts,
        attemptsUsedToday: daily.usedToday,
        remainingAttemptsToday: daily.remainingToday,
        dailyResetAt: daily.nextDayStartUtc.toISOString(),
        overLimitToday: daily.overLimitToday,
        baseMaxAttempts: exam.maxAttempts,
        extraAttempts,
        remainingAttempts: daily.remainingToday,
        isPremiumAttemptBoost,
        isBatchExpired,
        displayMode: exam.displayMode,
        revealMode: exam.revealMode,
        antiCheatMode: exam.antiCheatMode,
        blockCopyPaste: exam.blockCopyPaste,
        shuffleQuestions: exam.shuffleQuestions,
        shuffleChoices: exam.shuffleChoices,
        isMiniTest: exam.isMiniTest,
        openAt: exam.openAt,
        closeAt: exam.closeAt,
        status: exam.status,
        shareCode: exam.shareCode,
        questionCount: exam._count.questions,
        attemptsUsed: submittedAttempts.length,
        activeAttemptId: activeAttempt?.id ?? null,
        bestScore,
        hasCompleted: submittedAttempts.length > 0,
        canStart:
          !isBatchExpired &&
          !isUpcoming &&
          !isClosed &&
          (!exhaustedAttempts || Boolean(activeAttempt)),
        category,
      };
    })
  );

  return NextResponse.json({ exams: formatted });
}
