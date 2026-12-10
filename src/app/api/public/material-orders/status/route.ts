import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { resolveBuyerNameByContact } from "@/lib/batch-access";
import { canUserManageClass } from "@/lib/class-service";
import { maskContact, maskUsername } from "@/lib/mask-pii";
import { verifyOrderStatusToken } from "@/lib/payments/vietqr-sepay";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const orderCode = (searchParams.get("orderCode") || "").trim().toUpperCase();
  const token = (searchParams.get("token") || "").trim();

  if (!orderCode) {
    return NextResponse.json({ error: "Thiếu orderCode." }, { status: 400 });
  }

  const [sessionUser, order] = await Promise.all([
    getCurrentUser().catch(() => null),
    prisma.classMaterialOrder.findUnique({
      where: { orderCode },
      select: {
        orderCode: true,
        orderType: true,
        paymentProvider: true,
        status: true,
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
      },
    }),
  ]);

  if (!order) {
    return NextResponse.json({ error: "Không tìm thấy đơn." }, { status: 404 });
  }

  const isClaimedOrder = order.status === "CONFIRMED" && Boolean(order.userId);
  const hasStaffManageAccess = Boolean(
    sessionUser &&
      (sessionUser.role === "ADMIN" ||
        (sessionUser.role === "TEACHER" &&
          (canUserManageClass(sessionUser, order.class) ||
            (order.extraClass &&
              canUserManageClass(sessionUser, order.extraClass)))))
  );
  const hasSessionAccess =
    hasStaffManageAccess ||
    Boolean(sessionUser && order.userId === sessionUser.id);
  const isAuthorized =
    hasSessionAccess ||
    (!isClaimedOrder && verifyOrderStatusToken(order.orderCode, token));

  if (!isAuthorized) {
    return NextResponse.json({ error: "Không có quyền xem đơn." }, { status: 403 });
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

  return NextResponse.json({
    orderCode: order.orderCode,
    orderType: order.orderType,
    paymentProvider: order.paymentProvider,
    status: order.status,
    paymentConfirmed: order.paymentConfirmed,
    amountVnd: order.amountVnd,
    buyerName: resolvedBuyerName,
    buyerContact: hasSessionAccess ? order.buyerContact : null,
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
