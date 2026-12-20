import crypto from "crypto";
import { NextResponse } from "next/server";
import { EssayGradingStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import { isEnrollmentExpired } from "@/lib/batch-access";
import {
  computeMatchingRatio,
  getHardAttemptExpiry,
  isAttemptHardExpired,
  isEssayAutoMatch,
} from "@/lib/grading";
import { MatchingPairItem } from "@/lib/parsers/types";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const singleAnswerSchema = z.object({
  questionId: z.string().min(1),
  choiceId: z.string().optional(),
  textAnswer: z.string().optional(),
  matchingAnswers: z.record(z.string(), z.string()).optional(),
  lockPractice: z.boolean().optional(),
  isDraft: z.boolean().optional(),
  timeSpentSeconds: z.number().int().min(0).max(86400).optional(),
});

const batchAnswerSchema = z.object({
  answers: z.array(singleAnswerSchema).min(1).max(200),
});

type AnswerInputItem = z.infer<typeof singleAnswerSchema>;

type AnswerFeedback = {
  isCorrect: boolean;
  correctChoiceId: string | null;
  correctDisplayLabel: string;
  explanation: string;
};

interface PreparedAnswerWrite {
  questionId: string;
  selectedChoiceId: string | null;
  textAnswer: string | null;
  matchingAnswers: Record<string, string> | null;
  isCorrect: boolean | null;
  autoScoreRatio: number | null;
  essayStatus: EssayGradingStatus | null;
  timeSpentSeconds: number;
  feedback: AnswerFeedback | null;
}

const LOCKED_ATTEMPT_RESPONSE = () =>
  NextResponse.json(
    { error: "Lượt làm bài này đã nộp hoặc đã hết giờ.", finished: true },
    { status: 409 }
  );

/**
 * Kiểm tra lại trạng thái IN_PROGRESS + hạn nộp ngay trong transaction trước khi ghi
 * để chặn tuyệt đối race-condition lưu đè đáp án song song với lúc bấm Nộp bài.
 * Gom toàn bộ batch đáp án thành 1 câu SQL INSERT ... ON CONFLICT duy nhất.
 */
async function upsertAnswersBatchIfInProgress(params: {
  attemptId: string;
  rows: PreparedAnswerWrite[];
  now: Date;
}): Promise<boolean> {
  if (params.rows.length === 0) return true;

  return prisma.$transaction(async (tx) => {
    const fresh = await tx.attempt.findUnique({
      where: { id: params.attemptId },
      select: {
        status: true,
        startedAt: true,
        expiresAt: true,
        deletedAt: true,
        exam: { select: { closeAt: true, deletedAt: true } },
      },
    });
    const nowCheck = new Date();
    const hardExpiry = fresh
      ? getHardAttemptExpiry(fresh.startedAt, fresh.expiresAt)
      : null;
    const expired =
      !fresh ||
      Boolean(fresh.deletedAt) ||
      fresh.status !== "IN_PROGRESS" ||
      Boolean(fresh.exam.deletedAt) ||
      (hardExpiry !== null &&
        nowCheck >= new Date(hardExpiry.getTime() + 5000)) ||
      Boolean(
        fresh.exam.closeAt &&
          nowCheck >= new Date(fresh.exam.closeAt.getTime() + 5000)
      );
    if (expired) {
      return false;
    }

    if (params.rows.length === 1) {
      const row = params.rows[0];
      const updateData: Prisma.AttemptAnswerUncheckedUpdateInput = {
        timeSpentSeconds: row.timeSpentSeconds,
        answeredAt: params.now,
        ...(row.selectedChoiceId !== null
          ? { selectedChoiceId: row.selectedChoiceId }
          : {}),
        ...(row.textAnswer !== null ? { textAnswer: row.textAnswer } : {}),
        ...(row.matchingAnswers !== null
          ? { matchingAnswers: row.matchingAnswers as Prisma.InputJsonValue }
          : {}),
        ...(row.isCorrect !== null ? { isCorrect: row.isCorrect } : {}),
        ...(row.autoScoreRatio !== null
          ? { autoScoreRatio: row.autoScoreRatio }
          : {}),
        ...(row.essayStatus !== null ? { essayStatus: row.essayStatus } : {}),
      };
      const createData: Prisma.AttemptAnswerUncheckedCreateInput = {
        attemptId: params.attemptId,
        questionId: row.questionId,
        selectedChoiceId: row.selectedChoiceId,
        textAnswer: row.textAnswer,
        ...(row.matchingAnswers !== null
          ? { matchingAnswers: row.matchingAnswers as Prisma.InputJsonValue }
          : {}),
        isCorrect: row.isCorrect,
        autoScoreRatio: row.autoScoreRatio,
        essayStatus: row.essayStatus,
        timeSpentSeconds: row.timeSpentSeconds,
        answeredAt: params.now,
      };
      await tx.attemptAnswer.upsert({
        where: {
          attemptId_questionId: {
            attemptId: params.attemptId,
            questionId: row.questionId,
          },
        },
        update: updateData,
        create: createData,
      });
      return true;
    }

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
        ${params.now}
      )`
    );

    await tx.$executeRaw`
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
      VALUES ${Prisma.join(valueTuples)}
      ON CONFLICT ("attemptId", "questionId") DO UPDATE SET
        "selectedChoiceId" = COALESCE(EXCLUDED."selectedChoiceId", "AttemptAnswer"."selectedChoiceId"),
        "textAnswer" = COALESCE(EXCLUDED."textAnswer", "AttemptAnswer"."textAnswer"),
        "matchingAnswers" = COALESCE(EXCLUDED."matchingAnswers", "AttemptAnswer"."matchingAnswers"),
        "isCorrect" = COALESCE(EXCLUDED."isCorrect", "AttemptAnswer"."isCorrect"),
        "autoScoreRatio" = COALESCE(EXCLUDED."autoScoreRatio", "AttemptAnswer"."autoScoreRatio"),
        "essayStatus" = COALESCE(EXCLUDED."essayStatus", "AttemptAnswer"."essayStatus"),
        "timeSpentSeconds" = GREATEST("AttemptAnswer"."timeSpentSeconds", EXCLUDED."timeSpentSeconds"),
        "answeredAt" = EXCLUDED."answeredAt"
    `;
    return true;
  });
}

function dedupeBatchItems(items: AnswerInputItem[]): AnswerInputItem[] {
  const byQuestionId = new Map<string, AnswerInputItem>();
  for (const item of items) {
    const prev = byQuestionId.get(item.questionId);
    if (!prev) {
      byQuestionId.set(item.questionId, item);
      continue;
    }
    byQuestionId.set(item.questionId, {
      ...prev,
      ...item,
      timeSpentSeconds:
        prev.timeSpentSeconds !== undefined || item.timeSpentSeconds !== undefined
          ? Math.max(prev.timeSpentSeconds ?? 0, item.timeSpentSeconds ?? 0)
          : undefined,
      lockPractice: Boolean(prev.lockPractice || item.lockPractice),
      isDraft: item.isDraft !== undefined ? item.isDraft : prev.isDraft,
    });
  }
  return Array.from(byQuestionId.values());
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const answerBurst = await consumeDistributedRateLimit({
    key: `exam_answer:${guard.user.id}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!answerBurst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác lưu đáp án quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
      answerBurst.retryAfterSeconds
    );
  }

  const { attemptId } = await context.params;
  const body = await request.json().catch(() => null);
  const batchParsed = batchAnswerSchema.safeParse(body);
  const singleParsed = batchParsed.success
    ? null
    : singleAnswerSchema.safeParse(body);

  if (!batchParsed.success && (!singleParsed || !singleParsed.success)) {
    return NextResponse.json(
      { error: "Dữ liệu câu trả lời không hợp lệ." },
      { status: 400 }
    );
  }

  const isBatchMode = batchParsed.success;
  const items: AnswerInputItem[] = batchParsed.success
    ? dedupeBatchItems(batchParsed.data.answers)
    : singleParsed && singleParsed.success
    ? [singleParsed.data]
    : [];
  const questionIds = items.map((item) => item.questionId);

  // Wave 1: 3 truy vấn song song, chỉ chọn đúng cột cần dùng (không lấy JSON questionOrders/choiceOrders khi chưa cần)
  const [attempt, questions, existingAnswers] = await Promise.all([
    prisma.attempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        studentId: true,
        examId: true,
        status: true,
        startedAt: true,
        expiresAt: true,
        deletedAt: true,
        exam: {
          select: {
            id: true,
            revealMode: true,
            closeAt: true,
            deletedAt: true,
            allowedClasses: { select: { classId: true } },
            allowedStudents: {
              where: { studentId: guard.user.id },
              select: { studentId: true },
            },
          },
        },
      },
    }),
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
        attemptId,
        questionId: { in: questionIds },
      },
      select: {
        questionId: true,
        selectedChoiceId: true,
        textAnswer: true,
        matchingAnswers: true,
        isCorrect: true,
        essayStatus: true,
        timeSpentSeconds: true,
      },
    }),
  ]);

  if (!attempt || attempt.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  if (attempt.studentId !== guard.user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền sửa bài làm của người khác." },
      { status: 403 }
    );
  }

  if (attempt.exam.deletedAt) {
    return NextResponse.json(
      { error: "Bài kiểm tra này đã được giảng viên chuyển vào thùng rác." },
      { status: 403 }
    );
  }

  const now = new Date();
  const allowedClassIds = attempt.exam.allowedClasses.map((ec) => ec.classId);
  const inAllowedStudent = attempt.exam.allowedStudents.length > 0;

  const existingByQ = new Map(existingAnswers.map((a) => [a.questionId, a]));
  const questionById = new Map(questions.map((q) => [q.id, q]));

  const needsFallbackTiming = items.some((item) => {
    const existing = existingByQ.get(item.questionId);
    const hasDirect =
      (item.timeSpentSeconds !== undefined && item.timeSpentSeconds > 0) ||
      (existing?.timeSpentSeconds ?? 0) > 0;
    return !hasDirect;
  });

  const needsChoiceOrders =
    attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
    items.some((item) => {
      const q = questionById.get(item.questionId);
      return (
        q &&
        q.questionType !== "ESSAY" &&
        q.questionType !== "MATCHING"
      );
    });

  // Wave 2: chỉ chạy các truy vấn phụ khi thực sự cần (thường bỏ qua hết ở chế độ Thi thật!)
  const [matchingEnrollments, prevAnsweredAgg, choiceOrdersRow] =
    await Promise.all([
      !inAllowedStudent && allowedClassIds.length > 0
        ? prisma.classEnrollment.findMany({
            where: {
              studentId: guard.user.id,
              classId: { in: allowedClassIds },
            },
            select: {
              classId: true,
              expiresAt: true,
              batch: { select: { endsAt: true, isActive: true } },
            },
          })
        : Promise.resolve([]),
      needsFallbackTiming
        ? prisma.attemptAnswer.aggregate({
            where: {
              attemptId,
              questionId: { notIn: questionIds },
            },
            _max: { answeredAt: true },
          })
        : Promise.resolve(null),
      needsChoiceOrders
        ? prisma.attempt.findUnique({
            where: { id: attemptId },
            select: { choiceOrders: true },
          })
        : Promise.resolve(null),
    ]);

  const hasActiveClassAccess = matchingEnrollments.some(
    (e) => !isEnrollmentExpired(e, now)
  );
  const hasExpiredClassOnly =
    matchingEnrollments.length > 0 && !hasActiveClassAccess;

  if (!hasActiveClassAccess && !inAllowedStudent) {
    return NextResponse.json(
      {
        error: hasExpiredClassOnly
          ? "Gói học phần đợt này đã hết hạn làm bài. Bạn vẫn có thể xem lại điểm và lịch sử đã làm, hoặc mua gói đợt mới."
          : "Bạn không còn quyền truy cập bài kiểm tra này (đã bị gỡ khỏi lớp hoặc chưa ghi danh).",
        ...(hasExpiredClassOnly ? { expiredByBatch: true } : {}),
      },
      { status: 403 }
    );
  }

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json(
      { error: "Lượt làm bài này đã nộp.", finished: true },
      { status: 409 }
    );
  }

  const isPastClose =
    attempt.exam.closeAt && now >= new Date(attempt.exam.closeAt.getTime() + 5000);
  if (isAttemptHardExpired(attempt, now, 5000) || isPastClose) {
    await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    return NextResponse.json(
      { error: "Đã hết giờ làm bài, hệ thống tự động nộp bài.", expired: true },
      { status: 409 }
    );
  }

  const elapsedFromStartSeconds = Math.max(
    0,
    Math.round((now.getTime() - attempt.startedAt.getTime()) / 1000)
  );
  const fallbackAnchorMs =
    prevAnsweredAgg?._max?.answeredAt?.getTime() ?? attempt.startedAt.getTime();
  const fallbackIntervalSeconds = Math.min(
    elapsedFromStartSeconds,
    Math.max(1, Math.round((now.getTime() - fallbackAnchorMs) / 1000))
  );
  const choiceOrderMap =
    choiceOrdersRow?.choiceOrders &&
    typeof choiceOrdersRow.choiceOrders === "object"
      ? (choiceOrdersRow.choiceOrders as Record<string, string[]>)
      : {};

  const preparedRows: PreparedAnswerWrite[] = [];
  const itemErrors: Array<{ questionId: string; error: string }> = [];

  for (const item of items) {
    const question = questionById.get(item.questionId);
    const existing = existingByQ.get(item.questionId);

    if (!question || question.examId !== attempt.examId) {
      const errMsg = "Câu hỏi không thuộc bài kiểm tra này.";
      if (!isBatchMode) {
        return NextResponse.json({ error: errMsg }, { status: 400 });
      }
      itemErrors.push({ questionId: item.questionId, error: errMsg });
      continue;
    }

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
    const resolvedTimeSpentSeconds =
      directTimeSpentSeconds > 0
        ? directTimeSpentSeconds
        : elapsedFromStartSeconds > 0
        ? fallbackIntervalSeconds
        : 0;

    if (question.questionType === "ESSAY") {
      if (
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
        ((existing?.essayStatus !== null && existing?.essayStatus !== undefined) ||
          (existing?.isCorrect !== null && existing?.isCorrect !== undefined))
      ) {
        const errMsg =
          "Ở chế độ Ôn tập, đáp án câu Tự luận này đã được kiểm tra và khóa trong lượt làm hiện tại.";
        if (!isBatchMode) {
          return NextResponse.json({ error: errMsg }, { status: 400 });
        }
        itemErrors.push({ questionId: item.questionId, error: errMsg });
        continue;
      }

      const textVal = item.textAnswer ?? existing?.textAnswer ?? "";
      const shouldLockPractice =
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
        (Boolean(item.lockPractice) || item.isDraft !== true);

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

      preparedRows.push({
        questionId: question.id,
        selectedChoiceId: null,
        textAnswer: textVal,
        matchingAnswers: null,
        isCorrect: shouldLockPractice ? autoMatched : null,
        autoScoreRatio: shouldLockPractice ? (autoMatched ? 1 : 0) : null,
        essayStatus: shouldLockPractice ? "AUTO_GRADED" : null,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        feedback: shouldLockPractice
          ? {
              isCorrect: Boolean(autoMatched),
              correctChoiceId: null,
              correctDisplayLabel: question.essaySampleAnswer || "Đáp án mẫu",
              explanation: question.explanation || "",
            }
          : null,
      });
      continue;
    }

    if (question.questionType === "MATCHING") {
      if (
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
        existing?.isCorrect !== null &&
        existing?.isCorrect !== undefined
      ) {
        const errMsg =
          "Ở chế độ Ôn tập, đáp án câu Matching này đã được kiểm tra và khóa trong lượt làm hiện tại.";
        if (!isBatchMode) {
          return NextResponse.json({ error: errMsg }, { status: 400 });
        }
        itemErrors.push({ questionId: item.questionId, error: errMsg });
        continue;
      }

      const pairs = Array.isArray(question.matchingPairs)
        ? (question.matchingPairs as unknown as MatchingPairItem[])
        : [];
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
        if (!isBatchMode) {
          return NextResponse.json({ error: errMsg }, { status: 400 });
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
        if (!isBatchMode) {
          return NextResponse.json({ error: errMsg }, { status: 400 });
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

      preparedRows.push({
        questionId: question.id,
        selectedChoiceId: null,
        textAnswer: null,
        matchingAnswers: cleanedMap,
        isCorrect: matchRes ? isMatchAllCorrect : null,
        autoScoreRatio: matchRes ? matchRes.ratio : null,
        essayStatus: null,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        feedback: matchRes
          ? {
              isCorrect: Boolean(isMatchAllCorrect),
              correctChoiceId: null,
              correctDisplayLabel: `Đúng ${matchRes.matchedPairs}/${matchRes.totalPairs} cặp`,
              explanation: question.explanation || "",
            }
          : null,
      });
      continue;
    }

    // MULTIPLE_CHOICE, READING hoặc LISTENING
    if (!item.choiceId) {
      const errMsg = "Thiếu lựa chọn đáp án.";
      if (!isBatchMode) {
        return NextResponse.json({ error: errMsg }, { status: 400 });
      }
      itemErrors.push({ questionId: item.questionId, error: errMsg });
      continue;
    }

    const chosen = question.choices.find((c) => c.id === item.choiceId);
    if (!chosen) {
      const errMsg = "Lựa chọn không hợp lệ.";
      if (!isBatchMode) {
        return NextResponse.json({ error: errMsg }, { status: 400 });
      }
      itemErrors.push({ questionId: item.questionId, error: errMsg });
      continue;
    }

    if (
      attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      existing?.selectedChoiceId
    ) {
      const errMsg =
        "Ở chế độ Ôn tập, đáp án câu này đã được kiểm tra và khóa trong lượt làm hiện tại.";
      if (!isBatchMode) {
        return NextResponse.json({ error: errMsg }, { status: 400 });
      }
      itemErrors.push({ questionId: item.questionId, error: errMsg });
      continue;
    }

    let feedback: AnswerFeedback | null = null;
    if (attempt.exam.revealMode === "PRACTICE_IMMEDIATE") {
      const cOrder = choiceOrderMap[question.id];
      const cById = new Map(question.choices.map((c) => [c.id, c]));
      const orderedChoices = Array.isArray(cOrder)
        ? cOrder
            .map((cId) => cById.get(cId))
            .filter((c): c is NonNullable<typeof c> => Boolean(c))
        : question.choices;
      const displayLabels = ["A", "B", "C", "D"];
      const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);
      feedback = {
        isCorrect: chosen.isCorrect,
        correctChoiceId: orderedChoices.find((c) => c.isCorrect)?.id ?? null,
        correctDisplayLabel:
          correctIdx >= 0
            ? displayLabels[correctIdx]
            : question.correctOptionLabel || "",
        explanation: question.explanation || "",
      };
    }

    preparedRows.push({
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
      timeSpentSeconds: resolvedTimeSpentSeconds,
      feedback,
    });
  }

  const saved = await upsertAnswersBatchIfInProgress({
    attemptId: attempt.id,
    rows: preparedRows,
    now,
  });
  if (!saved) return LOCKED_ATTEMPT_RESPONSE();

  const serverRemainingSeconds = Math.max(
    0,
    Math.floor((attempt.expiresAt.getTime() - Date.now()) / 1000)
  );

  if (!isBatchMode) {
    const onlyRow = preparedRows[0];
    return NextResponse.json({
      saved: true,
      serverRemainingSeconds,
      feedback: onlyRow?.feedback ?? null,
    });
  }

  const feedbacks: Record<string, AnswerFeedback> = {};
  for (const row of preparedRows) {
    if (row.feedback) {
      feedbacks[row.questionId] = row.feedback;
    }
  }

  return NextResponse.json({
    saved: true,
    savedQuestionIds: preparedRows.map((r) => r.questionId),
    errors: itemErrors,
    serverRemainingSeconds,
    feedbacks,
  });
}
