import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { SupportTopic } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { normalizeUsername } from "@/lib/auth/password";
import { getAppSettings } from "@/lib/app-settings";
import {
  findDuplicateOrderOrEnrollmentTx,
  getActiveSaleBatch,
  type DuplicateOrderConflict,
} from "@/lib/batch-access";
import {
  isFreeMaterialPrice,
  parseBuyerContact,
  resolveClassMaterialPrice,
} from "@/lib/class-materials";
import { extractClientIp, extractXffChain, recordAccessLogAsync } from "@/lib/access-log";
import { notifyAllAdmins } from "@/lib/account-lifecycle";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";

const createSupportSchema = z.object({
  topic: z.nativeEnum(SupportTopic).default("CLASS_PURCHASE"),
  classId: z.string().trim().optional().nullable(),
  senderName: z
    .string()
    .trim()
    .min(2, "Vui lòng nhập họ và tên (tối thiểu 2 ký tự).")
    .max(100, "Họ và tên tối đa 100 ký tự."),
  senderContact: z
    .string()
    .trim()
    .min(4, "Vui lòng nhập SĐT, Zalo hoặc Facebook/Email để CSKH phản hồi.")
    .max(120, "Thông tin liên hệ tối đa 120 ký tự."),
  studentCode: z
    .string()
    .trim()
    .max(30, "Mã sinh viên tối đa 30 ký tự.")
    .optional()
    .nullable(),
  message: z
    .string()
    .trim()
    .min(4, "Vui lòng nhập nội dung cần hỗ trợ (tối thiểu 4 ký tự).")
    .max(1000, "Nội dung tối đa 1000 ký tự."),
  channel: z.enum(["WEB", "MESSENGER", "ZALO"]).optional().default("WEB"),
  paymentConfirmed: z.boolean().optional().default(false),
  turnstileToken: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const clientIp = extractClientIp(request) || "unknown";
  const xffChain = extractXffChain(request);
  const burst = await consumeDistributedRateLimit({
    key: `public_support:${clientIp}`,
    maxRequests: 10,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi tin nhắn CSKH quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createSupportSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: issue?.message || "Thông tin nhắn CSKH chưa hợp lệ.",
        field: issue?.path?.[0] ? String(issue.path[0]) : undefined,
      },
      { status: 400 }
    );
  }

  const turnstile = await verifyTurnstileToken({
    token: parsed.data.turnstileToken,
    remoteIp: clientIp,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { error: turnstile.error || "Xác minh bảo mật thất bại." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const [currentUser, settings, targetClass] = await Promise.all([
    getCurrentUser().catch(() => null),
    getAppSettings(),
    d.classId
      ? prisma.class.findUnique({
          where: { id: d.classId },
          select: {
            id: true,
            code: true,
            name: true,
            materialPurchaseEnabled: true,
            materialPrice: true,
            materialPaymentNote: true,
          },
        })
      : Promise.resolve(null),
  ]);

  if (d.classId && !targetClass) {
    return NextResponse.json(
      { error: "Không tìm thấy lớp học phần đã chọn." },
      { status: 404 }
    );
  }

  const normalizedStudentCode = d.studentCode?.trim()
    ? normalizeUsername(d.studentCode)
    : null;
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const ticketCode = `CSKH-${suffix}`;

  const result = await prisma.$transaction(async (tx) => {
    let createdOrder: {
      orderCode: string;
      amountVnd: number | null;
    } | null = null;
    let duplicateConflict: DuplicateOrderConflict | null = null;

    if (
      d.topic === "CLASS_PURCHASE" &&
      targetClass &&
      targetClass.materialPurchaseEnabled
    ) {
      const activeBatch = await getActiveSaleBatch(tx);
      const parsedContact = parseBuyerContact(d.senderContact);
      duplicateConflict = await findDuplicateOrderOrEnrollmentTx(tx, {
        batchId: activeBatch.id,
        batchName: activeBatch.name,
        orderType: "SINGLE_MODULE",
        classIds: [targetClass.id],
        userId: currentUser?.id ?? null,
        studentCode: normalizedStudentCode,
        buyerEmail: parsedContact.email,
        buyerPhone: parsedContact.phone,
        checkPending: true,
      });

      if (!duplicateConflict) {
        const safePrefix =
          targetClass.code.replace(/[^A-Za-z0-9]/g, "").slice(0, 6) || "FBU";
        const orderSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
        const orderCode = `TL-${safePrefix}-${orderSuffix}`;
        const amountVnd = resolveClassMaterialPrice(
          targetClass.materialPrice,
          activeBatch.singleModulePrice
        );
        const isFreeClass = isFreeMaterialPrice(amountVnd);

        createdOrder = await tx.classMaterialOrder.create({
          data: {
            orderCode,
            classId: targetClass.id,
            batchId: activeBatch.id,
            userId: currentUser?.id ?? null,
            buyerName: d.senderName,
            buyerContact: d.senderContact,
            studentCode: normalizedStudentCode,
            note: `[${ticketCode}] ${d.message}`,
            amountVnd,
            paymentConfirmed: isFreeClass ? false : Boolean(d.paymentConfirmed),
            status: "PENDING",
          },
          select: {
            orderCode: true,
            amountVnd: true,
          },
        });
      }
    }

    const ticket = await tx.supportMessage.create({
      data: {
        ticketCode,
        userId: currentUser?.id ?? null,
        classId: targetClass?.id ?? null,
        topic: d.topic,
        senderName: d.senderName,
        senderContact: d.senderContact,
        studentCode: normalizedStudentCode,
        message: d.message,
        channel: d.channel,
        status: "NEW",
      },
      select: {
        id: true,
        ticketCode: true,
        topic: true,
        senderName: true,
        senderContact: true,
        studentCode: true,
        message: true,
        channel: true,
        status: true,
        createdAt: true,
      },
    });

    return { ticket, createdOrder, duplicateConflict };
  });

  recordAccessLogAsync({
    userId: currentUser?.id ?? null,
    username: currentUser?.username ?? normalizedStudentCode ?? "GUEST",
    action: "PUBLIC_SUPPORT_MESSAGE",
    detail: `CSKH ${result.ticket.ticketCode}${
      targetClass ? ` [Lớp ${targetClass.code}]` : ""
    }${
      result.createdOrder ? ` + Đơn ${result.createdOrder.orderCode}` : ""
    } — ${d.senderName} (${d.senderContact})`,
    ipAddress: clientIp === "unknown" ? null : clientIp,
    xffChain,
  });

  await notifyAllAdmins({
    type: "ADMIN_NEW_SUPPORT",
    title: `CSKH mới ${result.ticket.ticketCode}: ${d.senderName}`,
    message: `${d.senderName}${normalizedStudentCode ? ` (${normalizedStudentCode})` : ""} gửi yêu cầu hỗ trợ${targetClass ? ` lớp ${targetClass.code}` : ""}: ${d.message.slice(0, 160)}`,
    actionUrl: `/admin/feedback?tab=tickets&ticketCode=${encodeURIComponent(result.ticket.ticketCode)}&q=${encodeURIComponent(result.ticket.ticketCode)}`,
    refId: `support:${result.ticket.id}`,
  });
  if (result.createdOrder) {
    await notifyAllAdmins({
      type: "ADMIN_NEW_ORDER",
      title: `Đơn từ CSKH ${result.createdOrder.orderCode}${targetClass ? ` (${targetClass.code})` : ""}`,
      message: `${d.senderName} tạo đơn ${result.createdOrder.orderCode} kèm phiếu ${result.ticket.ticketCode}.`,
      actionUrl: `/admin/feedback?tab=orders&orderCode=${encodeURIComponent(result.createdOrder.orderCode)}&q=${encodeURIComponent(result.createdOrder.orderCode)}`,
      refId: `order_code:${result.createdOrder.orderCode}`,
    });
  }

  const resolvedTargetPrice = targetClass
    ? resolveClassMaterialPrice(
        targetClass.materialPrice,
        (await getActiveSaleBatch()).singleModulePrice
      )
    : null;
  const resolvedAmountVnd =
    result.createdOrder?.amountVnd ?? resolvedTargetPrice ?? null;
  const isFreeResponse = isFreeMaterialPrice(resolvedAmountVnd);

  return NextResponse.json(
    {
      ok: true,
      ticket: {
        ...result.ticket,
        createdAt: result.ticket.createdAt.toISOString(),
        classCode: targetClass?.code ?? null,
        className: targetClass?.name ?? null,
        amountVnd: resolvedAmountVnd,
        orderCode: result.createdOrder?.orderCode ?? null,
        paymentNote: isFreeResponse
          ? null
          : targetClass?.materialPaymentNote || settings.supportBankInfo || null,
      },
      message: result.createdOrder
        ? `Đã gửi yêu cầu CSKH (${result.ticket.ticketCode}) & tạo đơn lớp ${targetClass?.code} (${result.createdOrder.orderCode}).`
        : result.duplicateConflict
        ? result.duplicateConflict.kind === "ALREADY_ENROLLED"
          ? `Đã gửi tin nhắn CSKH (${result.ticket.ticketCode}). Tài khoản/SĐT/Gmail này đã vào học phần ${targetClass?.code} trong đợt hiện tại nên hệ thống không tạo thêm đơn trùng.`
          : `Đã gửi tin nhắn CSKH (${result.ticket.ticketCode}). Học phần ${targetClass?.code} hiện đã có đơn chờ ${result.duplicateConflict.existingOrderCode} nên hệ thống không tạo thêm đơn trùng.`
        : `Đã gửi tin nhắn CSKH (${result.ticket.ticketCode}). Quản trị viên sẽ liên hệ lại qua thông tin bạn cung cấp.`,
    },
    { status: 201 }
  );
}
