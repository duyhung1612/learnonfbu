import { NextResponse } from "next/server";
import { PaymentProvider, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  findOrderByBankReferenceTx,
  fulfillOrderTransaction,
  OrderFulfillmentError,
} from "@/lib/batch-access";
import {
  extractCandidateOrderTokens,
  normalizeBankReferenceCode,
  normalizeOrderCodeToken,
  verifySePayWebhookSignature,
} from "@/lib/payments/vietqr-sepay";
import {
  extractStudentCodeHintFromContent,
  fulfillToeicOrderTransaction,
  recordSePayPaymentInbox,
  sanitizeSePayRawPayload,
  TOEIC_ORDER_AMOUNT_VND,
  ToeicOrderError,
} from "@/lib/toeic-orders";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

interface SePayWebhookPayload {
  id?: number | string;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  subAccount?: string | null;
  code?: string | null;
  content?: string | null;
  transferType?: string;
  description?: string | null;
  transferAmount?: number | string;
  referenceCode?: string | null;
}

function normalizeAccountDigits(value: string | null | undefined): string {
  return (value || "").trim().replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

function parseSePayBody(rawBody: string, contentType: string | null): SePayWebhookPayload | null {
  const trimmed = rawBody.trim();
  if (!trimmed) return null;
  if ((contentType || "").toLowerCase().includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(rawBody);
    const obj: Record<string, string> = {};
    params.forEach((v, k) => {
      obj[k] = v;
    });
    if (Object.keys(obj).length === 0) return null;
    return obj as unknown as SePayWebhookPayload;
  }
  try {
    return JSON.parse(rawBody) as SePayWebhookPayload;
  } catch {
    return null;
  }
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
  const signatureHeader = request.headers.get("x-sepay-signature");
  const timestampHeader = request.headers.get("x-sepay-timestamp");
  const authorizationHeader = request.headers.get("authorization");
  const apiKeyHeader = request.headers.get("x-api-key");

  const sigVerify = verifySePayWebhookSignature({
    rawBody,
    signatureHeader,
    timestampHeader,
    authorizationHeader,
    apiKeyHeader,
  });

  if (!sigVerify.ok) {
    const authScheme = authorizationHeader
      ? authorizationHeader.trim().split(/\s+/)[0] || "present"
      : "none";
    const diag = `[mode=${sigVerify.mode || "unknown"}, sig=${Boolean(
      signatureHeader
    )}, ts=${Boolean(timestampHeader)}, auth=${authScheme}, apiKey=${Boolean(
      apiKeyHeader
    )}, bodyLen=${rawBody.length}]`;
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_WEBHOOK_REJECTED",
      detail: `${sigVerify.error || "Invalid SePay webhook signature"} ${diag}`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: sigVerify.error || "Unauthorized",
      },
      { status: 401 }
    );
  }

  const payload = parseSePayBody(rawBody, request.headers.get("content-type"));
  if (!payload) {
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_WEBHOOK_BAD_PAYLOAD",
      detail: `Payload webhook không parse được (${rawBody.slice(0, 120)})`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: "Payload JSON không hợp lệ.",
      },
      { status: 400 }
    );
  }

  // Chỉ xử lý giao dịch tiền vào
  if ((payload.transferType || "").toLowerCase() !== "in") {
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_WEBHOOK_IGNORED",
      detail: `Bỏ qua giao dịch transferType=${String(payload.transferType || "unknown")}`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json({
      success: true,
      ok: true,
      approved: false,
      ignored: true,
      reason: "Bỏ qua giao dịch không phải tiền vào.",
    });
  }

  // Kiểm tra đúng số tài khoản nhận nếu đã cấu hình SEPAY_ACCOUNT_NUMBER
  const configuredAccount = normalizeAccountDigits(process.env.SEPAY_ACCOUNT_NUMBER);
  const payloadAccount = normalizeAccountDigits(payload.accountNumber);
  const payloadSubAccount = normalizeAccountDigits(payload.subAccount);
  const accountMatched =
    !configuredAccount ||
    configuredAccount === payloadAccount ||
    (Boolean(payloadSubAccount) && configuredAccount === payloadSubAccount);

  if (!accountMatched) {
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_WEBHOOK_ACCOUNT_MISMATCH",
      detail: `Số TK nhận không khớp cấu hình (nhận=${payloadAccount.slice(0, 4)}***${payloadAccount.slice(-3)})`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: "Số tài khoản nhận trong webhook không khớp cấu hình.",
      },
      { status: 400 }
    );
  }

  const transferAmount = Number(payload.transferAmount);
  if (!Number.isFinite(transferAmount) || transferAmount <= 0) {
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_WEBHOOK_INVALID_AMOUNT",
      detail: `Số tiền chuyển khoản không hợp lệ: ${String(payload.transferAmount ?? "")}`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: "Số tiền chuyển khoản không hợp lệ.",
      },
      { status: 400 }
    );
  }

  if (payload.id === undefined || payload.id === null || String(payload.id).trim() === "") {
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_WEBHOOK_MISSING_TX_ID",
      detail: `Webhook SePay thiếu mã giao dịch duy nhất (id) (${transferAmount}đ).`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: "Webhook SePay thiếu mã giao dịch duy nhất (id).",
      },
      { status: 400 }
    );
  }

  const gatewayTxId = `sepay:${String(payload.id).trim()}`;
  const bankReferenceCode = normalizeBankReferenceCode(payload.referenceCode);
  const transferContentText = [payload.content || "", payload.description || ""]
    .filter(Boolean)
    .join(" ")
    .trim();
  const studentCodeHint = extractStudentCodeHintFromContent(
    payload.content,
    payload.description
  );
  const sanitizedPayload = sanitizeSePayRawPayload(payload);

  const candidateTokens = extractCandidateOrderTokens({
    code: payload.code,
    content: payload.content,
    description: payload.description,
  });
  const normalizedSet = new Set(
    candidateTokens.map((t) => normalizeOrderCodeToken(t))
  );

  // Chặn dùng lại cùng mã giao dịch SePay hoặc cùng mã tham chiếu ngân hàng trước khi đối soát đơn khác
  const [existingByTxId, existingByBankRef] = await Promise.all([
    prisma.classMaterialOrder.findFirst({
      where: { gatewayTxId },
      select: {
        id: true,
        orderCode: true,
        status: true,
        fulfilledAt: true,
        amountVnd: true,
        toeicOrder: { select: { id: true, toeicStatus: true } },
      },
    }),
    bankReferenceCode
      ? findOrderByBankReferenceTx(prisma, bankReferenceCode)
      : Promise.resolve(null),
  ]);

  const existingTxOrder = existingByTxId ?? existingByBankRef;
  if (existingTxOrder) {
    const roundedTransfer = Math.round(transferAmount);
    const sameOrderOnly =
      normalizedSet.size > 0 &&
      Array.from(normalizedSet).every(
        (tok) => tok === normalizeOrderCodeToken(existingTxOrder.orderCode)
      ) &&
      existingTxOrder.status === "CONFIRMED" &&
      Boolean(existingTxOrder.fulfilledAt) &&
      (existingTxOrder.amountVnd === roundedTransfer ||
        (existingByTxId?.toeicOrder?.toeicStatus ===
          "ALREADY_ENROLLED_COMPLETED" &&
          roundedTransfer === TOEIC_ORDER_AMOUNT_VND)) &&
      (!existingByTxId ||
        !existingByBankRef ||
        existingByTxId.id === existingByBankRef.id);

    if (sameOrderOnly) {
      await recordAccessLog({
        username: "SEPAY_WEBHOOK",
        action: "SEPAY_WEBHOOK_DUPLICATE",
        detail: `SePay nhắc lại webhook đơn ${existingTxOrder.orderCode} (${roundedTransfer}đ, tx=${gatewayTxId}${
          bankReferenceCode ? `, ref=${bankReferenceCode}` : ""
        }) — bỏ qua an toàn.`,
        ipAddress: ip === "unknown" ? null : ip,
      });
      return NextResponse.json({
        success: true,
        ok: true,
        approved: true,
        alreadyFulfilled: true,
        orderCode: existingTxOrder.orderCode,
        enrolledClassCodes: [],
        extraAttemptsGranted: 0,
      });
    }

    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_WEBHOOK_TX_REUSED",
      detail: `Chặn dùng lại giao dịch ${gatewayTxId}${
        bankReferenceCode ? ` / ${bankReferenceCode}` : ""
      } (đã duyệt đơn ${existingTxOrder.orderCode}) cho payload [${candidateTokens.join(
        ", "
      )}] (${roundedTransfer}đ).`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: `Mã giao dịch ngân hàng này đã được sử dụng để duyệt đơn ${existingTxOrder.orderCode}, không thể duyệt thêm đơn khác.`,
      },
      { status: 409 }
    );
  }

  if (candidateTokens.length === 0) {
    await recordSePayPaymentInbox({
      gatewayTxId,
      bankReferenceCode,
      accountNumber: payload.accountNumber ?? null,
      transferAmount,
      orderCodeToken: null,
      studentCodeHint,
      transferContent: transferContentText || null,
      transactionDate: payload.transactionDate ?? null,
      gateway: payload.gateway ?? null,
      rawPayload: sanitizedPayload,
      status: "MISSING_CODE",
      note: "Giao dịch tiền vào thiếu hoặc sai định dạng mã đơn FBU/FBUT — lưu để Admin đối soát.",
    });
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_ORDER_NOT_MATCHED",
      detail: `Không tìm thấy mã đơn hợp lệ trong nội dung CK (${transferAmount}đ): ${String(
        payload.content || ""
      ).slice(0, 120)}`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: "Không tìm thấy mã đơn hàng hợp lệ trong nội dung chuyển khoản.",
      },
      { status: 400 }
    );
  }

  // Tìm đơn khớp chuẩn token (cả dạng có '-' lẫn bỏ '-')
  const pendingOrAll = await prisma.classMaterialOrder.findMany({
    where: {
      OR: candidateTokens.map((tok) => ({
        orderCode: { equals: tok, mode: "insensitive" },
      })),
    },
    select: {
      id: true,
      orderCode: true,
      status: true,
      amountVnd: true,
      fulfilledAt: true,
      toeicOrder: {
        select: { id: true, toeicStatus: true },
      },
    },
    take: 10,
  });

  const exactMatches = pendingOrAll.filter((o) =>
    normalizedSet.has(normalizeOrderCodeToken(o.orderCode))
  );

  const directCodeToken = payload.code
    ? normalizeOrderCodeToken(payload.code)
    : "";
  let scopedMatches = exactMatches;
  if (directCodeToken.length >= 6 && exactMatches.length > 0) {
    const directMatches = exactMatches.filter(
      (o) => normalizeOrderCodeToken(o.orderCode) === directCodeToken
    );
    if (directMatches.length === 0) {
      await recordSePayPaymentInbox({
        gatewayTxId,
        bankReferenceCode,
        accountNumber: payload.accountNumber ?? null,
        transferAmount,
        orderCodeToken: directCodeToken,
        studentCodeHint,
        transferContent: transferContentText || null,
        transactionDate: payload.transactionDate ?? null,
        gateway: payload.gateway ?? null,
        rawPayload: sanitizedPayload,
        status: "AMBIGUOUS",
        note: `payload.code=${payload.code} không khớp mã đơn [${exactMatches
          .map((o) => o.orderCode)
          .join(", ")}]`,
      });
      await recordAccessLog({
        username: "SEPAY_WEBHOOK",
        action: "SEPAY_AMBIGUOUS_ORDER",
        detail: `SePay payload.code=${payload.code} không khớp mã đơn tìm thấy [${exactMatches
          .map((o) => o.orderCode)
          .join(", ")}] -> TỪ CHỐI tự duyệt.`,
        ipAddress: ip === "unknown" ? null : ip,
      });
      return NextResponse.json(
        {
          success: false,
          ok: false,
          approved: false,
          error: "Mã đơn trong giao dịch không đồng nhất, từ chối tự duyệt.",
        },
        { status: 400 }
      );
    }
    scopedMatches = directMatches;
  }

  if (scopedMatches.length > 1) {
    await recordSePayPaymentInbox({
      gatewayTxId,
      bankReferenceCode,
      accountNumber: payload.accountNumber ?? null,
      transferAmount,
      orderCodeToken: candidateTokens[0] ?? null,
      studentCodeHint,
      transferContent: transferContentText || null,
      transactionDate: payload.transactionDate ?? null,
      gateway: payload.gateway ?? null,
      rawPayload: sanitizedPayload,
      status: "AMBIGUOUS",
      note: `Chứa nhiều mã đơn [${scopedMatches
        .map((o) => o.orderCode)
        .join(", ")}]`,
    });
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_AMBIGUOUS_ORDER",
      detail: `Nội dung CK (${transferAmount}đ) chứa nhiều mã đơn [${scopedMatches
        .map((o) => o.orderCode)
        .join(", ")}] -> TỪ CHỐI tự duyệt.`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: "Nội dung chuyển khoản chứa nhiều mã đơn hàng, từ chối tự duyệt.",
      },
      { status: 400 }
    );
  }

  const matchedOrder = scopedMatches[0] ?? null;

  if (!matchedOrder) {
    await recordSePayPaymentInbox({
      gatewayTxId,
      bankReferenceCode,
      accountNumber: payload.accountNumber ?? null,
      transferAmount,
      orderCodeToken: candidateTokens[0] ?? null,
      studentCodeHint,
      transferContent: transferContentText || null,
      transactionDate: payload.transactionDate ?? null,
      gateway: payload.gateway ?? null,
      rawPayload: sanitizedPayload,
      status: "UNMATCHED_ORDER",
      note: `Không tìm thấy đơn khớp [${candidateTokens.join(", ")}] (có thể tiền vào trước khi Form xử lý xong).`,
    });
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "TOEIC_SEPAY_UNMATCHED_INBOX",
      detail: `SePay chuyển ${transferAmount}đ với token [${candidateTokens.join(
        ", "
      )}] nhưng chưa khớp đơn nào — đã lưu sổ đối soát.`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: "Không tìm thấy đơn hàng khớp mã chuyển khoản.",
      },
      { status: 404 }
    );
  }

  // ---- NHÁNH RIÊNG CHO ĐƠN LỚP TOEIC 30.000Đ ----
  if (matchedOrder.toeicOrder) {
    const isAlreadyInClassZeroFee =
      matchedOrder.toeicOrder.toeicStatus === "ALREADY_ENROLLED_COMPLETED" &&
      matchedOrder.amountVnd === 0;

    if (
      !Number.isInteger(transferAmount) ||
      transferAmount !== TOEIC_ORDER_AMOUNT_VND
    ) {
      const wrongAmtMsg = `Đơn TOEIC ${matchedOrder.orderCode}: nhận ${Math.round(
        transferAmount
      )}đ nhưng yêu cầu đúng ${TOEIC_ORDER_AMOUNT_VND.toLocaleString(
        "vi-VN"
      )}đ -> KHÔNG tự duyệt.`;

      await recordSePayPaymentInbox({
        gatewayTxId,
        bankReferenceCode,
        accountNumber: payload.accountNumber ?? null,
        transferAmount,
        orderCodeToken: matchedOrder.orderCode,
        studentCodeHint,
        transferContent: transferContentText || null,
        transactionDate: payload.transactionDate ?? null,
        gateway: payload.gateway ?? null,
        rawPayload: sanitizedPayload,
        status: "WRONG_AMOUNT",
        matchedOrderId: matchedOrder.id,
        matchedOrderCode: matchedOrder.orderCode,
        note: wrongAmtMsg,
      });

      // Chỉ cập nhật sang WRONG_AMOUNT nếu đơn chưa được duyệt hoàn tất
      if (!matchedOrder.fulfilledAt) {
        await prisma.toeicOrder.update({
          where: { id: matchedOrder.toeicOrder.id },
          data: {
            toeicStatus: "WRONG_AMOUNT",
            matchedTxId: gatewayTxId,
            matchedBankRef: bankReferenceCode,
            paidAmountVnd: Math.round(transferAmount),
            paidAt: new Date(),
            lastError: wrongAmtMsg,
          },
        });
      }

      await recordAccessLog({
        username: "SEPAY_WEBHOOK",
        action: "TOEIC_SEPAY_WRONG_AMOUNT",
        detail: wrongAmtMsg,
        ipAddress: ip === "unknown" ? null : ip,
      });
      return NextResponse.json(
        {
          success: false,
          ok: false,
          approved: false,
          error: wrongAmtMsg,
        },
        { status: 400 }
      );
    }

    if (!isAlreadyInClassZeroFee && matchedOrder.amountVnd !== TOEIC_ORDER_AMOUNT_VND) {
      return NextResponse.json(
        {
          success: false,
          ok: false,
          approved: false,
          error: `Đơn TOEIC ${matchedOrder.orderCode} có cấu hình số tiền không khớp 30.000đ, từ chối tự duyệt.`,
        },
        { status: 400 }
      );
    }

    try {
      const toeicResult = await fulfillToeicOrderTransaction({
        orderId: matchedOrder.id,
        provider: PaymentProvider.SEPAY_VIETQR,
        gatewayTxId,
        bankReferenceCode,
        gatewayPayload: sanitizedPayload,
        expectAmountVnd: transferAmount,
      });

      await recordSePayPaymentInbox({
        gatewayTxId,
        bankReferenceCode,
        accountNumber: payload.accountNumber ?? null,
        transferAmount,
        orderCodeToken: matchedOrder.orderCode,
        studentCodeHint,
        transferContent: transferContentText || null,
        transactionDate: payload.transactionDate ?? null,
        gateway: payload.gateway ?? null,
        rawPayload: sanitizedPayload,
        status: "MATCHED_TOEIC",
        matchedOrderId: matchedOrder.id,
        matchedOrderCode: matchedOrder.orderCode,
        note: toeicResult.message,
        reconciledAt: new Date(),
      });

      await recordAccessLog({
        userId: toeicResult.studentId,
        username: toeicResult.studentUsername || "SEPAY_WEBHOOK",
        action: toeicResult.alreadyFulfilled
          ? "SEPAY_WEBHOOK_DUPLICATE"
          : toeicResult.toeicStatus === "ENROLLED_NEW_ACCOUNT"
          ? "TOEIC_SEPAY_AUTO_ENROLL_NEW"
          : toeicResult.toeicStatus === "ENROLLED_EXISTING_ACCOUNT"
          ? "TOEIC_SEPAY_AUTO_ENROLL_EXISTING"
          : toeicResult.toeicStatus === "ALREADY_ENROLLED_COMPLETED"
          ? "TOEIC_SEPAY_ALREADY_ENROLLED"
          : "TOEIC_SEPAY_NEEDS_SUPPORT",
        detail: `TOEIC ${matchedOrder.orderCode} (${transferAmount}đ, tx=${gatewayTxId}): ${toeicResult.toeicStatus}`,
        ipAddress: ip === "unknown" ? null : ip,
      });

      return NextResponse.json({
        success: true,
        ok: true,
        isToeicOrder: true,
        approved: toeicResult.toeicStatus !== "NEEDS_SUPPORT",
        paymentConfirmed: true,
        alreadyFulfilled: toeicResult.alreadyFulfilled,
        orderCode: toeicResult.orderCode,
        toeicStatus: toeicResult.toeicStatus,
        emailDelivered: toeicResult.emailDelivered,
        message: toeicResult.message,
      });
    } catch (err) {
      if (err instanceof ToeicOrderError) {
        await recordSePayPaymentInbox({
          gatewayTxId,
          bankReferenceCode,
          accountNumber: payload.accountNumber ?? null,
          transferAmount,
          orderCodeToken: matchedOrder.orderCode,
          studentCodeHint,
          transferContent: transferContentText || null,
          transactionDate: payload.transactionDate ?? null,
          gateway: payload.gateway ?? null,
          rawPayload: sanitizedPayload,
          status: "PROCESSING_ERROR",
          matchedOrderId: matchedOrder.id,
          matchedOrderCode: matchedOrder.orderCode,
          note: err.message,
        });
        await recordAccessLog({
          username: "SEPAY_WEBHOOK",
          action: "SEPAY_WEBHOOK_FULFILL_ERROR",
          detail: `TOEIC ${matchedOrder.orderCode}: ${err.message}`,
          ipAddress: ip === "unknown" ? null : ip,
        });
        return NextResponse.json(
          { success: false, ok: false, approved: false, error: err.message },
          { status: err.status }
        );
      }
      throw err;
    }
  }

  // ---- NHÁNH CŨ CHO ĐƠN MUA LỚP THƯỜNG (20.000đ) — GIỮ NGUYÊN 100% ----
  // Kiểm tra chính xác số tiền đơn hàng trước khi mở gói
  if (
    matchedOrder.amountVnd === null ||
    matchedOrder.amountVnd <= 0 ||
    !Number.isInteger(transferAmount) ||
    transferAmount !== matchedOrder.amountVnd
  ) {
    await recordSePayPaymentInbox({
      gatewayTxId,
      bankReferenceCode,
      accountNumber: payload.accountNumber ?? null,
      transferAmount,
      orderCodeToken: matchedOrder.orderCode,
      studentCodeHint,
      transferContent: transferContentText || null,
      transactionDate: payload.transactionDate ?? null,
      gateway: payload.gateway ?? null,
      rawPayload: sanitizedPayload,
      status: "WRONG_AMOUNT",
      matchedOrderId: matchedOrder.id,
      matchedOrderCode: matchedOrder.orderCode,
      note: `Nhận ${Math.round(transferAmount)}đ nhưng giá đơn thường là ${
        matchedOrder.amountVnd ?? 0
      }đ.`,
    });
    await recordAccessLog({
      username: "SEPAY_WEBHOOK",
      action: "SEPAY_AMOUNT_MISMATCH",
      detail: `Đơn ${matchedOrder.orderCode}: nhận ${transferAmount}đ nhưng giá đơn là ${matchedOrder.amountVnd ?? 0}đ -> TỪ CHỐI tự duyệt.`,
      ipAddress: ip === "unknown" ? null : ip,
    });
    return NextResponse.json(
      {
        success: false,
        ok: false,
        approved: false,
        error: `Số tiền chuyển khoản (${Math.round(
          transferAmount
        )}đ) không khớp số tiền đơn (${matchedOrder.amountVnd ?? 0}đ).`,
      },
      { status: 400 }
    );
  }

  try {
    const result = await fulfillOrderTransaction({
      orderId: matchedOrder.id,
      provider: PaymentProvider.SEPAY_VIETQR,
      gatewayTxId,
      bankReferenceCode,
      gatewayPayload: payload as unknown as Prisma.InputJsonValue,
      expectAmountVnd: transferAmount,
      approvalGranted: true,
    });

    await recordAccessLog({
      userId: result.studentId,
      username: result.studentUsername || "SEPAY_WEBHOOK",
      action: result.alreadyFulfilled
        ? "SEPAY_WEBHOOK_DUPLICATE"
        : result.pendingApproval
        ? "SEPAY_PAYMENT_PENDING_APPROVAL"
        : "SEPAY_AUTO_APPROVE",
      detail: `SePay ${
        result.alreadyFulfilled
          ? "nhắc lại"
          : result.pendingApproval
          ? "ghi nhận đã thanh toán (chờ Admin/giảng viên duyệt mở lớp)"
          : "tự duyệt"
      } đơn ${result.orderCode} (${Math.round(transferAmount)}đ) [${
        sigVerify.mode || "verified"
      }]`,
      ipAddress: ip === "unknown" ? null : ip,
    });

    return NextResponse.json({
      success: true,
      ok: true,
      approved: !result.pendingApproval,
      pendingApproval: result.pendingApproval,
      paymentConfirmed: true,
      alreadyFulfilled: result.alreadyFulfilled,
      orderCode: result.orderCode,
      enrolledClassCodes: result.enrolledClassCodes,
      extraAttemptsGranted: result.extraAttemptsGranted,
    });
  } catch (err) {
    if (err instanceof OrderFulfillmentError) {
      await recordAccessLog({
        username: "SEPAY_WEBHOOK",
        action: "SEPAY_WEBHOOK_FULFILL_ERROR",
        detail: `Đơn ${matchedOrder.orderCode}: ${err.message}`,
        ipAddress: ip === "unknown" ? null : ip,
      });
      return NextResponse.json(
        { success: false, ok: false, approved: false, error: err.message },
        { status: err.status }
      );
    }
    throw err;
  }
}
