import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { normalizeUsername } from "@/lib/auth/password";
import {
  extractEmailFromContact,
  sendOrderConfirmedEmail,
  sendOrderCreatedEmail,
  sendPaymentReceivedPendingApprovalEmail,
} from "@/lib/email";
import { formatBuyerContact, parseBuyerContact } from "@/lib/class-materials";
import { verifyOrderStatusToken } from "@/lib/payments/vietqr-sepay";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const reportTransferSchema = z.object({
  orderCode: z.string().trim().min(1, "Thiếu mã đơn hàng."),
  statusToken: z.string().trim().min(1, "Thiếu mã xác thực đơn hàng."),
  buyerName: z
    .string()
    .trim()
    .min(2, "Vui lòng nhập họ và tên người mua (ít nhất 2 ký tự).")
    .max(100),
  buyerContact: z
    .string()
    .trim()
    .min(4, "Vui lòng nhập SĐT, Zalo hoặc Email liên hệ.")
    .max(180),
  studentCode: z.string().trim().max(30).optional().nullable(),
  note: z.string().trim().max(400).optional().nullable(),
});

export async function POST(request: Request) {
  const clientIp = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `order_report_transfer:${clientIp}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = reportTransferSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thông tin không hợp lệ." },
      { status: 400 }
    );
  }

  const orderCode = parsed.data.orderCode.toUpperCase();
  if (!verifyOrderStatusToken(orderCode, parsed.data.statusToken)) {
    return NextResponse.json(
      { error: "Phiên đơn hàng không hợp lệ hoặc đã hết hạn." },
      { status: 403 }
    );
  }

  const [sessionUser, existing] = await Promise.all([
    getCurrentUser().catch(() => null),
    prisma.classMaterialOrder.findUnique({
      where: { orderCode },
      select: {
        id: true,
        orderCode: true,
        orderType: true,
        amountVnd: true,
        status: true,
        approvalStatus: true,
        userId: true,
        buyerContact: true,
        billFileKey: true,
        user: { select: { username: true } },
        class: { select: { code: true } },
        extraClass: { select: { code: true } },
        batch: { select: { endsAt: true } },
        toeicOrder: { select: { id: true } },
      },
    }),
  ]);
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy đơn hàng." }, { status: 404 });
  }
  if (existing.toeicOrder) {
    return NextResponse.json(
      {
        error:
          "Đơn lớp TOEIC tự động xác nhận qua SePay webhook (30.000đ). Không thể tự báo đã chuyển khoản để đánh dấu thanh toán.",
      },
      { status: 400 }
    );
  }
  if (existing.status === "CANCELLED") {
    return NextResponse.json({ error: "Đơn hàng này đã bị hủy." }, { status: 409 });
  }
  if (existing.status === "CONFIRMED" && existing.userId) {
    const canModifyClaimed = Boolean(
      sessionUser &&
        (sessionUser.id === existing.userId ||
          sessionUser.role === "ADMIN" ||
          sessionUser.role === "TEACHER")
    );
    if (!canModifyClaimed) {
      return NextResponse.json(
        {
          error:
            "Đơn hàng này đã được xác nhận và gắn tài khoản. Vui lòng đăng nhập đúng tài khoản để cập nhật.",
        },
        { status: 403 }
      );
    }
  }

  const normalizedStudentCode = parsed.data.studentCode?.trim()
    ? normalizeUsername(parsed.data.studentCode)
    : null;

  const existingParsedContact = parseBuyerContact(existing.buyerContact);
  const submittedParsedContact = parseBuyerContact(parsed.data.buyerContact);
  const mergedPhone = submittedParsedContact.phone || existingParsedContact.phone;
  const mergedEmail = submittedParsedContact.email || existingParsedContact.email;
  const mergedBuyerContact =
    formatBuyerContact({ phone: mergedPhone, email: mergedEmail }) ||
    parsed.data.buyerContact;

  const linkedUserId = existing.userId ?? null;
  const contactEmail =
    extractEmailFromContact(mergedBuyerContact) ||
    mergedEmail ||
    extractEmailFromContact(existing.buyerContact);
  if (sessionUser && linkedUserId && sessionUser.id === linkedUserId && contactEmail) {
    await prisma.user
      .updateMany({
        where: { id: linkedUserId, email: null },
        data: { email: contactEmail },
      })
      .catch(() => null);
  }

  await prisma.classMaterialOrder.update({
    where: { id: existing.id },
    data: {
      buyerName: parsed.data.buyerName,
      buyerContact: mergedBuyerContact,
      studentCode: normalizedStudentCode,
      note: parsed.data.note?.trim() || null,
      paymentConfirmed: true,
    },
  });

  // Báo đã chuyển khoản chỉ cập nhật trạng thái đơn, không xóa cache trang chủ hay danh sách lớp công khai.

  if (contactEmail) {
    const classesText = existing.extraClass
      ? `${existing.class.code}, ${existing.extraClass.code}`
      : existing.class.code;
    if (existing.status === "CONFIRMED" && existing.approvalStatus === "APPROVED") {
      await sendOrderConfirmedEmail({
        orderId: existing.id,
        orderCode: existing.orderCode,
        orderType: existing.orderType,
        userId: linkedUserId,
        email: contactEmail,
        recipientName: parsed.data.buyerName,
        username: existing.user?.username ?? normalizedStudentCode,
        classNameOrCode: classesText,
        amountVnd: existing.amountVnd,
        expiresAt: existing.batch?.endsAt ?? null,
      }).catch(() => null);
    } else if (existing.status === "CONFIRMED") {
      await sendPaymentReceivedPendingApprovalEmail({
        orderId: existing.id,
        orderCode: existing.orderCode,
        userId: linkedUserId,
        email: contactEmail,
        recipientName: parsed.data.buyerName,
        classNameOrCode: classesText,
        amountVnd: existing.amountVnd,
      }).catch(() => null);
    } else {
      await sendOrderCreatedEmail({
        orderId: existing.id,
        orderCode: existing.orderCode,
        orderType: existing.orderType,
        email: contactEmail,
        recipientName: parsed.data.buyerName,
        classNameOrCode: classesText,
        amountVnd: existing.amountVnd,
        userId: linkedUserId,
      }).catch(() => null);
    }
  }

  recordAccessLogAsync({
    userId: linkedUserId,
    username: normalizedStudentCode || "GUEST",
    action: "ORDER_TRANSFER_REPORTED",
    detail: `Khách báo đã CK đơn ${existing.orderCode} (${existing.class.code}) — ${parsed.data.buyerName}`,
    ipAddress: clientIp === "unknown" ? null : clientIp,
  });

  return NextResponse.json({
    ok: true,
    paymentConfirmed: true,
    hasLinkedStudent: Boolean(linkedUserId),
    message: existing.billFileKey
      ? "Đã gửi thông tin & ảnh bill cho giảng viên kiểm tra. Nếu chuyển đúng QR SePay, hệ thống cũng sẽ tự mở sau vài giây."
      : "Đã ghi nhận xác nhận chuyển khoản của bạn. Bạn có thể đính kèm ảnh bill để giảng viên đối chiếu nhanh hơn.",
  });
}
