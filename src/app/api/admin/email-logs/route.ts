import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import {
  getConfiguredSenderEmail,
  getGmailUsageBudget,
  getPermanentBounceMap,
  normalizeOptionalEmail,
  processEmailQueueBatch,
} from "@/lib/email";
import {
  getEmailPriority,
  parseQueuedErrorDetail,
  redactPotentialSecrets,
} from "@/lib/email-queue-policy";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export const runtime = "nodejs";

const UNSENT_STATUSES = [
  "QUEUED",
  "QUOTA_EXCEEDED",
  "FAILED",
  "PERMANENT_FAILURE",
  "SKIPPED",
];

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
      : filter === "queued"
      ? { status: "QUEUED" }
      : filter === "quota"
      ? { status: "QUOTA_EXCEEDED" }
      : filter === "permanent"
      ? { status: "PERMANENT_FAILURE" }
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
    budget,
    totalCount,
    queuedTotal,
    quota24h,
    failed24h,
    failedTotal,
    permanentFailTotal,
    unsentTotal,
    quotaTotal,
    latestQuotaRow,
  ] = await Promise.all([
    getGmailUsageBudget(),
    prisma.emailNotificationLog.count({ where }),
    prisma.emailNotificationLog.count({
      where: { status: "QUEUED" },
    }),
    prisma.emailNotificationLog.count({
      where: { status: "QUOTA_EXCEEDED", createdAt: { gte: since24h } },
    }),
    prisma.emailNotificationLog.count({
      where: {
        status: { in: ["FAILED", "SKIPPED", "PERMANENT_FAILURE"] },
        createdAt: { gte: since24h },
      },
    }),
    prisma.emailNotificationLog.count({
      where: { status: { in: ["FAILED", "SKIPPED"] } },
    }),
    prisma.emailNotificationLog.count({
      where: { status: "PERMANENT_FAILURE" },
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
      userId: true,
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
          email: true,
          role: true,
          isDefaultPassword: true,
          mustChangePassword: true,
        },
      },
    },
  });

  const rowUserIds = Array.from(
    new Set(
      rows
        .map((r) => r.userId)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  );
  const rowUsernames = Array.from(
    new Set(
      rows
        .map((r) => r.user?.username)
        .filter((u): u is string => typeof u === "string" && u.length > 0)
    )
  );

  const [bounceMap, sentCredLogs, sentFormLogs] = await Promise.all([
    getPermanentBounceMap([
      ...rows.map((r) => r.toEmail),
      ...rows.map((r) => r.user?.email),
    ]),
    rowUserIds.length > 0
      ? prisma.emailNotificationLog.findMany({
          where: {
            userId: { in: rowUserIds },
            status: "SENT",
            eventType: {
              in: [
                "ADMIN_ACCOUNT_CREATED",
                "GOOGLE_FORM_RESEND_CREDENTIALS",
                "GOOGLE_FORM_RECOVERY_402",
              ],
            },
          },
          select: { userId: true },
        })
      : Promise.resolve([]),
    rowUserIds.length > 0 || rowUsernames.length > 0
      ? prisma.googleFormSubmissionLog.findMany({
          where: {
            outcome: "CREATED",
            emailSent: true,
            OR: [
              ...(rowUserIds.length > 0 ? [{ createdUserId: { in: rowUserIds } }] : []),
              ...(rowUsernames.length > 0 ? [{ username: { in: rowUsernames } }] : []),
            ],
          },
          select: { createdUserId: true, username: true },
        })
      : Promise.resolve([]),
  ]);

  const alreadySentUserIds = new Set(
    [
      ...sentCredLogs.map((l) => l.userId),
      ...sentFormLogs.map((l) => l.createdUserId),
    ].filter((id): id is string => typeof id === "string" && id.length > 0)
  );
  const alreadySentUsernames = new Set(
    sentFormLogs
      .map((l) => l.username?.toUpperCase())
      .filter((u): u is string => Boolean(u))
  );

  return NextResponse.json(
    {
      senderEmail: getConfiguredSenderEmail(),
      stats: {
        sent1m: budget.sent1m,
        sent1h: budget.sent1h,
        sent24h: budget.sent24h,
        dailyLimit: budget.dailyLimit,
        hourlyLimit: budget.hourlyLimit,
        perMinuteLimit: budget.perMinuteLimit,
        pendingHighCount: budget.pendingHighCount,
        warningLevel: budget.warningLevel,
        budgetReason: budget.reason ?? null,
        queuedTotal,
        quota24h,
        failed24h,
        failedTotal,
        permanentFailTotal,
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
      logs: rows.map((row) => {
        const meta = parseQueuedErrorDetail(row.errorDetail);
        const rowEmailNorm = normalizeOptionalEmail(row.toEmail);
        const userEmailNorm = normalizeOptionalEmail(row.user?.email);
        const emailChangedSinceFailure = Boolean(
          row.status === "PERMANENT_FAILURE" &&
            userEmailNorm &&
            rowEmailNorm &&
            userEmailNorm !== rowEmailNorm
        );
        const curEmailBouncedAt = userEmailNorm
          ? bounceMap.get(userEmailNorm)
          : undefined;
        const rowEmailBouncedAt = rowEmailNorm
          ? bounceMap.get(rowEmailNorm)
          : undefined;
        const targetStillBounced = Boolean(
          curEmailBouncedAt ||
            (!emailChangedSinceFailure &&
              (row.status === "PERMANENT_FAILURE" || rowEmailBouncedAt))
        );
        const permanentFailureAt =
          curEmailBouncedAt?.toISOString() ??
          (row.status === "PERMANENT_FAILURE"
            ? row.createdAt.toISOString()
            : rowEmailBouncedAt?.toISOString() ?? null);
        const isCredentialEvent = [
          "ADMIN_ACCOUNT_CREATED",
          "GOOGLE_FORM_RESEND_CREDENTIALS",
          "GOOGLE_FORM_RECOVERY_402",
        ].includes(row.eventType);
        const alreadySentCredentials = Boolean(
          isCredentialEvent &&
            ((row.userId && alreadySentUserIds.has(row.userId)) ||
              (row.user?.username &&
                alreadySentUsernames.has(row.user.username.toUpperCase())))
        );

        return {
          id: row.id,
          eventType: row.eventType,
          priority: getEmailPriority(row.eventType),
          toEmail: row.toEmail,
          currentUserEmail: row.user?.email ?? null,
          emailChangedSinceFailure,
          hasPermanentEmailFailure: targetStillBounced,
          permanentFailureAt,
          alreadySentCredentials,
          subject: redactPotentialSecrets(row.subject),
          status: row.status,
          errorDetail: meta.cleanMessage || null,
          retryCount: meta.retryCount,
          nextRetryAt:
            meta.nextRetryAtMs > 0
              ? new Date(meta.nextRetryAtMs).toISOString()
              : null,
          createdAt: row.createdAt.toISOString(),
          username: row.user?.username ?? null,
          fullName: row.user?.fullName ?? null,
          userRole: row.user?.role ?? null,
          canResendGoogleFormCredentials:
            row.user?.role === "STUDENT" &&
            Boolean(row.user?.isDefaultPassword && row.user?.mustChangePassword) &&
            isCredentialEvent &&
            !alreadySentCredentials &&
            Boolean(userEmailNorm) &&
            !targetStillBounced &&
            UNSENT_STATUSES.includes(row.status),
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * Admin kích hoạt xử lý an toàn tối đa 5 thư chờ trong hàng đợi
 * (luôn ưu tiên thư giao dịch trước thư thông báo, tuân thủ nghiêm ngặt giới hạn Gmail).
 */
export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const drainBurst = await consumeDistributedRateLimit({
    key: `admin_email_queue_drain:${guard.user.id}`,
    maxRequests: 3,
    windowMs: 60_000,
  });
  if (!drainBurst.allowed) {
    return burstRateLimitResponse(
      "Vui lòng đợi ít giây trước khi xử lý thêm đợt hàng đợi tiếp theo.",
      drainBurst.retryAfterSeconds
    );
  }

  const result = await processEmailQueueBatch({ maxItems: 5, delayMs: 2000 });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_DRAIN_EMAIL_QUEUE",
    detail: `Xử lý hàng đợi email: đã gửi ${result.sent}/${result.checked} (giao dịch: ${result.sentHigh}, thông báo: ${result.sentLow}), lỗi tạm ${result.failed}, lỗi vĩnh viễn ${result.permanentFailed}, bỏ qua ${result.skipped}${
      result.stoppedByBudget ? ` — Tạm dừng: ${result.budgetReason || "giới hạn Gmail"}` : ""
    }`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    ...result,
    message:
      result.stoppedByBudget && result.sent === 0
        ? result.budgetReason || "Đang tạm dừng để giữ an toàn giới hạn Gmail."
        : `Đã xử lý ${result.checked} thư chờ: gửi thành công ${result.sent} (giao dịch: ${result.sentHigh}, thông báo: ${result.sentLow}), lỗi tạm ${result.failed}, lỗi vĩnh viễn ${result.permanentFailed}, bỏ qua ${result.skipped}.`,
  });
}
