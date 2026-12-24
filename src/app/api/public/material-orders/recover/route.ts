import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "@/lib/app-settings";
import { maskContact } from "@/lib/mask-pii";
import {
  extractPhoneFromContact,
  parseBuyerContact,
} from "@/lib/class-materials";
import { extractEmailFromContact } from "@/lib/email-utils";
import { getMomoConfig } from "@/lib/payments/momo";
import {
  buildVietQrImageUrl,
  createOrderStatusToken,
  getVietQrConfig,
  normalizeOrderCodeToken,
} from "@/lib/payments/vietqr-sepay";
import { extractClientIp } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const recoverOrderSchema = z.object({
  orderCode: z
    .string()
    .trim()
    .min(6, "Vui lòng nhập mã đơn hàng (ví dụ: FBU3A9F12).")
    .max(24),
  buyerContact: z
    .string()
    .trim()
    .min(4, "Vui lòng nhập đúng Email hoặc SĐT/Zalo bạn đã điền cho đơn hàng.")
    .max(180),
});

function contactsMatch(stored: string, provided: string): boolean {
  const cleanStored = stored.trim();
  const cleanProvided = provided.trim();
  if (!cleanStored || cleanStored === "Bổ sung sau thanh toán") {
    return false;
  }

  const emailA = extractEmailFromContact(cleanStored);
  const emailB = extractEmailFromContact(cleanProvided);
  if (emailA && emailB && emailA === emailB) {
    return true;
  }

  const phoneA = extractPhoneFromContact(cleanStored);
  const phoneB = extractPhoneFromContact(cleanProvided);
  if (phoneA && phoneB && phoneA === phoneB) {
    return true;
  }

  const digitsA = cleanStored.replace(/[^\d]/g, "");
  const digitsB = cleanProvided.replace(/[^\d]/g, "");
  if (digitsA.length >= 8 && digitsA === digitsB) {
    return true;
  }

  return cleanStored.toLowerCase() === cleanProvided.toLowerCase();
}

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const ipLimit = await consumeDistributedRateLimit({
    key: `recover_order_ip:${ip}`,
    maxRequests: 10,
    windowMs: 10 * 60_000,
  });
  if (!ipLimit.allowed) {
    return burstRateLimitResponse(
      "Bạn tra cứu đơn quá nhiều lần. Vui lòng thử lại sau ít phút.",
      ipLimit.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = recoverOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thông tin tra cứu không hợp lệ." },
      { status: 400 }
    );
  }

  const normalizedCode = normalizeOrderCodeToken(parsed.data.orderCode);
  const codeLimit = await consumeDistributedRateLimit({
    key: `recover_order_code:${normalizedCode}`,
    maxRequests: 6,
    windowMs: 15 * 60_000,
  });
  if (!codeLimit.allowed) {
    return burstRateLimitResponse(
      "Mã đơn này đang bị tra cứu quá nhiều lần. Vui lòng thử lại sau ít phút hoặc nhắn CSKH.",
      codeLimit.retryAfterSeconds
    );
  }

  const [order, settings] = await Promise.all([
    prisma.classMaterialOrder.findFirst({
      where: {
        orderCode: {
          equals: normalizedCode,
          mode: "insensitive",
        },
      },
      include: {
        class: {
          select: {
            code: true,
            name: true,
            materialPaymentNote: true,
          },
        },
        extraClass: {
          select: { code: true, name: true },
        },
        batch: {
          select: { name: true, endsAt: true },
        },
        user: {
          select: { id: true, username: true },
        },
        toeicOrder: {
          select: { id: true, toeicStatus: true },
        },
      },
    }),
    getAppSettings(),
  ]);

  if (
    !order ||
    order.buyerContact === "Bổ sung sau thanh toán" ||
    !contactsMatch(order.buyerContact, parsed.data.buyerContact)
  ) {
    return NextResponse.json(
      {
        error:
          "Mã đơn hàng hoặc email/SĐT xác nhận không khớp, hoặc đơn chưa đủ điều kiện khôi phục.",
      },
      { status: 403 }
    );
  }

  if (order.toeicOrder) {
    return NextResponse.json(
      {
        error:
          "Đây là đơn lớp TOEIC riêng. Vui lòng mở trang Tra cứu đơn (/tra-cuu-don) để xem trạng thái chờ thanh toán / đã thanh toán / đã vào lớp / lỗi CSKH.",
        isToeicOrder: true,
        lookupUrl: `/tra-cuu-don?orderCode=${encodeURIComponent(order.orderCode)}`,
      },
      { status: 409 }
    );
  }

  if (order.status === "CANCELLED") {
    return NextResponse.json(
      { error: "Đơn hàng này không còn hiệu lực để khôi phục." },
      { status: 409 }
    );
  }

  if (order.userId && order.user) {
    return NextResponse.json(
      {
        error:
          "Đơn hàng này đã được gắn vào tài khoản trước đó. Vui lòng vào trang Đăng nhập để học ngay.",
        alreadyClaimed: true,
      },
      { status: 409 }
    );
  }

  const vietQrConfig = getVietQrConfig();
  const vietQrUrl =
    order.amountVnd && order.amountVnd > 0
      ? buildVietQrImageUrl({
          amountVnd: order.amountVnd,
          orderCode: order.orderCode,
        })
      : null;

  const statusToken = createOrderStatusToken(order.orderCode);
  const parsedContact = parseBuyerContact(order.buyerContact);
  return NextResponse.json({
    ok: true,
    order: {
      orderCode: order.orderCode,
      orderType: order.orderType,
      status: order.status,
      classCode: order.class.code,
      className: order.class.name,
      extraClassCode: order.extraClass?.code ?? null,
      extraClassName: order.extraClass?.name ?? null,
      buyerName: order.buyerName,
      buyerContact: order.buyerContact,
      buyerPhone: parsedContact.phone,
      buyerEmail: parsedContact.email,
      maskedContact: maskContact(order.buyerContact),
      studentCode: null,
      amountVnd: order.amountVnd,
      batchName: order.batch?.name ?? null,
      batchEndsAt: order.batch?.endsAt.toISOString() ?? null,
      hasLinkedStudent: false,
      hasBill: Boolean(order.billFileKey),
      billUrl: order.billFileKey
        ? `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
            order.orderCode
          )}&token=${encodeURIComponent(statusToken)}`
        : null,
      paymentNote: order.class.materialPaymentNote || settings.supportBankInfo || null,
    },
    vietQrUrl,
    vietQrConfig: vietQrConfig
      ? {
          bankCode: vietQrConfig.bankCode,
          accountNumber: vietQrConfig.accountNumber,
          accountName: vietQrConfig.accountName,
        }
      : null,
    momoAvailable: Boolean(getMomoConfig()),
    statusToken,
  });
}
