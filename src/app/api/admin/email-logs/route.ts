import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";

export const runtime = "nodejs";

const UNSENT_STATUSES = ["QUOTA_EXCEEDED", "FAILED", "SKIPPED"];

export async function GET(request: NextRequest) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const sp = request.nextUrl.searchParams;
  const filter = (sp.get("filter") || "unsent").toLowerCase();
  const q = (sp.get("q") || "").trim().slice(0, 120);
  const rawPage = Number(sp.get("page") || "1");
  const rawPageSize = Number(sp.get("pageSize") || "20");
  const pageSize = Math.min(
    100,
    Math.max(10, Number.isFinite(rawPageSize) ? Math.floor(rawPageSize) : 20)
  );
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const filterWhere: Prisma.EmailNotificationLogWhereInput | undefined =
    filter === "unsent"
      ? { status: { in: UNSENT_STATUSES } }
      : filter === "quota"
      ? { status: "QUOTA_EXCEEDED" }
      : filter === "sent"
      ? { status: "SENT" }
      : undefined;

  const searchWhere: Prisma.EmailNotificationLogWhereInput | undefined = q
    ? {
        OR: [
          { toEmail: { contains: q, mode: "insensitive" } },
          { subject: { contains: q, mode: "insensitive" } },
          { eventType: { contains: q, mode: "insensitive" } },
          { errorDetail: { contains: q, mode: "insensitive" } },
          { user: { is: { username: { contains: q, mode: "insensitive" } } } },
          { user: { is: { fullName: { contains: q, mode: "insensitive" } } } },
        ],
      }
    : undefined;

  const where: Prisma.EmailNotificationLogWhereInput | undefined =
    filterWhere && searchWhere
      ? { AND: [filterWhere, searchWhere] }
      : filterWhere || searchWhere || undefined;

  const since24h = new Date(Date.now() - 24 * 60 * 60_000);

  const [
    totalCount,
    sent24h,
    quota24h,
    failed24h,
    unsentTotal,
    quotaTotal,
    latestQuotaRow,
  ] = await Promise.all([
    prisma.emailNotificationLog.count({ where }),
    prisma.emailNotificationLog.count({
      where: { status: "SENT", createdAt: { gte: since24h } },
    }),
    prisma.emailNotificationLog.count({
      where: { status: "QUOTA_EXCEEDED", createdAt: { gte: since24h } },
    }),
    prisma.emailNotificationLog.count({
      where: {
        status: { in: ["FAILED", "SKIPPED"] },
        createdAt: { gte: since24h },
      },
    }),
    prisma.emailNotificationLog.count({
      where: { status: { in: UNSENT_STATUSES } },
    }),
    prisma.emailNotificationLog.count({
      where: { status: "QUOTA_EXCEEDED" },
    }),
    prisma.emailNotificationLog.findFirst({
      where: { status: "QUOTA_EXCEEDED", createdAt: { gte: since24h } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, errorDetail: true },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);

  const rows = await prisma.emailNotificationLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (safePage - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      eventType: true,
      toEmail: true,
      subject: true,
      status: true,
      errorDetail: true,
      createdAt: true,
      user: {
        select: {
          username: true,
          fullName: true,
          role: true,
          isDefaultPassword: true,
          mustChangePassword: true,
        },
      },
    },
  });

  return NextResponse.json(
    {
      stats: {
        sent24h,
        quota24h,
        failed24h,
        unsentTotal,
        quotaTotal,
        latestQuotaAt: latestQuotaRow?.createdAt.toISOString() ?? null,
      },
      pagination: {
        page: safePage,
        pageSize,
        totalCount,
        totalPages,
      },
      logs: rows.map((row) => ({
        id: row.id,
        eventType: row.eventType,
        toEmail: row.toEmail,
        subject: row.subject,
        status: row.status,
        errorDetail: row.errorDetail,
        createdAt: row.createdAt.toISOString(),
        username: row.user?.username ?? null,
        fullName: row.user?.fullName ?? null,
        userRole: row.user?.role ?? null,
        canResendGoogleFormCredentials:
          row.user?.role === "STUDENT" &&
          Boolean(row.user?.isDefaultPassword && row.user?.mustChangePassword) &&
          [
            "ADMIN_ACCOUNT_CREATED",
            "GOOGLE_FORM_RESEND_CREDENTIALS",
            "GOOGLE_FORM_RECOVERY_402",
          ].includes(row.eventType) &&
          UNSENT_STATUSES.includes(row.status),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
