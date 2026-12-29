import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { normalizeUsername } from "@/lib/auth/password";
import { canUserManageClass } from "@/lib/class-service";
import { formatBuyerContact, parseBuyerContact } from "@/lib/class-materials";
import { verifyOrderStatusToken } from "@/lib/payments/vietqr-sepay";
import {
  guessImageContentType,
  validateUploadedImageFile,
} from "@/lib/image-validation";
import {
  deleteUploadedStorageFile,
  readUploadedSourceFile,
  saveUploadedOrderBillFile,
  StorageUploadError,
} from "@/lib/storage";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function GET(request: Request) {
  const clientIp = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `order_bill_get:${clientIp}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn xem ảnh bill quá nhanh. Vui lòng thử lại sau ít giây.",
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
    getCurrentUser().catch(() => null),
    prisma.classMaterialOrder.findUnique({
      where: { orderCode },
      select: {
        orderCode: true,
        status: true,
        userId: true,
        billFileKey: true,
        billFileName: true,
        billMimeType: true,
        class: { select: { teacherId: true } },
        extraClass: { select: { teacherId: true } },
      },
    }),
  ]);

  const isClaimedOrder = Boolean(
    order && order.status === "CONFIRMED" && order.userId
  );
  const hasValidToken =
    Boolean(order) &&
    !isClaimedOrder &&
    verifyOrderStatusToken(order!.orderCode, token);
  const hasSessionAccess =
    Boolean(order) &&
    Boolean(
      sessionUser &&
        (sessionUser.role === "ADMIN" ||
          (sessionUser.role === "TEACHER" &&
            (canUserManageClass(sessionUser, order!.class) ||
              (order!.extraClass &&
                canUserManageClass(sessionUser, order!.extraClass)))) ||
          (sessionUser.role === "STUDENT" && order!.userId === sessionUser.id))
    );

  if (!order || (!hasValidToken && !hasSessionAccess)) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn hàng hoặc bạn không có quyền xem ảnh bill đơn này." },
      { status: 403 }
    );
  }

  if (!order.billFileKey) {
    return NextResponse.json(
      { error: "Đơn hàng này chưa có ảnh bill chuyển khoản." },
      { status: 404 }
    );
  }

  try {
    const buffer = await readUploadedSourceFile(order.billFileKey);
    const contentType = guessImageContentType(order.billFileName, order.billMimeType);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length),
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("Read order bill error:", err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Không thể đọc ảnh bill từ kho lưu trữ." },
      { status: 404 }
    );
  }
}

export async function POST(request: Request) {
  const clientIp = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `order_bill_upload:${clientIp}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn tải ảnh bill quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  try {
    const formData = await request.formData();
    const orderCode = String(formData.get("orderCode") || "")
      .trim()
      .toUpperCase();
    const statusToken = String(formData.get("statusToken") || "").trim();
    const markPaid = String(formData.get("markPaid") || "").trim() === "true";
    const buyerName = String(formData.get("buyerName") || "").trim().slice(0, 100);
    const buyerContact = String(formData.get("buyerContact") || "").trim().slice(0, 180);
    const studentCodeRaw = String(formData.get("studentCode") || "").trim().slice(0, 30);
    const note = String(formData.get("note") || "").trim().slice(0, 400);
    const file = formData.get("file");

    if (!orderCode || !verifyOrderStatusToken(orderCode, statusToken)) {
      return NextResponse.json(
        { error: "Phiên đơn hàng không hợp lệ hoặc đã hết hạn." },
        { status: 403 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn ảnh bill chuyển khoản (.png, .jpg, .webp)." },
        { status: 400 }
      );
    }

    const [sessionUser, existing] = await Promise.all([
      getCurrentUser().catch(() => null),
      prisma.classMaterialOrder.findUnique({
        where: { orderCode },
        select: {
          id: true,
          orderCode: true,
          status: true,
          userId: true,
          buyerContact: true,
          billFileKey: true,
          class: { select: { id: true, code: true } },
        },
      }),
    ]);
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn hàng." },
        { status: 404 }
      );
    }
    if (existing.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Đơn hàng này đã bị hủy." },
        { status: 409 }
      );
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
              "Đơn hàng này đã được xác nhận và gắn tài khoản. Vui lòng đăng nhập đúng tài khoản để tải ảnh bill.",
          },
          { status: 403 }
        );
      }
    }

    const validated = await validateUploadedImageFile(file);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const savedKey = await saveUploadedOrderBillFile({
      orderCode: existing.orderCode,
      orderId: existing.id,
      classId: existing.class.id,
      classCode: existing.class.code,
      uploadedById: existing.userId ?? sessionUser?.id ?? null,
      uploadedByName: studentCodeRaw
        ? normalizeUsername(studentCodeRaw)
        : buyerName || "GUEST",
      originalName: validated.fileName,
      buffer: validated.buffer,
      contentType: validated.mimeType,
    });

    if (existing.billFileKey && existing.billFileKey !== savedKey) {
      await deleteUploadedStorageFile(existing.billFileKey).catch(() => {});
    }

    const linkedUserId = existing.userId ?? null;
    const normalizedStudentCode = studentCodeRaw
      ? normalizeUsername(studentCodeRaw)
      : null;

    const now = new Date();
    const existingContactParsed = parseBuyerContact(existing.buyerContact);
    const submittedContactParsed = parseBuyerContact(buyerContact);
    const mergedBillContact =
      formatBuyerContact({
        phone: submittedContactParsed.phone || existingContactParsed.phone,
        email: submittedContactParsed.email || existingContactParsed.email,
      }) || buyerContact;

    const updated = await prisma.classMaterialOrder.update({
      where: { id: existing.id },
      data: {
        billFileKey: savedKey,
        billFileName: validated.fileName,
        billMimeType: validated.mimeType,
        billUploadedAt: now,
        ...(markPaid ? { paymentConfirmed: true } : {}),
        ...(buyerName.length >= 2 ? { buyerName } : {}),
        ...(mergedBillContact.length >= 4 ? { buyerContact: mergedBillContact } : {}),
        ...(normalizedStudentCode ? { studentCode: normalizedStudentCode } : {}),
        ...(note ? { note } : {}),
      },
      select: {
        orderCode: true,
        billFileName: true,
        billUploadedAt: true,
        paymentConfirmed: true,
      },
    });

    // Ảnh bill chỉ phục vụ đối soát đơn hàng, không cần xóa cache trang chủ hay danh sách lớp công khai.

    recordAccessLogAsync({
      userId: linkedUserId,
      username: normalizedStudentCode || "GUEST",
      action: "ORDER_BILL_UPLOADED",
      detail: `Tải ảnh bill cho đơn ${existing.orderCode} (${existing.class.code})${
        markPaid ? " [Đã báo CK]" : ""
      }`,
      ipAddress: clientIp === "unknown" ? null : clientIp,
    });

    const billUrl = `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
      existing.orderCode
    )}&token=${encodeURIComponent(statusToken)}&v=${now.getTime()}`;

    return NextResponse.json({
      ok: true,
      hasBill: true,
      billFileName: updated.billFileName,
      billUploadedAt: updated.billUploadedAt?.toISOString() ?? null,
      billUrl,
      paymentConfirmed: updated.paymentConfirmed,
      message: "Đã tải ảnh bill chuyển khoản lên thành công! Giảng viên có thể xem trực tiếp ngay.",
    });
  } catch (err) {
    console.error("Upload order bill error:", err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    const detail =
      err instanceof Error && err.message ? err.message.slice(0, 180) : "";
    return NextResponse.json(
      {
        error: detail
          ? `Không thể tải ảnh bill chuyển khoản lên Google Drive: ${detail}`
          : "Không thể tải ảnh bill chuyển khoản lên Google Drive lúc này.",
      },
      { status: 500 }
    );
  }
}
