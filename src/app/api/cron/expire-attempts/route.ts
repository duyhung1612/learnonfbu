import crypto from "crypto";
import { NextResponse } from "next/server";
import { AttemptStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { finalizeExpiredAttemptsForExam } from "@/lib/attempt-service";
import { MAX_ACTIVE_ATTEMPT_MS } from "@/lib/grading";
import { purgeExpiredTrashedExams } from "@/lib/exam-trash";
import { purgeExpiredTrashedUsers } from "@/lib/user-trash";
import { reconcileExpiredUserStates } from "@/lib/account-lifecycle";
import { sweepExpiredDraftFiles } from "@/lib/storage/cleanup";
import { processEmailQueueBatch } from "@/lib/email";
import {
  extractClientIp,
  extractClientIpInfo,
  recordAccessLogAsync,
} from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

function safeSecretCompare(provided: string, expected: string): boolean {
  const hashA = crypto.createHash("sha256").update(provided).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function authorizeCron(
  request: Request
): Promise<{ ok: boolean; actor: string }> {
  const cronSecret = process.env.CRON_SECRET?.trim().replace(/^["']|["']$/g, "");
  const authHeader = (request.headers.get("authorization") || "").trim();
  if (
    cronSecret &&
    authHeader.slice(0, 7).toLowerCase() === "bearer " &&
    safeSecretCompare(authHeader.slice(7).trim(), cronSecret)
  ) {
    return { ok: true, actor: "VERCEL_CRON" };
  }

  const session = await getCurrentUser();
  if (session && session.role === "ADMIN") {
    return { ok: true, actor: session.username || "ADMIN_CRON" };
  }

  return { ok: false, actor: "" };
}

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `cron_sweep:${ip}`,
    maxRequests: 12,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Yêu cầu dọn lịch nền quá nhanh.",
      burst.retryAfterSeconds
    );
  }

  const auth = await authorizeCron(request);
  if (!auth.ok) {
    return NextResponse.json(
      { error: "Unauthorized cron execution" },
      { status: 401 }
    );
  }

  const now = new Date();
  const hardCutoff = new Date(now.getTime() - MAX_ACTIVE_ATTEMPT_MS);
  const checkedOverdueCount = await prisma.attempt.count({
    where: {
      deletedAt: null,
      status: AttemptStatus.IN_PROGRESS,
      OR: [{ expiresAt: { lte: now } }, { startedAt: { lte: hardCutoff } }],
    },
  });

  const finalizedCount = await finalizeExpiredAttemptsForExam(undefined, 200);

  const orphanSweep = await sweepExpiredDraftFiles(24 * 60 * 60 * 1000);
  const trashPurge = await purgeExpiredTrashedExams({ now });
  const userTrashPurge = await purgeExpiredTrashedUsers({ now });
  const userStateReconcile = await reconcileExpiredUserStates(now);
  const queueDrain = await processEmailQueueBatch({ maxItems: 10, delayMs: 800 });

  recordAccessLogAsync({
    username: auth.actor,
    action: "CRON_EXPIRE_ATTEMPTS",
    detail: `Quét lịch nền: ${checkedOverdueCount} lượt quá hạn (${finalizedCount} đã chốt), ${orphanSweep.deletedCount} file nháp mồ côi đã dọn, ${trashPurge.purgedCount} bài thùng rác quá 30 ngày đã xóa vĩnh viễn, ${userTrashPurge.purgedCount} TK thùng rác quá 30 ngày đã xóa vĩnh viễn, ${userStateReconcile.expiredPremiumCount} Premium hết hạn về thường, ${userStateReconcile.autoUnlockedCount} TK tự mở khóa, hàng đợi email: ${queueDrain.sent}/${queueDrain.checked} đã gửi.`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    checkedOverdueCount,
    finalizedCount,
    cleanedOrphanDrafts: orphanSweep.deletedCount,
    purgedTrashedExams: trashPurge.purgedCount,
    purgedTrashedUsers: userTrashPurge.purgedCount,
    expiredPremiumCount: userStateReconcile.expiredPremiumCount,
    autoUnlockedCount: userStateReconcile.autoUnlockedCount,
    emailQueueChecked: queueDrain.checked,
    emailQueueSent: queueDrain.sent,
    emailQueueStoppedByBudget: queueDrain.stoppedByBudget,
  });
}
