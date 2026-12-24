import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getSessionUserLite } from "@/lib/auth/session";
import { resolveBuyerNameByContact } from "@/lib/batch-queries";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIp } from "@/lib/client-ip";
import { parseBuyerContact } from "@/lib/class-materials";
import { maskContact, maskUsername } from "@/lib/mask-pii";
import { verifyOrderStatusToken } from "@/lib/payments/vietqr-sepay";
import { mapOrderToLookupDisplayStatus } from "@/lib/toeic-order-shared";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

export async function GET(request: Request) {
  const clientIp = extractClientIp(request) || "unknown";
  const burst = consumeLocalMemoryRateLimit({
    key: `order_status_get:${clientIp}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn kiểm tra trạng thái đơn quá nhanh. Vui lòng đợi ít giây.",
      burst.retryAfterSeconds
    );
  }

  const { searchParams } = new URL(request.url);
  const orderCode = (searchParams.get("orderCode") || "").trim().toUpperCase();
  const token = (searchParams.get("token") || "").trim();

  if (!orderCode) {
    return NextResponse.json({ error: "Thiếu orderCode." }, { status: 400 });
  }

  const [sessionUser, order] = await Promise.all([
    getSessionUserLite().catch(() => null),
    prisma.classMaterialOrder.findUnique({
      where: { orderCode },
      select: {
        orderCode: true,
        orderType: true,
        paymentProvider: true,
        status: true,
        approvalStatus: true,
        rejectionReason: true,
        paymentConfirmed: true,
        amountVnd: true,
        buyerName: true,
        buyerContact: true,
        studentCode: true,
        billFileKey: true,
        billFileName: true,
        billUploadedAt: true,
        fulfilledAt: true,
        enrolledAt: true,
        userId: true,
        user: { select: { id: true, username: true, fullName: true, mustChangePassword: true } },
        class: { select: { code: true, name: true, teacherId: true } },
        extraClass: { select: { code: true, name: true, teacherId: true } },
        batch: { select: { code: true, name: true, endsAt: true } },
        extraAttemptGrant: { select: { extraAttempts: true, examId: true } },
        toeicOrder: {
          select: {
            toeicStatus: true,
            paidAt: true,
            enrolledAt: true,
          },
        },
      },
    }),
  ]);

  const isClaimedOrder = Boolean(
    order && order.status === "CONFIRMED" && order.userId
  );
  const hasStaffManageAccess = Boolean(
    order &&
      sessionUser &&
      (sessionUser.role === "ADMIN" ||
        (!order.toeicOrder &&
          sessionUser.role === "TEACHER" &&
          (canUserManageClass(sessionUser, order.class) ||
            (order.extraClass &&
              canUserManageClass(sessionUser, order.extraClass)))))
  );
  const hasSessionAccess =
    hasStaffManageAccess ||
    Boolean(order && sessionUser && order.userId === sessionUser.id);
  const isAuthorized =
    Boolean(order) &&
    (hasSessionAccess ||
      (!isClaimedOrder && verifyOrderStatusToken(order!.orderCode, token)));

  if (!order || !isAuthorized) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn hàng hoặc bạn không có quyền xem đơn này." },
      { status: 403 }
    );
  }

  const canResolveCrossAccountName =
    Boolean(order.userId) || hasStaffManageAccess;
  const resolvedBuyerName = canResolveCrossAccountName
    ? await resolveBuyerNameByContact(prisma, {
        userId: order.userId,
        buyerName: order.buyerName,
        buyerContact: order.buyerContact,
      })
    : order.buyerName;

  const parsedContact = parseBuyerContact(order.buyerContact);
  const hasBill = Boolean(order.billFileKey);
  const billUrl = hasBill
    ? token
      ? `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
          order.orderCode
        )}&token=${encodeURIComponent(token)}`
      : `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
          order.orderCode
        )}`
    : null;

  const { displayStatus, displayMessage } = mapOrderToLookupDisplayStatus({
    orderStatus: order.status,
    approvalStatus: order.approvalStatus,
    paymentConfirmed: order.paymentConfirmed,
    enrolledAt: order.toeicOrder?.enrolledAt ?? order.enrolledAt,
    toeicStatus: order.toeicOrder?.toeicStatus ?? null,
  });

  return NextResponse.json({
    orderCode: order.orderCode,
    isToeicOrder: Boolean(order.toeicOrder),
    toeicStatus: order.toeicOrder?.toeicStatus ?? null,
    displayStatus,
    displayMessage,
    paidAt: order.toeicOrder?.paidAt?.toISOString() ?? null,
    orderType: order.orderType,
    paymentProvider: order.paymentProvider,
    status: order.status,
    approvalStatus: order.approvalStatus,
    rejectionReason: order.rejectionReason ?? null,
    paymentConfirmed: order.paymentConfirmed,
    amountVnd: order.amountVnd,
    buyerName: resolvedBuyerName,
    buyerContact: hasSessionAccess ? order.buyerContact : null,
    buyerPhone: hasSessionAccess ? parsedContact.phone : null,
    buyerEmail: hasSessionAccess ? parsedContact.email : null,
    maskedContact: maskContact(order.buyerContact),
    studentCode: hasSessionAccess ? order.studentCode : null,
    maskedStudentCode: order.studentCode ? maskUsername(order.studentCode) : null,
    hasBill,
    billFileName: order.billFileName,
    billUploadedAt: order.billUploadedAt?.toISOString() ?? null,
    billUrl,
    hasLinkedStudent: Boolean(order.userId),
    linkedUsername: hasSessionAccess
      ? order.user?.username ?? null
      : order.user?.username
      ? maskUsername(order.user.username)
      : null,
    linkedFullName: hasSessionAccess ? order.user?.fullName ?? null : null,
    mustChangePassword: Boolean(order.user?.mustChangePassword),
    fulfilledAt: order.fulfilledAt?.toISOString() ?? null,
    enrolledAt: order.enrolledAt?.toISOString() ?? null,
    classCode: order.class.code,
    extraClassCode: order.extraClass?.code ?? null,
    batchEndsAt: order.batch?.endsAt.toISOString() ?? null,
    extraAttemptsGranted: order.extraAttemptGrant?.extraAttempts ?? 0,
  });
}
