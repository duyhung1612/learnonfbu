import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { MaterialOrderStatus, PaymentProvider } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  canUserManageClass,
  getClassWithEnrollmentCount,
} from "@/lib/class-service";
import {
  fulfillOrderTransaction,
  OrderFulfillmentError,
} from "@/lib/batch-access";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const patchOrderSchema = z.object({
  orderId: z.string().trim().min(1, "Thiếu mã đơn đăng ký."),
  action: z.enum(["approve_and_enroll", "confirm", "cancel"]).optional(),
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
    if (effectiveAction === "approve_and_enroll") {
      const [cls, existingOrder] = await Promise.all([
        getClassWithEnrollmentCount(prisma, classId),
        prisma.classMaterialOrder.findUnique({
          where: { id: parsed.data.orderId },
          select: { id: true, classId: true, orderCode: true },
        }),
      ]);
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
      if (!existingOrder || existingOrder.classId !== classId) {
        return NextResponse.json(
          { error: "Không tìm thấy yêu cầu mua tài liệu thuộc lớp này." },
          { status: 404 }
        );
      }

      const fulfillRes = await fulfillOrderTransaction({
        orderId: existingOrder.id,
        provider: PaymentProvider.MANUAL,
        reviewerId: guard.user.id,
      });

      const refreshed = await prisma.classMaterialOrder.findUniqueOrThrow({
        where: { id: existingOrder.id },
        select: {
          id: true,
          orderCode: true,
          buyerName: true,
          buyerContact: true,
          studentCode: true,
          note: true,
          amountVnd: true,
          paymentConfirmed: true,
          enrolledAt: true,
          reviewedAt: true,
          status: true,
          createdAt: true,
        },
      });

      recordAccessLogAsync({
        userId: guard.user.id,
        username: guard.user.username,
        action: "TEACHER_APPROVE_ORDER_ENROLL",
        detail: `Duyệt tay 1 chạm đơn ${refreshed.orderCode} (${cls.code}) -> ${
          fulfillRes.studentUsername || "Khách chưa có TK"
        }`,
        ...extractClientIpInfo(request),
      });

      return NextResponse.json({
        order: {
          ...refreshed,
          createdAt: refreshed.createdAt.toISOString(),
          enrolledAt: refreshed.enrolledAt?.toISOString() ?? null,
          reviewedAt: refreshed.reviewedAt?.toISOString() ?? null,
        },
        accountActivated: fulfillRes.accountActivated,
        enrolledClassCodes: fulfillRes.enrolledClassCodes,
        extraAttemptsGranted: fulfillRes.extraAttemptsGranted,
        accountMissing: !fulfillRes.studentId,
        message: fulfillRes.studentId
          ? `Đã duyệt tay 1 chạm đơn ${refreshed.orderCode}${
              fulfillRes.accountActivated ? ", kích hoạt tài khoản" : ""
            } — Mở quyền: ${
              fulfillRes.enrolledClassCodes.join(", ") || cls.code
            }${
              fulfillRes.extraAttemptsGranted > 0
                ? ` (+${fulfillRes.extraAttemptsGranted} lượt)`
                : ""
            }!`
          : `Đã xác nhận thanh toán đơn ${refreshed.orderCode}. Chưa tìm thấy tài khoản MSSV trên hệ thống để gán tự động.`,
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
            orderCode: true,
            buyerName: true,
            buyerContact: true,
            userId: true,
            studentCode: true,
            paymentConfirmed: true,
            enrolledAt: true,
            status: true,
          },
        }),
      ]);

      if (!cls) {
        throw new DomainError(404, "Không tìm thấy lớp học phần.");
      }
      if (!canUserManageClass(guard.user, cls)) {
        throw new DomainError(
          403,
          "Bạn chỉ được xử lý yêu cầu mua tài liệu của lớp mình phụ trách."
        );
      }
      if (!existingOrder || existingOrder.classId !== classId) {
        throw new DomainError(
          404,
          "Không tìm thấy yêu cầu mua tài liệu thuộc lớp này."
        );
      }

      const now = new Date();
      const nextStatus: MaterialOrderStatus =
        effectiveAction === "cancel" ? "CANCELLED" : "CONFIRMED";

      const updated = await tx.classMaterialOrder.update({
        where: { id: existingOrder.id },
        data: {
          status: nextStatus,
          reviewedById: guard.user.id,
          reviewedAt: now,
        },
        select: {
          id: true,
          orderCode: true,
          buyerName: true,
          buyerContact: true,
          studentCode: true,
          note: true,
          amountVnd: true,
          paymentConfirmed: true,
          enrolledAt: true,
          reviewedAt: true,
          status: true,
          createdAt: true,
        },
      });

      return { cls, updated };
    });

    revalidateTag("classes", { expire: 0 });
    revalidateTag("home-public", { expire: 0 });

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "TEACHER_UPDATE_MATERIAL_ORDER",
      detail: `Đơn ${result.updated.orderCode} (${result.cls.code}) -> ${result.updated.status}`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({
      order: {
        ...result.updated,
        createdAt: result.updated.createdAt.toISOString(),
        enrolledAt: result.updated.enrolledAt?.toISOString() ?? null,
        reviewedAt: result.updated.reviewedAt?.toISOString() ?? null,
      },
      message: `Đã cập nhật trạng thái đơn ${result.updated.orderCode}.`,
    });
  } catch (err) {
    if (err instanceof DomainError || err instanceof OrderFulfillmentError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
