import { NextResponse } from "next/server";
import { PaymentProvider, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  fulfillOrderTransaction,
  OrderFulfillmentError,
} from "@/lib/batch-access";
import {
  extractCandidateOrderTokens,
  normalizeOrderCodeToken,
  verifySePayWebhookSignature,
} from "@/lib/payments/vietqr-sepay";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

interface SePayWebhookPayload {
  id?: number | string;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  code?: string | null;
  content?: string | null;
  transferType?: string;
  description?: string | null;
  transferAmount?: number | string;
  referenceCode?: string | null;
}

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `webhook_sepay:${ip}`,
    maxRequests: 120,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse("Too many requests", burst.retryAfterSeconds);
  }

  const rawBody = await request.text();
  const sigVerify = verifySePayWebhookSignature({
    rawBody,
    signatureHeader: request.headers.get("x-sepay-signature"),
    timestampHeader: request.headers.get("x-sepay-timestamp"),
    authorizationHeader: request.headers.get("authorization"),
    apiKeyHeader: request.headers.get("x-api-key"),
  });

  if (!sigVerify.ok) {
    recordAccessLogAsync({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_WEBHOOK_REJECTED",
      detail: sigVerify.error || "Invalid SePay webhook signature",
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      { ok: false, approved: false, error: sigVerify.error || "Unauthorized" },
      { status: 401 }
    );
  }

  let payload: SePayWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as SePayWebhookPayload;
  } catch {
    return NextResponse.json(
      { ok: false, approved: false, error: "Payload JSON không hợp lệ." },
      { status: 400 }
    );
  }

  // Chỉ xử lý giao dịch tiền vào
  if ((payload.transferType || "").toLowerCase() !== "in") {
    return NextResponse.json({
      ok: true,
      approved: false,
      ignored: true,
      reason: "Bỏ qua giao dịch không phải tiền vào.",
    });
  }

  // Kiểm tra đúng số tài khoản nhận nếu đã cấu hình SEPAY_ACCOUNT_NUMBER
  const configuredAccount = (process.env.SEPAY_ACCOUNT_NUMBER || "")
    .trim()
    .replace(/\s+/g, "");
  const payloadAccount = (payload.accountNumber || "").trim().replace(/\s+/g, "");
  if (configuredAccount && payloadAccount && configuredAccount !== payloadAccount) {
    return NextResponse.json(
      {
        ok: false,
        approved: false,
        error: "Số tài khoản nhận trong webhook không khớp cấu hình.",
      },
      { status: 400 }
    );
  }

  const transferAmount = Number(payload.transferAmount);
  if (!Number.isFinite(transferAmount) || transferAmount <= 0) {
    return NextResponse.json(
      { ok: false, approved: false, error: "Số tiền chuyển khoản không hợp lệ." },
      { status: 400 }
    );
  }

  const candidateTokens = extractCandidateOrderTokens({
    code: payload.code,
    content: payload.content,
    description: payload.description,
  });

  if (candidateTokens.length === 0) {
    recordAccessLogAsync({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_ORDER_NOT_MATCHED",
      detail: `Không tìm thấy mã đơn hợp lệ trong nội dung CK (${transferAmount}đ): ${String(
        payload.content || ""
      ).slice(0, 120)}`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        ok: false,
        approved: false,
        error: "Không tìm thấy mã đơn hàng hợp lệ trong nội dung chuyển khoản.",
      },
      { status: 400 }
    );
  }

  // Tìm đơn đang chờ hoặc đã duyệt khớp chuẩn token (cả dạng có '-' lẫn bỏ '-')
  const pendingOrAll = await prisma.classMaterialOrder.findMany({
    where: {
      OR: candidateTokens.map((tok) => ({
        orderCode: { equals: tok, mode: "insensitive" },
      })),
    },
    select: { id: true, orderCode: true, status: true, amountVnd: true },
    take: 5,
  });

  const normalizedSet = new Set(
    candidateTokens.map((t) => normalizeOrderCodeToken(t))
  );
  const matchedOrder =
    pendingOrAll.find((o) =>
      normalizedSet.has(normalizeOrderCodeToken(o.orderCode))
    ) ?? null;

  if (!matchedOrder) {
    recordAccessLogAsync({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_ORDER_NOT_FOUND",
      detail: `SePay chuyển ${transferAmount}đ với token [${candidateTokens.join(
        ", "
      )}] nhưng không khớp đơn nào.`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        ok: false,
        approved: false,
        error: "Không tìm thấy đơn hàng khớp mã chuyển khoản.",
      },
      { status: 404 }
    );
  }

  // Kiểm tra chính xác số tiền đơn hàng trước khi mở gói
  if (
    matchedOrder.amountVnd === null ||
    Math.round(transferAmount) !== matchedOrder.amountVnd
  ) {
    recordAccessLogAsync({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_AMOUNT_MISMATCH",
      detail: `Đơn ${matchedOrder.orderCode}: nhận ${transferAmount}đ nhưng giá đơn là ${matchedOrder.amountVnd ?? 0}đ -> TỪ CHỐI tự duyệt.`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        ok: false,
        approved: false,
        error: `Số tiền chuyển khoản (${Math.round(
          transferAmount
        )}đ) không khớp số tiền đơn (${matchedOrder.amountVnd ?? 0}đ).`,
      },
      { status: 400 }
    );
  }

  const gatewayTxId = payload.id !== undefined ? `sepay:${String(payload.id)}` : null;

  try {
    const result = await fulfillOrderTransaction({
      orderId: matchedOrder.id,
      provider: PaymentProvider.SEPAY_VIETQR,
      gatewayTxId,
      gatewayPayload: payload as unknown as Prisma.InputJsonValue,
      expectAmountVnd: transferAmount,
    });

    recordAccessLogAsync({
      userId: result.studentId,
      username: result.studentUsername || "SEPAY_WEBHOOK",
      action: result.alreadyFulfilled
        ? "SEPAY_WEBHOOK_DUPLICATE"
        : "SEPAY_AUTO_APPROVE",
      detail: `SePay ${result.alreadyFulfilled ? "nhắc lại" : "tự duyệt"} đơn ${
        result.orderCode
      } (${Math.round(transferAmount)}đ) — Lớp: ${
        result.enrolledClassCodes.join(", ") || "N/A"
      }${result.extraAttemptsGranted > 0 ? ` +${result.extraAttemptsGranted} lượt` : ""}`,
      ipAddress: ip === "unknown" ? null : ip,
    });

    return NextResponse.json({
      ok: true,
      approved: true,
      alreadyFulfilled: result.alreadyFulfilled,
      orderCode: result.orderCode,
      enrolledClassCodes: result.enrolledClassCodes,
      extraAttemptsGranted: result.extraAttemptsGranted,
    });
  } catch (err) {
    if (err instanceof OrderFulfillmentError) {
      return NextResponse.json(
        { ok: false, approved: false, error: err.message },
        { status: err.status }
      );
    }
    throw err;
  }
}
