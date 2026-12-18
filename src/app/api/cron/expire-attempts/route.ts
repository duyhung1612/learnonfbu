import crypto from "crypto";
import { NextResponse } from "next/server";
import { AttemptStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import { purgeExpiredTrashedExams } from "@/lib/exam-trash";
import { sweepExpiredDraftFiles } from "@/lib/storage/cleanup";
import { sendBatchExpiringSoonEmails } from "@/lib/email";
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
  const overdue = await prisma.attempt.findMany({
    where: {
      deletedAt: null,
      status: AttemptStatus.IN_PROGRESS,
      expiresAt: { lte: now },
    },
    select: { id: true },
    take: 200,
    orderBy: { expiresAt: "asc" },
  });

  let finalizedCount = 0;
  for (const row of overdue) {
    const fin = await finalizeAttempt(row.id, AttemptStatus.AUTO_SUBMITTED);
    if (fin) finalizedCount++;
  }

  const orphanSweep = await sweepExpiredDraftFiles(24 * 60 * 60 * 1000);
  const trashPurge = await purgeExpiredTrashedExams({ now });
  const expiryReminders = await sendBatchExpiringSoonEmails({ now });

  recordAccessLogAsync({
    username: auth.actor,
    action: "CRON_EXPIRE_ATTEMPTS",
    detail: `Quét lịch nền: ${overdue.length} lượt quá hạn (${finalizedCount} đã chốt), ${orphanSweep.deletedCount} file nháp mồ côi đã dọn, ${trashPurge.purgedCount} bài trong thùng rác quá 30 ngày đã xóa vĩnh viễn, ${expiryReminders.sent}/${expiryReminders.checked} email nhắc hết hạn trước 3 ngày.`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    checkedOverdueCount: overdue.length,
    finalizedCount,
    cleanedOrphanDrafts: orphanSweep.deletedCount,
    purgedTrashedExams: trashPurge.purgedCount,
    expiryReminderChecked: expiryReminders.checked,
    expiryReminderSent: expiryReminders.sent,
  });
}
