import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { MaterialOrderStatus, PaymentProvider } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  canUserManageClass,
  getClassWithEnrollmentCount,
} from "@/lib/class-service";
import {
  findDuplicateOrderOrEnrollmentTx,
  fulfillOrderTransaction,
  getActiveSaleBatch,
  OrderFulfillmentError,
  resolveBuyerNameByContact,
} from "@/lib/batch-access";
import {
  extractEmailFromContact,
  sendOrderConfirmedEmail,
} from "@/lib/email";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  formatBuyerContact,
  parseBuyerContact,
  resolveOrderSourceMeta,
  validateBuyerEmailField,
  validateBuyerPhoneField,
} from "@/lib/class-materials";
import {
  fulfillToeicOrderTransaction,
  ToeicOrderError,
} from "@/lib/toeic-orders";
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";

const patchOrderSchema = z.object({
  orderId: z.string().trim().min(1, "Thiếu mã đơn đăng ký."),
  action: z
    .enum(["approve_and_enroll", "confirm", "cancel", "reject_approval", "update_buyer_contact"])
    .optional(),
  buyerPhone: z.string().trim().max(20).optional().nullable(),
  buyerEmail: z.string().trim().max(120).optional().nullable(),
  reason: z.string().trim().max(400).optional().nullable(),
  status: z.nativeEnum(MaterialOrderStatus).optional(),
});

class DomainError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật đơn không hợp lệ." },
      { status: 400 }
    );
  }

  const effectiveAction =
    parsed.data.action ??
    (parsed.data.status === "CANCELLED"
      ? "cancel"
      : parsed.data.status === "CONFIRMED"
      ? "confirm"
      : null);

  if (!effectiveAction) {
    return NextResponse.json(
      { error: "Thiếu thao tác hoặc trạng thái cần cập nhật." },
      { status: 400 }
    );
  }

  try {
    if (effectiveAction === "update_buyer_contact") {
      // Bổ sung SĐT/Gmail cho đơn khách cũ chưa có liên hệ (vd đơn tạo trước
      // khi form mua bắt nhập liên hệ) để cấp được tài khoản đúng người.
      const phone = (parsed.data.buyerPhone || "").trim();
      const email = (parsed.data.buyerEmail || "").trim().toLowerCase();
      if (!phone && !email) {
        return NextResponse.json(
          { error: "Nhập ít nhất số điện thoại hoặc Gmail của khách." },
          { status: 400 }
        );
      }
      if (phone) {
        const phoneError = validateBuyerPhoneField(phone);
        if (phoneError) {
          return NextResponse.json({ error: phoneError }, { status: 400 });
        }
      }
      if (email) {
        const emailError = validateBuyerEmailField(email);
        if (emailError) {
          return NextResponse.json({ error: emailError }, { status: 400 });
        }
      }

      const [cls, existingOrder] = await Promise.all([
        getClassWithEnrollmentCount(prisma, classId),
        prisma.classMaterialOrder.findUnique({
          where: { id: parsed.data.orderId },
          select: {
            id: true,
            classId: true,
            extraClassId: true,
            orderCode: true,
            status: true,
            studentCode: true,
            toeicOrder: { select: { id: true } },
            user: { select: { id: true, username: true, role: true } },
          },
        }),
      ]);
      if (existingOrder?.toeicOrder && guard.user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Đơn lớp TOEIC chỉ do Admin quản lý và đối soát." },
          { status: 403 }
        );
      }
      if (!cls) {
        return NextResponse.json(
          { error: "Không tìm thấy lớp học phần." },
          { status: 404 }
        );
      }
      if (!canUserManageClass(guard.user, cls)) {
        return NextResponse.json(
          {
            error:
              "Bạn chỉ được xử lý yêu cầu mua tài liệu của lớp mình phụ trách.",
          },
          { status: 403 }
        );
      }
      if (
        !existingOrder ||
        (existingOrder.classId !== classId &&
          existingOrder.extraClassId !== classId)
      ) {
        return NextResponse.json(
          { error: "Không tìm thấy yêu cầu mua tài liệu thuộc lớp này." },
          { status: 404 }
        );
      }
      if (existingOrder.status === "CANCELLED") {
        return NextResponse.json(
          { error: `Đơn ${existingOrder.orderCode} đã bị hủy.` },
          { status: 409 }
        );
      }
      if (existingOrder.user?.role === "STUDENT" && existingOrder.studentCode) {
        return NextResponse.json(
          {
            error: `Đơn ${existingOrder.orderCode} đã gắn tài khoản sinh viên ${existingOrder.studentCode}, không sửa liên hệ nữa.`,
          },
          { status: 409 }
        );
      }

      const buyerContact = formatBuyerContact({ phone, email });
      const detachedStaff =
        existingOrder.user && existingOrder.user.role !== "STUDENT"
          ? existingOrder.user.username
          : null;
      const updated = await prisma.classMaterialOrder.update({
        where: { id: existingOrder.id },
        data: {
          buyerContact,
          // Đơn cũ có thể đang gắn nhầm tài khoản giảng viên/Admin (vd
          // GV001 trùng tên khách): gỡ ra để cấp tài khoản sinh viên mới.
          ...(detachedStaff ? { userId: null } : {}),
        },
        select: { id: true, orderCode: true, buyerContact: true },
      });

      recordAccessLogAsync({
        userId: guard.user.id,
        username: guard.user.username,
        action: "TEACHER_UPDATE_ORDER_BUYER_CONTACT",
        detail: `Bổ sung liên hệ khách cho đơn ${updated.orderCode}${
          detachedStaff ? `, gỡ tài khoản gắn nhầm ${detachedStaff}` : ""
        }`,
        ...extractClientIpInfo(request),
      });

      return NextResponse.json({
        order: {
          id: updated.id,
          orderCode: updated.orderCode,
          buyerContact: updated.buyerContact,
        },
        detachedStaffUsername: detachedStaff,
        message: `Đã bổ sung liên hệ cho đơn ${updated.orderCode}. Bấm “Cấp tài khoản cho khách” để hệ thống tạo tài khoản và gửi mật khẩu tạm.`,
      });
    }

    if (effectiveAction === "approve_and_enroll") {
      const [cls, existingOrder] = await Promise.all([
        getClassWithEnrollmentCount(prisma, classId),
        prisma.classMaterialOrder.findUnique({
          where: { id: parsed.data.orderId },
          select: {
            id: true,
            classId: true,
            extraClassId: true,
            orderCode: true,
            toeicOrder: { select: { id: true } },
          },
        }),
      ]);
      if (existingOrder?.toeicOrder) {
        if (guard.user.role !== "ADMIN") {
          return NextResponse.json(
            { error: "Đơn lớp TOEIC chỉ do Admin quản lý và duyệt tay dự phòng." },
            { status: 403 }
          );
        }
        const toeicRes = await fulfillToeicOrderTransaction({
          orderId: existingOrder.id,
          provider: PaymentProvider.MANUAL,
          reviewerId: guard.user.id,
          manualNote: "Admin duyệt tay 1 chạm dự phòng",
        });
        const bellSummary = await getLiveBellWorkSummary(
          guard.user.id,
          guard.user.role
        );
        return NextResponse.json({
          ok: true,
          message: toeicRes.message,
          toeicStatus: toeicRes.toeicStatus,
          bellSummary,
        });
      }
      if (!cls) {
        return NextResponse.json(
          { error: "Không tìm thấy lớp học phần." },
          { status: 404 }
        );
      }
      if (!canUserManageClass(guard.user, cls)) {
        return NextResponse.json(
          {
            error:
              "Bạn chỉ được xử lý yêu cầu mua tài liệu của lớp mình phụ trách.",
          },
          { status: 403 }
        );
      }
      if (
        !existingOrder ||
        (existingOrder.classId !== classId &&
          existingOrder.extraClassId !== classId)
      ) {
        return NextResponse.json(
          { error: "Không tìm thấy yêu cầu mua tài liệu thuộc lớp này." },
          { status: 404 }
        );
      }

      const fulfillRes = await fulfillOrderTransaction({
        orderId: existingOrder.id,
        provider: PaymentProvider.MANUAL,
        reviewerId: guard.user.id,
        approvalGranted: true,
      });

      const refreshed = await prisma.classMaterialOrder.findUniqueOrThrow({
        where: { id: existingOrder.id },
        select: {
          id: true,
          orderCode: true,
          orderType: true,
          paymentProvider: true,
          classId: true,
          userId: true,
          buyerName: true,
          buyerContact: true,
          studentCode: true,
          note: true,
          amountVnd: true,
          paymentConfirmed: true,
          billFileKey: true,
          enrolledAt: true,
          reviewedAt: true,
          status: true,
          approvalStatus: true,
          rejectionReason: true,
          createdAt: true,
          class: { select: { code: true } },
          extraClass: { select: { code: true } },
          user: {
            select: {
              role: true,
              status: true,
              registrationSource: true,
            },
          },
        },
      });

      recordAccessLogAsync({
        userId: guard.user.id,
        username: guard.user.username,
        action: "TEACHER_APPROVE_ORDER_ENROLL",
        detail: fulfillRes.alreadyFulfilled
          ? `Đơn ${refreshed.orderCode} (${cls.code}) đã được xác nhận trước đó`
          : `Duyệt tay 1 chạm đơn ${refreshed.orderCode} (${cls.code}) -> ${
              fulfillRes.studentUsername || "Khách chưa có TK"
            }`,
        ...extractClientIpInfo(request),
      });

      const resolvedBuyerName = await resolveBuyerNameByContact(prisma, {
        buyerName: refreshed.buyerName,
        buyerContact: refreshed.buyerContact,
      });
      const sourceMeta = resolveOrderSourceMeta(refreshed);
      const isStudentEnrolled =
        refreshed.approvalStatus === "APPROVED" &&
        Boolean(refreshed.userId || fulfillRes.studentId) &&
        refreshed.user?.role !== "TEACHER" &&
        refreshed.user?.role !== "ADMIN";

      const bellSummary = await getLiveBellWorkSummary(
        guard.user.id,
        guard.user.role
      );

      return NextResponse.json({
        order: {
          id: refreshed.id,
          orderCode: refreshed.orderCode,
          orderType: refreshed.orderType,
          paymentProvider: refreshed.paymentProvider,
          primaryClassId: refreshed.classId,
          primaryClassCode: refreshed.class.code,
          extraClassCode: refreshed.extraClass?.code ?? null,
          buyerName: resolvedBuyerName,
          buyerContact: refreshed.buyerContact,
          studentCode: refreshed.studentCode,
          note: refreshed.note,
          amountVnd: refreshed.amountVnd,
          paymentConfirmed: refreshed.paymentConfirmed,
          hasBill: Boolean(refreshed.billFileKey),
          billUrl: refreshed.billFileKey
            ? `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
                refreshed.orderCode
              )}`
            : null,
          enrolledAt: refreshed.enrolledAt?.toISOString() ?? null,
          reviewedAt: refreshed.reviewedAt?.toISOString() ?? null,
          status: refreshed.status,
          approvalStatus: refreshed.approvalStatus,
          rejectionReason: refreshed.rejectionReason ?? null,
          userRole: refreshed.user?.role ?? null,
          isStudentEnrolled,
          ...sourceMeta,
          createdAt: refreshed.createdAt.toISOString(),
        },
        accountActivated: fulfillRes.accountActivated,
        accountCreated: fulfillRes.accountCreated,
        credentialsEmailed: fulfillRes.credentialsEmailed,
        accountIssuanceBlockedReason: fulfillRes.accountIssuanceBlockedReason,
        enrolledStudent: fulfillRes.studentId
          ? {
              id: fulfillRes.studentId,
              username: fulfillRes.studentUsername,
              fullName: resolvedBuyerName,
            }
          : null,
        enrolledClassCodes: fulfillRes.enrolledClassCodes,
        extraAttemptsGranted: fulfillRes.extraAttemptsGranted,
        accountMissing: !fulfillRes.studentId,
        bellSummary,
        message: fulfillRes.alreadyFulfilled
          ? `Đơn ${refreshed.orderCode} đã được xác nhận trước đó.`
          : fulfillRes.studentId
          ? fulfillRes.accountCreated
            ? `Đã cấp tài khoản ${fulfillRes.studentUsername} cho khách đơn ${refreshed.orderCode} và mở quyền: ${
                fulfillRes.enrolledClassCodes.join(", ") || cls.code
              }.${
                fulfillRes.credentialsEmailed
                  ? " Đã gửi tên đăng nhập + mật khẩu tạm qua Gmail của khách."
                  : " Chưa gửi được Gmail mật khẩu tạm, CSKH dùng chức năng đặt lại mật khẩu để gửi lại cho khách."
              }`
            : `Đã duyệt tay 1 chạm đơn ${refreshed.orderCode}${
                fulfillRes.accountActivated ? ", kích hoạt tài khoản" : ""
              } — Tài khoản: ${fulfillRes.studentUsername} — Mở quyền: ${
                fulfillRes.enrolledClassCodes.join(", ") || cls.code
              }${
                fulfillRes.extraAttemptsGranted > 0
                  ? ` (+${fulfillRes.extraAttemptsGranted} lượt)`
                  : ""
              }!`
          : `Đã xác nhận thanh toán đơn ${refreshed.orderCode}. ${
              fulfillRes.accountIssuanceBlockedReason ||
              "Chưa cấp được tài khoản cho khách."
            }`,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const [cls, existingOrder] = await Promise.all([
        getClassWithEnrollmentCount(tx, classId),
        tx.classMaterialOrder.findUnique({
          where: { id: parsed.data.orderId },
          select: {
            id: true,
            classId: true,
            extraClassId: true,
            targetExamId: true,
            batchId: true,
            orderType: true,
            orderCode: true,
            buyerName: true,
            buyerContact: true,
            userId: true,
            studentCode: true,
            paymentConfirmed: true,
            gatewayTxId: true,
            amountVnd: true,
            enrolledAt: true,
            status: true,
            approvalStatus: true,
            batch: true,
            toeicOrder: { select: { id: true } },
          },
        }),
      ]);
      if (existingOrder?.toeicOrder && guard.user.role !== "ADMIN") {
        throw new DomainError(
          403,
          "Đơn lớp TOEIC chỉ do Admin quản lý và đối soát."
        );
      }

      if (!cls) {
        throw new DomainError(404, "Không tìm thấy lớp học phần.");
      }
      if (!canUserManageClass(guard.user, cls)) {
        throw new DomainError(
          403,
          "Bạn chỉ được xử lý yêu cầu mua tài liệu của lớp mình phụ trách."
        );
      }
      if (
        !existingOrder ||
        (existingOrder.classId !== classId &&
          existingOrder.extraClassId !== classId)
      ) {
        throw new DomainError(
          404,
          "Không tìm thấy yêu cầu mua tài liệu thuộc lớp này."
        );
      }

      const now = new Date();
      const isRejectAction =
        effectiveAction === "cancel" || effectiveAction === "reject_approval";
      const isPaidOrder =
        (existingOrder.amountVnd ?? 0) > 0 &&
        (existingOrder.paymentConfirmed ||
          Boolean(existingOrder.gatewayTxId) ||
          existingOrder.status === "CONFIRMED");

      if (existingOrder.status === "CANCELLED") {
        throw new DomainError(
          409,
          `Đơn ${existingOrder.orderCode} đã bị hủy trước đó, không thể cập nhật lại.`
        );
      }

      if (isRejectAction && existingOrder.approvalStatus === "REJECTED") {
        throw new DomainError(
          409,
          `Đơn ${existingOrder.orderCode} đã bị từ chối trước đó.`
        );
      }

      if (
        isRejectAction &&
        (existingOrder.approvalStatus === "APPROVED" ||
          Boolean(existingOrder.enrolledAt))
      ) {
        throw new DomainError(
          409,
          `Đơn ${existingOrder.orderCode} đã được duyệt mở lớp trước đó.`
        );
      }

      const orderClassIds =
        existingOrder.extraClassId &&
        existingOrder.extraClassId !== existingOrder.classId
          ? [existingOrder.classId, existingOrder.extraClassId]
          : [existingOrder.classId];

      // Từ chối sau khi ĐÃ thanh toán: GIỮ NGUYÊN status=CONFIRMED & lịch sử thanh toán để Admin xử lý hoàn/đổi!
      if (isRejectAction && isPaidOrder) {
        const rejectReason =
          parsed.data.reason?.trim() || "Chưa được duyệt mở lớp";
        await tx.classMaterialOrder.update({
          where: { id: existingOrder.id },
          data: {
            approvalStatus: "REJECTED",
            rejectionReason: rejectReason,
            reviewedById: guard.user.id,
            reviewedAt: now,
          },
        });
        await tx.classEnrollment.updateMany({
          where: {
            approvalStatus: "PENDING",
            OR: [
              { sourceOrderId: existingOrder.id },
              ...(existingOrder.userId
                ? [
                    {
                      studentId: existingOrder.userId,
                      classId: { in: orderClassIds },
                      sourceOrderId: null,
                    },
                  ]
                : []),
            ],
          },
          data: {
            approvalStatus: "REJECTED",
            rejectedById: guard.user.id,
            rejectedAt: now,
            rejectionReason: rejectReason,
          },
        });
        const updatedPaidRejected = await tx.classMaterialOrder.findUniqueOrThrow({
          where: { id: existingOrder.id },
          select: {
            id: true,
            orderCode: true,
            orderType: true,
            paymentProvider: true,
            classId: true,
            userId: true,
            buyerName: true,
            buyerContact: true,
            studentCode: true,
            note: true,
            amountVnd: true,
            paymentConfirmed: true,
            billFileKey: true,
            enrolledAt: true,
            reviewedAt: true,
            status: true,
            approvalStatus: true,
            rejectionReason: true,
            createdAt: true,
            user: {
              select: {
                username: true,
                fullName: true,
                email: true,
                role: true,
                status: true,
                registrationSource: true,
              },
            },
            class: { select: { code: true, name: true } },
            extraClass: { select: { code: true, name: true } },
            batch: { select: { endsAt: true } },
          },
        });
        return { cls, updated: updatedPaidRejected, keptPaidOrder: true };
      }

      const nextStatus: MaterialOrderStatus = isRejectAction
        ? "CANCELLED"
        : "CONFIRMED";

      if (!isRejectAction && existingOrder.status === "CONFIRMED" && existingOrder.approvalStatus === "APPROVED") {
        throw new DomainError(
          409,
          `Đơn ${existingOrder.orderCode} đã được duyệt và xác nhận trước đó.`
        );
      }

      if (nextStatus === "CONFIRMED") {
        const activeBatch =
          existingOrder.batch && existingOrder.batch.endsAt > now
            ? existingOrder.batch
            : await getActiveSaleBatch(tx);
        const parsedContact = parseBuyerContact(existingOrder.buyerContact);
        const targetClassIds =
          existingOrder.orderType === "BUNDLE_2_MODULES" &&
          existingOrder.extraClassId &&
          existingOrder.extraClassId !== existingOrder.classId
            ? [existingOrder.classId, existingOrder.extraClassId]
            : [existingOrder.classId];

        const dupConflict = await findDuplicateOrderOrEnrollmentTx(tx, {
          batchId: activeBatch.id,
          batchName: activeBatch.name,
          orderType: existingOrder.orderType,
          classIds: targetClassIds,
          targetExamId: existingOrder.targetExamId,
          userId: existingOrder.userId,
          studentCode: existingOrder.studentCode,
          buyerEmail: parsedContact.email,
          buyerPhone: parsedContact.phone,
          excludeOrderId: existingOrder.id,
          checkPending: false,
          now,
        });
        if (dupConflict) {
          const ownerLabel = dupConflict.matchedUsername
            ? `Tài khoản ${dupConflict.matchedUsername}`
            : "Người mua có SĐT/Gmail này";
          const classesLabel =
            dupConflict.classCodes.join(", ") || cls.code;
          const originText = dupConflict.existingOrderCode
            ? ` (đơn gốc ${dupConflict.existingOrderCode})`
            : "";
          throw new DomainError(
            409,
            `${ownerLabel} đã vào học phần ${classesLabel} trong ${activeBatch.name}${originText}. Không thể xác nhận đơn trùng ${existingOrder.orderCode}.`
          );
        }
      }

      const rejectReasonClean = isRejectAction
        ? parsed.data.reason?.trim() || "Yêu cầu bị từ chối"
        : null;

      const claim = await tx.classMaterialOrder.updateMany({
        where: {
          id: existingOrder.id,
          status: { in: [MaterialOrderStatus.PENDING, MaterialOrderStatus.CONFIRMED] },
        },
        data: {
          status: nextStatus,
          approvalStatus: isRejectAction ? "REJECTED" : "APPROVED",
          rejectionReason: rejectReasonClean,
          reviewedById: guard.user.id,
          reviewedAt: now,
        },
      });
      if (claim.count === 0) {
        throw new DomainError(
          409,
          `Đơn ${existingOrder.orderCode} đã thay đổi trạng thái trước đó. Vui lòng tải lại.`
        );
      }
      if (isRejectAction) {
        await tx.classEnrollment.updateMany({
          where: {
            approvalStatus: "PENDING",
            OR: [
              { sourceOrderId: existingOrder.id },
              ...(existingOrder.userId
                ? [
                    {
                      studentId: existingOrder.userId,
                      classId: { in: orderClassIds },
                      sourceOrderId: null,
                    },
                  ]
                : []),
            ],
          },
          data: {
            approvalStatus: "REJECTED",
            rejectedById: guard.user.id,
            rejectedAt: now,
            rejectionReason: rejectReasonClean,
          },
        });
      }

      const updated = await tx.classMaterialOrder.findUniqueOrThrow({
        where: { id: existingOrder.id },
        select: {
          id: true,
          orderCode: true,
          orderType: true,
          paymentProvider: true,
          classId: true,
          userId: true,
          buyerName: true,
          buyerContact: true,
          studentCode: true,
          note: true,
          amountVnd: true,
          paymentConfirmed: true,
          billFileKey: true,
          enrolledAt: true,
          reviewedAt: true,
          status: true,
          approvalStatus: true,
          rejectionReason: true,
          createdAt: true,
          user: {
            select: {
              username: true,
              fullName: true,
              email: true,
              role: true,
              status: true,
              registrationSource: true,
            },
          },
          class: { select: { code: true, name: true } },
          extraClass: { select: { code: true, name: true } },
          batch: { select: { endsAt: true } },
        },
      });

      return { cls, updated, keptPaidOrder: false };
    });

    revalidateCacheTagsNow(
      CACHE_TAGS.classes,
      CACHE_TAGS.studentStatusCounts
    );

    const resolvedBuyerName = await resolveBuyerNameByContact(prisma, {
      userId: result.updated.userId,
      buyerName: result.updated.buyerName,
      buyerContact: result.updated.buyerContact,
    });

    const recipientEmail =
      result.updated.user?.email ||
      extractEmailFromContact(result.updated.buyerContact);
    const classesText = result.updated.extraClass?.code
      ? `${result.updated.class.code}, ${result.updated.extraClass.code}`
      : result.updated.class.code;
    const isFreeOrder = result.updated.amountVnd === 0;

    if (
      result.updated.status === "CONFIRMED" &&
      result.updated.approvalStatus === "APPROVED"
    ) {
      if (isFreeOrder) {
        if (result.updated.userId) {
          const { createDedupedUserNotifications } = await import(
            "@/lib/account-lifecycle"
          );
          await createDedupedUserNotifications([
            {
              userId: result.updated.userId,
              type: "CLASS_ENROLLED",
              title: `Đã duyệt vào lớp ${classesText}`,
              message: `Bạn đã được duyệt vào lớp ${classesText}. Có thể vào học ngay.`,
              actionUrl: `/student/classes?classId=${encodeURIComponent(result.updated.classId)}`,
              refId: `order_approved:${result.updated.id}`,
              createdById: guard.user.id,
            },
          ]);
        }
      } else if (recipientEmail) {
        await sendOrderConfirmedEmail({
          orderId: result.updated.id,
          orderCode: result.updated.orderCode,
          orderType: result.updated.orderType,
          userId: result.updated.userId ?? null,
          email: recipientEmail,
          recipientName: resolvedBuyerName,
          username: result.updated.user?.username ?? result.updated.studentCode ?? null,
          classNameOrCode: classesText,
          amountVnd: result.updated.amountVnd,
          expiresAt: result.updated.batch?.endsAt ?? null,
        }).catch(() => null);
      }
    } else if (result.updated.approvalStatus === "REJECTED") {
      // Chỉ thông báo trên web cho sinh viên (không gửi Gmail khi từ chối vào lớp).
      let notifyStudentId: string | null =
        result.updated.userId &&
        (!result.updated.user || result.updated.user.role === "STUDENT")
          ? result.updated.userId
          : null;

      if (!notifyStudentId) {
        const parsedContact = parseBuyerContact(result.updated.buyerContact);
        const normalizedCode = result.updated.studentCode?.trim().toUpperCase();
        const fallbackFilters = [
          ...(normalizedCode ? [{ username: normalizedCode }] : []),
          ...(recipientEmail
            ? [{ email: { equals: recipientEmail, mode: "insensitive" as const } }]
            : []),
          ...(parsedContact.phone ? [{ phone: parsedContact.phone }] : []),
        ];
        if (fallbackFilters.length > 0) {
          const matchedStudent = await prisma.user.findFirst({
            where: {
              role: "STUDENT",
              deletedAt: null,
              OR: fallbackFilters,
            },
            select: { id: true },
          });
          notifyStudentId = matchedStudent?.id ?? null;
        }
      }

      if (notifyStudentId) {
        const { createDedupedUserNotifications } = await import(
          "@/lib/account-lifecycle"
        );
        const classLabel = result.updated.extraClass?.code
          ? `${result.updated.class.code} (${result.updated.class.name}) và ${result.updated.extraClass.code}`
          : `${result.updated.class.code} (${result.updated.class.name})`;
        const reasonSuffix = result.updated.rejectionReason
          ? ` Lý do: ${result.updated.rejectionReason}.`
          : "";
        await createDedupedUserNotifications([
          {
            userId: notifyStudentId,
            type: "CLASS_REMOVED",
            title: `Yêu cầu vào lớp ${classesText} đã bị từ chối`,
            message: `Yêu cầu đăng ký lớp ${classLabel} (mã đơn ${result.updated.orderCode}) đã bị từ chối.${reasonSuffix} Bạn có thể kiểm tra lại thông tin và đăng ký lại khi cần.`,
            actionUrl: "/student/classes",
            refId: `order_rejected:${result.updated.id}`,
            createdById: guard.user.id,
          },
        ]);
      }
    }

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "TEACHER_UPDATE_MATERIAL_ORDER",
      detail: `Đơn ${result.updated.orderCode} (${result.cls.code}) -> ${result.updated.status}`,
      ...extractClientIpInfo(request),
    });

    const updatedSourceMeta = resolveOrderSourceMeta(result.updated);
    const bellSummary = await getLiveBellWorkSummary(
      guard.user.id,
      guard.user.role
    );

    return NextResponse.json({
      order: {
        id: result.updated.id,
        orderCode: result.updated.orderCode,
        orderType: result.updated.orderType,
        paymentProvider: result.updated.paymentProvider,
        primaryClassId: result.updated.classId,
        primaryClassCode: result.updated.class.code,
        extraClassCode: result.updated.extraClass?.code ?? null,
        buyerName: resolvedBuyerName,
        buyerContact: result.updated.buyerContact,
        studentCode: result.updated.studentCode,
        note: result.updated.note,
        amountVnd: result.updated.amountVnd,
        paymentConfirmed: result.updated.paymentConfirmed,
        hasBill: Boolean(result.updated.billFileKey),
        billUrl: result.updated.billFileKey
          ? `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
              result.updated.orderCode
            )}`
          : null,
        createdAt: result.updated.createdAt.toISOString(),
        enrolledAt: result.updated.enrolledAt?.toISOString() ?? null,
        reviewedAt: result.updated.reviewedAt?.toISOString() ?? null,
        status: result.updated.status,
        approvalStatus: result.updated.approvalStatus,
        rejectionReason: result.updated.rejectionReason ?? null,
        userRole: result.updated.user?.role ?? null,
        ...updatedSourceMeta,
      },
      bellSummary,
      message: result.keptPaidOrder
        ? `Đã từ chối mở lớp cho đơn ${result.updated.orderCode}. Đơn ĐÃ thanh toán vẫn được giữ nguyên lịch sử để Admin xử lý hoàn/đổi.`
        : `Đã cập nhật trạng thái đơn ${result.updated.orderCode}.`,
    });
  } catch (err) {
    if (
      err instanceof DomainError ||
      err instanceof OrderFulfillmentError ||
      err instanceof ToeicOrderError
    ) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
