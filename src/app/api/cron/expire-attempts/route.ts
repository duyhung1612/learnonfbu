import { NextResponse } from "next/server";
import { AttemptStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import { sweepExpiredDraftFiles } from "@/lib/storage/cleanup";

async function isAuthorizedCron(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization") || "";
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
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

  return NextResponse.json({
    ok: true,
    checkedOverdueCount: overdue.length,
    finalizedCount,
    cleanedOrphanDrafts: orphanSweep.deletedCount,
  });
}

export async function GET(request: Request) {
  return handleSweep(request);
}

export async function POST(request: Request) {
  return handleSweep(request);
}
