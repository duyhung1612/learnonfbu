import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApiLite } from "@/lib/auth/api-guard";
import { clearSessionCookie } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import {
  maybeAutoLockStudentForTabSwitch,
  TAB_SWITCH_AUTO_LOCK_THRESHOLD,
} from "@/lib/account-lifecycle";
import { formatVietnamDateTime } from "@/lib/vn-time";
import { isAttemptHardExpired } from "@/lib/grading";
import { computeAttemptAntiCheatFlags } from "@/lib/gamification";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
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

const tabSwitchSchema = z
  .object({
    id: z.string().trim().min(1).max(80).optional(),
    leftAt: z.string().trim().min(1).max(60).optional(),
    returnedAt: z.string().trim().min(1).max(60).nullable().optional(),
    durationSeconds: z.number().int().min(0).max(86400).nullable().optional(),
    reason: z.string().max(100).optional(),
    events: z.array(tabSwitchEventSchema).max(100).optional(),
    source: z.enum(["sync"]).optional(),
  })
  .optional();

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApiLite(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const burst = consumeLocalMemoryRateLimit({
    key: `tab_switch:${guard.user.id}:${attemptId}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Ghi nhận vi phạm quá nhanh.",
      burst.retryAfterSeconds
    );
  }
  const rawBody = await request.json().catch(() => ({}));
  const parsed = tabSwitchSchema.safeParse(rawBody);
  const isBatchSync =
    parsed.success &&
    (parsed.data?.source === "sync" || Array.isArray(parsed.data?.events));
  const reason = normalizeTabSwitchReason(
    parsed.success ? parsed.data?.reason : undefined
  );

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      examId: true,
      status: true,
      deletedAt: true,
      totalQuestions: true,
      startedAt: true,
      expiresAt: true,
      tabSwitchCount: true,
      tabSwitchLogs: true,
      exam: {
        select: { title: true, antiCheatMode: true, closeAt: true },
      },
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
      { error: "Không có quyền truy cập." },
      { status: 403 }
    );
  }

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({
      tabSwitchCount: attempt.tabSwitchCount,
      forceAutoSubmit: false,
      alreadyFinished: true,
    });
  }

  const now = new Date();
  const isPastClose =
    attempt.exam.closeAt && now >= new Date(attempt.exam.closeAt.getTime() + 5000);
  if (isAttemptHardExpired(attempt, now, 5000) || isPastClose) {
    await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    return NextResponse.json({
      tabSwitchCount: attempt.tabSwitchCount,
      forceAutoSubmit: true,
      alreadyFinished: true,
      expired: true,
    });
  }

  if (
    attempt.exam.antiCheatMode === "OFF" &&
    !isBatchSync &&
    attempt.tabSwitchCount + 1 < TAB_SWITCH_AUTO_LOCK_THRESHOLD
  ) {
    // Vẫn ghi nhận sự kiện để đếm đủ ngưỡng 30 lần khóa 3 ngày
  }

  const nowIso = now.toISOString();
  const incomingEvents: IncomingTabSwitchEvent[] = isBatchSync
    ? parsed.data?.events ?? []
    : [
        {
          id: parsed.success ? parsed.data?.id : undefined,
          leftAt: (parsed.success && parsed.data?.leftAt) || nowIso,
          returnedAt: parsed.success ? parsed.data?.returnedAt ?? null : null,
          durationSeconds: parsed.success ? parsed.data?.durationSeconds ?? null : null,
          reason,
        },
      ];

  if (incomingEvents.length === 0) {
    return NextResponse.json({
      saved: true,
      tabEventsSaved: true,
      tabSwitchCount: attempt.tabSwitchCount,
      antiCheatMode: attempt.exam.antiCheatMode,
      forceAutoSubmit: false,
    });
  }

  const merged = mergeTabSwitchLogs({
    existingRaw: attempt.tabSwitchLogs,
    existingCount: attempt.tabSwitchCount,
    incoming: incomingEvents,
    minMs: attempt.startedAt.getTime() - 60_000,
    maxMs: now.getTime() + 15_000,
  });
  const nextCount = merged.count;
  const elapsedSeconds = Math.max(
    1,
    Math.round((now.getTime() - attempt.startedAt.getTime()) / 1000)
  );
  const flags = computeAttemptAntiCheatFlags({
    durationSeconds: elapsedSeconds,
    totalQuestions: attempt.totalQuestions,
    tabSwitchCount: nextCount,
  });

  if (merged.changed) {
    await prisma.attempt.updateMany({
      where: {
        id: attempt.id,
        deletedAt: null,
        status: "IN_PROGRESS",
      },
      data: {
        tabSwitchCount: nextCount,
        tabSwitchLogs: merged.logs as unknown as Prisma.InputJsonValue,
        antiCheatFlags: flags as unknown as Prisma.InputJsonValue,
      },
    });
  }

  const clientIpInfo = extractClientIpInfo(request);
  if (nextCount >= TAB_SWITCH_AUTO_LOCK_THRESHOLD) {
    const lockOutcome = await maybeAutoLockStudentForTabSwitch({
      attemptId: attempt.id,
      studentId: guard.user.id,
      examId: attempt.examId,
      examTitle: attempt.exam.title,
      tabSwitchCount: nextCount,
      now,
      ipAddress: clientIpInfo.ipAddress,
      xffChain: clientIpInfo.xffChain,
    });
    await clearSessionCookie().catch(() => null);
    return NextResponse.json({
      saved: true,
      tabEventsSaved: true,
      tabSwitchCount: nextCount,
      antiCheatMode: attempt.exam.antiCheatMode,
      forceAutoSubmit: true,
      accountLocked: true,
      lockReason: lockOutcome.lockReason,
      lockedUntil: lockOutcome.lockedUntil.toISOString(),
      lockedUntilFormatted: formatVietnamDateTime(lockOutcome.lockedUntil),
    });
  }

  // Đồng bộ nhật ký chuyển tab khi reload/đóng trang không bao giờ tự nộp bài hoặc trừ điểm (Thường & Premium như nhau)
  const shouldAutoSubmit =
    !isBatchSync &&
    attempt.exam.antiCheatMode === "AUTO_SUBMIT_3" &&
    nextCount >= 3;

  if (shouldAutoSubmit) {
    await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "ANTI_CHEAT_AUTO_SUBMIT",
      examId: attempt.examId,
      detail: `Tự động nộp bài "${attempt.exam.title}" do chuyển tab ${nextCount} lần`,
      ...clientIpInfo,
    });
  }

  return NextResponse.json({
    saved: true,
    tabEventsSaved: true,
    tabSwitchCount: nextCount,
    antiCheatMode: attempt.exam.antiCheatMode,
    forceAutoSubmit: shouldAutoSubmit,
  });
}
