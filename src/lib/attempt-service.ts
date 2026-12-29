import crypto from "crypto";
import { after } from "next/server";
import { isEffectivePremium } from "@/lib/account-lifecycle";
import {
  AttemptStatus,
  EssayGradingStatus,
  ExamSectionType,
  EssaySubtype,
  Prisma,
} from "@prisma/client";
import { getAppSettings } from "@/lib/app-settings";
import { prisma } from "@/lib/db/prisma";
import {
  computeAttemptBreakdown,
  computeMatchingRatio,
  getHardAttemptExpiry,
  isEssayAutoMatch,
  MAX_ACTIVE_ATTEMPT_MS,
  reconcileQuestionTimings,
} from "@/lib/grading";
import { MatchingPairItem, QuestionKind } from "@/lib/parsers/types";
import { assignQuestionUnits } from "@/lib/student-skill-nav";
import {
  SECTION_LABELS,
  SECTION_ORDER,
} from "@/lib/exam-sections";
import {
  awardDiligencePoints,
  computeAttemptAntiCheatFlags,
  syncAttemptReviewCards,
} from "@/lib/gamification";
import { getStudentExtraAttemptsForExam } from "@/lib/batch-queries";
import {
  canPremiumShuffleExam,
  parseStringArrayJson,
} from "@/lib/premium-shuffle";
import {
  getVietnamDayBoundsUtc,
  resolveStudentEffectiveMaxAttempts,
} from "@/lib/daily-attempts";
import {
  closeOpenTabLeaveEvents,
  mergeTabSwitchLogs,
  type IncomingTabSwitchEvent,
} from "@/lib/tab-switch-log";
import { buildOpaqueRewriteChips } from "@/lib/sentence-rewrite-server";
import { getUserPurgeDate } from "@/lib/user-trash";
import type { SessionCheckResult } from "@/lib/auth/session";
import type { RunnerAttemptData, RunnerQuestion } from "@/components/StudentExamRunner";

export class StudentAccountInactiveError extends Error {
  constructor(public check: SessionCheckResult<never>) {
    super("STUDENT_ACCOUNT_INACTIVE");
    this.name = "StudentAccountInactiveError";
  }
}

/**
 * Chốt bài và chấm điểm một lượt làm (atomic transaction chống nộp trùng 2 lần).
 * Hỗ trợ đủ 5 phần: Trắc nghiệm, Bài đọc, Nghe, Matching (tự động) và Tự luận (chấm sơ bộ chờ GV chốt).
 */
export async function finalizeAttempt(
  attemptId: string,
  targetStatus: "SUBMITTED" | "AUTO_SUBMITTED" = "SUBMITTED",
  options?: {
    questionTimings?: Record<string, number>;
    tabSwitchEvents?: IncomingTabSwitchEvent[];
    requireActiveStudent?: boolean;
  }
) {
  const txOutcome = await prisma.$transaction(
    async (tx) => {
      // Khóa hàng Attempt trước khi đọc để ngăn 2 request đồng thời (nộp bài + tự chốt / tải trang) chạy trùng gây lỗi P2002
      await tx.$queryRaw`SELECT "id" FROM "Attempt" WHERE "id" = ${attemptId} FOR UPDATE`;

      const attempt = await tx.attempt.findUnique({
        where: { id: attemptId },
        select: {
          id: true,
          attemptNumber: true,
          studentId: true,
          examId: true,
          status: true,
          startedAt: true,
          expiresAt: true,
          submittedAt: true,
          durationSeconds: true,
          score: true,
          correctCount: true,
          totalQuestions: true,
          essayGradingStatus: true,
          deletedAt: true,
          tabSwitchCount: true,
          tabSwitchLogs: true,
          unsureQuestionIds: true,
          questionOrder: true,
          shuffleQuestionsApplied: true,
          shuffleChoicesApplied: true,
          student: {
            select: {
              id: true,
              status: true,
              deletedAt: true,
              deletedReason: true,
              lockedAt: true,
              lockedUntil: true,
              lockReason: true,
              isPremium: true,
              premiumExpiresAt: true,
            },
          },
          exam: {
            select: {
              title: true,
              maxAttempts: true,
              language: true,
              subject: true,
              revealMode: true,
              closeAt: true,
              shuffleQuestions: true,
              shuffleChoices: true,
              sections: {
                orderBy: { orderIndex: "asc" },
                select: {
                  id: true,
                  type: true,
                  title: true,
                  points: true,
                  orderIndex: true,
                },
              },
              questions: {
                orderBy: { orderIndex: "asc" },
                select: {
                  id: true,
                  sectionId: true,
                  questionType: true,
                  essaySampleAnswer: true,
                  essayAcceptableAnswers: true,
                  matchingPairs: true,
                  choices: { select: { id: true, isCorrect: true } },
                },
              },
            },
          },
          answers: {
            select: {
              questionId: true,
              selectedChoiceId: true,
              textAnswer: true,
              matchingAnswers: true,
              isCorrect: true,
              autoScoreRatio: true,
              manualScoreRatio: true,
              essayStatus: true,
              timeSpentSeconds: true,
              answeredAt: true,
            },
          },
        },
      });

      if (!attempt || attempt.deletedAt) {
        return null;
      }

      if (options?.requireActiveStudent) {
        const st = attempt.student;
        if (!st || st.deletedAt) {
          throw new StudentAccountInactiveError({
            user: null,
            revokedReason: "account_deleted",
            deletedAt: st?.deletedAt ? st.deletedAt.toISOString() : null,
            purgeAt: st?.deletedAt
              ? getUserPurgeDate(st.deletedAt).toISOString()
              : null,
            deletedReason: st?.deletedReason ?? null,
          });
        }
        if (st.status === "LOCKED") {
          const lockExpired = Boolean(
            st.lockedUntil && st.lockedUntil.getTime() <= Date.now()
          );
          throw new StudentAccountInactiveError(
            lockExpired
              ? { user: null, revokedReason: "session_revoked" }
              : {
                  user: null,
                  revokedReason: "account_locked",
                  lockedAt: st.lockedAt ? st.lockedAt.toISOString() : null,
                  lockedUntil: st.lockedUntil ? st.lockedUntil.toISOString() : null,
                  lockReason: st.lockReason ?? null,
                  isPermanentLock: !st.lockedUntil,
                }
          );
        }
        if (st.status !== "ACTIVE") {
          throw new StudentAccountInactiveError({
            user: null,
            revokedReason: "session_revoked",
          });
        }
      }

      if (attempt.status !== "IN_PROGRESS") {
        return { finalAttempt: attempt, postCommit: null };
      }

    const now = new Date();
    const hardExpiry = getHardAttemptExpiry(attempt.startedAt, attempt.expiresAt);
    const clampedSubmitTime = now > hardExpiry ? hardExpiry : now;
    const durationSeconds = Math.max(
      1,
      Math.round(
        (clampedSubmitTime.getTime() - attempt.startedAt.getTime()) / 1000
      )
    );

    const choiceById = new Map<
      string,
      { questionId: string; isCorrect: boolean }
    >();
    for (const q of attempt.exam.questions) {
      for (const c of q.choices) {
        choiceById.set(c.id, { questionId: q.id, isCorrect: c.isCorrect });
      }
    }

    const answerByQuestionId = new Map(
      attempt.answers.map((a) => [a.questionId, a])
    );

    const answeredChrono = attempt.answers
      .filter((a) => a.answeredAt instanceof Date)
      .sort(
        (a, b) =>
          (a.answeredAt as Date).getTime() - (b.answeredAt as Date).getTime()
      );
    let prevAnsweredMs = attempt.startedAt.getTime();
    const answeredDeltaMap = new Map<string, number>();
    for (const a of answeredChrono) {
      const atMs = (a.answeredAt as Date).getTime();
      const deltaSec = Math.max(1, Math.round((atMs - prevAnsweredMs) / 1000));
      answeredDeltaMap.set(a.questionId, deltaSec);
      if (atMs > prevAnsweredMs) prevAnsweredMs = atMs;
    }

    const rawTimingMap: Record<string, number> = {};
    for (const q of attempt.exam.questions) {
      const dbTime = answerByQuestionId.get(q.id)?.timeSpentSeconds ?? 0;
      const reported = options?.questionTimings?.[q.id] ?? 0;
      const reportedClean =
        typeof reported === "number" && Number.isFinite(reported)
          ? Math.max(0, Math.round(reported))
          : 0;
      const directPositive = Math.max(dbTime, reportedClean);
      rawTimingMap[q.id] =
        directPositive > 0
          ? directPositive
          : answeredDeltaMap.get(q.id) ?? 0;
    }
    const hasRealPerQuestionTimings = Object.values(rawTimingMap).some(
      (v) => v > 0
    );
    const reconciledTimings = hasRealPerQuestionTimings
      ? reconcileQuestionTimings(
          attempt.exam.questions.map((q) => q.id),
          rawTimingMap,
          durationSeconds
        )
      : {};

    const evaluatedAnswers: Array<{
      questionId: string;
      isCorrect: boolean | null;
      autoScoreRatio: number | null;
      manualScoreRatio: number | null;
      essayStatus: EssayGradingStatus | null;
      matchingAnswers: unknown;
    }> = [];

    const answerUpsertRows: Array<{
      questionId: string;
      textAnswer: string | null;
      isCorrect: boolean;
      autoScoreRatio: number | null;
      essayStatus: EssayGradingStatus | null;
      timeSpentSeconds: number;
    }> = [];

    for (const q of attempt.exam.questions) {
      const existingAns = answerByQuestionId.get(q.id);
      const qTimeSpent = reconciledTimings[q.id] ?? 0;

      if (q.questionType === "ESSAY") {
        const matched = isEssayAutoMatch(
          existingAns?.textAnswer,
          q.essaySampleAnswer,
          q.essayAcceptableAnswers
        );
        const autoScoreRatio = matched ? 1 : 0;
        const essayStatus: EssayGradingStatus = matched
          ? "AUTO_GRADED"
          : "NEEDS_TEACHER_REVIEW";
        const isCorrect = matched;

        if (
          !existingAns ||
          existingAns.isCorrect !== isCorrect ||
          existingAns.autoScoreRatio !== autoScoreRatio ||
          existingAns.essayStatus !== essayStatus ||
          existingAns.timeSpentSeconds !== qTimeSpent
        ) {
          answerUpsertRows.push({
            questionId: q.id,
            textAnswer: existingAns ? existingAns.textAnswer : "",
            isCorrect,
            autoScoreRatio,
            essayStatus,
            timeSpentSeconds: qTimeSpent,
          });
        }

        evaluatedAnswers.push({
          questionId: q.id,
          isCorrect,
          autoScoreRatio,
          manualScoreRatio: existingAns?.manualScoreRatio ?? null,
          essayStatus,
          matchingAnswers: null,
        });
      } else if (q.questionType === "MATCHING") {
        const matchRes = computeMatchingRatio(
          existingAns?.matchingAnswers,
          q.matchingPairs
        );
        const isCorrect =
          matchRes.totalPairs > 0 &&
          matchRes.matchedPairs === matchRes.totalPairs;

        if (
          !existingAns ||
          existingAns.isCorrect !== isCorrect ||
          existingAns.autoScoreRatio !== matchRes.ratio ||
          existingAns.timeSpentSeconds !== qTimeSpent
        ) {
          answerUpsertRows.push({
            questionId: q.id,
            textAnswer: null,
            isCorrect,
            autoScoreRatio: matchRes.ratio,
            essayStatus: null,
            timeSpentSeconds: qTimeSpent,
          });
        }

        evaluatedAnswers.push({
          questionId: q.id,
          isCorrect,
          autoScoreRatio: matchRes.ratio,
          manualScoreRatio: null,
          essayStatus: null,
          matchingAnswers: existingAns?.matchingAnswers ?? null,
        });
      } else {
        let isCorrect = false;
        if (existingAns && existingAns.selectedChoiceId) {
          const choice = choiceById.get(existingAns.selectedChoiceId);
          isCorrect = Boolean(
            choice && choice.questionId === q.id && choice.isCorrect
          );
          if (
            existingAns.isCorrect !== isCorrect ||
            existingAns.timeSpentSeconds !== qTimeSpent
          ) {
            answerUpsertRows.push({
              questionId: q.id,
              textAnswer: null,
              isCorrect,
              autoScoreRatio: existingAns.autoScoreRatio,
              essayStatus: null,
              timeSpentSeconds: qTimeSpent,
            });
          }
        } else if (existingAns) {
          if (existingAns.timeSpentSeconds !== qTimeSpent) {
            answerUpsertRows.push({
              questionId: q.id,
              textAnswer: null,
              isCorrect: existingAns.isCorrect ?? false,
              autoScoreRatio: existingAns.autoScoreRatio ?? 0,
              essayStatus: null,
              timeSpentSeconds: qTimeSpent,
            });
          }
        } else {
          answerUpsertRows.push({
            questionId: q.id,
            textAnswer: null,
            isCorrect: false,
            autoScoreRatio: 0,
            essayStatus: null,
            timeSpentSeconds: qTimeSpent,
          });
        }
        evaluatedAnswers.push({
          questionId: q.id,
          isCorrect,
          autoScoreRatio: isCorrect ? 1 : 0,
          manualScoreRatio: null,
          essayStatus: null,
          matchingAnswers: null,
        });
      }
    }

    // Gom toàn bộ đáp án cần tạo/cập nhật vào 1 câu SQL UPSERT duy nhất (xóa N+1 & triệt tiêu lỗi P2002)
    if (answerUpsertRows.length > 0) {
      const valueTuples = answerUpsertRows.map((row) =>
        Prisma.sql`(
          ${crypto.randomUUID()},
          ${attempt.id},
          ${row.questionId},
          ${row.textAnswer},
          ${row.isCorrect}::boolean,
          ${row.autoScoreRatio}::double precision,
          ${row.essayStatus}::"EssayGradingStatus",
          ${row.timeSpentSeconds}::integer,
          ${clampedSubmitTime}::timestamptz
        )`
      );
      await tx.$executeRaw(Prisma.sql`
        INSERT INTO "AttemptAnswer" (
          "id",
          "attemptId",
          "questionId",
          "textAnswer",
          "isCorrect",
          "autoScoreRatio",
          "essayStatus",
          "timeSpentSeconds",
          "answeredAt"
        )
        VALUES ${Prisma.join(valueTuples)}
        ON CONFLICT ("attemptId", "questionId") DO UPDATE SET
          "isCorrect" = EXCLUDED."isCorrect",
          "autoScoreRatio" = COALESCE(EXCLUDED."autoScoreRatio", "AttemptAnswer"."autoScoreRatio"),
          "essayStatus" = COALESCE(EXCLUDED."essayStatus", "AttemptAnswer"."essayStatus"),
          "timeSpentSeconds" = EXCLUDED."timeSpentSeconds"
      `);
    }

    const breakdown = computeAttemptBreakdown({
      sections: attempt.exam.sections,
      questions: attempt.exam.questions,
      answers: evaluatedAnswers,
    });

    const effectiveScore = breakdown.totalScore;
    const isAwaitingEssayReview =
      breakdown.essayGradingStatus !== null &&
      breakdown.essayGradingStatus !== "TEACHER_FINALIZED";

    const mergedTab =
      options?.tabSwitchEvents && options.tabSwitchEvents.length > 0
        ? mergeTabSwitchLogs({
            existingRaw: attempt.tabSwitchLogs,
            existingCount: attempt.tabSwitchCount,
            incoming: options.tabSwitchEvents,
            minMs: attempt.startedAt.getTime() - 60_000,
            maxMs: clampedSubmitTime.getTime() + 15_000,
          })
        : null;
    const effectiveTabSwitchCount = mergedTab
      ? mergedTab.count
      : attempt.tabSwitchCount;

    const flags = computeAttemptAntiCheatFlags({
      durationSeconds,
      totalQuestions: breakdown.totalQuestions,
      tabSwitchCount: effectiveTabSwitchCount,
    });

    // Dọn JSON thứ tự gốc dư thừa sau khi nộp bài để tránh phình TOAST trên bảng Attempt:
    // - originalQuestionOrder / originalChoiceOrders chỉ dùng khi đang làm bài (IN_PROGRESS).
    // - Với lượt không tráo và khớp đúng thứ tự mặc định của đề, đặt NULL để trang kết quả tự dùng thứ tự gốc.
    const hasMatchingQuestions = attempt.exam.questions.some(
      (q) => q.questionType === "MATCHING"
    );
    const shouldClearChoiceOrders =
      !attempt.shuffleChoicesApplied &&
      !attempt.exam.shuffleChoices &&
      !hasMatchingQuestions;
    const storedQOrder = parseStringArrayJson(attempt.questionOrder);
    const simpleQOrder = attempt.exam.questions.map((q) => q.id);
    const shouldClearQuestionOrder =
      !attempt.shuffleQuestionsApplied &&
      !attempt.exam.shuffleQuestions &&
      (storedQOrder.length === 0 ||
        (storedQOrder.length === simpleQOrder.length &&
          storedQOrder.every((id, idx) => id === simpleQOrder[idx])));

    const updated = await tx.attempt.updateMany({
      where: {
        id: attemptId,
        deletedAt: null,
        status: AttemptStatus.IN_PROGRESS,
      },
      data: {
        status: targetStatus,
        submittedAt: clampedSubmitTime,
        durationSeconds,
        correctCount: isAwaitingEssayReview ? null : breakdown.correctCount,
        totalQuestions: breakdown.totalQuestions,
        score: isAwaitingEssayReview ? null : effectiveScore,
        sectionScores: isAwaitingEssayReview
          ? Prisma.JsonNull
          : (breakdown.sectionBreakdown as unknown as Prisma.InputJsonValue),
        essayGradingStatus: breakdown.essayGradingStatus,
        antiCheatFlags: flags as unknown as Prisma.InputJsonValue,
        originalQuestionOrder: Prisma.JsonNull,
        originalChoiceOrders: Prisma.JsonNull,
        ...(shouldClearChoiceOrders ? { choiceOrders: Prisma.JsonNull } : {}),
        ...(shouldClearQuestionOrder ? { questionOrder: Prisma.JsonNull } : {}),
        ...(mergedTab && mergedTab.changed
          ? {
              tabSwitchCount: mergedTab.count,
              tabSwitchLogs: mergedTab.logs as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    });

    const finalAttempt = await tx.attempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        attemptNumber: true,
        status: true,
        startedAt: true,
        expiresAt: true,
        submittedAt: true,
        durationSeconds: true,
        score: true,
        correctCount: true,
        totalQuestions: true,
        essayGradingStatus: true,
        tabSwitchCount: true,
      },
    });

    const reviewItems = isAwaitingEssayReview
      ? []
      : evaluatedAnswers
          .filter((ea) => {
            const qObj = attempt.exam.questions.find(
              (q) => q.id === ea.questionId
            );
            return qObj && qObj.questionType !== "ESSAY";
          })
          .map((ea) => ({
            questionId: ea.questionId,
            isCorrect: Boolean(ea.isCorrect),
          }));
    const unsureQuestionIds = parseStringArrayJson(attempt.unsureQuestionIds);

    return {
      finalAttempt: finalAttempt ?? (updated.count > 0 ? attempt : null),
      postCommit:
        updated.count > 0
          ? {
              attemptId: attempt.id,
              studentId: attempt.studentId,
              examId: attempt.examId,
              examTitle: attempt.exam.title,
              baseMaxAttempts: attempt.exam.maxAttempts,
              studentIsPremium: isEffectivePremium(attempt.student, true),
              effectiveTabSwitchCount,
              language:
                attempt.exam.language || attempt.exam.subject || "Tiếng Anh",
              isPractice: attempt.exam.revealMode === "PRACTICE_IMMEDIATE",
              isOnTime:
                !isAwaitingEssayReview &&
                (!attempt.exam.closeAt ||
                  clampedSubmitTime <= attempt.exam.closeAt) &&
                targetStatus === "SUBMITTED" &&
                effectiveScore >= 4,
              reviewItems,
              unsureQuestionIds,
            }
          : null,
    };
    },
    { maxWait: 10000, timeout: 15000 }
  );

  if (!txOutcome) return null;

  if (txOutcome.postCommit) {
    const pc = txOutcome.postCommit;
    await awardDiligencePoints(prisma, {
      userId: pc.studentId,
      source: pc.isPractice ? "PRACTICE" : "EXAM",
      points: pc.isPractice ? 15 : 20,
      refId: pc.attemptId,
      note: `Hoàn thành "${pc.examTitle}"`,
      updateStreak: true,
    });

    if (pc.isOnTime) {
      await awardDiligencePoints(prisma, {
        userId: pc.studentId,
        source: "ON_TIME",
        points: 10,
        refId: pc.attemptId,
        note: `Nộp bài đúng hạn "${pc.examTitle}"`,
      });
    }

    if (pc.reviewItems.length > 0) {
      await syncAttemptReviewCards(prisma, {
        userId: pc.studentId,
        examId: pc.examId,
        language: pc.language,
        results: pc.reviewItems,
        unsureQuestionIds: pc.unsureQuestionIds,
      });
    }

    if (pc.effectiveTabSwitchCount >= 30) {
      const lockTask = async () => {
        const { maybeAutoLockStudentForTabSwitch } = await import(
          "@/lib/account-lifecycle"
        );
        await maybeAutoLockStudentForTabSwitch({
          attemptId: pc.attemptId,
          studentId: pc.studentId,
          examId: pc.examId,
          examTitle: pc.examTitle,
          tabSwitchCount: pc.effectiveTabSwitchCount,
          skipFinalize: true,
        }).catch(() => null);
      };
      try {
        after(lockTask);
      } catch {
        void lockTask();
      }
    }
  }

  return txOutcome.finalAttempt;
}

export function buildOpaqueAudioToken(
  attemptId: string,
  rawAudioKey: string
): string {
  return crypto
    .createHmac("sha256", attemptId)
    .update(rawAudioKey)
    .digest("hex")
    .slice(0, 16);
}

export async function buildActiveAttemptRunnerData(
  attemptId: string,
  knownScope?: { studentId: string; examId: string }
): Promise<RunnerAttemptData | null> {
  const nowRunner = new Date();
  const dayBounds = getVietnamDayBoundsUtc(nowRunner);
  const attemptPromise = prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      attemptNumber: true,
      studentId: true,
      examId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
      tabSwitchCount: true,
      lastQuestionId: true,
      questionOrder: true,
      choiceOrders: true,
      shuffleQuestionsApplied: true,
      shuffleChoicesApplied: true,
      unsureQuestionIds: true,
      student: {
        select: {
          isPremium: true,
          premiumExpiresAt: true,
          preferredShuffleQuestions: true,
          preferredShuffleChoices: true,
        },
      },
      exam: {
        select: {
          id: true,
          title: true,
          subject: true,
          language: true,
          durationMinutes: true,
          maxAttempts: true,
          displayMode: true,
          revealMode: true,
          antiCheatMode: true,
          blockCopyPaste: true,
          allowPremiumShuffle: true,
          sections: {
            orderBy: { orderIndex: "asc" },
            select: {
              id: true,
              type: true,
              title: true,
              points: true,
              orderIndex: true,
            },
          },
          questions: {
            orderBy: { orderIndex: "asc" },
            select: {
              id: true,
              questionType: true,
              readingPassage: true,
              content: true,
              essaySubtype: true,
              essayPromptHint: true,
              essaySampleAnswer: true,
              essayAcceptableAnswers: true,
              matchingPairs: true,
              correctOptionLabel: true,
              explanation: true,
              audioFileKey: true,
              audioFileName: true,
              imageFileKey: true,
              imageFileName: true,
              choices: {
                orderBy: { orderIndex: "asc" },
                select: {
                  id: true,
                  label: true,
                  content: true,
                  isCorrect: true,
                },
              },
            },
          },
        },
      },
      answers: {
        select: {
          questionId: true,
          selectedChoiceId: true,
          textAnswer: true,
          matchingAnswers: true,
          isCorrect: true,
          essayStatus: true,
          timeSpentSeconds: true,
          answeredAt: true,
        },
      },
      audioPlays: {
        select: {
          audioKey: true,
          questionKey: true,
          playCount: true,
        },
      },
    },
  });

  const [attempt, prefetchedUsedToday, prefetchedExtraAttempts, prefetchedAppSettings] =
    knownScope
      ? await Promise.all([
          attemptPromise,
          prisma.attempt.count({
            where: {
              studentId: knownScope.studentId,
              examId: knownScope.examId,
              deletedAt: null,
              startedAt: { gte: dayBounds.startUtc, lt: dayBounds.nextDayStartUtc },
            },
          }),
          getStudentExtraAttemptsForExam(
            knownScope.studentId,
            knownScope.examId,
            prisma,
            nowRunner
          ),
          getAppSettings().catch(() => null),
        ])
      : [await attemptPromise, null, null, null];

  if (!attempt || attempt.deletedAt || attempt.status !== "IN_PROGRESS") {
    return null;
  }

  const [usedToday, extraAttempts, appSettings] =
    knownScope &&
    knownScope.studentId === attempt.studentId &&
    knownScope.examId === attempt.examId &&
    prefetchedUsedToday !== null &&
    prefetchedExtraAttempts !== null
      ? [prefetchedUsedToday, prefetchedExtraAttempts, prefetchedAppSettings]
      : await Promise.all([
          prisma.attempt.count({
            where: {
              studentId: attempt.studentId,
              examId: attempt.examId,
              deletedAt: null,
              startedAt: { gte: dayBounds.startUtc, lt: dayBounds.nextDayStartUtc },
            },
          }),
          getStudentExtraAttemptsForExam(
            attempt.studentId,
            attempt.examId,
            prisma,
            nowRunner
          ),
          getAppSettings().catch(() => null),
        ]);
  const effectiveIsPremium = isEffectivePremium(
    attempt.student,
    Boolean(appSettings?.premiumEnabled),
    nowRunner
  );
  const canPremiumShuffle = canPremiumShuffleExam({
    isPremium: effectiveIsPremium,
    revealMode: attempt.exam.revealMode,
    allowPremiumShuffle: attempt.exam.allowPremiumShuffle,
  });
  const unsureQuestionIds = canPremiumShuffle
    ? parseStringArrayJson(attempt.unsureQuestionIds)
    : [];
  const unsureSet = new Set(unsureQuestionIds);
  const dailyLimit = resolveStudentEffectiveMaxAttempts({
    baseMaxAttempts: attempt.exam.maxAttempts,
    extraAttempts,
    isPremium: effectiveIsPremium,
    freeDailyMaxAttempts: appSettings?.freeStudentDailyMaxAttempts,
    premiumDailyMaxAttempts: appSettings?.premiumStudentDailyMaxAttempts,
  });
  const remainingToday = Math.max(0, dailyLimit - usedToday);

  const qById = new Map(attempt.exam.questions.map((q) => [q.id, q]));
  const storedOrder = Array.isArray(attempt.questionOrder)
    ? (attempt.questionOrder as string[])
    : attempt.exam.questions.map((q) => q.id);

  const orderedQuestions = storedOrder
    .map((qId) => qById.get(qId))
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const choiceOrderMap =
    attempt.choiceOrders && typeof attempt.choiceOrders === "object"
      ? (attempt.choiceOrders as Record<string, string[]>)
      : {};

  const answerByQ = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const audioPlayMap: Record<string, number> = {};
  for (const ap of attempt.audioPlays) {
    const opaqueAudioKey = buildOpaqueAudioToken(attempt.id, ap.audioKey);
    if (ap.questionKey) {
      audioPlayMap[`${opaqueAudioKey}:${ap.questionKey}`] = ap.playCount;
    } else {
      audioPlayMap[opaqueAudioKey] = ap.playCount;
    }
  }

  const isPractice = attempt.exam.revealMode === "PRACTICE_IMMEDIATE";
  const displayLabels = ["A", "B", "C", "D"];

  const presentTypes = SECTION_ORDER.filter((t) =>
    orderedQuestions.some((q) => q.questionType === t)
  );
  const sections =
    attempt.exam.sections.length > 0
      ? attempt.exam.sections.map((s) => ({
          id: s.id,
          type: s.type as ExamSectionType,
          title: s.title,
          points: s.points,
          orderIndex: s.orderIndex,
        }))
      : presentTypes.map((type, idx) => ({
          id: `virtual_${type}`,
          type,
          title: SECTION_LABELS[type],
          points: presentTypes.length === 1 ? 10 : 10 / presentTypes.length,
          orderIndex: idx + 1,
        }));

  const unitByQId = assignQuestionUnits(
    attempt.exam.questions.map((q) => ({
      id: q.id,
      questionType: q.questionType as QuestionKind,
      essaySubtype: q.essaySubtype,
      readingPassage: q.readingPassage,
      content: q.content,
      essayPromptHint: q.essayPromptHint,
      explanation: q.explanation,
      audioFileKey: q.audioFileKey,
      audioFileName: q.audioFileName,
      imageFileName: q.imageFileName,
    }))
  );

  const runnerQuestions: RunnerQuestion[] = orderedQuestions.map((q, idx) => {
    const savedAns = answerByQ.get(q.id);
    const cOrder = choiceOrderMap[q.id];
    const cById = new Map(q.choices.map((c) => [c.id, c]));
    const orderedChoices = Array.isArray(cOrder)
      ? cOrder
          .map((cId) => cById.get(cId))
          .filter((c): c is NonNullable<typeof c> => Boolean(c))
      : q.choices;

    const pairs = Array.isArray(q.matchingPairs)
      ? (q.matchingPairs as unknown as MatchingPairItem[])
      : [];
    const savedMatchOrder = choiceOrderMap[`match_${q.id}`];
    const matchingRightOptions = Array.isArray(savedMatchOrder)
      ? savedMatchOrder
      : pairs.map((p) => p.right);

    const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);

    const showMcqPracticeFeedback =
      isPractice &&
      (q.questionType === "MULTIPLE_CHOICE" ||
        q.questionType === "READING" ||
        q.questionType === "LISTENING") &&
      Boolean(savedAns?.selectedChoiceId);

    const showEssayPracticeFeedback =
      isPractice &&
      q.questionType === "ESSAY" &&
      (savedAns?.essayStatus === "AUTO_GRADED" ||
        (savedAns?.isCorrect !== null && savedAns?.isCorrect !== undefined));

    const savedMatchMap =
      savedAns?.matchingAnswers && typeof savedAns.matchingAnswers === "object"
        ? (savedAns.matchingAnswers as Record<string, string>)
        : {};
    const showMatchingPracticeFeedback =
      isPractice &&
      q.questionType === "MATCHING" &&
      savedAns?.isCorrect !== null &&
      savedAns?.isCorrect !== undefined;
    const savedMatchRes = showMatchingPracticeFeedback
      ? computeMatchingRatio(savedMatchMap, pairs)
      : null;

    const isAlreadyLockedInPractice =
      showMcqPracticeFeedback ||
      showEssayPracticeFeedback ||
      showMatchingPracticeFeedback;
    const opaqueAudioKey = q.audioFileKey
      ? buildOpaqueAudioToken(attempt.id, q.audioFileKey)
      : null;

    return {
      id: q.id,
      displayNumber: idx + 1,
      questionType: q.questionType as ExamSectionType,
      unitKey: unitByQId.get(q.id)?.unitKey ?? null,
      unitLabel: unitByQId.get(q.id)?.unitLabel ?? null,
      unitOrder: unitByQId.get(q.id)?.unitOrder ?? 0,
      readingPassage: q.readingPassage || null,
      essaySubtype: (q.essaySubtype as EssaySubtype | null) ?? null,
      essayPromptHint: q.essayPromptHint || null,
      ...(q.questionType === "ESSAY" && q.essaySubtype === "SENTENCE_REWRITE"
        ? {
            rewriteChips: buildOpaqueRewriteChips({
              attemptId: attempt.id,
              questionId: q.id,
              sampleAnswer: q.essaySampleAnswer,
            }),
          }
        : {}),
      content: q.content,
      selectedChoiceId: savedAns?.selectedChoiceId ?? null,
      textAnswer: savedAns?.textAnswer ?? "",
      matchingAnswers: savedMatchMap,
      matchingLeftItems: pairs.map((p) => ({ id: p.id, left: p.left })),
      matchingRightOptions,
      audioKey: opaqueAudioKey,
      audioFileName: null,
      audioUrl: q.audioFileKey
        ? `/api/audio?attemptId=${encodeURIComponent(
            attempt.id
          )}&questionId=${encodeURIComponent(q.id)}`
        : null,
      imageUrl: q.imageFileKey
        ? `/api/question-image?attemptId=${encodeURIComponent(
            attempt.id
          )}&questionId=${encodeURIComponent(q.id)}`
        : null,
      timeSpentSeconds: savedAns?.timeSpentSeconds ?? 0,
      answeredAt: savedAns?.answeredAt ? savedAns.answeredAt.toISOString() : null,
      ...(canPremiumShuffle ? { isUnsure: unsureSet.has(q.id) } : {}),
      choices: orderedChoices.map((c, cIdx) => ({
        id: c.id,
        displayLabel: displayLabels[cIdx] || c.label,
        content: c.content,
      })),
      // Chỉ cấp khóa phản hồi tức thì cho câu chưa khóa ở chế độ Ôn tập (PRACTICE_IMMEDIATE) để phản hồi 0ms và gom 10 câu vào 1 lần gửi /answer.
      // Tuyệt đối KHÔNG gửi xuống chế độ thi thật (EXAM_AFTER_SUBMIT / EXAM_AFTER_CLOSE) hay câu đã chốt.
      ...(isPractice && !isAlreadyLockedInPractice
        ? {
            practiceKey:
              q.questionType === "ESSAY"
                ? {
                    sampleAnswer: q.essaySampleAnswer || "",
                    acceptableAnswers: Array.isArray(q.essayAcceptableAnswers)
                      ? (q.essayAcceptableAnswers as string[])
                      : [],
                    explanation: q.explanation || "",
                  }
                : q.questionType === "MATCHING"
                ? {
                    matchingPairs: pairs,
                    explanation: q.explanation || "",
                  }
                : {
                    correctChoiceId:
                      orderedChoices.find((c) => c.isCorrect)?.id ?? null,
                    fallbackCorrectLabel: q.correctOptionLabel || "",
                    explanation: q.explanation || "",
                  },
          }
        : {}),
      feedback: showMcqPracticeFeedback
        ? {
            isCorrect: Boolean(savedAns?.isCorrect),
            correctChoiceId:
              orderedChoices.find((c) => c.isCorrect)?.id ?? null,
            correctDisplayLabel:
              correctIdx >= 0
                ? displayLabels[correctIdx]
                : q.correctOptionLabel || "",
            explanation: q.explanation || "",
          }
        : showEssayPracticeFeedback
        ? {
            isCorrect: Boolean(savedAns?.isCorrect),
            correctChoiceId: null,
            correctDisplayLabel: q.essaySampleAnswer || "Đáp án mẫu",
            explanation: q.explanation || "",
          }
        : showMatchingPracticeFeedback && savedMatchRes
        ? {
            isCorrect: Boolean(savedAns?.isCorrect),
            correctChoiceId: null,
            correctDisplayLabel: `Đúng ${savedMatchRes.matchedPairs}/${savedMatchRes.totalPairs} cặp`,
            explanation: q.explanation || "",
          }
        : null,
    };
  });

  const orderedIdSet = new Set(orderedQuestions.map((q) => q.id));
  let resumeQuestionId: string | null =
    attempt.lastQuestionId && orderedIdSet.has(attempt.lastQuestionId)
      ? attempt.lastQuestionId
      : null;
  if (!resumeQuestionId && attempt.answers.length > 0) {
    const latestAns = [...attempt.answers]
      .filter((a) => orderedIdSet.has(a.questionId))
      .sort(
        (a, b) =>
          (b.answeredAt instanceof Date ? b.answeredAt.getTime() : 0) -
          (a.answeredAt instanceof Date ? a.answeredAt.getTime() : 0)
      )[0];
    if (latestAns) {
      resumeQuestionId = latestAns.questionId;
    }
  }

  return {
    id: attempt.id,
    attemptNumber: attempt.attemptNumber,
    startedAt: attempt.startedAt.toISOString(),
    expiresAt: getHardAttemptExpiry(
      attempt.startedAt,
      attempt.expiresAt
    ).toISOString(),
    serverNow: new Date().toISOString(),
    tabSwitchCount: attempt.tabSwitchCount,
    resumeQuestionId,
    audioPlayMap,
    dailyAttempts: {
      usedToday,
      dailyLimit,
      remainingToday,
      isPremium: effectiveIsPremium,
    },
    ...(canPremiumShuffle
      ? {
          premiumShuffle: {
            enabled: true,
            isPractice: attempt.exam.revealMode === "PRACTICE_IMMEDIATE",
            shuffleQuestionsApplied: attempt.shuffleQuestionsApplied,
            shuffleChoicesApplied: attempt.shuffleChoicesApplied,
            preferredShuffleQuestions: attempt.student.preferredShuffleQuestions,
            preferredShuffleChoices: attempt.student.preferredShuffleChoices,
            unsureQuestionIds,
          },
        }
      : {}),
    sections,
    exam: {
      id: attempt.exam.id,
      title: attempt.exam.title,
      subject: attempt.exam.subject,
      language: attempt.exam.language,
      durationMinutes: attempt.exam.durationMinutes,
      displayMode: attempt.exam.displayMode,
      revealMode: attempt.exam.revealMode,
      antiCheatMode: attempt.exam.antiCheatMode,
      blockCopyPaste: attempt.exam.blockCopyPaste,
      ...(canPremiumShuffle
        ? { allowPremiumShuffle: attempt.exam.allowPremiumShuffle }
        : {}),
    },
    questions: runnerQuestions,
  };
}

/**
 * Đối soát trạng thái lượt làm khi sinh viên quay lại:
 * - Nếu đã hết giờ (theo hạn làm bài hoặc giờ đóng đề) → tự nộp ngay bằng đáp án đã lưu.
 * - Nếu còn giờ → chốt mốc quay lại & thời gian vắng cho mọi sự kiện thoát trang/rời tab đang mở.
 */
export async function reconcileLoadedAttemptOnStudentReturn(
  attempt: {
    id: string;
    status: AttemptStatus;
    startedAt: Date;
    expiresAt: Date;
    deletedAt: Date | null;
    tabSwitchCount: number;
    tabSwitchLogs: unknown;
    exam: { closeAt: Date | null };
  } | null,
  now = new Date()
): Promise<{
  notFound?: boolean;
  finalized: boolean;
  closedLeaveCount: number;
}> {
  if (!attempt || attempt.deletedAt) {
    return { notFound: true, finalized: false, closedLeaveCount: 0 };
  }

  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    return { finalized: true, closedLeaveCount: 0 };
  }

  const hardExpiry = getHardAttemptExpiry(attempt.startedAt, attempt.expiresAt);
  const expiredByTime = now.getTime() >= hardExpiry.getTime();
  const expiredByClose = Boolean(
    attempt.exam.closeAt && now.getTime() >= attempt.exam.closeAt.getTime()
  );
  if (expiredByTime || expiredByClose) {
    await finalizeAttempt(attempt.id, AttemptStatus.AUTO_SUBMITTED);
    return { finalized: true, closedLeaveCount: 0 };
  }

  const closed = closeOpenTabLeaveEvents({
    existingRaw: attempt.tabSwitchLogs,
    existingCount: attempt.tabSwitchCount,
    returnedAtMs: now.getTime(),
    minMs: attempt.startedAt.getTime(),
  });

  if (closed.changed) {
    await prisma.attempt.updateMany({
      where: {
        id: attempt.id,
        deletedAt: null,
        status: AttemptStatus.IN_PROGRESS,
      },
      data: {
        tabSwitchCount: closed.count,
        tabSwitchLogs: closed.logs as unknown as Prisma.InputJsonValue,
      },
    });
  }

  return { finalized: false, closedLeaveCount: closed.closedCount };
}

export async function reconcileAttemptOnStudentReturn(
  attemptId: string,
  now = new Date()
): Promise<{
  notFound?: boolean;
  finalized: boolean;
  closedLeaveCount: number;
}> {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
      tabSwitchCount: true,
      tabSwitchLogs: true,
      exam: { select: { closeAt: true } },
    },
  });

  return reconcileLoadedAttemptOnStudentReturn(attempt, now);
}

/**
 * Chốt tự động tất cả lượt làm bài đang `IN_PROGRESS` đã quá `expiresAt`
 * (toàn hệ thống hoặc giới hạn theo một bài kiểm tra cụ thể).
 */
export async function finalizeExpiredAttemptsForExam(
  examId?: string,
  limit = 200
): Promise<number> {
  const now = new Date();
  const hardCutoff = new Date(now.getTime() - MAX_ACTIVE_ATTEMPT_MS);
  const overdue = await prisma.attempt.findMany({
    where: {
      deletedAt: null,
      status: AttemptStatus.IN_PROGRESS,
      ...(examId ? { examId } : {}),
      OR: [{ expiresAt: { lte: now } }, { startedAt: { lte: hardCutoff } }],
    },
    select: { id: true },
    take: limit,
    orderBy: { startedAt: "asc" },
  });

  let finalizedCount = 0;
  for (const row of overdue) {
    try {
      const fin = await finalizeAttempt(row.id, AttemptStatus.AUTO_SUBMITTED);
      if (fin) finalizedCount++;
    } catch {
      // Bỏ qua lỗi đơn lẻ để tiếp tục chốt các phiên hết hạn khác
    }
  }
  return finalizedCount;
}
