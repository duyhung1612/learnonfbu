import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { buildUnauthorizedResponse, guardApi } from "@/lib/auth/api-guard";
import { getUserPurgeDate } from "@/lib/user-trash";
import { StudentAccountInactiveError } from "@/lib/attempt-service";
import { canStudentAccessExam } from "@/lib/exam-access";
import { isEffectivePremium } from "@/lib/account-lifecycle";
import { getStudentExtraAttemptsForExam } from "@/lib/batch-access";
import {
  formatDailyExhaustedMessage,
  formatVietnamResetLabel,
  getVietnamDayBoundsUtc,
  resolveStudentEffectiveMaxAttempts,
} from "@/lib/daily-attempts";
import { reconcileAttemptOnStudentReturn } from "@/lib/attempt-service";
import {
  MAX_ACTIVE_ATTEMPT_MINUTES,
  MAX_ACTIVE_ATTEMPT_MS,
  shuffleArray,
} from "@/lib/grading";
import { SECTION_ORDER } from "@/lib/exam-sections";
import {
  buildOrderedQuestionIds,
  buildShuffledChoiceOrders,
  canPremiumShuffleExam,
} from "@/lib/premium-shuffle";
import { MatchingPairItem } from "@/lib/parsers/types";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = consumeLocalMemoryRateLimit({
    key: `exam_start:${guard.user.id}`,
    maxRequests: 25,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi yêu cầu bắt đầu làm bài quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  const { id } = await context.params;
  const access = await canStudentAccessExam({
    studentId: guard.user.id,
    examId: id,
    verifiedStudent: true,
  });

  if (!access.allowed || !access.exam) {
    return NextResponse.json(
      { error: access.reason || "Bạn không có quyền làm bài kiểm tra này." },
      { status: 403 }
    );
  }

  const exam = access.exam;
  const now = new Date();

  if (exam.status === "CLOSED" || (exam.closeAt && now >= exam.closeAt)) {
    return NextResponse.json(
      { error: "Bài kiểm tra này đã đóng, không thể làm bài mới." },
      { status: 400 }
    );
  }

  if (exam.openAt && now < exam.openAt) {
    return NextResponse.json(
      { error: "Bài kiểm tra chưa đến thời gian mở." },
      { status: 400 }
    );
  }

  const dayBounds = getVietnamDayBoundsUtc(now);
  const [existingAttempts, questions] = await Promise.all([
    prisma.attempt.findMany({
      where: { studentId: guard.user.id, examId: exam.id, deletedAt: null },
      orderBy: { attemptNumber: "asc" },
      select: {
        id: true,
        status: true,
        startedAt: true,
        expiresAt: true,
      },
    }),
    prisma.question.findMany({
      where: { examId: exam.id },
      orderBy: { orderIndex: "asc" },
      select: {
        id: true,
        questionType: true,
        essaySubtype: true,
        readingPassage: true,
        matchingPairs: true,
        choices: {
          orderBy: { orderIndex: "asc" },
          select: { id: true },
        },
      },
    }),
  ]);

  for (const att of existingAttempts) {
    if (att.status === "IN_PROGRESS") {
      const reconciled = await reconcileAttemptOnStudentReturn(att.id, now);
      if (!reconciled.finalized) {
        return NextResponse.json({
          attemptId: att.id,
          resumed: true,
        });
      }
    }
  }

  if (questions.length === 0) {
    return NextResponse.json(
      { error: "Bài kiểm tra chưa có câu hỏi nào." },
      { status: 400 }
    );
  }

  // Luôn tách riêng theo 5 phần (và tách 3 dạng trong Tự luận; nhóm Bài đọc giữ nguyên nhóm cùng đoạn văn khi xáo trộn)
  const orderedQuestionIds: string[] = [];
  for (const secType of SECTION_ORDER) {
    const inSec = questions.filter((q) => q.questionType === secType);
    if (inSec.length === 0) continue;

    if (secType === "ESSAY") {
      const subOrder = ["EN_TO_VI", "VI_TO_EN", "SENTENCE_REWRITE"] as const;
      for (const sub of subOrder) {
        const subQs = inSec.filter(
          (q) => (q.essaySubtype || "EN_TO_VI") === sub
        );
        const ids = subQs.map((q) => q.id);
        orderedQuestionIds.push(
          ...(exam.shuffleQuestions ? shuffleArray(ids) : ids)
        );
      }
    } else if (secType === "READING" && exam.shuffleQuestions) {
      // Nhóm các câu có cùng đoạn văn readingPassage với nhau để không tách rời bài đọc khi xáo trộn
      const groups: string[][] = [];
      const groupByKey = new Map<string, string[]>();
      let freeBucketIdx = 0;
      for (const rq of inSec) {
        const passageKey = rq.readingPassage?.trim()
          ? `p:${rq.readingPassage.trim()}`
          : `free:${freeBucketIdx++}`;
        let bucket = groupByKey.get(passageKey);
        if (!bucket) {
          bucket = [];
          groupByKey.set(passageKey, bucket);
          groups.push(bucket);
        }
        bucket.push(rq.id);
      }
      const shuffledGroups = shuffleArray(groups);
      for (const g of shuffledGroups) {
        orderedQuestionIds.push(...(g.length > 1 ? shuffleArray(g) : g));
      }
    } else {
      const ids = inSec.map((q) => q.id);
      orderedQuestionIds.push(
        ...(exam.shuffleQuestions ? shuffleArray(ids) : ids)
      );
    }
  }

  const defaultSimpleQuestionIds = questions.map((q) => q.id);
  const hasMatchingQuestions = questions.some((q) => q.questionType === "MATCHING");

  // Chỉ tạo bản đồ tráo đáp án khi đề bật trộn đáp án, có câu Matching, hoặc SV Premium bật tráo đáp án
  const allowPrefShuffle = canPremiumShuffleExam({
    isPremium: guard.user.isPremium,
    revealMode: exam.revealMode,
    allowPremiumShuffle: exam.allowPremiumShuffle,
  });
  const willShuffleChoices = Boolean(
    exam.shuffleChoices || (allowPrefShuffle && guard.user.preferredShuffleChoices)
  );
  const needsChoiceOrdersMap = willShuffleChoices || hasMatchingQuestions;

  const choiceOrders: Record<string, string[]> = {};
  if (needsChoiceOrdersMap) {
    for (const q of questions) {
      if (q.questionType === "MATCHING") {
        const pairs = Array.isArray(q.matchingPairs)
          ? (q.matchingPairs as unknown as MatchingPairItem[])
          : [];
        const rightValues = pairs.map((p) => p.right);
        choiceOrders[`match_${q.id}`] = shuffleArray(rightValues);
      } else if (willShuffleChoices) {
        const cIds = q.choices.map((c) => c.id);
        choiceOrders[q.id] = exam.shuffleChoices ? shuffleArray(cIds) : cIds;
      }
    }
  }

  // Lưu thứ tự gốc ban đầu CHỈ khi SV Premium tự động áp dụng tráo ở lúc bắt đầu (để nút Khôi phục thứ tự gốc hoạt động đúng)
  let applyPrefQuestions = false;
  let applyPrefChoices = false;
  let originalQuestionOrderToStore: string[] | null = null;
  let originalChoiceOrdersToStore: Record<string, string[]> | null = null;

  if (allowPrefShuffle && guard.user.preferredShuffleQuestions) {
    originalQuestionOrderToStore = [...orderedQuestionIds];
    const qById = new Map(questions.map((q) => [q.id, q]));
    const orderedObjs = orderedQuestionIds
      .map((qId) => qById.get(qId))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));
    const nextOrder = buildOrderedQuestionIds({
      questions: orderedObjs,
      shuffleQuestions: true,
      ensureChangedFrom: orderedQuestionIds,
    });
    orderedQuestionIds.splice(0, orderedQuestionIds.length, ...nextOrder);
    applyPrefQuestions = true;
  }
  if (allowPrefShuffle && guard.user.preferredShuffleChoices) {
    originalChoiceOrdersToStore = {};
    for (const [k, v] of Object.entries(choiceOrders)) {
      originalChoiceOrdersToStore[k] = [...v];
    }
    const nextChoices = buildShuffledChoiceOrders({
      questions,
      existingChoiceOrders: choiceOrders,
      ensureChanged: true,
    });
    Object.assign(choiceOrders, nextChoices);
    applyPrefChoices = true;
  }

  const questionOrderDiffersFromDefault =
    orderedQuestionIds.length !== defaultSimpleQuestionIds.length ||
    orderedQuestionIds.some((qId, idx) => qId !== defaultSimpleQuestionIds[idx]);
  const questionOrderToStore: Prisma.InputJsonValue | typeof Prisma.JsonNull =
    questionOrderDiffersFromDefault ? orderedQuestionIds : Prisma.JsonNull;
  const choiceOrdersToStore: Prisma.InputJsonValue | typeof Prisma.JsonNull =
    needsChoiceOrdersMap && Object.keys(choiceOrders).length > 0
      ? choiceOrders
      : Prisma.JsonNull;

  const effectiveDurationMinutes = Math.min(
    Math.max(1, exam.durationMinutes),
    MAX_ACTIVE_ATTEMPT_MINUTES
  );
  const durationMs = effectiveDurationMinutes * 60 * 1000;
  let expiresAt = new Date(now.getTime() + durationMs);
  if (exam.closeAt && exam.closeAt < expiresAt) {
    expiresAt = exam.closeAt;
  }

  let created: { id: string; attemptNumber: number };
  try {
    created = await prisma.$transaction(async (tx) => {
      const [lockedUsers, appSettingRow] = await Promise.all([
        tx.$queryRaw<
          Array<{
            id: string;
            status: string;
            deletedAt: Date | null;
            deletedReason: string | null;
            lockedAt: Date | null;
            lockedUntil: Date | null;
            lockReason: string | null;
            isPremium: boolean;
            premiumExpiresAt: Date | null;
            role: string;
          }>
        >`
          SELECT id, status::text AS status, "deletedAt", "deletedReason", "lockedAt", "lockedUntil", "lockReason", "isPremium", "premiumExpiresAt", role::text AS role
          FROM "User"
          WHERE id = ${guard.user.id}
          FOR UPDATE
        `,
        tx.appSetting.findUnique({
          where: { id: "default" },
          select: {
            premiumEnabled: true,
            freeStudentDailyMaxAttempts: true,
            premiumStudentDailyMaxAttempts: true,
          },
        }),
      ]);
      const lockedUser = lockedUsers[0];
      if (!lockedUser || lockedUser.deletedAt) {
        throw new StudentAccountInactiveError({
          user: null,
          revokedReason: "account_deleted",
          deletedAt: lockedUser?.deletedAt
            ? lockedUser.deletedAt.toISOString()
            : null,
          purgeAt: lockedUser?.deletedAt
            ? getUserPurgeDate(lockedUser.deletedAt).toISOString()
            : null,
          deletedReason: lockedUser?.deletedReason ?? null,
        });
      }
      if (lockedUser.status === "LOCKED") {
        const lockExpired = Boolean(
          lockedUser.lockedUntil && lockedUser.lockedUntil.getTime() <= now.getTime()
        );
        throw new StudentAccountInactiveError(
          lockExpired
            ? { user: null, revokedReason: "session_revoked" }
            : {
                user: null,
                revokedReason: "account_locked",
                lockedAt: lockedUser.lockedAt
                  ? lockedUser.lockedAt.toISOString()
                  : null,
                lockedUntil: lockedUser.lockedUntil
                  ? lockedUser.lockedUntil.toISOString()
                  : null,
                lockReason: lockedUser.lockReason ?? null,
                isPermanentLock: !lockedUser.lockedUntil,
              }
        );
      }
      if (lockedUser.status !== "ACTIVE") {
        throw new StudentAccountInactiveError({
          user: null,
          revokedReason: "session_revoked",
        });
      }
      const txIsPremium = isEffectivePremium(
        lockedUser,
        Boolean(appSettingRow?.premiumEnabled),
        now
      );

      const concurrentInProgress = await tx.attempt.findFirst({
        where: {
          studentId: guard.user.id,
          examId: exam.id,
          deletedAt: null,
          status: "IN_PROGRESS",
          expiresAt: { gt: now },
          startedAt: { gt: new Date(now.getTime() - MAX_ACTIVE_ATTEMPT_MS) },
        },
        select: { id: true, attemptNumber: true },
      });
      if (concurrentInProgress) {
        return concurrentInProgress;
      }

      const [currentTodayCount, maxAttemptAgg, txBonusAttempts] =
        await Promise.all([
          tx.attempt.count({
            where: {
              studentId: guard.user.id,
              examId: exam.id,
              deletedAt: null,
              startedAt: { gte: dayBounds.startUtc, lt: dayBounds.nextDayStartUtc },
            },
          }),
          tx.attempt.aggregate({
            where: { studentId: guard.user.id, examId: exam.id },
            _max: { attemptNumber: true },
          }),
          getStudentExtraAttemptsForExam(guard.user.id, exam.id, tx, now),
        ]);
      const txDailyMax = resolveStudentEffectiveMaxAttempts({
        baseMaxAttempts: exam.maxAttempts,
        extraAttempts: txBonusAttempts,
        isPremium: txIsPremium,
        freeDailyMaxAttempts: appSettingRow?.freeStudentDailyMaxAttempts,
        premiumDailyMaxAttempts: appSettingRow?.premiumStudentDailyMaxAttempts,
      });
      if (currentTodayCount >= txDailyMax) {
        throw new Error(
          `MAX_ATTEMPTS_REACHED:${currentTodayCount}:${txDailyMax}`
        );
      }

      const nextAttemptNumber = (maxAttemptAgg._max.attemptNumber ?? 0) + 1;

      return tx.attempt.create({
        data: {
          studentId: guard.user.id,
          examId: exam.id,
          attemptNumber: nextAttemptNumber,
          questionOrder: questionOrderToStore,
          choiceOrders: choiceOrdersToStore,
          originalQuestionOrder: originalQuestionOrderToStore ?? Prisma.JsonNull,
          originalChoiceOrders: originalChoiceOrdersToStore ?? Prisma.JsonNull,
          shuffleQuestionsApplied: applyPrefQuestions,
          shuffleChoicesApplied: applyPrefChoices,
          startedAt: now,
          expiresAt,
          totalQuestions: questions.length,
          status: "IN_PROGRESS",
        },
        select: { id: true, attemptNumber: true },
      });
    });
  } catch (err) {
    if (err instanceof StudentAccountInactiveError) {
      return buildUnauthorizedResponse(err.check);
    }
    if (err instanceof Error && err.message.startsWith("MAX_ATTEMPTS_REACHED")) {
      const parts = err.message.split(":");
      const used = Number(parts[1] ?? 0);
      const cap = Number(parts[2] ?? 0);
      return NextResponse.json(
        {
          error: formatDailyExhaustedMessage(
            used,
            cap,
            dayBounds.nextDayStartUtc
          ),
          exhausted: true,
          dailyLimit: cap,
          usedToday: used,
          remainingToday: 0,
          effectiveMaxAttempts: cap,
          resetAt: dayBounds.nextDayStartUtc.toISOString(),
          resetLabel: formatVietnamResetLabel(dayBounds.nextDayStartUtc),
        },
        { status: 400 }
      );
    }
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const concurrent = await prisma.attempt.findFirst({
        where: {
          studentId: guard.user.id,
          examId: exam.id,
          deletedAt: null,
          status: "IN_PROGRESS",
        },
        orderBy: { startedAt: "desc" },
        select: { id: true },
      });
      if (concurrent) {
        return NextResponse.json({ attemptId: concurrent.id, resumed: true });
      }
      return NextResponse.json(
        { error: "Hệ thống vừa ghi nhận một lượt làm bài song song. Vui lòng thử lại." },
        { status: 409 }
      );
    }
    throw err;
  }

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "START_EXAM",
    examId: exam.id,
    detail: `Bắt đầu lượt ${created.attemptNumber} bài "${exam.title}"`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({ attemptId: created.id, resumed: false }, { status: 201 });
}
