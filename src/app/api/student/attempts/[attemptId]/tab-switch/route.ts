import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApiLite } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import { isAttemptHardExpired } from "@/lib/grading";
import { computeAttemptAntiCheatFlags } from "@/lib/gamification";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const ALLOWED_TAB_SWITCH_REASONS = new Set([
  "Chuyển sang tab khác / thu nhỏ trình duyệt",
  "Rời khỏi cửa sổ trình duyệt",
  "Cố mở công cụ kiểm tra (F12 / xem mã nguồn)",
  "Cố in / xuất PDF đề thi",
  "Rời tab / cửa sổ",
]);

function normalizeTabSwitchReason(raw: string | undefined): string {
  const trimmed = (raw || "").trim();
  if (ALLOWED_TAB_SWITCH_REASONS.has(trimmed)) {
    return trimmed;
  }
  return "Rời tab / cửa sổ";
}

const tabSwitchSchema = z
  .object({
    reason: z.string().max(100).optional(),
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

  if (attempt.exam.antiCheatMode === "OFF") {
    return NextResponse.json({
      tabSwitchCount: attempt.tabSwitchCount,
      forceAutoSubmit: false,
    });
  }

  const nextCount = attempt.tabSwitchCount + 1;
  const prevLogs = Array.isArray(attempt.tabSwitchLogs)
    ? (attempt.tabSwitchLogs as Array<{ at: string; reason: string }>)
    : [];
  const nextLogs = [
    ...prevLogs.slice(-49),
    { at: new Date().toISOString(), reason },
  ];
  const elapsedSeconds = Math.max(
    1,
    Math.round((Date.now() - attempt.startedAt.getTime()) / 1000)
  );
  const flags = computeAttemptAntiCheatFlags({
    durationSeconds: elapsedSeconds,
    totalQuestions: attempt.totalQuestions,
    tabSwitchCount: nextCount,
  });

  await prisma.attempt.update({
    where: { id: attempt.id },
    data: {
      tabSwitchCount: nextCount,
      tabSwitchLogs: nextLogs as unknown as Prisma.InputJsonValue,
      antiCheatFlags: flags as unknown as Prisma.InputJsonValue,
    },
  });

  const shouldAutoSubmit =
    attempt.exam.antiCheatMode === "AUTO_SUBMIT_3" && nextCount >= 3;

  if (shouldAutoSubmit) {
    await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "ANTI_CHEAT_AUTO_SUBMIT",
      examId: attempt.examId,
      detail: `Tự động nộp bài "${attempt.exam.title}" do chuyển tab ${nextCount} lần`,
      ...extractClientIpInfo(request),
    });
  }

  return NextResponse.json({
    tabSwitchCount: nextCount,
    antiCheatMode: attempt.exam.antiCheatMode,
    forceAutoSubmit: shouldAutoSubmit,
  });
}
