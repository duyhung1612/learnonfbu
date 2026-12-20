import { NextResponse } from "next/server";
import { PaymentProvider, Prisma } from "@prisma/client";
import {
  fulfillOrderTransaction,
  OrderFulfillmentError,
} from "@/lib/batch-access";
import { MomoIpnPayload, verifyMomoIpnSignature } from "@/lib/payments/momo";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `webhook_momo:${ip}`,
    maxRequests: 120,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse("Too many requests", burst.retryAfterSeconds);
  }

  const payload = (await request.json().catch(() => null)) as
    | MomoIpnPayload
    | null;
  if (!payload || typeof payload !== "object") {
    return NextResponse.json(
      { ok: false, approved: false, error: "Payload MoMo IPN không hợp lệ." },
      { status: 400 }
    );
  }

  const sig = verifyMomoIpnSignature(payload);
  if (!sig.ok) {
    recordAccessLogAsync({
      username: "MOMO_IPN",
      action: "MOMO_IPN_REJECTED",
      detail: sig.error || "Invalid MoMo IPN signature",
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      { ok: false, approved: false, error: sig.error || "Invalid signature" },
      { status: 401 }
    );
  }

  const resultCode = Number(payload.resultCode);
  const amount = Number(payload.amount);
  const orderCode = String(payload.orderId || "").trim();

  if (!orderCode || !Number.isFinite(amount) || amount < 1000) {
    return NextResponse.json(
      { ok: false, approved: false, error: "Thiếu orderId hoặc số tiền không hợp lệ." },
      { status: 400 }
    );
  }

  if (resultCode !== 0) {
    recordAccessLogAsync({
      username: "MOMO_IPN",
      action: "MOMO_IPN_FAILED_TX",
      detail: `Đơn ${orderCode}: MoMo trả về resultCode=${resultCode} (${payload.message || ""})`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        ok: false,
        approved: false,
        resultCode,
        error: payload.message || "Giao dịch MoMo chưa thành công.",
      },
      { status: 400 }
    );
  }

  if (
    payload.transId === undefined ||
    payload.transId === null ||
    String(payload.transId).trim() === ""
  ) {
    recordAccessLogAsync({
      username: "MOMO_IPN",
      action: "MOMO_IPN_MISSING_TX_ID",
      detail: `Đơn ${orderCode}: MoMo IPN thiếu mã giao dịch duy nhất (transId).`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        ok: false,
        approved: false,
        error: "MoMo IPN thiếu mã giao dịch duy nhất (transId).",
      },
      { status: 400 }
    );
  }

  const gatewayTxId = `momo:${String(payload.transId).trim()}`;

  try {
    const res = await fulfillOrderTransaction({
      orderCode,
      provider: PaymentProvider.MOMO,
      gatewayTxId,
      gatewayPayload: payload as unknown as Prisma.InputJsonValue,
      expectAmountVnd: amount,
      approvalGranted: false,
    });

    recordAccessLogAsync({
      userId: res.studentId,
      username: res.studentUsername || "MOMO_IPN",
      action: res.alreadyFulfilled
        ? "MOMO_IPN_DUPLICATE"
        : res.pendingApproval
        ? "MOMO_PAYMENT_PENDING_APPROVAL"
        : "MOMO_AUTO_APPROVE",
      detail: `MoMo ${
        res.alreadyFulfilled
          ? "IPN trùng"
          : res.pendingApproval
          ? "ghi nhận đã thanh toán (chờ Admin/giáo viên duyệt mở lớp)"
          : "tự duyệt"
      } đơn ${res.orderCode} (${Math.round(amount)}đ)`,
      ipAddress: ip === "unknown" ? null : ip,
    });

    return NextResponse.json({
      ok: true,
      approved: !res.pendingApproval,
      pendingApproval: res.pendingApproval,
      paymentConfirmed: true,
      alreadyFulfilled: res.alreadyFulfilled,
      orderCode: res.orderCode,
      enrolledClassCodes: res.enrolledClassCodes,
      extraAttemptsGranted: res.extraAttemptsGranted,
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
