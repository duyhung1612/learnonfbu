import { NextResponse } from "next/server";
import { AttemptStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApiLite } from "@/lib/auth/api-guard";
import { clearSessionCookie } from "@/lib/auth/session";
import {
  maybeAutoLockStudentForTabSwitch,
  TAB_SWITCH_AUTO_LOCK_THRESHOLD,
} from "@/lib/account-lifecycle";
import { extractClientIpInfo } from "@/lib/access-log";
import { finalizeAttempt } from "@/lib/attempt-service";
import {
  saveAttemptAnswers,
  singleAnswerSchema,
} from "@/lib/attempt-answer-service";
import { getHardAttemptExpiry } from "@/lib/grading";
import {
  mergeTabSwitchLogs,
  normalizeTabSwitchReason,
  tabSwitchEventSchema,
  type IncomingTabSwitchEvent,
} from "@/lib/tab-switch-log";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const leaveSchema = z.object({
  lastQuestionId: z.string().trim().min(1).max(120).optional().nullable(),
  leaveReason: z.string().max(100).optional(),
  leftAt: z.string().trim().min(1).max(60).optional(),
  leaveEventId: z.string().trim().min(1).max(80).optional(),
  pendingAnswers: z.array(singleAnswerSchema).max(200).optional(),
  tabSwitchEvents: z.array(tabSwitchEventSchema).max(100).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApiLite(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const burst = consumeLocalMemoryRateLimit({
    key: `exam_leave:${guard.user.id}:${attemptId}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Thao tác quá nhanh.",
      burst.retryAfterSeconds
    );
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = leaveSchema.safeParse(rawBody);
  const d = parsed.success ? parsed.data : {};

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      examId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
      tabSwitchCount: true,
      tabSwitchLogs: true,
      exam: { select: { title: true, closeAt: true } },
    },
  });

  if (!attempt || attempt.deletedAt) {
    return NextResponse.json({ ok: true, ignored: true });
  }
  if (attempt.studentId !== guard.user.id) {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }
  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    return NextResponse.json({ ok: true, alreadyFinished: true });
  }

  const now = new Date();
  if (d.pendingAnswers && d.pendingAnswers.length > 0) {
    await saveAttemptAnswers({
      attemptId: attempt.id,
      studentId: guard.user.id,
      items: d.pendingAnswers,
      isBatchMode: true,
      skipAccessCheck: true,
      skipAutoFinalizeOnExpiry: true,
      lastQuestionId: d.lastQuestionId ?? undefined,
      now,
    }).catch(() => {});
  }

  const hardExpiry = getHardAttemptExpiry(attempt.startedAt, attempt.expiresAt);
  const isPastClose =
    attempt.exam.closeAt && now.getTime() >= attempt.exam.closeAt.getTime() + 5000;
  if (now.getTime() >= hardExpiry.getTime() + 5000 || isPastClose) {
    await finalizeAttempt(attempt.id, AttemptStatus.AUTO_SUBMITTED);
    return NextResponse.json({ ok: true, expired: true });
  }

  // Ghi nhận sự kiện thoát trang / đóng tab (returnedAt = null, sẽ được chốt khi quay lại)
  const incomingEvents: IncomingTabSwitchEvent[] = [
    ...(d.tabSwitchEvents ?? []),
    ...(d.leaveReason || d.leaveEventId
      ? [
          {
            id: d.leaveEventId || `leave_${now.getTime()}`,
            leftAt: d.leftAt || now.toISOString(),
            returnedAt: null,
            durationSeconds: null,
            reason: normalizeTabSwitchReason(
              d.leaveReason || "Thoát trang / đóng tab"
            ),
          },
        ]
      : []),
  ];

  const merged =
    incomingEvents.length > 0
      ? mergeTabSwitchLogs({
          existingRaw: attempt.tabSwitchLogs,
          existingCount: attempt.tabSwitchCount,
          incoming: incomingEvents,
          minMs: attempt.startedAt.getTime() - 60_000,
          maxMs: now.getTime() + 15_000,
        })
      : null;

  let verifiedLastQId: string | undefined;
  if (d.lastQuestionId) {
    const q = await prisma.question.findFirst({
      where: { id: d.lastQuestionId, examId: attempt.examId },
      select: { id: true },
    });
    if (q) verifiedLastQId = q.id;
  }

  if (verifiedLastQId || merged?.changed) {
    await prisma.attempt.updateMany({
      where: {
        id: attempt.id,
        deletedAt: null,
        status: AttemptStatus.IN_PROGRESS,
      },
      data: {
        ...(verifiedLastQId ? { lastQuestionId: verifiedLastQId } : {}),
        ...(merged?.changed
          ? {
              tabSwitchCount: merged.count,
              tabSwitchLogs: merged.logs as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    });
  }

  if (merged && merged.count >= TAB_SWITCH_AUTO_LOCK_THRESHOLD) {
    const ipInfo = extractClientIpInfo(request);
    await maybeAutoLockStudentForTabSwitch({
      attemptId: attempt.id,
      studentId: guard.user.id,
      examId: attempt.examId,
      examTitle: attempt.exam.title,
      tabSwitchCount: merged.count,
      now,
      ipAddress: ipInfo.ipAddress,
      xffChain: ipInfo.xffChain,
    });
    await clearSessionCookie().catch(() => null);
    return NextResponse.json({ ok: true, accountLocked: true });
  }

  return NextResponse.json({ ok: true });
}
