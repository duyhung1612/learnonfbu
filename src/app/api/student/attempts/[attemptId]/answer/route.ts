import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth/session";
import { guardApiLite } from "@/lib/auth/api-guard";
import {
  batchAnswerSchema,
  saveAttemptAnswers,
  singleAnswerSchema,
  type AnswerInputItem,
} from "@/lib/attempt-answer-service";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApiLite(["STUDENT"]);
  if (!guard.ok) return guard.response;

  // Sinh viên đã xác thực và ràng buộc theo attemptId riêng — dùng bộ đếm cục bộ 0ms để Redis hết hạn mức không làm chậm/lỗi khi làm bài
  const answerBurst = consumeLocalMemoryRateLimit({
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
    ? batchParsed.data.answers
    : singleParsed && singleParsed.success
    ? [singleParsed.data]
    : [];

  const outcome = await saveAttemptAnswers({
    attemptId,
    studentId: guard.user.id,
    items,
    isBatchMode,
    lastQuestionId: batchParsed.success
      ? batchParsed.data.lastQuestionId
      : singleParsed && singleParsed.success
      ? singleParsed.data.lastQuestionId
      : undefined,
    tabSwitchEvents: batchParsed.success
      ? batchParsed.data.tabSwitchEvents
      : singleParsed && singleParsed.success
      ? singleParsed.data.tabSwitchEvents
      : undefined,
  });

  if (outcome.kind === "not_found") {
    return NextResponse.json({ error: outcome.error }, { status: 404 });
  }
  if (outcome.kind === "forbidden") {
    return NextResponse.json(
      {
        error: outcome.error,
        ...(outcome.expiredByBatch ? { expiredByBatch: true } : {}),
      },
      { status: 403 }
    );
  }
  if (outcome.kind === "finished") {
    return NextResponse.json(
      {
        error: outcome.error,
        ...(outcome.expired ? { expired: true } : { finished: true }),
      },
      { status: 409 }
    );
  }
  if (outcome.kind === "validation_error") {
    return NextResponse.json(
      {
        error: outcome.error,
        ...(outcome.alreadyLocked ? { alreadyLocked: true } : {}),
        ...(outcome.feedback ? { feedback: outcome.feedback } : {}),
      },
      { status: 400 }
    );
  }

  if (outcome.kind === "ok" && outcome.accountLocked) {
    await clearSessionCookie().catch(() => null);
  }

  if (!isBatchMode) {
    return NextResponse.json({
      saved: true,
      unchanged: outcome.unchangedQuestionIds.length > 0,
      conflict: outcome.conflictQuestionIds.length > 0,
      serverRemainingSeconds: outcome.serverRemainingSeconds,
      feedback: outcome.onlyRowFeedback,
      ...(outcome.tabEventsSaved !== undefined
        ? { tabEventsSaved: outcome.tabEventsSaved }
        : {}),
      ...(outcome.accountLocked
        ? {
            accountLocked: true,
            lockReason: outcome.lockReason,
            lockedUntil: outcome.lockedUntil,
          }
        : {}),
      ...(Object.keys(outcome.latestAnswers).length > 0
        ? { latestAnswers: outcome.latestAnswers }
        : {}),
    });
  }

  return NextResponse.json({
    saved: true,
    savedQuestionIds: outcome.savedQuestionIds,
    unchangedQuestionIds: outcome.unchangedQuestionIds,
    lockedQuestionIds: outcome.lockedQuestionIds,
    conflictQuestionIds: outcome.conflictQuestionIds,
    errors: outcome.errors,
    serverRemainingSeconds: outcome.serverRemainingSeconds,
    feedbacks: outcome.feedbacks,
    ...(outcome.tabEventsSaved !== undefined
      ? { tabEventsSaved: outcome.tabEventsSaved }
      : {}),
    ...(outcome.accountLocked
      ? {
          accountLocked: true,
          lockReason: outcome.lockReason,
          lockedUntil: outcome.lockedUntil,
        }
      : {}),
    ...(Object.keys(outcome.latestAnswers).length > 0
      ? { latestAnswers: outcome.latestAnswers }
      : {}),
  });
}
