import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "@/lib/app-settings";
import {
  extractPhoneFromContact,
  parseBuyerContact,
} from "@/lib/class-materials";
import { extractEmailFromContact } from "@/lib/email-utils";
import {
  maskContact,
  maskDisplayName,
  maskStudentCode,
} from "@/lib/mask-pii";
import {
  buildVietQrImageUrl,
  getVietQrConfig,
  normalizeOrderCodeToken,
  verifyOrderStatusToken,
} from "@/lib/payments/vietqr-sepay";
import { mapOrderToLookupDisplayStatus } from "@/lib/toeic-order-shared";
import { extractClientIp } from "@/lib/client-ip";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const lookupSchema = z.object({
  orderCode: z
    .string()
    .trim()
    .min(5, "Vui lòng nhập mã đơn hàng (VD: FBUT1234A9F2).")
    .max(32),
  verifyContact: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập MSV, Gmail hoặc SĐT bạn đã đăng ký.")
    .max(160),
});

function verifyMatchesOrder(
  order: {
    buyerContact: string;
    studentCode: string | null;
    toeicOrder?: { email: string; phone: string | null; studentCode: string } | null;
  },
  providedRaw: string
): boolean {
  const provided = providedRaw.trim();
  if (!provided) return false;
  const providedLower = provided.toLowerCase();
  const providedUpper = provided.toUpperCase();

  // So khớp MSV
  const msvCandidates = [
    order.studentCode?.trim().toUpperCase(),
    order.toeicOrder?.studentCode?.trim().toUpperCase(),
  ].filter(Boolean) as string[];
  if (msvCandidates.includes(providedUpper)) {
    return true;
  }

  // So khớp Email
  const emailA =
    extractEmailFromContact(order.buyerContact)?.toLowerCase() ||
    order.toeicOrder?.email?.trim().toLowerCase() ||
    null;
  const emailB = extractEmailFromContact(provided)?.toLowerCase() || null;
  if (emailA && emailB && emailA === emailB) {
    return true;
  }
  if (emailA && emailA === providedLower) {
    return true;
  }

  // So khớp SĐT
  const phoneA =
    extractPhoneFromContact(order.buyerContact) ||
    order.toeicOrder?.phone?.replace(/\D/g, "") ||
    null;
  const phoneB = extractPhoneFromContact(provided);
  if (phoneA && phoneB && phoneA === phoneB) {
    return true;
  }

  return false;
}

async function buildMaskedLookupResponse(orderCodeInput: string, verifyFn: (order: {
  orderCode: string;
  buyerContact: string;
  studentCode: string | null;
  toeicOrder: { email: string; phone: string | null; studentCode: string } | null;
}) => boolean) {
  const normalizedCode = normalizeOrderCodeToken(orderCodeInput);
  const [order, settings] = await Promise.all([
    prisma.classMaterialOrder.findFirst({
      where: {
        orderCode: { equals: normalizedCode, mode: "insensitive" },
      },
      select: {
        orderCode: true,
        status: true,
        approvalStatus: true,
        paymentConfirmed: true,
        amountVnd: true,
        buyerName: true,
        buyerContact: true,
        studentCode: true,
        createdAt: true,
        enrolledAt: true,
        fulfilledAt: true,
        class: { select: { code: true, name: true } },
        extraClass: { select: { code: true, name: true } },
        toeicOrder: {
          select: {
            fullName: true,
            studentCode: true,
            email: true,
            phone: true,
            toeicStatus: true,
            paidAt: true,
            enrolledAt: true,
            paidAmountVnd: true,
            paymentEmailStatus: true,
            resultEmailStatus: true,
          },
        },
      },
    }),
    getAppSettings(),
  ]);

  if (!order || !verifyFn(order)) {
    return NextResponse.json(
      {
        error:
          "Không tìm thấy đơn hàng khớp mã đơn và thông tin xác thực (MSV/Gmail/SĐT).",
      },
      { status: 403 }
    );
  }

  const { displayStatus, displayMessage } = mapOrderToLookupDisplayStatus({
    orderStatus: order.status,
    approvalStatus: order.approvalStatus,
    paymentConfirmed: order.paymentConfirmed,
    enrolledAt: order.toeicOrder?.enrolledAt ?? order.enrolledAt,
    toeicStatus: order.toeicOrder?.toeicStatus ?? null,
  });

  const parsedContact = parseBuyerContact(order.buyerContact);
  const maskedContactText = maskContact(
    order.toeicOrder
      ? [order.toeicOrder.phone, order.toeicOrder.email]
          .filter(Boolean)
          .join(" · ")
      : [parsedContact.phone, parsedContact.email].filter(Boolean).join(" · ") ||
          order.buyerContact
  );

  const showPaymentQr =
    displayStatus === "WAITING_PAYMENT" &&
    typeof order.amountVnd === "number" &&
    order.amountVnd > 0;
  const vietQrConfig = showPaymentQr ? getVietQrConfig() : null;
  const vietQrUrl = showPaymentQr
    ? buildVietQrImageUrl({
        amountVnd: order.amountVnd!,
        orderCode: order.orderCode,
      })
    : null;

  return NextResponse.json(
    {
      ok: true,
      order: {
        orderCode: order.orderCode,
        isToeicOrder: Boolean(order.toeicOrder),
        classCode: order.class.code,
        className: order.class.name,
        extraClassCode: order.extraClass?.code ?? null,
        amountVnd: order.amountVnd,
        displayStatus,
        displayMessage,
        toeicStatus: order.toeicOrder?.toeicStatus ?? null,
        maskedBuyerName: maskDisplayName(
          order.toeicOrder?.fullName || order.buyerName
        ),
        maskedStudentCode:
          order.toeicOrder?.studentCode || order.studentCode
            ? maskStudentCode(
                order.toeicOrder?.studentCode || order.studentCode
              )
            : null,
        maskedContact: maskedContactText,
        createdAt: order.createdAt.toISOString(),
        paidAt: order.toeicOrder?.paidAt?.toISOString() ?? null,
        enrolledAt:
          order.toeicOrder?.enrolledAt?.toISOString() ??
          order.enrolledAt?.toISOString() ??
          null,
        vietQrUrl,
        vietQrConfig: vietQrConfig
          ? {
              bankCode: vietQrConfig.bankCode,
              accountNumber: vietQrConfig.accountNumber,
              accountName: vietQrConfig.accountName,
            }
          : null,
      },
      support: {
        zaloPhone: settings.supportZaloPhone,
        messengerUrl: settings.supportMessengerUrl,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * Tra cứu đơn bằng link ký sẵn (gửi trong Gmail): GET /api/public/material-orders/lookup?orderCode=...&token=...
 * Luôn che thông tin cá nhân, không bao giờ trả mật khẩu/raw Gmail/SĐT đầy đủ.
 */
export async function GET(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const burst = consumeLocalMemoryRateLimit({
    key: `order_lookup_get:${ip}`,
    maxRequests: 40,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn tra cứu quá nhanh. Vui lòng đợi ít giây.",
      burst.retryAfterSeconds
    );
  }

  const { searchParams } = new URL(request.url);
  const orderCode = (searchParams.get("orderCode") || "").trim().toUpperCase();
  const token = (searchParams.get("token") || "").trim();
  if (!orderCode || !token) {
    return NextResponse.json(
      { error: "Thiếu mã đơn hoặc mã xác thực tra cứu." },
      { status: 400 }
    );
  }

  return buildMaskedLookupResponse(orderCode, (ord) =>
    verifyOrderStatusToken(ord.orderCode, token)
  );
}

/**
 * Tra cứu thủ công bằng mã đơn + MSV/Gmail/SĐT: POST /api/public/material-orders/lookup
 */
export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const ipLimit = await consumeDistributedRateLimit({
    key: `order_lookup_ip:${ip}`,
    maxRequests: 20,
    windowMs: 10 * 60_000,
  });
  if (!ipLimit.allowed) {
    return burstRateLimitResponse(
      "Bạn tra cứu quá nhiều lần. Vui lòng thử lại sau ít phút.",
      ipLimit.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = lookupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Thông tin tra cứu không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const normalizedCode = normalizeOrderCodeToken(parsed.data.orderCode);
  const codeLimit = await consumeDistributedRateLimit({
    key: `order_lookup_code:${normalizedCode}`,
    maxRequests: 10,
    windowMs: 15 * 60_000,
  });
  if (!codeLimit.allowed) {
    return burstRateLimitResponse(
      "Mã đơn này đang được tra cứu quá nhiều lần. Vui lòng thử lại sau ít phút hoặc nhắn CSKH.",
      codeLimit.retryAfterSeconds
    );
  }

  return buildMaskedLookupResponse(normalizedCode, (ord) =>
    verifyMatchesOrder(ord, parsed.data.verifyContact)
  );
}
