import { NextResponse } from "next/server";
import { MaterialOrderStatus, MaterialOrderType, PaymentProvider, Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  extractWebhookSecretFromHeaders,
  safeCompareWebhookSecret,
} from "@/lib/google-form-register";
import { formatBuyerContact } from "@/lib/class-materials";
import {
  buildVietQrImageUrl,
  getVietQrConfig,
} from "@/lib/payments/vietqr-sepay";
import { sendToeicAlreadyEnrolledEmail } from "@/lib/email";
import {
  buildToeicOrderLookupUrl,
  createSpecialToeicOrderTx,
  dispatchToeicPaymentEmail,
  formatBankInfoSummary,
  fulfillToeicOrderTransaction,
  generateToeicOrderCode,
  mergeSafeBillUrls,
  parseToeicFormPayload,
  recordSePayPaymentInbox,
  resolveToeicClass,
  TOEIC_ORDER_AMOUNT_VND,
} from "@/lib/toeic-orders";

const EXISTING_PENDING_RESEND_COOLDOWN_MS = 2 * 60 * 1000;
const EXISTING_PENDING_MAX_RESENDS = 3;
import {
  extractClientIp,
  extractClientIpInfo,
  recordAccessLogAsync,
} from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Endpoint riêng nhận dữ liệu đăng ký lớp TOEIC 30.000đ từ Google Form riêng.
 * Hoàn toàn tách biệt với /api/webhooks/google-form-register (form lớp miễn phí cũ).
 * Bảo vệ bằng biến môi trường TOEIC_FORM_WEBHOOK_SECRET (không fallback, không hard-code).
 */
export async function POST(request: Request) {
  const { ipAddress, xffChain } = extractClientIpInfo(request);
  const ip = extractClientIp(request) || ipAddress || "unknown";

  const expectedSecret =
    process.env.TOEIC_FORM_WEBHOOK_SECRET?.trim().replace(/^["']|["']$/g, "") ||
    "";
  if (!expectedSecret) {
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Chưa cấu hình TOEIC_FORM_WEBHOOK_SECRET trên máy chủ",
        message:
          "Chưa cấu hình biến môi trường TOEIC_FORM_WEBHOOK_SECRET trên máy chủ.",
      },
      { status: 503 }
    );
  }

  const providedSecret = extractWebhookSecretFromHeaders(request.headers);
  if (!safeCompareWebhookSecret(providedSecret, expectedSecret)) {
    const authBurst = await consumeDistributedRateLimit({
      key: `toeic_form_bad_secret:${ip}`,
      maxRequests: 10,
      windowMs: 60_000,
    });
    if (!authBurst.allowed) {
      return burstRateLimitResponse(
        "Quá nhiều lần gửi sai khóa bí mật.",
        authBurst.retryAfterSeconds
      );
    }
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Sai khóa bí mật TOEIC",
        message: "Khóa bí mật không hợp lệ.",
      },
      { status: 401 }
    );
  }

  const [ipBurst, globalMinBurst, globalHourBurst] = await Promise.all([
    consumeDistributedRateLimit({
      key: `toeic_form_ip:${ip}`,
      maxRequests: 25,
      windowMs: 60_000,
    }),
    consumeDistributedRateLimit({
      key: "toeic_form_global_min",
      maxRequests: 35,
      windowMs: 60_000,
    }),
    consumeDistributedRateLimit({
      key: "toeic_form_global_hour",
      maxRequests: 180,
      windowMs: 3600_000,
    }),
  ]);
  if (!ipBurst.allowed || !globalMinBurst.allowed || !globalHourBurst.allowed) {
    const retryAfter = Math.max(
      ipBurst.retryAfterSeconds,
      globalMinBurst.retryAfterSeconds,
      globalHourBurst.retryAfterSeconds
    );
    return burstRateLimitResponse(
      "Hệ thống đang nhận quá nhiều đăng ký TOEIC cùng lúc. Vui lòng thử lại sau ít giây.",
      retryAfter
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Dữ liệu JSON gửi lên không hợp lệ",
        message: "Dữ liệu JSON gửi lên không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const parsed = parseToeicFormPayload(rawBody);
  if (!parsed.ok) {
    const msg = parsed.errors.join(" | ");
    recordAccessLogAsync({
      username: "TOEIC_FORM_WEBHOOK",
      action: "TOEIC_FORM_REJECTED",
      detail: `Từ chối dòng Form TOEIC: ${msg}`,
      ipAddress: ip,
      xffChain,
    });
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: `Lỗi: ${msg}`,
        message: msg,
        errors: parsed.errors,
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const toeicClass = await resolveToeicClass(prisma);
  if (!toeicClass) {
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Chưa tìm thấy lớp TOEIC trên hệ thống",
        message:
          "Chưa tìm thấy lớp học TOEIC trên cơ sở dữ liệu (kiểm tra mã lớp TOEIC hoặc biến TOEIC_CLASS_CODE).",
      },
      { status: 503 }
    );
  }

  try {
    // 1) Chống gửi lặp theo đúng idempotencyKey (dòng Sheet / timestamp)
    const priorByKey = await prisma.toeicOrder.findUnique({
      where: { idempotencyKey: data.idempotencyKey },
      include: { order: { select: { orderCode: true, amountVnd: true } } },
    });
    if (priorByKey) {
      const { absoluteUrl: lookupUrl, path: lookupPath } =
        buildToeicOrderLookupUrl(priorByKey.order.orderCode);
      const vietQrUrl =
        priorByKey.toeicStatus === "WAITING_PAYMENT"
          ? buildVietQrImageUrl({
              amountVnd: TOEIC_ORDER_AMOUNT_VND,
              orderCode: priorByKey.order.orderCode,
            })
          : null;
      return NextResponse.json(
        {
          ok: true,
          deduplicated: true,
          status: priorByKey.toeicStatus,
          orderCode: priorByKey.order.orderCode,
          amountVnd: priorByKey.order.amountVnd,
          vietQrUrl,
          lookupPath,
          lookupUrl,
          sheetStatus:
            priorByKey.rawSheetStatus ||
            `Đã ghi nhận trước đó (${priorByKey.order.orderCode})`,
          message: `Dòng này đã được xử lý trước đó (mã đơn ${priorByKey.order.orderCode}), không tạo trùng đơn và không gửi trùng Gmail.`,
        },
        { status: 200 }
      );
    }

    // 2) Khóa theo MSV để xử lý chống trùng khi sinh viên bấm gửi Form nhiều lần cùng lúc
    const txOutcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`toeic_msv:${data.studentCode.toUpperCase()}`}))`;

      // Kiểm tra lại idempotencyKey trong transaction
      const racedKey = await tx.toeicOrder.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
        include: { order: { select: { orderCode: true, amountVnd: true } } },
      });
      if (racedKey) {
        return {
          kind: "DEDUP_KEY" as const,
          orderId: racedKey.orderId,
          orderCode: racedKey.order.orderCode,
          toeicStatus: racedKey.toeicStatus,
          amountVnd: racedKey.order.amountVnd,
        };
      }

      // Kiểm tra sinh viên đã có đơn TOEIC trước đó hay chưa
      const existingToeicForMsv = await tx.toeicOrder.findFirst({
        where: {
          studentCode: data.studentCode,
          order: { status: { not: MaterialOrderStatus.CANCELLED } },
        },
        orderBy: { createdAt: "desc" },
        include: { order: { select: { id: true, orderCode: true, amountVnd: true, status: true } } },
      });

      if (existingToeicForMsv) {
        const emailChanged =
          existingToeicForMsv.email.trim().toLowerCase() !==
          data.email.trim().toLowerCase();
        const nextResubmitCount = existingToeicForMsv.formResubmitCount + 1;
        const mergedBillUrl = data.billUrl
          ? mergeSafeBillUrls(existingToeicForMsv.billUrl, data.billUrl)
          : existingToeicForMsv.billUrl;
        const billAdded = Boolean(
          data.billUrl && mergedBillUrl !== existingToeicForMsv.billUrl
        );
        const isCompleted =
          existingToeicForMsv.toeicStatus === "ENROLLED_NEW_ACCOUNT" ||
          existingToeicForMsv.toeicStatus === "ENROLLED_EXISTING_ACCOUNT" ||
          existingToeicForMsv.toeicStatus === "ALREADY_ENROLLED_COMPLETED" ||
          existingToeicForMsv.toeicStatus === "EMAIL_FAILED";

        await tx.toeicOrder.update({
          where: { id: existingToeicForMsv.id },
          data: {
            formResubmitCount: { increment: 1 },
            ...(billAdded ? { billUrl: mergedBillUrl } : {}),
            ...(data.phone && !existingToeicForMsv.phone && !emailChanged
              ? { phone: data.phone }
              : {}),
            rawSheetStatus: emailChanged
              ? `Gửi lại Form lần ${nextResubmitCount} với Gmail khác (giữ nguyên đơn ${
                  existingToeicForMsv.order.orderCode
                }${billAdded ? ", đã lưu link ảnh bill" : ""})`
              : `Gửi lại Form lần ${nextResubmitCount}${
                  billAdded ? " (đã bổ sung link ảnh bill)" : ""
                }`,
          },
        });

        return {
          kind: isCompleted
            ? ("EXISTING_COMPLETED" as const)
            : ("EXISTING_PENDING" as const),
          orderId: existingToeicForMsv.order.id,
          orderCode: existingToeicForMsv.order.orderCode,
          toeicStatus: existingToeicForMsv.toeicStatus,
          amountVnd: existingToeicForMsv.order.amountVnd,
          emailChanged,
          existingEmail: existingToeicForMsv.email,
          existingFullName: existingToeicForMsv.fullName,
          paymentEmailSentAt: existingToeicForMsv.paymentEmailSentAt,
          nextResubmitCount,
          billAdded,
        };
      }

      // Sinh mã đơn duy nhất gắn với MSV
      let orderCode = "";
      for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = generateToeicOrderCode(data.studentCode);
        const dup = await tx.classMaterialOrder.findUnique({
          where: { orderCode: candidate },
          select: { id: true },
        });
        if (!dup) {
          orderCode = candidate;
          break;
        }
      }
      if (!orderCode) {
        throw new Error("ORDER_CODE_COLLISION");
      }

      // Kiểm tra tài khoản MSV hiện có trên hệ thống
      const existingUser = await tx.user.findFirst({
        where: { username: { equals: data.studentCode, mode: "insensitive" } },
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          role: true,
          status: true,
          enrollments: {
            where: { classId: toeicClass.id },
            select: { approvalStatus: true, approvedAt: true },
          },
        },
      });

      if (existingUser) {
        if (existingUser.role !== Role.STUDENT) {
          const special = await createSpecialToeicOrderTx({
            tx,
            classId: toeicClass.id,
            parsed: data,
            orderCode,
            toeicStatus: "NEEDS_SUPPORT",
            accountAction: "ACCOUNT_LOCKED",
            lastError:
              "MSV trùng tài khoản Giảng viên/Admin trên hệ thống — cần Admin kiểm tra, không tự duyệt.",
            amountVnd: TOEIC_ORDER_AMOUNT_VND,
            orderStatus: MaterialOrderStatus.PENDING,
            approvalStatus: "PENDING",
            ipAddress: ip,
          });
          return {
            kind: "CONFLICT" as const,
            orderId: special.order.id,
            orderCode: special.order.orderCode,
            toeicStatus: "NEEDS_SUPPORT",
            message:
              "MSV trùng tài khoản quản trị/giảng viên. Đã lưu đơn để Admin kiểm tra.",
          };
        }

        const existingEmailNorm = (existingUser.email || "").trim().toLowerCase();
        const submittedEmailNorm = data.email.trim().toLowerCase();
        if (existingEmailNorm && existingEmailNorm !== submittedEmailNorm) {
          const special = await createSpecialToeicOrderTx({
            tx,
            classId: toeicClass.id,
            parsed: data,
            orderCode,
            toeicStatus: "NEEDS_SUPPORT",
            accountAction: "CONFLICT_EMAIL",
            lastError:
              "MSV đã có tài khoản gắn Gmail khác — không tự cấp/đổi mật khẩu và không gửi thông tin tới Gmail mới. Cần Admin đối soát.",
            linkedUserId: existingUser.id,
            amountVnd: TOEIC_ORDER_AMOUNT_VND,
            orderStatus: MaterialOrderStatus.PENDING,
            approvalStatus: "PENDING",
            ipAddress: ip,
          });
          return {
            kind: "CONFLICT" as const,
            orderId: special.order.id,
            orderCode: special.order.orderCode,
            toeicStatus: "NEEDS_SUPPORT",
            message:
              "MSV đã có tài khoản gắn Gmail khác. Đã lưu đơn để Admin đối soát, không gửi thông tin tới Gmail mới.",
          };
        }

        if (
          existingUser.status === "LOCKED" ||
          existingUser.status === "REJECTED"
        ) {
          const special = await createSpecialToeicOrderTx({
            tx,
            classId: toeicClass.id,
            parsed: data,
            orderCode,
            toeicStatus: "NEEDS_SUPPORT",
            accountAction: "ACCOUNT_LOCKED",
            lastError: `Tài khoản MSV đang ở trạng thái ${existingUser.status} — cần Admin kiểm tra trước khi thanh toán/vào lớp.`,
            linkedUserId: existingUser.id,
            amountVnd: TOEIC_ORDER_AMOUNT_VND,
            orderStatus: MaterialOrderStatus.PENDING,
            approvalStatus: "PENDING",
            ipAddress: ip,
          });
          return {
            kind: "CONFLICT" as const,
            orderId: special.order.id,
            orderCode: special.order.orderCode,
            toeicStatus: "NEEDS_SUPPORT",
            message: `Tài khoản ${existingUser.username} đang ở trạng thái ${existingUser.status}. Đã lưu đơn để Admin kiểm tra.`,
          };
        }

        const toeicEnrollment = existingUser.enrollments[0];
        if (toeicEnrollment?.approvalStatus === "APPROVED") {
          const special = await createSpecialToeicOrderTx({
            tx,
            classId: toeicClass.id,
            parsed: data,
            orderCode,
            toeicStatus: "ALREADY_ENROLLED_COMPLETED",
            accountAction: "ALREADY_IN_CLASS",
            lastError:
              "Sinh viên đã ở sẵn trong lớp TOEIC trước khi điền Form — không tạo trùng, không thu thêm.",
            linkedUserId: existingUser.id,
            amountVnd: 0,
            orderStatus: MaterialOrderStatus.CONFIRMED,
            approvalStatus: "APPROVED",
            enrolledAt: toeicEnrollment.approvedAt ?? new Date(),
            ipAddress: ip,
          });
          return {
            kind: "ALREADY_IN_CLASS" as const,
            orderId: special.order.id,
            orderCode: special.order.orderCode,
            userId: existingUser.id,
            username: existingUser.username,
            fullName: existingUser.fullName,
            email: existingUser.email || data.email,
          };
        }
      }

      // Kiểm tra giao dịch SePay đến sớm (chỉ ghi chú gợi ý nếu khớp MSV; chỉ tự khớp nếu khớp ĐÚNG orderCode + 30.000đ)
      const earlyHint = await tx.sePayPaymentInbox.findFirst({
        where: {
          status: { in: ["UNMATCHED_ORDER", "MISSING_CODE", "WRONG_AMOUNT"] },
          studentCodeHint: data.studentCode,
          reconciledAt: null,
        },
        orderBy: { createdAt: "desc" },
        select: {
          gatewayTxId: true,
          transferAmount: true,
          status: true,
          orderCodeToken: true,
        },
      });

      const buyerContact = formatBuyerContact({
        phone: data.phone,
        email: data.email,
      });

      const createdOrder = await tx.classMaterialOrder.create({
        data: {
          orderCode,
          classId: toeicClass.id,
          batchId: null,
          orderType: MaterialOrderType.SINGLE_MODULE,
          paymentProvider: PaymentProvider.SEPAY_VIETQR,
          userId: existingUser?.id ?? null,
          buyerName: data.fullName,
          buyerContact,
          studentCode: data.studentCode,
          note: `Google Form TOEIC${
            data.studentClassName ? ` · Lớp: ${data.studentClassName}` : ""
          }`,
          amountVnd: TOEIC_ORDER_AMOUNT_VND,
          paymentConfirmed: false,
          status: MaterialOrderStatus.PENDING,
          approvalStatus: "PENDING",
        },
        select: { id: true, orderCode: true },
      });

      const earlyNote = earlyHint
        ? `Phát hiện giao dịch SePay đến sớm cùng MSV (${earlyHint.gatewayTxId}, ${earlyHint.transferAmount.toLocaleString(
            "vi-VN"
          )}đ, trạng thái ${earlyHint.status}) — chưa tự duyệt do thiếu/khác mã đơn, Admin kiểm tra đối soát.`
        : null;

      await tx.toeicOrder.create({
        data: {
          orderId: createdOrder.id,
          idempotencyKey: data.idempotencyKey,
          spreadsheetId: data.spreadsheetId,
          sheetName: data.sheetName,
          sheetRow: data.sheetRow,
          formSubmittedAt: data.submittedAt,
          fullName: data.fullName,
          studentCode: data.studentCode,
          email: data.email,
          phone: data.phone,
          major: data.major,
          studentClassName: data.studentClassName,
          registrationConfirmed: data.registrationConfirmed,
          billUrl: data.billUrl,
          toeicStatus: "WAITING_PAYMENT",
          lastError: earlyNote,
          rawSheetStatus: `Chờ thanh toán (${createdOrder.orderCode})`,
          ipAddress: ip,
        },
      });

      return {
        kind: "CREATED" as const,
        orderId: createdOrder.id,
        orderCode: createdOrder.orderCode,
        earlyHint,
      };
    });

    if (txOutcome.kind === "DEDUP_KEY") {
      const { absoluteUrl: lookupUrl, path: lookupPath } =
        buildToeicOrderLookupUrl(txOutcome.orderCode);
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        status: txOutcome.toeicStatus,
        orderCode: txOutcome.orderCode,
        amountVnd: txOutcome.amountVnd,
        lookupPath,
        lookupUrl,
        sheetStatus: `Đã xử lý trước đó (${txOutcome.orderCode})`,
        message: `Dòng này đã được xử lý trước đó (mã đơn ${txOutcome.orderCode}).`,
      });
    }

    if (
      txOutcome.kind === "EXISTING_PENDING" ||
      txOutcome.kind === "EXISTING_COMPLETED"
    ) {
      const { absoluteUrl: lookupUrl, path: lookupPath } =
        buildToeicOrderLookupUrl(txOutcome.orderCode);
      const vietQrUrl =
        txOutcome.kind === "EXISTING_PENDING"
          ? buildVietQrImageUrl({
              amountVnd: TOEIC_ORDER_AMOUNT_VND,
              orderCode: txOutcome.orderCode,
            })
          : null;

      let emailResent = false;
      let emailStatus: string | null = null;
      let emailSkippedReason: string | null = null;

      // Điền Form lại khi đơn cũ còn chờ thanh toán -> KHÔNG sinh mã mới; gửi lại đúng QR/mã đơn cũ
      // nếu trùng Gmail và đã qua thời gian chờ (hoặc lần gửi trước bị lỗi).
      if (txOutcome.kind === "EXISTING_PENDING") {
        if (txOutcome.emailChanged) {
          emailSkippedReason = "EMAIL_MISMATCH";
        } else {
          const prevSentMs = txOutcome.paymentEmailSentAt?.getTime() ?? 0;
          const cooldownPassed =
            prevSentMs === 0 ||
            Date.now() - prevSentMs >= EXISTING_PENDING_RESEND_COOLDOWN_MS;
          const withinCap =
            txOutcome.nextResubmitCount <= EXISTING_PENDING_MAX_RESENDS ||
            prevSentMs === 0;

          if (cooldownPassed && withinCap) {
            const resendRes = await dispatchToeicPaymentEmail({
              orderId: txOutcome.orderId,
              orderCode: txOutcome.orderCode,
              email: txOutcome.existingEmail,
              fullName: txOutcome.existingFullName,
              studentCode: data.studentCode,
              dedupSuffix: `resubmit-${txOutcome.nextResubmitCount}`,
            });
            emailResent = resendRes.delivered;
            emailStatus = resendRes.status;
          } else {
            emailSkippedReason = cooldownPassed ? "RESEND_CAP" : "COOLDOWN";
          }
        }
      }

      const billNote = txOutcome.billAdded ? " · Đã lưu link ảnh bill (không tự duyệt)" : "";
      const sheetStatus =
        txOutcome.kind === "EXISTING_COMPLETED"
          ? `Đã hoàn tất trước đó (${txOutcome.orderCode})${billNote}`
          : emailResent
          ? `Đã gửi lại QR/mã đơn cũ (${txOutcome.orderCode})${billNote}`
          : txOutcome.emailChanged
          ? `Đã có đơn chờ TT (${txOutcome.orderCode}) — khác Gmail, không gửi lại${billNote}`
          : `Đã có đơn chờ TT (${txOutcome.orderCode}) — không tạo trùng${billNote}`;

      await prisma.toeicOrder.update({
        where: { orderId: txOutcome.orderId },
        data: { rawSheetStatus: sheetStatus },
      });

      recordAccessLogAsync({
        username: "TOEIC_FORM_WEBHOOK",
        action: "TOEIC_FORM_DUPLICATE_IGNORED",
        detail: `Sinh viên MSV ${data.studentCode} gửi lại Form TOEIC — giữ nguyên đơn ${txOutcome.orderCode} (${txOutcome.toeicStatus}, emailResent=${emailResent}${
          emailSkippedReason ? `, skip=${emailSkippedReason}` : ""
        }${txOutcome.billAdded ? ", bill=attached" : ""})`,
        ipAddress: ip,
        xffChain,
      });

      return NextResponse.json({
        ok: true,
        deduplicated: true,
        status:
          txOutcome.kind === "EXISTING_COMPLETED"
            ? "ALREADY_ENROLLED"
            : "EXISTING_PENDING",
        orderCode: txOutcome.orderCode,
        amountVnd: txOutcome.amountVnd,
        vietQrUrl,
        lookupPath,
        lookupUrl,
        emailSent: emailResent,
        emailResent,
        emailStatus,
        emailSkippedReason,
        billUrlAttached: txOutcome.billAdded,
        sheetStatus,
        message:
          txOutcome.kind === "EXISTING_COMPLETED"
            ? `MSV ${data.studentCode} đã hoàn tất lớp TOEIC ở đơn ${txOutcome.orderCode} rồi, không tạo đơn trùng.`
            : emailResent
            ? `MSV ${data.studentCode} đang có đơn chờ thanh toán ${txOutcome.orderCode} — đã gửi lại đúng QR và mã đơn cũ qua Gmail (không tạo mã mới).`
            : `MSV ${data.studentCode} đang có đơn chờ thanh toán ${txOutcome.orderCode}, vui lòng dùng đúng mã đơn này để chuyển khoản (không tạo đơn trùng).`,
      });
    }

    if (txOutcome.kind === "CONFLICT") {
      recordAccessLogAsync({
        username: "TOEIC_FORM_WEBHOOK",
        action: "TOEIC_FORM_CONFLICT_EMAIL",
        detail: `Đơn TOEIC ${txOutcome.orderCode} (MSV ${data.studentCode}): ${txOutcome.message}`,
        ipAddress: ip,
        xffChain,
      });
      return NextResponse.json(
        {
          ok: false,
          status: "NEEDS_SUPPORT",
          orderCode: txOutcome.orderCode,
          sheetStatus: `Cần Admin đối soát (${txOutcome.orderCode})`,
          message: txOutcome.message,
        },
        { status: 409 }
      );
    }

    if (txOutcome.kind === "ALREADY_IN_CLASS") {
      const { absoluteUrl: lookupUrl, path: lookupPath } =
        buildToeicOrderLookupUrl(txOutcome.orderCode);
      const emailRes = await sendToeicAlreadyEnrolledEmail({
        orderId: txOutcome.orderId,
        orderCode: txOutcome.orderCode,
        userId: txOutcome.userId,
        email: txOutcome.email,
        fullName: txOutcome.fullName,
        username: txOutcome.username,
        classLabel: `${toeicClass.code} — ${toeicClass.name}`,
        paidAmountVnd: 0,
        lookupUrl,
      }).catch((e) => ({
        delivered: false,
        status: "FAILED",
        error: e instanceof Error ? e.message : "Gửi Gmail lỗi",
      }));

      const delivered =
        emailRes.delivered ||
        emailRes.status === "DEDUP_SENT" ||
        emailRes.status === "ALREADY_SENT";

      await prisma.toeicOrder.update({
        where: { orderId: txOutcome.orderId },
        data: {
          resultEmailStatus: emailRes.status,
          ...(delivered ? { resultEmailSentAt: new Date() } : {}),
          resultEmailError: delivered
            ? null
            : (emailRes.error || emailRes.status).slice(0, 400),
          rawSheetStatus: `Đã ở trong lớp TOEIC (${txOutcome.orderCode}) — không thu thêm`,
        },
      });

      recordAccessLogAsync({
        username: "TOEIC_FORM_WEBHOOK",
        action: "TOEIC_FORM_ALREADY_ENROLLED",
        detail: `SV ${txOutcome.username} đã ở sẵn trong lớp TOEIC (${txOutcome.orderCode}) — không thu thêm, Gmail=${emailRes.status}`,
        ipAddress: ip,
        xffChain,
      });

      return NextResponse.json({
        ok: true,
        status: "ALREADY_ENROLLED_COMPLETED",
        orderCode: txOutcome.orderCode,
        amountVnd: 0,
        emailSent: delivered,
        emailStatus: emailRes.status,
        lookupPath,
        lookupUrl,
        sheetStatus: `Đã ở trong lớp TOEIC (${txOutcome.orderCode}) — không thu thêm`,
        message: `Tài khoản ${txOutcome.username} đã ở trong lớp TOEIC sẵn rồi. Đã ghi nhận hoàn tất (${txOutcome.orderCode}), không tạo trùng và không thu thêm.`,
      });
    }

    // Kiểm tra nếu SePay webhook từng đến sớm với ĐÚNG mã đơn + đúng 30.000đ
    const earlyExactTx = await prisma.sePayPaymentInbox.findFirst({
      where: {
        status: "UNMATCHED_ORDER",
        orderCodeToken: txOutcome.orderCode,
        transferAmount: TOEIC_ORDER_AMOUNT_VND,
        reconciledAt: null,
      },
      orderBy: { createdAt: "asc" },
    });

    if (earlyExactTx) {
      const fulfilled = await fulfillToeicOrderTransaction({
        orderId: txOutcome.orderId,
        provider: PaymentProvider.SEPAY_VIETQR,
        gatewayTxId: earlyExactTx.gatewayTxId,
        bankReferenceCode: earlyExactTx.bankReferenceCode,
        gatewayPayload: earlyExactTx.rawPayload as Prisma.InputJsonValue,
        expectAmountVnd: TOEIC_ORDER_AMOUNT_VND,
      });
      await recordSePayPaymentInbox({
        gatewayTxId: earlyExactTx.gatewayTxId,
        transferAmount: earlyExactTx.transferAmount,
        status: "MATCHED_TOEIC",
        matchedOrderId: txOutcome.orderId,
        matchedOrderCode: txOutcome.orderCode,
        note: "Tự khớp giao dịch đến sớm sau khi Form TOEIC tạo đơn.",
        reconciledAt: new Date(),
      });
      const { absoluteUrl: lookupUrl, path: lookupPath } =
        buildToeicOrderLookupUrl(txOutcome.orderCode);
      return NextResponse.json(
        {
          ok: true,
          status: fulfilled.toeicStatus,
          orderCode: txOutcome.orderCode,
          amountVnd: TOEIC_ORDER_AMOUNT_VND,
          autoReconciledEarlyPayment: true,
          emailSent: fulfilled.emailDelivered,
          lookupPath,
          lookupUrl,
          sheetStatus: `Đã khớp tiền đến sớm (${txOutcome.orderCode}) — ${fulfilled.toeicStatus}`,
          message: fulfilled.message,
        },
        { status: 201 }
      );
    }

    // Đơn mới tạo ở trạng thái CHỜ THANH TOÁN -> gửi Gmail hướng dẫn kèm QR & mã đơn
    const emailRes = await dispatchToeicPaymentEmail({
      orderId: txOutcome.orderId,
      orderCode: txOutcome.orderCode,
      email: data.email,
      fullName: data.fullName,
      studentCode: data.studentCode,
    });

    const vietQrConfig = getVietQrConfig();
    const vietQrUrl = buildVietQrImageUrl({
      amountVnd: TOEIC_ORDER_AMOUNT_VND,
      orderCode: txOutcome.orderCode,
    });
    const { absoluteUrl: lookupUrl, path: lookupPath } =
      buildToeicOrderLookupUrl(txOutcome.orderCode);

    const billSuffix = data.billUrl ? " (đã lưu link ảnh bill — chờ SePay)" : "";
    const sheetStatus = emailRes.delivered
      ? `Chờ thanh toán — Mã CK: ${txOutcome.orderCode}${billSuffix}`
      : `Chờ TT — Mã CK: ${txOutcome.orderCode} (Lỗi gửi Gmail: ${emailRes.status})${billSuffix}`;

    await prisma.toeicOrder.update({
      where: { orderId: txOutcome.orderId },
      data: { rawSheetStatus: sheetStatus },
    });

    recordAccessLogAsync({
      username: "TOEIC_FORM_WEBHOOK",
      action: "TOEIC_FORM_ORDER_CREATED",
      detail: `Tạo đơn TOEIC ${txOutcome.orderCode} (30.000đ, MSV ${data.studentCode}, Gmail=${emailRes.status})${
        data.sheetRow ? ` · Dòng #${data.sheetRow}` : ""
      }`,
      ipAddress: ip,
      xffChain,
    });

    return NextResponse.json(
      {
        ok: true,
        status: "WAITING_PAYMENT",
        orderCode: txOutcome.orderCode,
        amountVnd: TOEIC_ORDER_AMOUNT_VND,
        bankInfo: formatBankInfoSummary(),
        vietQrConfig: vietQrConfig
          ? {
              bankCode: vietQrConfig.bankCode,
              accountNumber: vietQrConfig.accountNumber,
              accountName: vietQrConfig.accountName,
            }
          : null,
        vietQrUrl,
        lookupPath,
        lookupUrl,
        emailSent: emailRes.delivered,
        emailStatus: emailRes.status,
        sheetStatus,
        message: emailRes.delivered
          ? `Đã tạo đơn TOEIC ${txOutcome.orderCode} (30.000đ) và gửi Gmail hướng dẫn thanh toán kèm QR.`
          : `Đã tạo đơn TOEIC ${txOutcome.orderCode} (30.000đ), nhưng chưa gửi được Gmail (${emailRes.status}). Đơn vẫn được lưu an toàn để đối soát.`,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("TOEIC Form webhook error:", err);
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi máy chủ khi tạo đơn TOEIC",
        message: "Không thể xử lý đơn TOEIC lúc này do lỗi máy chủ.",
      },
      { status: 500 }
    );
  }
}
