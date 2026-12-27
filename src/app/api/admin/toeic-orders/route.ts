import { NextRequest, NextResponse } from "next/server";
import { PaymentProvider, Prisma } from "@prisma/client";
import { z } from "zod";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { normalizeOptionalEmail } from "@/lib/email-utils";
import { validateAllowedGoogleFormEmail } from "@/lib/google-form-register";
import {
  fulfillToeicOrderTransaction,
  resendToeicOrderEmailForAdmin,
  splitSafeBillUrls,
  ToeicOrderError,
} from "@/lib/toeic-orders";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";

export const runtime = "nodejs";

function buildOrderSearchWhere(
  q: string
): Prisma.ToeicOrderWhereInput | undefined {
  const clean = q.trim();
  if (!clean) return undefined;
  return {
    OR: [
      { studentCode: { contains: clean, mode: "insensitive" } },
      { fullName: { contains: clean, mode: "insensitive" } },
      { email: { contains: clean, mode: "insensitive" } },
      { matchedTxId: { contains: clean, mode: "insensitive" } },
      { matchedBankRef: { contains: clean, mode: "insensitive" } },
      { lastError: { contains: clean, mode: "insensitive" } },
      { order: { orderCode: { contains: clean, mode: "insensitive" } } },
    ],
  };
}

export async function GET(request: NextRequest) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const sp = request.nextUrl.searchParams;
  const statusFilter = (sp.get("status") || "ALL").toUpperCase();
  const q = (sp.get("q") || "").trim().slice(0, 120);
  const rawPage = Number(sp.get("page") || "1");
  const rawPageSize = Number(sp.get("pageSize") || "25");
  const pageSize = Math.min(
    100,
    Math.max(10, Number.isFinite(rawPageSize) ? Math.floor(rawPageSize) : 25)
  );
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const statusWhere: Prisma.ToeicOrderWhereInput | undefined =
    statusFilter === "ALL"
      ? undefined
      : statusFilter === "ENROLLED"
      ? {
          toeicStatus: {
            in: [
              "ENROLLED_NEW_ACCOUNT",
              "ENROLLED_EXISTING_ACCOUNT",
              "ALREADY_ENROLLED_COMPLETED",
            ],
          },
        }
      : statusFilter === "ERRORS"
      ? {
          OR: [
            {
              toeicStatus: {
                in: ["NEEDS_SUPPORT", "WRONG_AMOUNT", "EMAIL_FAILED"],
              },
            },
            {
              paymentEmailStatus: {
                in: ["FAILED", "PERMANENT_FAILURE", "QUOTA_EXCEEDED"],
              },
            },
            {
              resultEmailStatus: {
                in: ["FAILED", "PERMANENT_FAILURE", "QUOTA_EXCEEDED"],
              },
            },
          ],
        }
      : { toeicStatus: statusFilter };

  const searchWhere = buildOrderSearchWhere(q);
  const where: Prisma.ToeicOrderWhereInput | undefined =
    statusWhere && searchWhere
      ? { AND: [statusWhere, searchWhere] }
      : statusWhere || searchWhere || undefined;

  const [totalCount, statsRows, inboxRows] = await Promise.all([
    prisma.toeicOrder.count({ where }),
    prisma.$queryRaw<
      Array<{
        totalOrders: number;
        waitingPayment: number;
        enrolledTotal: number;
        errorsCount: number;
        emailFailedCount: number;
        unmatchedInboxCount: number;
      }>
    >(Prisma.sql`
      SELECT
        (SELECT COUNT(*)::int FROM "ToeicOrder") AS "totalOrders",
        (SELECT COUNT(*)::int FROM "ToeicOrder" WHERE "toeicStatus" = 'WAITING_PAYMENT') AS "waitingPayment",
        (SELECT COUNT(*)::int FROM "ToeicOrder" WHERE "toeicStatus" IN ('ENROLLED_NEW_ACCOUNT', 'ENROLLED_EXISTING_ACCOUNT', 'ALREADY_ENROLLED_COMPLETED')) AS "enrolledTotal",
        (SELECT COUNT(*)::int FROM "ToeicOrder" WHERE "toeicStatus" IN ('NEEDS_SUPPORT', 'WRONG_AMOUNT', 'EMAIL_FAILED')) AS "errorsCount",
        (SELECT COUNT(*)::int FROM "ToeicOrder" WHERE "toeicStatus" = 'EMAIL_FAILED' OR "paymentEmailStatus" IN ('FAILED', 'PERMANENT_FAILURE', 'QUOTA_EXCEEDED') OR "resultEmailStatus" IN ('FAILED', 'PERMANENT_FAILURE', 'QUOTA_EXCEEDED')) AS "emailFailedCount",
        (SELECT COUNT(*)::int FROM "SePayPaymentInbox" WHERE "status" IN ('UNMATCHED_ORDER', 'MISSING_CODE', 'WRONG_AMOUNT', 'AMBIGUOUS', 'PROCESSING_ERROR') AND "reconciledAt" IS NULL) AS "unmatchedInboxCount"
    `),
    prisma.sePayPaymentInbox.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true,
        gatewayTxId: true,
        bankReferenceCode: true,
        transferAmount: true,
        orderCodeToken: true,
        studentCodeHint: true,
        transferContent: true,
        transactionDate: true,
        gateway: true,
        status: true,
        matchedOrderCode: true,
        note: true,
        reconciledAt: true,
        createdAt: true,
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);

  const orders = await prisma.toeicOrder.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (safePage - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      orderId: true,
      sheetRow: true,
      formSubmittedAt: true,
      fullName: true,
      studentCode: true,
      email: true,
      phone: true,
      major: true,
      studentClassName: true,
      registrationConfirmed: true,
      billUrl: true,
      toeicStatus: true,
      accountAction: true,
      matchedTxId: true,
      matchedBankRef: true,
      paidAmountVnd: true,
      paidAt: true,
      enrolledAt: true,
      paymentEmailStatus: true,
      paymentEmailSentAt: true,
      paymentEmailError: true,
      resultEmailStatus: true,
      resultEmailSentAt: true,
      resultEmailError: true,
      lastError: true,
      rawSheetStatus: true,
      formResubmitCount: true,
      createdAt: true,
      order: {
        select: {
          orderCode: true,
          status: true,
          approvalStatus: true,
          paymentConfirmed: true,
          amountVnd: true,
          gatewayTxId: true,
          bankReferenceCode: true,
          userId: true,
          user: {
            select: {
              username: true,
              status: true,
              isDefaultPassword: true,
              mustChangePassword: true,
            },
          },
        },
      },
    },
  });

  const stats = statsRows[0] ?? {
    totalOrders: 0,
    waitingPayment: 0,
    enrolledTotal: 0,
    errorsCount: 0,
    emailFailedCount: 0,
    unmatchedInboxCount: 0,
  };

  return NextResponse.json(
    {
      stats,
      pagination: {
        page: safePage,
        pageSize,
        totalCount,
        totalPages,
      },
      orders: orders.map((o) => ({
        id: o.id,
        orderId: o.orderId,
        orderCode: o.order.orderCode,
        orderStatus: o.order.status,
        approvalStatus: o.order.approvalStatus,
        paymentConfirmed: o.order.paymentConfirmed,
        expectedAmountVnd: o.order.amountVnd,
        sheetRow: o.sheetRow,
        formSubmittedAt: o.formSubmittedAt,
        fullName: o.fullName,
        studentCode: o.studentCode,
        email: o.email,
        phone: o.phone,
        major: o.major,
        studentClassName: o.studentClassName,
        registrationConfirmed: o.registrationConfirmed,
        billUrls: splitSafeBillUrls(o.billUrl),
        toeicStatus: o.toeicStatus,
        accountAction: o.accountAction,
        matchedTxId: o.matchedTxId || o.order.gatewayTxId,
        matchedBankRef: o.matchedBankRef || o.order.bankReferenceCode,
        paidAmountVnd: o.paidAmountVnd,
        paidAt: o.paidAt?.toISOString() ?? null,
        enrolledAt: o.enrolledAt?.toISOString() ?? null,
        paymentEmailStatus: o.paymentEmailStatus,
        paymentEmailSentAt: o.paymentEmailSentAt?.toISOString() ?? null,
        paymentEmailError: o.paymentEmailError,
        resultEmailStatus: o.resultEmailStatus,
        resultEmailSentAt: o.resultEmailSentAt?.toISOString() ?? null,
        resultEmailError: o.resultEmailError,
        lastError: o.lastError,
        rawSheetStatus: o.rawSheetStatus,
        formResubmitCount: o.formResubmitCount,
        linkedUsername: o.order.user?.username ?? null,
        linkedUserStatus: o.order.user?.status ?? null,
        canResetAndResendCredentials: Boolean(
          o.accountAction === "CREATED_NEW" &&
            o.order.user?.isDefaultPassword &&
            o.order.user?.mustChangePassword
        ),
        createdAt: o.createdAt.toISOString(),
      })),
      inbox: inboxRows.map((row) => ({
        id: row.id,
        gatewayTxId: row.gatewayTxId,
        bankReferenceCode: row.bankReferenceCode,
        transferAmount: row.transferAmount,
        orderCodeToken: row.orderCodeToken,
        studentCodeHint: row.studentCodeHint,
        transferContent: row.transferContent,
        transactionDate: row.transactionDate,
        gateway: row.gateway,
        status: row.status,
        matchedOrderCode: row.matchedOrderCode,
        note: row.note,
        reconciledAt: row.reconciledAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

const patchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve_manual"),
    orderId: z.string().trim().min(1),
    manualNote: z.string().trim().max(300).optional(),
    linkInboxTxId: z.string().trim().optional(),
  }),
  z.object({
    action: z.literal("resend_email"),
    orderId: z.string().trim().min(1),
    kind: z.enum(["payment", "result"]),
  }),
  z.object({
    action: z.literal("update_email"),
    orderId: z.string().trim().min(1),
    newEmail: z.string().trim().min(5).max(120),
  }),
  z.object({
    action: z.literal("dismiss_inbox_tx"),
    inboxId: z.string().trim().min(1),
    note: z.string().trim().max(300).optional(),
  }),
]);

export async function PATCH(request: NextRequest) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Yêu cầu không hợp lệ." },
      { status: 400 }
    );
  }

  try {
    if (parsed.data.action === "dismiss_inbox_tx") {
      const updated = await prisma.sePayPaymentInbox.update({
        where: { id: parsed.data.inboxId },
        data: {
          status: "IGNORED_MANUAL",
          note: parsed.data.note || "Admin đã kiểm tra và đánh dấu bỏ qua.",
          reconciledAt: new Date(),
        },
        select: { id: true, gatewayTxId: true, status: true },
      });
      const bellSummary = await getLiveBellWorkSummary(
        guard.user.id,
        guard.user.role
      );
      return NextResponse.json({
        ok: true,
        inbox: updated,
        bellSummary,
        message: `Đã đánh dấu bỏ qua giao dịch ${updated.gatewayTxId}.`,
      });
    }

    if (parsed.data.action === "update_email") {
      const emailCheck = validateAllowedGoogleFormEmail(parsed.data.newEmail);
      if (!emailCheck.ok) {
        return NextResponse.json(
          { error: emailCheck.error || "Gmail mới không hợp lệ." },
          { status: 400 }
        );
      }
      const cleanEmail = normalizeOptionalEmail(emailCheck.value);
      if (!cleanEmail) {
        return NextResponse.json({ error: "Gmail mới không hợp lệ." }, { status: 400 });
      }

      const order = await prisma.classMaterialOrder.findUnique({
        where: { id: parsed.data.orderId },
        include: {
          toeicOrder: true,
          user: { select: { id: true, isDefaultPassword: true, mustChangePassword: true } },
        },
      });
      if (!order || !order.toeicOrder) {
        return NextResponse.json(
          { error: "Không tìm thấy đơn lớp TOEIC." },
          { status: 404 }
        );
      }

      const newContact = order.toeicOrder.phone
        ? `${order.toeicOrder.phone} · ${cleanEmail}`
        : cleanEmail;

      await prisma.$transaction(async (tx) => {
        await tx.toeicOrder.update({
          where: { id: order.toeicOrder!.id },
          data: { email: cleanEmail },
        });
        await tx.classMaterialOrder.update({
          where: { id: order.id },
          data: { buyerContact: newContact },
        });
        if (
          order.user &&
          order.toeicOrder!.accountAction === "CREATED_NEW" &&
          order.user.isDefaultPassword &&
          order.user.mustChangePassword
        ) {
          await tx.user.update({
            where: { id: order.user.id },
            data: { email: cleanEmail },
          });
        }
      });

      recordAccessLogAsync({
        userId: guard.user.id,
        username: guard.user.username,
        action: "TOEIC_ADMIN_UPDATE_EMAIL",
        detail: `Admin cập nhật Gmail đơn TOEIC ${order.orderCode}`,
        ...extractClientIpInfo(request),
      });

      const bellSummary = await getLiveBellWorkSummary(
        guard.user.id,
        guard.user.role
      );

      return NextResponse.json({
        ok: true,
        email: cleanEmail,
        bellSummary,
        message: `Đã cập nhật Gmail cho đơn ${order.orderCode}. Giờ bạn có thể bấm Gửi lại Gmail.`,
      });
    }

    if (parsed.data.action === "resend_email") {
      const res = await resendToeicOrderEmailForAdmin({
        orderId: parsed.data.orderId,
        kind: parsed.data.kind,
      });
      recordAccessLogAsync({
        userId: guard.user.id,
        username: guard.user.username,
        action: "TOEIC_ADMIN_RESEND_EMAIL",
        detail: `Admin gửi lại Gmail (${parsed.data.kind}) cho đơn TOEIC id=${parsed.data.orderId}: ${res.status}`,
        ...extractClientIpInfo(request),
      });
      const bellSummary = await getLiveBellWorkSummary(
        guard.user.id,
        guard.user.role
      );
      return NextResponse.json({ ...res, bellSummary });
    }

    // action === "approve_manual" (duyệt tay 1 chạm dự phòng của Admin)
    let linkedInbox: {
      id: string;
      gatewayTxId: string;
      bankReferenceCode: string | null;
      transferAmount: number;
    } | null = null;

    if (parsed.data.linkInboxTxId) {
      linkedInbox = await prisma.sePayPaymentInbox.findUnique({
        where: { id: parsed.data.linkInboxTxId },
        select: {
          id: true,
          gatewayTxId: true,
          bankReferenceCode: true,
          transferAmount: true,
        },
      });
      if (!linkedInbox) {
        return NextResponse.json(
          { error: "Không tìm thấy giao dịch SePay cần gắn." },
          { status: 404 }
        );
      }
    }

    const res = await fulfillToeicOrderTransaction({
      orderId: parsed.data.orderId,
      provider: PaymentProvider.MANUAL,
      gatewayTxId: linkedInbox?.gatewayTxId ?? undefined,
      bankReferenceCode: linkedInbox?.bankReferenceCode ?? undefined,
      expectAmountVnd: linkedInbox?.transferAmount ?? undefined,
      reviewerId: guard.user.id,
      manualNote: parsed.data.manualNote || "Admin duyệt tay 1 chạm dự phòng",
    });

    if (linkedInbox) {
      await prisma.sePayPaymentInbox.update({
        where: { id: linkedInbox.id },
        data: {
          status: "MATCHED_TOEIC",
          matchedOrderId: res.orderId,
          matchedOrderCode: res.orderCode,
          note: `Admin gắn thủ công và duyệt đơn ${res.orderCode}`,
          reconciledAt: new Date(),
        },
      });
    }

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "TOEIC_ADMIN_MANUAL_APPROVE",
      detail: `Admin duyệt tay đơn TOEIC ${res.orderCode} -> ${res.toeicStatus}`,
      ...extractClientIpInfo(request),
    });

    const bellSummary = await getLiveBellWorkSummary(
      guard.user.id,
      guard.user.role
    );

    return NextResponse.json({ ...res, bellSummary });
  } catch (err) {
    if (err instanceof ToeicOrderError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
