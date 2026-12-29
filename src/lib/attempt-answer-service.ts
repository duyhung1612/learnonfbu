import crypto from "crypto";
import { AttemptStatus, EssayGradingStatus, Prisma, RevealMode } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { finalizeAttempt } from "@/lib/attempt-service";
import { schedulePresenceTouch } from "@/lib/auth/session";
import {
  areMatchingMapsEqual,
  canonicalizeMatchingMap,
  type AutosaveFeedback,
} from "@/lib/exam-autosave";
import {
  computeMatchingRatio,
  getHardAttemptExpiry,
  isAttemptHardExpired,
  isEssayAutoMatch,
} from "@/lib/grading";
import type { MatchingPairItem } from "@/lib/parsers/types";
import { computeAttemptAntiCheatFlags } from "@/lib/gamification";
import {
  mergeTabSwitchLogs,
  tabSwitchEventSchema,
  type IncomingTabSwitchEvent,
} from "@/lib/tab-switch-log";

export const singleAnswerSchema = z.object({
  questionId: z.string().min(1),
  choiceId: z.string().optional(),
  textAnswer: z.string().optional(),
  matchingAnswers: z.record(z.string(), z.string()).optional(),
  lockPractice: z.boolean().optional(),
  isDraft: z.boolean().optional(),
  timeSpentSeconds: z.number().int().min(0).max(86400).optional(),
  clientUpdatedAt: z.number().finite().positive().optional(),
  lastQuestionId: z.string().min(1).max(120).optional(),
  tabSwitchEvents: z.array(tabSwitchEventSchema).max(100).optional(),
});

export const batchAnswerSchema = z.object({
  answers: z.array(singleAnswerSchema).min(1).max(200),
  lastQuestionId: z.string().min(1).max(120).optional(),
  tabSwitchEvents: z.array(tabSwitchEventSchema).max(100).optional(),
});

export type AnswerInputItem = z.infer<typeof singleAnswerSchema>;

export type AnswerFeedback = AutosaveFeedback;

export interface LatestAnswerState {
  choiceId: string | null;
  textAnswer: string | null;
  matchingAnswers: Record<string, string> | null;
  answeredAtMs: number;
  feedback?: AnswerFeedback | null;
}

export interface PreparedAnswerWrite {
  questionId: string;
  selectedChoiceId: string | null;
  textAnswer: string | null;
  matchingAnswers: Record<string, string> | null;
  isCorrect: boolean | null;
  autoScoreRatio: number | null;
  essayStatus: EssayGradingStatus | null;
  timeSpentSeconds: number;
  answeredAt: Date;
  feedback: AnswerFeedback | null;
}

export interface SaveAnswersItemError {
  questionId: string;
  error: string;
  alreadyLocked?: boolean;
  feedback?: AnswerFeedback | null;
}

export type SaveAnswersOutcome =
  | { kind: "not_found"; error: string }
  | { kind: "forbidden"; error: string; expiredByBatch?: boolean }
  | { kind: "finished"; error: string; expired?: boolean }
  | { kind: "validation_error"; error: string; alreadyLocked?: boolean; feedback?: AnswerFeedback | null }
  | {
      kind: "ok";
      savedQuestionIds: string[];
      unchangedQuestionIds: string[];
      lockedQuestionIds: string[];
      conflictQuestionIds: string[];
      errors: SaveAnswersItemError[];
      feedbacks: Record<string, AnswerFeedback>;
      latestAnswers: Record<string, LatestAnswerState>;
      serverRemainingSeconds: number;
      onlyRowFeedback: AnswerFeedback | null;
      dbWritesExecuted: number;
      tabEventsSaved?: boolean;
      accountLocked?: boolean;
      lockReason?: string;
      lockedUntil?: string;
    };

export function dedupeBatchItems(items: AnswerInputItem[]): AnswerInputItem[] {
  const byQuestionId = new Map<string, AnswerInputItem>();
  for (const item of items) {
    const prev = byQuestionId.get(item.questionId);
    if (!prev) {
      byQuestionId.set(item.questionId, item);
      continue;
    }

    const prevTs = prev.clientUpdatedAt;
    const nextTs = item.clientUpdatedAt;
    const keepPrevContent =
      prevTs !== undefined && nextTs !== undefined && nextTs < prevTs;
    const winner = keepPrevContent ? prev : item;
    const loser = keepPrevContent ? item : prev;

    byQuestionId.set(item.questionId, {
      ...loser,
      ...winner,
      timeSpentSeconds:
        prev.timeSpentSeconds !== undefined || item.timeSpentSeconds !== undefined
          ? Math.max(prev.timeSpentSeconds ?? 0, item.timeSpentSeconds ?? 0)
          : undefined,
      lockPractice: Boolean(prev.lockPractice || item.lockPractice),
      isDraft: winner.isDraft !== undefined ? winner.isDraft : loser.isDraft,
    });
  }
  return Array.from(byQuestionId.values());
}

/**
 * Ghi batch đáp án nguyên tử trong 1 câu SQL CTE duy nhất (không mở interactive $transaction / BEGIN / COMMIT / DEALLOCATE ALL):
 * kiểm tra lại trạng thái IN_PROGRESS + hạn cứng + hạn đóng đề ngay lúc ghi,
 * đồng thời dùng WHERE EXCLUDED."answeredAt" >= "AttemptAnswer"."answeredAt" để
 * không bao giờ ghi đè đáp án mới bằng request trễ từ tab/phiên cũ hơn.
 */
async function upsertAnswersBatchIfInProgress(params: {
  attemptId: string;
  hardExpiry: Date;
  rows: PreparedAnswerWrite[];
}): Promise<{ ok: true; writtenIds: Set<string> } | { ok: false }> {
  if (params.rows.length === 0) {
    return { ok: true, writtenIds: new Set() };
  }

  const expiryGraceCutoff = new Date(params.hardExpiry.getTime() + 5000);
  const valueTuples = params.rows.map((row) =>
    Prisma.sql`(
      ${crypto.randomUUID()},
      ${params.attemptId},
      ${row.questionId},
      ${row.selectedChoiceId},
      ${row.textAnswer},
      ${row.matchingAnswers !== null ? JSON.stringify(row.matchingAnswers) : null}::jsonb,
      ${row.isCorrect}::boolean,
      ${row.autoScoreRatio}::double precision,
      ${row.essayStatus}::"EssayGradingStatus",
      ${row.timeSpentSeconds}::integer,
      ${row.answeredAt}::timestamptz
    )`
  );

  const resultRows = await prisma.$queryRaw<
    Array<{ isValid: boolean; writtenIds: string[] | null }>
  >(Prisma.sql`
    WITH valid_attempt AS (
      SELECT a."id"
      FROM "Attempt" a
      JOIN "Exam" e ON e."id" = a."examId"
      JOIN "User" u ON u."id" = a."studentId"
      WHERE a."id" = ${params.attemptId}
        AND a."deletedAt" IS NULL
        AND a."status" = 'IN_PROGRESS'::"AttemptStatus"
        AND e."deletedAt" IS NULL
        AND u."deletedAt" IS NULL
        AND u."status" = 'ACTIVE'::"UserStatus"
        AND NOW() < ${expiryGraceCutoff}::timestamptz
        AND (e."closeAt" IS NULL OR NOW() < e."closeAt" + INTERVAL '5 seconds')
    ),
    upserted AS (
      INSERT INTO "AttemptAnswer" (
        "id",
        "attemptId",
        "questionId",
        "selectedChoiceId",
        "textAnswer",
        "matchingAnswers",
        "isCorrect",
        "autoScoreRatio",
        "essayStatus",
        "timeSpentSeconds",
        "answeredAt"
      )
      SELECT v.*
      FROM (VALUES ${Prisma.join(valueTuples)}) AS v(
        "id",
        "attemptId",
        "questionId",
        "selectedChoiceId",
        "textAnswer",
        "matchingAnswers",
        "isCorrect",
        "autoScoreRatio",
        "essayStatus",
        "timeSpentSeconds",
        "answeredAt"
      )
      WHERE EXISTS (SELECT 1 FROM valid_attempt)
      ON CONFLICT ("attemptId", "questionId") DO UPDATE SET
        "selectedChoiceId" = COALESCE(EXCLUDED."selectedChoiceId", "AttemptAnswer"."selectedChoiceId"),
        "textAnswer" = COALESCE(EXCLUDED."textAnswer", "AttemptAnswer"."textAnswer"),
        "matchingAnswers" = COALESCE(EXCLUDED."matchingAnswers", "AttemptAnswer"."matchingAnswers"),
        "isCorrect" = COALESCE(EXCLUDED."isCorrect", "AttemptAnswer"."isCorrect"),
        "autoScoreRatio" = COALESCE(EXCLUDED."autoScoreRatio", "AttemptAnswer"."autoScoreRatio"),
        "essayStatus" = COALESCE(EXCLUDED."essayStatus", "AttemptAnswer"."essayStatus"),
        "timeSpentSeconds" = GREATEST("AttemptAnswer"."timeSpentSeconds", EXCLUDED."timeSpentSeconds"),
        "answeredAt" = GREATEST("AttemptAnswer"."answeredAt", EXCLUDED."answeredAt")
      WHERE EXCLUDED."answeredAt" >= "AttemptAnswer"."answeredAt"
      RETURNING "questionId"
    )
    SELECT
      EXISTS (SELECT 1 FROM valid_attempt) AS "isValid",
      COALESCE(
        (SELECT array_agg("questionId") FROM upserted),
        ARRAY[]::text[]
      ) AS "writtenIds"
  `);

  const first = resultRows[0];
  if (!first || !first.isValid) {
    return { ok: false as const };
  }

  return {
    ok: true as const,
    writtenIds: new Set(Array.isArray(first.writtenIds) ? first.writtenIds : []),
  };
}

function clampClientUpdatedAt(
  rawMs: number | undefined,
  startedAtMs: number,
  nowMs: number
): Date {
  if (typeof rawMs !== "number" || !Number.isFinite(rawMs) || rawMs <= 0) {
    return new Date(nowMs);
  }
  const upperBound = nowMs + 2000;
  const clamped = Math.min(upperBound, Math.max(startedAtMs, Math.round(rawMs)));
  return new Date(clamped);
}

function isPreparedRowUnchanged(
  existing:
    | {
        selectedChoiceId: string | null;
        textAnswer: string | null;
        matchingAnswers: Prisma.JsonValue | null;
        isCorrect: boolean | null;
        autoScoreRatio: number | null;
        essayStatus: EssayGradingStatus | null;
      }
    | undefined,
  row: PreparedAnswerWrite
): boolean {
  if (!existing) return false;
  if ((existing.selectedChoiceId ?? null) !== (row.selectedChoiceId ?? null)) {
    return false;
  }
  if ((existing.textAnswer ?? null) !== (row.textAnswer ?? null)) {
    return false;
  }
  const existingMatch =
    existing.matchingAnswers && typeof existing.matchingAnswers === "object"
      ? (existing.matchingAnswers as Record<string, string>)
      : null;
  if (row.matchingAnswers !== null || existingMatch !== null) {
    if (!areMatchingMapsEqual(existingMatch, row.matchingAnswers)) {
      return false;
    }
  }
  if ((existing.isCorrect ?? null) !== (row.isCorrect ?? null)) {
    return false;
  }
  if ((existing.autoScoreRatio ?? null) !== (row.autoScoreRatio ?? null)) {
    return false;
  }
  if ((existing.essayStatus ?? null) !== (row.essayStatus ?? null)) {
    return false;
  }
  return true;
}

function buildExistingChoiceFeedback(params: {
  question: {
    id: string;
    correctOptionLabel: string | null;
    explanation: string | null;
    choices: Array<{ id: string; isCorrect: boolean }>;
  };
  choiceOrderMap: Record<string, string[]>;
  chosenIsCorrect: boolean;
}): AnswerFeedback {
  const cOrder = params.choiceOrderMap[params.question.id];
  const cById = new Map(params.question.choices.map((c) => [c.id, c]));
  const orderedChoices = Array.isArray(cOrder)
    ? cOrder
        .map((cId) => cById.get(cId))
        .filter((c): c is NonNullable<typeof c> => Boolean(c))
    : params.question.choices;
  const displayLabels = ["A", "B", "C", "D"];
  const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);
  return {
    isCorrect: params.chosenIsCorrect,
    correctChoiceId: orderedChoices.find((c) => c.isCorrect)?.id ?? null,
    correctDisplayLabel:
      correctIdx >= 0
        ? displayLabels[correctIdx]
        : params.question.correctOptionLabel || "",
    explanation: params.question.explanation || "",
  };
}

interface AttemptAccessRow {
  id: string;
  studentId: string;
  examId: string;
  status: AttemptStatus;
  startedAt: Date;
  expiresAt: Date;
  deletedAt: Date | null;
  choiceOrders: Prisma.JsonValue | null;
  revealMode: RevealMode;
  examTitle: string;
  closeAt: Date | null;
  examDeletedAt: Date | null;
  inAllowedStudent: boolean;
  hasActiveClassAccess: boolean;
  hasAnyClassEnrollment: boolean;
}

/**
 * Xử lý validate, chống lưu trùng, chống ghi đè đáp án mới bằng request cũ và ghi atomic
 * cho cả route PATCH /answer lẫn payload pendingAnswers bên trong POST /submit.
 */
export async function persistAttemptTabSwitchEvents(params: {
  attemptId: string;
  startedAt: Date;
  incoming: IncomingTabSwitchEvent[];
  now: Date;
}): Promise<number | null> {
  if (!params.incoming.length) return null;
  const current = await prisma.attempt.findUnique({
    where: { id: params.attemptId },
    select: {
      status: true,
      deletedAt: true,
      totalQuestions: true,
      tabSwitchCount: true,
      tabSwitchLogs: true,
    },
  });
  if (!current || current.deletedAt || current.status !== AttemptStatus.IN_PROGRESS) {
    return null;
  }
  const merged = mergeTabSwitchLogs({
    existingRaw: current.tabSwitchLogs,
    existingCount: current.tabSwitchCount,
    incoming: params.incoming,
    minMs: params.startedAt.getTime() - 60_000,
    maxMs: params.now.getTime() + 15_000,
  });
  if (!merged.changed) return current.tabSwitchCount;

  const elapsedSeconds = Math.max(
    1,
    Math.round((params.now.getTime() - params.startedAt.getTime()) / 1000)
  );
  const flags = computeAttemptAntiCheatFlags({
    durationSeconds: elapsedSeconds,
    totalQuestions: current.totalQuestions,
    tabSwitchCount: merged.count,
  });

  await prisma.attempt.updateMany({
    where: {
      id: params.attemptId,
      deletedAt: null,
      status: AttemptStatus.IN_PROGRESS,
    },
    data: {
      tabSwitchCount: merged.count,
      tabSwitchLogs: merged.logs as unknown as Prisma.InputJsonValue,
      antiCheatFlags: flags as unknown as Prisma.InputJsonValue,
    },
  });
  return merged.count;
}

export async function saveAttemptAnswers(params: {
  attemptId: string;
  studentId: string;
  items: AnswerInputItem[];
  isBatchMode: boolean;
  skipAccessCheck?: boolean;
  skipAutoFinalizeOnExpiry?: boolean;
  lastQuestionId?: string;
  tabSwitchEvents?: IncomingTabSwitchEvent[];
  now?: Date;
}): Promise<SaveAnswersOutcome> {
  const items = dedupeBatchItems(params.items);
  const questionIds = items.map((item) => item.questionId);
  const now = params.now ?? new Date();

  // Gộp Attempt + Exam + ExamClass + ExamStudent + ClassEnrollment + SaleBatch + choiceOrders thành 1 câu SQL duy nhất
  const [attemptRows, questions, existingAnswers] = await Promise.all([
    prisma.$queryRaw<AttemptAccessRow[]>(Prisma.sql`
      SELECT
        a."id",
        a."studentId",
        a."examId",
        a."status",
        a."startedAt",
        a."expiresAt",
        a."deletedAt",
        CASE WHEN e."revealMode" = 'PRACTICE_IMMEDIATE'::"RevealMode" THEN a."choiceOrders" ELSE NULL END AS "choiceOrders",
        e."revealMode",
        e."title" AS "examTitle",
        e."closeAt",
        e."deletedAt" AS "examDeletedAt",
        ${
          params.skipAccessCheck
            ? Prisma.sql`true`
            : Prisma.sql`EXISTS (
                SELECT 1 FROM "ExamStudent" es
                WHERE es."examId" = a."examId" AND es."studentId" = ${params.studentId}
              )`
        } AS "inAllowedStudent",
        ${
          params.skipAccessCheck
            ? Prisma.sql`true`
            : Prisma.sql`EXISTS (
                SELECT 1
                FROM "ExamClass" ec
                JOIN "ClassEnrollment" ce ON ce."classId" = ec."classId"
                LEFT JOIN "SaleBatch" sb ON sb."id" = ce."batchId"
                WHERE ec."examId" = a."examId"
                  AND ce."studentId" = ${params.studentId}
                  AND (ce."expiresAt" IS NULL OR ce."expiresAt" > ${now}::timestamptz)
                  AND (sb."id" IS NULL OR sb."endsAt" > ${now}::timestamptz)
              )`
        } AS "hasActiveClassAccess",
        ${
          params.skipAccessCheck
            ? Prisma.sql`false`
            : Prisma.sql`EXISTS (
                SELECT 1
                FROM "ExamClass" ec
                JOIN "ClassEnrollment" ce ON ce."classId" = ec."classId"
                WHERE ec."examId" = a."examId"
                  AND ce."studentId" = ${params.studentId}
              )`
        } AS "hasAnyClassEnrollment"
      FROM "Attempt" a
      JOIN "Exam" e ON e."id" = a."examId"
      WHERE a."id" = ${params.attemptId}
      LIMIT 1
    `),
    prisma.question.findMany({
      where: { id: { in: questionIds } },
      select: {
        id: true,
        examId: true,
        questionType: true,
        essaySampleAnswer: true,
        essayAcceptableAnswers: true,
        matchingPairs: true,
        correctOptionLabel: true,
        explanation: true,
        choices: {
          orderBy: { orderIndex: "asc" },
          select: { id: true, isCorrect: true },
        },
      },
    }),
    prisma.attemptAnswer.findMany({
      where: {
        attemptId: params.attemptId,
        questionId: { in: questionIds },
      },
      select: {
        questionId: true,
        selectedChoiceId: true,
        textAnswer: true,
        matchingAnswers: true,
        isCorrect: true,
        autoScoreRatio: true,
        essayStatus: true,
        timeSpentSeconds: true,
        answeredAt: true,
      },
    }),
  ]);

  const attemptRow = attemptRows[0];
  if (!attemptRow || attemptRow.deletedAt) {
    return { kind: "not_found", error: "Không tìm thấy lượt làm bài." };
  }

  if (attemptRow.studentId !== params.studentId) {
    return {
      kind: "forbidden",
      error: "Bạn không có quyền sửa bài làm của người khác.",
    };
  }

  if (attemptRow.examDeletedAt) {
    return {
      kind: "forbidden",
      error: "Bài kiểm tra này đã được giảng viên chuyển vào thùng rác.",
    };
  }

  const attempt = {
    id: attemptRow.id,
    studentId: attemptRow.studentId,
    examId: attemptRow.examId,
    status: attemptRow.status,
    startedAt: attemptRow.startedAt,
    expiresAt: attemptRow.expiresAt,
    deletedAt: attemptRow.deletedAt,
    exam: {
      id: attemptRow.examId,
      revealMode: attemptRow.revealMode,
      closeAt: attemptRow.closeAt,
      deletedAt: attemptRow.examDeletedAt,
    },
  };

  if (!params.skipAccessCheck) {
    const hasExpiredClassOnly =
      attemptRow.hasAnyClassEnrollment && !attemptRow.hasActiveClassAccess;

    if (!attemptRow.hasActiveClassAccess && !attemptRow.inAllowedStudent) {
      return {
        kind: "forbidden",
        error: hasExpiredClassOnly
          ? "Gói học phần đợt này đã hết hạn làm bài. Bạn vẫn có thể xem lại điểm và lịch sử đã làm, hoặc mua gói đợt mới."
          : "Bạn không còn quyền truy cập bài kiểm tra này (đã bị gỡ khỏi lớp hoặc chưa ghi danh).",
        ...(hasExpiredClassOnly ? { expiredByBatch: true } : {}),
      };
    }
  }

  const existingByQ = new Map(existingAnswers.map((a) => [a.questionId, a]));
  const questionById = new Map(questions.map((q) => [q.id, q]));

  // Chỉ cần fallback aggregate MAX(answeredAt) nếu client KHÔNG gửi trường timeSpentSeconds
  const needsFallbackTiming = items.some((item) => {
    const existing = existingByQ.get(item.questionId);
    const hasDirect =
      item.timeSpentSeconds !== undefined ||
      (existing?.timeSpentSeconds ?? 0) > 0;
    return !hasDirect;
  });

  if (attempt.status !== "IN_PROGRESS") {
    return {
      kind: "finished",
      error: "Lượt làm bài này đã nộp.",
    };
  }

  const isPastClose =
    attempt.exam.closeAt && now >= new Date(attempt.exam.closeAt.getTime() + 5000);
  if (isAttemptHardExpired(attempt, now, 5000) || isPastClose) {
    if (!params.skipAutoFinalizeOnExpiry) {
      await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    }
    return {
      kind: "finished",
      error: "Đã hết giờ làm bài, hệ thống tự động nộp bài.",
      expired: true,
    };
  }

  const choiceOrderMap =
    attemptRow.choiceOrders && typeof attemptRow.choiceOrders === "object"
      ? (attemptRow.choiceOrders as Record<string, string[]>)
      : {};

  // Ghi nhận sinh viên đang Online chạy nền (giãn cách 4 phút) để không cần gọi riêng /api/presence/heartbeat khi làm bài
  schedulePresenceTouch(params.studentId);

  const elapsedFromStartSeconds = Math.max(
    0,
    Math.round((now.getTime() - attempt.startedAt.getTime()) / 1000)
  );

  // Chỉ chạy truy vấn aggregate thời gian khi thực sự có câu cần ghi mới mà chưa có timeSpentSeconds
  const candidateRows: PreparedAnswerWrite[] = [];
  const savedQuestionIds: string[] = [];
  const unchangedQuestionIds: string[] = [];
  const lockedQuestionIds: string[] = [];
  const conflictQuestionIds: string[] = [];
  const itemErrors: SaveAnswersItemError[] = [];
  const feedbacks: Record<string, AnswerFeedback> = {};
  const latestAnswers: Record<string, LatestAnswerState> = {};

  const recordLatestFromExisting = (
    questionId: string,
    existing: (typeof existingAnswers)[number],
    fb?: AnswerFeedback | null
  ) => {
    latestAnswers[questionId] = {
      choiceId: existing.selectedChoiceId ?? null,
      textAnswer: existing.textAnswer ?? null,
      matchingAnswers:
        existing.matchingAnswers && typeof existing.matchingAnswers === "object"
          ? canonicalizeMatchingMap(
              existing.matchingAnswers as Record<string, string>
            )
          : null,
      answeredAtMs: existing.answeredAt.getTime(),
      ...(fb ? { feedback: fb } : {}),
    };
  };

  let fallbackIntervalSeconds: number | null = null;
  const ensureFallbackInterval = async (): Promise<number> => {
    if (fallbackIntervalSeconds !== null) return fallbackIntervalSeconds;
    if (!needsFallbackTiming || elapsedFromStartSeconds <= 0) {
      fallbackIntervalSeconds = 0;
      return 0;
    }
    const prevAnsweredAgg = await prisma.attemptAnswer.aggregate({
      where: {
        attemptId: params.attemptId,
        questionId: { notIn: questionIds },
      },
      _max: { answeredAt: true },
    });
    const fallbackAnchorMs =
      prevAnsweredAgg?._max?.answeredAt?.getTime() ?? attempt.startedAt.getTime();
    fallbackIntervalSeconds = Math.min(
      elapsedFromStartSeconds,
      Math.max(1, Math.round((now.getTime() - fallbackAnchorMs) / 1000))
    );
    return fallbackIntervalSeconds;
  };

  const startedAtMs = attempt.startedAt.getTime();
  const nowMs = now.getTime();

  for (const item of items) {
    const question = questionById.get(item.questionId);
    const existing = existingByQ.get(item.questionId);

    if (!question || question.examId !== attempt.examId) {
      const errMsg = "Câu hỏi không thuộc bài kiểm tra này.";
      if (!params.isBatchMode) {
        return { kind: "validation_error", error: errMsg };
      }
      itemErrors.push({ questionId: item.questionId, error: errMsg });
      continue;
    }

    const rowUpdatedAt = clampClientUpdatedAt(
      item.clientUpdatedAt,
      startedAtMs,
      nowMs
    );
    const clampedReportedSeconds =
      item.timeSpentSeconds !== undefined
        ? Math.min(elapsedFromStartSeconds, Math.max(0, item.timeSpentSeconds))
        : undefined;
    const directTimeSpentSeconds =
      clampedReportedSeconds !== undefined
        ? Math.min(
            elapsedFromStartSeconds,
            Math.max(existing?.timeSpentSeconds ?? 0, clampedReportedSeconds)
          )
        : Math.min(elapsedFromStartSeconds, existing?.timeSpentSeconds ?? 0);

    if (question.questionType === "ESSAY") {
      if (
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
        existing &&
        ((existing.essayStatus !== null && existing.essayStatus !== undefined) ||
          (existing.isCorrect !== null && existing.isCorrect !== undefined))
      ) {
        const fb: AnswerFeedback = {
          isCorrect: Boolean(existing.isCorrect),
          correctChoiceId: null,
          correctDisplayLabel: question.essaySampleAnswer || "Đáp án mẫu",
          explanation: question.explanation || "",
        };
        const errMsg =
          "Ở chế độ Ôn tập, đáp án câu Tự luận này đã được kiểm tra và khóa trong lượt làm hiện tại.";
        if (!params.isBatchMode) {
          return {
            kind: "validation_error",
            error: errMsg,
            alreadyLocked: true,
            feedback: fb,
          };
        }
        lockedQuestionIds.push(question.id);
        feedbacks[question.id] = fb;
        recordLatestFromExisting(question.id, existing, fb);
        continue;
      }

      if (
        existing &&
        item.clientUpdatedAt !== undefined &&
        rowUpdatedAt.getTime() < existing.answeredAt.getTime()
      ) {
        conflictQuestionIds.push(question.id);
        recordLatestFromExisting(question.id, existing);
        continue;
      }

      const textVal = item.textAnswer ?? existing?.textAnswer ?? "";
      const shouldLockPractice =
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
        (Boolean(item.lockPractice) || item.isDraft === false);

      let autoMatched: boolean | null = null;
      if (shouldLockPractice) {
        const acceptable = Array.isArray(question.essayAcceptableAnswers)
          ? (question.essayAcceptableAnswers as string[])
          : [];
        autoMatched = isEssayAutoMatch(
          textVal,
          question.essaySampleAnswer,
          acceptable
        );
      }

      const fb = shouldLockPractice
        ? {
            isCorrect: Boolean(autoMatched),
            correctChoiceId: null,
            correctDisplayLabel: question.essaySampleAnswer || "Đáp án mẫu",
            explanation: question.explanation || "",
          }
        : null;

      const row: PreparedAnswerWrite = {
        questionId: question.id,
        selectedChoiceId: null,
        textAnswer: textVal,
        matchingAnswers: null,
        isCorrect: shouldLockPractice ? autoMatched : null,
        autoScoreRatio: shouldLockPractice ? (autoMatched ? 1 : 0) : null,
        essayStatus: shouldLockPractice ? "AUTO_GRADED" : null,
        timeSpentSeconds: directTimeSpentSeconds,
        answeredAt: rowUpdatedAt,
        feedback: fb,
      };

      if (isPreparedRowUnchanged(existing, row)) {
        savedQuestionIds.push(question.id);
        unchangedQuestionIds.push(question.id);
        if (fb) feedbacks[question.id] = fb;
        continue;
      }

      row.timeSpentSeconds =
        item.timeSpentSeconds !== undefined || directTimeSpentSeconds > 0
          ? directTimeSpentSeconds
          : await ensureFallbackInterval();
      candidateRows.push(row);
      continue;
    }

    if (question.questionType === "MATCHING") {
      const pairs = Array.isArray(question.matchingPairs)
        ? (question.matchingPairs as unknown as MatchingPairItem[])
        : [];
      if (
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
        existing &&
        existing.isCorrect !== null &&
        existing.isCorrect !== undefined
      ) {
        const existingMap =
          existing.matchingAnswers && typeof existing.matchingAnswers === "object"
            ? (existing.matchingAnswers as Record<string, string>)
            : {};
        const matchRes = computeMatchingRatio(existingMap, pairs);
        const fb: AnswerFeedback = {
          isCorrect: Boolean(existing.isCorrect),
          correctChoiceId: null,
          correctDisplayLabel: `Đúng ${matchRes.matchedPairs}/${matchRes.totalPairs} cặp`,
          explanation: question.explanation || "",
        };
        const errMsg =
          "Ở chế độ Ôn tập, đáp án câu Matching này đã được kiểm tra và khóa trong lượt làm hiện tại.";
        if (!params.isBatchMode) {
          return {
            kind: "validation_error",
            error: errMsg,
            alreadyLocked: true,
            feedback: fb,
          };
        }
        lockedQuestionIds.push(question.id);
        feedbacks[question.id] = fb;
        recordLatestFromExisting(question.id, existing, fb);
        continue;
      }

      if (
        existing &&
        item.clientUpdatedAt !== undefined &&
        rowUpdatedAt.getTime() < existing.answeredAt.getTime()
      ) {
        conflictQuestionIds.push(question.id);
        recordLatestFromExisting(question.id, existing);
        continue;
      }

      const validLeftIds = new Set(pairs.map((p) => p.id));
      const sourceMap =
        item.matchingAnswers ??
        (existing?.matchingAnswers && typeof existing.matchingAnswers === "object"
          ? (existing.matchingAnswers as Record<string, string>)
          : {});
      const cleanedMap: Record<string, string> = {};
      const usedRightNorms = new Map<string, string>();
      let hasDupRight = false;

      for (const [k, rawVal] of Object.entries(sourceMap)) {
        if (validLeftIds.size > 0 && !validLeftIds.has(k)) continue;
        const trimmed = (rawVal || "").trim();
        if (!trimmed) continue;
        const norm = trimmed.toLowerCase();
        if (usedRightNorms.has(norm)) {
          hasDupRight = true;
          break;
        }
        usedRightNorms.set(norm, k);
        cleanedMap[k] = trimmed;
      }

      if (hasDupRight) {
        const errMsg =
          "Mỗi chữ cái định nghĩa chỉ được dùng một lần. Không thể lưu đáp án bị trùng.";
        if (!params.isBatchMode) {
          return { kind: "validation_error", error: errMsg };
        }
        itemErrors.push({ questionId: item.questionId, error: errMsg });
        continue;
      }

      const shouldLockPractice =
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
        (Boolean(item.lockPractice) ||
          (item.isDraft !== true &&
            pairs.length > 0 &&
            Object.keys(cleanedMap).length === pairs.length));

      if (shouldLockPractice && Object.keys(cleanedMap).length < pairs.length) {
        const errMsg =
          "Vui lòng nối đủ tất cả các cặp trước khi kiểm tra & khóa đáp án Matching.";
        if (!params.isBatchMode) {
          return { kind: "validation_error", error: errMsg };
        }
        itemErrors.push({ questionId: item.questionId, error: errMsg });
        continue;
      }

      const matchRes = shouldLockPractice
        ? computeMatchingRatio(cleanedMap, pairs)
        : null;
      const isMatchAllCorrect = matchRes
        ? matchRes.totalPairs > 0 && matchRes.matchedPairs === matchRes.totalPairs
        : null;
      const fb = matchRes
        ? {
            isCorrect: Boolean(isMatchAllCorrect),
            correctChoiceId: null,
            correctDisplayLabel: `Đúng ${matchRes.matchedPairs}/${matchRes.totalPairs} cặp`,
            explanation: question.explanation || "",
          }
        : null;

      const row: PreparedAnswerWrite = {
        questionId: question.id,
        selectedChoiceId: null,
        textAnswer: null,
        matchingAnswers: canonicalizeMatchingMap(cleanedMap),
        isCorrect: matchRes ? isMatchAllCorrect : null,
        autoScoreRatio: matchRes ? matchRes.ratio : null,
        essayStatus: null,
        timeSpentSeconds: directTimeSpentSeconds,
        answeredAt: rowUpdatedAt,
        feedback: fb,
      };

      if (isPreparedRowUnchanged(existing, row)) {
        savedQuestionIds.push(question.id);
        unchangedQuestionIds.push(question.id);
        if (fb) feedbacks[question.id] = fb;
        continue;
      }

      row.timeSpentSeconds =
        item.timeSpentSeconds !== undefined || directTimeSpentSeconds > 0
          ? directTimeSpentSeconds
          : await ensureFallbackInterval();
      candidateRows.push(row);
      continue;
    }

    // MULTIPLE_CHOICE, READING hoặc LISTENING
    if (!item.choiceId) {
      const errMsg = "Thiếu lựa chọn đáp án.";
      if (!params.isBatchMode) {
        return { kind: "validation_error", error: errMsg };
      }
      itemErrors.push({ questionId: item.questionId, error: errMsg });
      continue;
    }

    const chosen = question.choices.find((c) => c.id === item.choiceId);
    if (!chosen) {
      const errMsg = "Lựa chọn không hợp lệ.";
      if (!params.isBatchMode) {
        return { kind: "validation_error", error: errMsg };
      }
      itemErrors.push({ questionId: item.questionId, error: errMsg });
      continue;
    }

    if (
      attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      existing?.selectedChoiceId
    ) {
      const prevChosen = question.choices.find(
        (c) => c.id === existing.selectedChoiceId
      );
      const fb = buildExistingChoiceFeedback({
        question,
        choiceOrderMap,
        chosenIsCorrect: Boolean(existing.isCorrect ?? prevChosen?.isCorrect),
      });
      const errMsg =
        "Ở chế độ Ôn tập, đáp án câu này đã được kiểm tra và khóa trong lượt làm hiện tại.";
      if (!params.isBatchMode) {
        return {
          kind: "validation_error",
          error: errMsg,
          alreadyLocked: true,
          feedback: fb,
        };
      }
      lockedQuestionIds.push(question.id);
      feedbacks[question.id] = fb;
      recordLatestFromExisting(question.id, existing, fb);
      continue;
    }

    if (
      existing &&
      item.clientUpdatedAt !== undefined &&
      rowUpdatedAt.getTime() < existing.answeredAt.getTime()
    ) {
      conflictQuestionIds.push(question.id);
      recordLatestFromExisting(question.id, existing);
      continue;
    }

    const fb =
      attempt.exam.revealMode === "PRACTICE_IMMEDIATE"
        ? buildExistingChoiceFeedback({
            question,
            choiceOrderMap,
            chosenIsCorrect: chosen.isCorrect,
          })
        : null;

    const row: PreparedAnswerWrite = {
      questionId: question.id,
      selectedChoiceId: chosen.id,
      textAnswer: null,
      matchingAnswers: null,
      isCorrect:
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE"
          ? chosen.isCorrect
          : null,
      autoScoreRatio: null,
      essayStatus: null,
      timeSpentSeconds: directTimeSpentSeconds,
      answeredAt: rowUpdatedAt,
      feedback: fb,
    };

    if (isPreparedRowUnchanged(existing, row)) {
      savedQuestionIds.push(question.id);
      unchangedQuestionIds.push(question.id);
      if (fb) feedbacks[question.id] = fb;
      continue;
    }

    row.timeSpentSeconds =
      item.timeSpentSeconds !== undefined || directTimeSpentSeconds > 0
        ? directTimeSpentSeconds
        : await ensureFallbackInterval();
    candidateRows.push(row);
  }

  let dbWritesExecuted = 0;
  let onlyRowFeedback: AnswerFeedback | null = null;

  if (candidateRows.length > 0) {
    const upsertRes = await upsertAnswersBatchIfInProgress({
      attemptId: attempt.id,
      hardExpiry: getHardAttemptExpiry(attempt.startedAt, attempt.expiresAt),
      rows: candidateRows,
    });
    if (!upsertRes.ok) {
      return {
        kind: "finished",
        error: "Lượt làm bài này đã nộp hoặc đã hết giờ.",
      };
    }
    dbWritesExecuted = upsertRes.writtenIds.size;

    const missedRows = candidateRows.filter(
      (r) => !upsertRes.writtenIds.has(r.questionId)
    );
    const freshLatestByQ =
      missedRows.length > 0
        ? new Map(
            (
              await prisma.attemptAnswer.findMany({
                where: {
                  attemptId: attempt.id,
                  questionId: { in: missedRows.map((m) => m.questionId) },
                },
                select: {
                  questionId: true,
                  selectedChoiceId: true,
                  textAnswer: true,
                  matchingAnswers: true,
                  answeredAt: true,
                },
              })
            ).map((r) => [r.questionId, r])
          )
        : new Map();

    for (const row of candidateRows) {
      if (upsertRes.writtenIds.has(row.questionId)) {
        savedQuestionIds.push(row.questionId);
        if (row.feedback) {
          feedbacks[row.questionId] = row.feedback;
        }
        if (!onlyRowFeedback && row.feedback) {
          onlyRowFeedback = row.feedback;
        }
      } else {
        conflictQuestionIds.push(row.questionId);
        const latest = freshLatestByQ.get(row.questionId);
        if (latest) {
          latestAnswers[row.questionId] = {
            choiceId: latest.selectedChoiceId ?? null,
            textAnswer: latest.textAnswer ?? null,
            matchingAnswers:
              latest.matchingAnswers &&
              typeof latest.matchingAnswers === "object"
                ? canonicalizeMatchingMap(
                    latest.matchingAnswers as Record<string, string>
                  )
                : null,
            answeredAtMs: latest.answeredAt.getTime(),
          };
        }
      }
    }
  } else if (!params.isBatchMode && items[0]) {
    onlyRowFeedback = feedbacks[items[0].questionId] ?? null;
  }

  let tabEventsSaved: boolean | undefined = undefined;
  let accountLocked = false;
  let lockReason: string | undefined;
  let lockedUntil: string | undefined;
  if (params.tabSwitchEvents && params.tabSwitchEvents.length > 0) {
    try {
      const mergedCount = await persistAttemptTabSwitchEvents({
        attemptId: attempt.id,
        startedAt: attempt.startedAt,
        incoming: params.tabSwitchEvents,
        now,
      });
      tabEventsSaved = mergedCount !== null;
      if (mergedCount !== null && mergedCount >= 30) {
        const { maybeAutoLockStudentForTabSwitch } = await import(
          "@/lib/account-lifecycle"
        );
        const lockRes = await maybeAutoLockStudentForTabSwitch({
          attemptId: attempt.id,
          studentId: params.studentId,
          examId: attempt.examId,
          examTitle: attemptRow.examTitle,
          tabSwitchCount: mergedCount,
          now,
        });
        if (lockRes.triggered) {
          accountLocked = true;
          lockReason = lockRes.lockReason;
          lockedUntil = lockRes.lockedUntil.toISOString();
        }
      }
    } catch (err) {
      tabEventsSaved = false;
      console.error("Merge tab-switch events error:", err);
    }
  }

  const effectiveLastQId =
    params.lastQuestionId ||
    items[items.length - 1]?.lastQuestionId ||
    items[items.length - 1]?.questionId ||
    null;
  if (effectiveLastQId && questionById.get(effectiveLastQId)?.examId === attempt.examId) {
    await prisma.attempt
      .updateMany({
        where: {
          id: attempt.id,
          deletedAt: null,
          status: AttemptStatus.IN_PROGRESS,
        },
        data: { lastQuestionId: effectiveLastQId },
      })
      .catch(() => {});
  }

  const serverRemainingSeconds = Math.max(
    0,
    Math.floor((attempt.expiresAt.getTime() - Date.now()) / 1000)
  );

  return {
    kind: "ok",
    savedQuestionIds,
    unchangedQuestionIds,
    lockedQuestionIds,
    conflictQuestionIds,
    errors: itemErrors,
    feedbacks,
    latestAnswers,
    serverRemainingSeconds,
    onlyRowFeedback,
    dbWritesExecuted,
    ...(tabEventsSaved !== undefined ? { tabEventsSaved } : {}),
    ...(accountLocked
      ? { accountLocked: true, lockReason, lockedUntil }
      : {}),
  };
}
