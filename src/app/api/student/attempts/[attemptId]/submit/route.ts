import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { clearSessionCookie } from "@/lib/auth/session";
import { buildUnauthorizedResponse, guardApiLite } from "@/lib/auth/api-guard";
import {
  finalizeAttempt,
  StudentAccountInactiveError,
} from "@/lib/attempt-service";
import {
  saveAttemptAnswers,
  singleAnswerSchema,
} from "@/lib/attempt-answer-service";
import { tabSwitchEventSchema } from "@/lib/tab-switch-log";
import { getHardAttemptExpiry } from "@/lib/grading";
import { canStudentAccessExam } from "@/lib/exam-access";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const submitSchema = z
  .object({
    autoSubmitted: z.boolean().optional(),
    questionTimings: z.record(z.string(), z.number().int().min(0).max(86400)).optional(),
    pendingAnswers: z.array(singleAnswerSchema).max(200).optional(),
    tabSwitchEvents: z.array(tabSwitchEventSchema).max(100).optional(),
  })
  .optional();

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApiLite(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const submitBurst = consumeLocalMemoryRateLimit({
    key: `exam_submit:${guard.user.id}`,
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!submitBurst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi yêu cầu nộp bài quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      submitBurst.retryAfterSeconds
    );
  }

  const { attemptId } = await context.params;
  const rawBody = await request.json().catch(() => ({}));
  const parsedBody = submitSchema.safeParse(rawBody);
  const isAuto = Boolean(parsedBody.success && parsedBody.data?.autoSubmitted);
  const questionTimings = parsedBody.success
    ? parsedBody.data?.questionTimings
    : undefined;
  const pendingAnswers = parsedBody.success
    ? parsedBody.data?.pendingAnswers
    : undefined;
  const tabSwitchEvents = parsedBody.success
    ? parsedBody.data?.tabSwitchEvents
    : undefined;

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      examId: true,
      startedAt: true,
      expiresAt: true,
      status: true,
      deletedAt: true,
      exam: { select: { title: true, closeAt: true } },
    },
  });

  if (!attempt || attempt.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  if (attempt.studentId !== guard.user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền nộp bài của người khác." },
      { status: 403 }
    );
  }

  const accessCheck = await canStudentAccessExam({
    studentId: guard.user.id,
    examId: attempt.examId,
  });
  if (!accessCheck.allowed) {
    return NextResponse.json(
      {
        error:
          accessCheck.reason ||
          "Bạn không còn quyền truy cập bài kiểm tra này.",
        ...(accessCheck.expiredByBatch ? { expiredByBatch: true } : {}),
      },
      { status: 403 }
    );
  }

  const now = new Date();
  const hardExpiry = getHardAttemptExpiry(attempt.startedAt, attempt.expiresAt);
  const expiredByServerClock =
    now.getTime() > hardExpiry.getTime() ||
    (attempt.exam.closeAt !== null && now.getTime() > attempt.exam.closeAt.getTime());
  const targetStatus = isAuto || expiredByServerClock ? "AUTO_SUBMITTED" : "SUBMITTED";

  const wasInProgress = attempt.status === "IN_PROGRESS";

  // Lưu an toàn mọi đáp án chưa kịp gửi (do debounce / mất mạng tạm / 429) trước khi kiểm tra Matching & chốt điểm
  if (wasInProgress && pendingAnswers && pendingAnswers.length > 0) {
    const saveOutcome = await saveAttemptAnswers({
      attemptId: attempt.id,
      studentId: guard.user.id,
      items: pendingAnswers,
      isBatchMode: true,
      skipAccessCheck: true,
      skipAutoFinalizeOnExpiry: true,
      now,
    });
    if (saveOutcome.kind === "forbidden") {
      return NextResponse.json(
        {
          error: saveOutcome.error,
          ...(saveOutcome.expiredByBatch ? { expiredByBatch: true } : {}),
        },
        { status: 403 }
      );
    }
    if (saveOutcome.kind === "ok" && !isAuto && saveOutcome.errors.length > 0) {
      return NextResponse.json(
        {
          error:
            saveOutcome.errors[0]?.error ||
            "Không thể lưu đáp án cuối trước khi nộp bài.",
        },
        { status: 400 }
      );
    }
  }

  if (wasInProgress && targetStatus !== "AUTO_SUBMITTED") {
    const matchingQuestions = await prisma.question.findMany({
      where: { examId: attempt.examId, questionType: "MATCHING" },
      select: { id: true, orderIndex: true, matchingPairs: true },
    });
    if (matchingQuestions.length > 0) {
      const savedMatchingAnswers = await prisma.attemptAnswer.findMany({
        where: {
          attemptId: attempt.id,
          questionId: { in: matchingQuestions.map((m) => m.id) },
        },
        select: { questionId: true, matchingAnswers: true },
      });
      const ansByQ = new Map(
        savedMatchingAnswers.map((a) => [a.questionId, a.matchingAnswers])
      );
      for (const mq of matchingQuestions) {
        const pairs = Array.isArray(mq.matchingPairs)
          ? (mq.matchingPairs as unknown as Array<{ id: string; left: string }>)
          : [];
        const rawMap = ansByQ.get(mq.id);
        const mMap =
          rawMap && typeof rawMap === "object"
            ? (rawMap as Record<string, string>)
            : {};
        const missingNums: number[] = [];
        const usedNorms = new Set<string>();
        pairs.forEach((p, idx) => {
          const val = (mMap[p.id] || "").trim();
          if (!val) {
            missingNums.push(idx + 1);
          } else {
            usedNorms.add(val.toLowerCase());
          }
        });
        if (missingNums.length > 0) {
          return NextResponse.json(
            {
              error: `Phần Matching vẫn còn ${missingNums.length} từ chưa chọn (từ số ${missingNums.join(", ")}). Vui lòng chọn đủ tất cả các từ trước khi nộp bài.`,
            },
            { status: 400 }
          );
        }
        if (usedNorms.size !== pairs.length) {
          return NextResponse.json(
            {
              error:
                "Phần Matching có chữ cái định nghĩa bị chọn trùng. Mỗi chữ chỉ được dùng một lần.",
            },
            { status: 400 }
          );
        }
      }
    }
  }

  const maxElapsedSeconds = Math.max(
    1,
    Math.round(
      (Math.min(now.getTime(), hardExpiry.getTime()) -
        attempt.startedAt.getTime()) /
        1000
    )
  );
  const clampedTimings =
    questionTimings && wasInProgress
      ? Object.fromEntries(
          Object.entries(questionTimings).map(([k, v]) => [
            k,
            Math.min(maxElapsedSeconds, Math.max(0, Math.round(v))),
          ])
        )
      : undefined;

  let finalized;
  try {
    finalized = await finalizeAttempt(attempt.id, targetStatus, {
      questionTimings: clampedTimings,
      requireActiveStudent: true,
      ...(wasInProgress && tabSwitchEvents && tabSwitchEvents.length > 0
        ? { tabSwitchEvents }
        : {}),
    });
  } catch (err) {
    if (err instanceof StudentAccountInactiveError) {
      return buildUnauthorizedResponse(err.check);
    }
    throw err;
  }

  if (finalized && (finalized.tabSwitchCount ?? 0) >= 30) {
    await clearSessionCookie().catch(() => null);
  }

  if (wasInProgress && finalized) {
    const scoreSummary =
      finalized.score === null || finalized.correctCount === null
        ? `Đang chờ chấm tự luận (${finalized.totalQuestions} câu)`
        : `Điểm: ${finalized.score}/10 (${finalized.correctCount}/${finalized.totalQuestions})`;
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action:
        targetStatus === "AUTO_SUBMITTED" ? "AUTO_SUBMIT_EXAM" : "SUBMIT_EXAM",
      examId: attempt.examId,
      detail: `Nộp bài "${attempt.exam.title}" - ${scoreSummary}`,
      ...extractClientIpInfo(request),
    });
  }

  const pendingEssayReview = Boolean(
    finalized?.essayGradingStatus &&
      finalized.essayGradingStatus !== "TEACHER_FINALIZED"
  );

  return NextResponse.json({
    attemptId: finalized?.id ?? attempt.id,
    score: pendingEssayReview ? null : finalized?.score,
    correctCount: pendingEssayReview ? null : finalized?.correctCount,
    totalQuestions: finalized?.totalQuestions,
    durationSeconds: finalized?.durationSeconds,
    pendingEssayReview,
  });
}
