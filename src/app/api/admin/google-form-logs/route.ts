import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { getGoogleFormProtectionState } from "@/lib/app-settings";

export async function GET(request: NextRequest) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const filter = (request.nextUrl.searchParams.get("filter") || "all").toLowerCase();
  const since24h = new Date(Date.now() - 24 * 60 * 60_000);

  const where =
    filter === "errors"
      ? { outcome: { in: ["REJECTED", "RATE_LIMITED", "PAUSED"] } }
      : filter === "review"
      ? { outcome: { in: ["NEEDS_ADMIN_REVIEW", "PENDING_ADMIN"] } }
      : filter === "created"
      ? { outcome: "CREATED" }
      : undefined;

  const [protection, logs, created24h, error24h, review24h] = await Promise.all([
    getGoogleFormProtectionState(),
    prisma.googleFormSubmissionLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        sheetRow: true,
        username: true,
        fullName: true,
        email: true,
        major: true,
        classesRaw: true,
        outcome: true,
        sheetStatus: true,
        reason: true,
        emailSent: true,
        ipAddress: true,
        createdAt: true,
      },
    }),
    prisma.googleFormSubmissionLog.count({
      where: { outcome: "CREATED", createdAt: { gte: since24h } },
    }),
    prisma.googleFormSubmissionLog.count({
      where: {
        outcome: { in: ["REJECTED", "RATE_LIMITED", "PAUSED"] },
        createdAt: { gte: since24h },
      },
    }),
    prisma.googleFormSubmissionLog.count({
      where: {
        outcome: { in: ["NEEDS_ADMIN_REVIEW", "PENDING_ADMIN"] },
        createdAt: { gte: since24h },
      },
    }),
  ]);

  return NextResponse.json(
    {
      protection,
      stats24h: {
        created: created24h,
        errors: error24h,
        review: review24h,
      },
      logs: logs.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
