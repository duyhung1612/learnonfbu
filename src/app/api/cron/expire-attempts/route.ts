import { NextResponse } from "next/server";
import { AttemptStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import { purgeExpiredTrashedExams } from "@/lib/exam-trash";
import { sweepExpiredDraftFiles } from "@/lib/storage/cleanup";
import { recordAccessLogAsync } from "@/lib/access-log";

async function isAuthorizedCron(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim().replace(/^["']|["']$/g, "");
  const authHeader = (request.headers.get("authorization") || "").trim();
  if (cronSecret) {
    if (
      authHeader.slice(0, 7).toLowerCase() === "bearer " &&
      authHeader.slice(7).trim() === cronSecret
    ) {
      return true;
    }
  }

  // Cho phép Vercel Scheduled Cron chạy khi triển khai trên Vercel mà chưa cấu hình CRON_SECRET
  const isVercelCron =
    process.env.VERCEL === "1" &&
    request.headers.get("x-vercel-cron") === "1";
  if (!cronSecret && isVercelCron) {
    return true;
  }

  const session = await getCurrentUser();
  return Boolean(session && session.role === "ADMIN");
}

async function handleSweep(request: Request) {
  if (!(await isAuthorizedCron(request))) {
    return NextResponse.json(
      { error: "Unauthorized cron execution" },
      { status: 401 }
    );
  }

  const now = new Date();
  const overdue = await prisma.attempt.findMany({
    where: {
      status: AttemptStatus.IN_PROGRESS,
      expiresAt: { lte: now },
    },
    select: { id: true },
    take: 50,
    orderBy: { expiresAt: "asc" },
  });

  let finalizedCount = 0;
  for (const row of overdue) {
    const fin = await finalizeAttempt(row.id, AttemptStatus.AUTO_SUBMITTED);
    if (fin) finalizedCount++;
  }

  const orphanSweep = await sweepExpiredDraftFiles(24 * 60 * 60 * 1000);
  const trashPurge = await purgeExpiredTrashedExams({ now });

  recordAccessLogAsync({
    username: request.headers.get("x-vercel-cron") === "1" ? "VERCEL_CRON" : "ADMIN_CRON",
    action: "CRON_EXPIRE_ATTEMPTS",
    detail: `Quét lịch nền: ${overdue.length} lượt quá hạn (${finalizedCount} đã chốt), ${orphanSweep.deletedCount} file nháp mồ côi đã dọn, ${trashPurge.purgedCount} bài trong thùng rác quá 30 ngày đã xóa vĩnh viễn.`,
  });

  return NextResponse.json({
    ok: true,
    checkedOverdueCount: overdue.length,
    finalizedCount,
    cleanedOrphanDrafts: orphanSweep.deletedCount,
    purgedTrashedExams: trashPurge.purgedCount,
  });
}

export async function GET(request: Request) {
  return handleSweep(request);
}

export async function POST(request: Request) {
  return handleSweep(request);
}
