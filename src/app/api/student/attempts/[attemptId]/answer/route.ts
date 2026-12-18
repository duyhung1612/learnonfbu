import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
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

const saveAnswerSchema = z.object({
  questionId: z.string().min(1),
  choiceId: z.string().optional(),
  textAnswer: z.string().optional(),
  matchingAnswers: z.record(z.string(), z.string()).optional(),
  lockPractice: z.boolean().optional(),
  isDraft: z.boolean().optional(),
  timeSpentSeconds: z.number().int().min(0).max(86400).optional(),
});

const LOCKED_ATTEMPT_RESPONSE = () =>
  NextResponse.json(
    { error: "Lượt làm bài này đã nộp hoặc đã hết giờ.", finished: true },
    { status: 409 }
  );

/**
 * Kiểm tra lại trạng thái IN_PROGRESS + hạn nộp ngay trong transaction trước khi ghi đáp án
 * để chặn tuyệt đối race-condition lưu đè đáp án song song với lúc bấm Nộp bài.
 */
async function upsertAnswerIfInProgress(params: {
  attemptId: string;
  questionId: string;
  update: Prisma.AttemptAnswerUncheckedUpdateInput;
  create: Prisma.AttemptAnswerUncheckedCreateInput;
}): Promise<boolean> {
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
    await tx.attemptAnswer.upsert({
      where: {
        attemptId_questionId: {
          attemptId: params.attemptId,
          questionId: params.questionId,
        },
      },
      update: params.update,
      create: params.create,
    });
    return true;
  });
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
  const parsed = saveAnswerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu câu trả lời không hợp lệ." },
      { status: 400 }
    );
  }

  const [attempt, enrollments, question, existing, prevAnsweredAgg] =
    await Promise.all([
      prisma.attempt.findUnique({
        where: { id: attemptId },
        include: {
          exam: {
            select: {
              id: true,
              status: true,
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
      prisma.classEnrollment.findMany({
        where: { studentId: guard.user.id },
        select: {
          classId: true,
          expiresAt: true,
          batch: { select: { endsAt: true, isActive: true } },
        },
      }),
      prisma.question.findUnique({
        where: { id: parsed.data.questionId },
        include: { choices: { orderBy: { orderIndex: "asc" } } },
      }),
      prisma.attemptAnswer.findUnique({
        where: {
          attemptId_questionId: {
            attemptId,
            questionId: parsed.data.questionId,
          },
        },
      }),
      prisma.attemptAnswer.aggregate({
        where: {
          attemptId,
          questionId: { not: parsed.data.questionId },
        },
        _max: { answeredAt: true },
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
  const allowedClassSet = new Set(
    attempt.exam.allowedClasses.map((ec) => ec.classId)
  );
  const matchingEnrollments = enrollments.filter((e) =>
    allowedClassSet.has(e.classId)
  );
  const hasActiveClassAccess = matchingEnrollments.some(
    (e) => !isEnrollmentExpired(e, now)
  );
  const hasExpiredClassOnly =
    matchingEnrollments.length > 0 && !hasActiveClassAccess;
  const inAllowedStudent = attempt.exam.allowedStudents.length > 0;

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

  if (!question || question.examId !== attempt.examId) {
    return NextResponse.json(
      { error: "Câu hỏi không thuộc bài kiểm tra này." },
      { status: 400 }
    );
  }

  const elapsedFromStartSeconds = Math.max(
    0,
    Math.round((now.getTime() - attempt.startedAt.getTime()) / 1000)
  );
  const clampedReportedSeconds =
    parsed.data.timeSpentSeconds !== undefined
      ? Math.min(elapsedFromStartSeconds, Math.max(0, parsed.data.timeSpentSeconds))
      : undefined;
  const directTimeSpentSeconds =
    clampedReportedSeconds !== undefined
      ? Math.min(
          elapsedFromStartSeconds,
          Math.max(existing?.timeSpentSeconds ?? 0, clampedReportedSeconds)
        )
      : Math.min(elapsedFromStartSeconds, existing?.timeSpentSeconds ?? 0);
  const fallbackAnchorMs =
    prevAnsweredAgg._max?.answeredAt?.getTime() ?? attempt.startedAt.getTime();
  const fallbackIntervalSeconds = Math.min(
    elapsedFromStartSeconds,
    Math.max(1, Math.round((now.getTime() - fallbackAnchorMs) / 1000))
  );
  const resolvedTimeSpentSeconds =
    directTimeSpentSeconds > 0
      ? directTimeSpentSeconds
      : elapsedFromStartSeconds > 0
      ? fallbackIntervalSeconds
      : 0;
  const getServerRemainingSeconds = () =>
    Math.max(0, Math.floor((attempt.expiresAt.getTime() - Date.now()) / 1000));

  if (question.questionType === "ESSAY") {
    if (
      attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      (existing?.essayStatus !== null && existing?.essayStatus !== undefined ||
        (existing?.isCorrect !== null && existing?.isCorrect !== undefined))
    ) {
      return NextResponse.json(
        {
          error:
            "Ở chế độ Ôn tập, đáp án câu Tự luận này đã được kiểm tra và khóa trong lượt làm hiện tại.",
        },
        { status: 400 }
      );
    }

    const textVal = parsed.data.textAnswer ?? existing?.textAnswer ?? "";
    const shouldLockPractice =
      attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      (Boolean(parsed.data.lockPractice) || parsed.data.isDraft !== true);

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

    const savedEssay = await upsertAnswerIfInProgress({
      attemptId: attempt.id,
      questionId: question.id,
      update: {
        textAnswer: textVal,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        answeredAt: now,
        ...(shouldLockPractice
          ? {
              isCorrect: autoMatched,
              autoScoreRatio: autoMatched ? 1 : 0,
              essayStatus: "AUTO_GRADED",
            }
          : {}),
      },
      create: {
        attemptId: attempt.id,
        questionId: question.id,
        textAnswer: textVal,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        answeredAt: now,
        ...(shouldLockPractice
          ? {
              isCorrect: autoMatched,
              autoScoreRatio: autoMatched ? 1 : 0,
              essayStatus: "AUTO_GRADED",
            }
          : {}),
      },
    });
    if (!savedEssay) return LOCKED_ATTEMPT_RESPONSE();

    return NextResponse.json({
      saved: true,
      serverRemainingSeconds: getServerRemainingSeconds(),
      feedback: shouldLockPractice
        ? {
            isCorrect: Boolean(autoMatched),
            correctChoiceId: null,
            correctDisplayLabel: question.essaySampleAnswer || "Đáp án mẫu",
            explanation: question.explanation || "",
          }
        : null,
    });
  }

  if (question.questionType === "MATCHING") {
    if (
      attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      existing?.isCorrect !== null &&
      existing?.isCorrect !== undefined
    ) {
      return NextResponse.json(
        {
          error:
            "Ở chế độ Ôn tập, đáp án câu Matching này đã được kiểm tra và khóa trong lượt làm hiện tại.",
        },
        { status: 400 }
      );
    }

    const pairs = Array.isArray(question.matchingPairs)
      ? (question.matchingPairs as unknown as MatchingPairItem[])
      : [];
    const validLeftIds = new Set(pairs.map((p) => p.id));
    const sourceMap =
      parsed.data.matchingAnswers ??
      (existing?.matchingAnswers && typeof existing.matchingAnswers === "object"
        ? (existing.matchingAnswers as Record<string, string>)
        : {});
    const cleanedMap: Record<string, string> = {};
    const usedRightNorms = new Map<string, string>();

    for (const [k, rawVal] of Object.entries(sourceMap)) {
      if (validLeftIds.size > 0 && !validLeftIds.has(k)) continue;
      const trimmed = (rawVal || "").trim();
      if (!trimmed) continue;
      const norm = trimmed.toLowerCase();
      if (usedRightNorms.has(norm)) {
        return NextResponse.json(
          {
            error:
              "Mỗi chữ cái định nghĩa chỉ được dùng một lần. Không thể lưu đáp án bị trùng.",
          },
          { status: 400 }
        );
      }
      usedRightNorms.set(norm, k);
      cleanedMap[k] = trimmed;
    }

    const shouldLockPractice =
      attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      (Boolean(parsed.data.lockPractice) ||
        (parsed.data.isDraft !== true &&
          pairs.length > 0 &&
          Object.keys(cleanedMap).length === pairs.length));

    if (shouldLockPractice && Object.keys(cleanedMap).length < pairs.length) {
      return NextResponse.json(
        {
          error:
            "Vui lòng nối đủ tất cả các cặp trước khi kiểm tra & khóa đáp án Matching.",
        },
        { status: 400 }
      );
    }

    const matchRes = shouldLockPractice
      ? computeMatchingRatio(cleanedMap, pairs)
      : null;
    const isMatchAllCorrect = matchRes
      ? matchRes.totalPairs > 0 && matchRes.matchedPairs === matchRes.totalPairs
      : null;

    const savedMatching = await upsertAnswerIfInProgress({
      attemptId: attempt.id,
      questionId: question.id,
      update: {
        matchingAnswers: cleanedMap as Prisma.InputJsonValue,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        answeredAt: now,
        ...(matchRes
          ? {
              isCorrect: isMatchAllCorrect,
              autoScoreRatio: matchRes.ratio,
            }
          : {}),
      },
      create: {
        attemptId: attempt.id,
        questionId: question.id,
        matchingAnswers: cleanedMap as Prisma.InputJsonValue,
        timeSpentSeconds: resolvedTimeSpentSeconds,
        answeredAt: now,
        ...(matchRes
          ? {
              isCorrect: isMatchAllCorrect,
              autoScoreRatio: matchRes.ratio,
            }
          : {}),
      },
    });
    if (!savedMatching) return LOCKED_ATTEMPT_RESPONSE();

    return NextResponse.json({
      saved: true,
      serverRemainingSeconds: getServerRemainingSeconds(),
      feedback: matchRes
        ? {
            isCorrect: Boolean(isMatchAllCorrect),
            correctChoiceId: null,
            correctDisplayLabel: `Đúng ${matchRes.matchedPairs}/${matchRes.totalPairs} cặp`,
            explanation: question.explanation || "",
          }
        : null,
    });
  }

  // MULTIPLE_CHOICE, READING hoặc LISTENING
  if (!parsed.data.choiceId) {
    return NextResponse.json(
      { error: "Thiếu lựa chọn đáp án." },
      { status: 400 }
    );
  }

  const chosen = question.choices.find((c) => c.id === parsed.data.choiceId);
  if (!chosen) {
    return NextResponse.json(
      { error: "Lựa chọn không hợp lệ." },
      { status: 400 }
    );
  }

  if (
    attempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
    existing?.selectedChoiceId
  ) {
    return NextResponse.json(
      {
        error:
          "Ở chế độ Ôn tập, đáp án câu này đã được kiểm tra và khóa trong lượt làm hiện tại.",
      },
      { status: 400 }
    );
  }

  const savedChoice = await upsertAnswerIfInProgress({
    attemptId: attempt.id,
    questionId: question.id,
    update: {
      selectedChoiceId: chosen.id,
      timeSpentSeconds: resolvedTimeSpentSeconds,
      isCorrect:
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE"
          ? chosen.isCorrect
          : null,
      answeredAt: now,
    },
    create: {
      attemptId: attempt.id,
      questionId: question.id,
      selectedChoiceId: chosen.id,
      timeSpentSeconds: resolvedTimeSpentSeconds,
      isCorrect:
        attempt.exam.revealMode === "PRACTICE_IMMEDIATE"
          ? chosen.isCorrect
          : null,
      answeredAt: now,
    },
  });
  if (!savedChoice) return LOCKED_ATTEMPT_RESPONSE();

  if (attempt.exam.revealMode === "PRACTICE_IMMEDIATE") {
    const choiceOrderMap =
      attempt.choiceOrders && typeof attempt.choiceOrders === "object"
        ? (attempt.choiceOrders as Record<string, string[]>)
        : {};
    const cOrder = choiceOrderMap[question.id];
    const cById = new Map(question.choices.map((c) => [c.id, c]));
    const orderedChoices = Array.isArray(cOrder)
      ? cOrder
          .map((cId) => cById.get(cId))
          .filter((c): c is NonNullable<typeof c> => Boolean(c))
      : question.choices;
    const displayLabels = ["A", "B", "C", "D"];
    const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);

    return NextResponse.json({
      saved: true,
      serverRemainingSeconds: getServerRemainingSeconds(),
      feedback: {
        isCorrect: chosen.isCorrect,
        correctChoiceId: orderedChoices.find((c) => c.isCorrect)?.id ?? null,
        correctDisplayLabel:
          correctIdx >= 0
            ? displayLabels[correctIdx]
            : question.correctOptionLabel || "",
        explanation: question.explanation || "",
      },
    });
  }

  return NextResponse.json({
    saved: true,
    serverRemainingSeconds: getServerRemainingSeconds(),
    feedback: null,
  });
}
