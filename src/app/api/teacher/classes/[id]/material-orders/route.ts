import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { MaterialOrderStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { normalizeUsername } from "@/lib/auth/password";
import {
  canUserManageClass,
  checkClassJoinError,
  getClassWithEnrollmentCount,
} from "@/lib/class-service";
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
      let nextStatus: MaterialOrderStatus =
        effectiveAction === "cancel" ? "CANCELLED" : "CONFIRMED";
      let nextEnrolledAt = existingOrder.enrolledAt;
      let enrolledStudent: {
        id: string;
        username: string;
        fullName: string;
        status: string;
        studentOrder: number | null;
      } | null = null;
      let alreadyEnrolled = false;
      let accountActivated = false;
      let accountMissing = false;

      if (effectiveAction === "approve_and_enroll") {
        const normalizedCode = existingOrder.studentCode?.trim()
          ? normalizeUsername(existingOrder.studentCode)
          : null;

        const student = existingOrder.userId
          ? await tx.user.findFirst({
              where: { id: existingOrder.userId, role: "STUDENT" },
              select: { id: true, username: true, fullName: true, status: true },
            })
          : normalizedCode
          ? await tx.user.findFirst({
              where: { username: normalizedCode, role: "STUDENT" },
              select: { id: true, username: true, fullName: true, status: true },
            })
          : null;

        if (!student) {
          accountMissing = true;
        } else {
          if (student.status === "LOCKED") {
            throw new DomainError(
              409,
              `Tài khoản ${student.username} (${student.fullName}) đang bị khóa, không thể duyệt vào lớp.`
            );
          }
          if (student.status === "PENDING") {
            await tx.user.update({
              where: { id: student.id },
              data: { status: "ACTIVE", approvedAt: now },
            });
            accountActivated = true;
          }

          const existingEnrollment = await tx.classEnrollment.findUnique({
            where: {
              classId_studentId: { classId, studentId: student.id },
            },
            select: { id: true, studentOrder: true },
          });

          if (existingEnrollment) {
            alreadyEnrolled = true;
            nextEnrolledAt = nextEnrolledAt ?? now;
            enrolledStudent = {
              id: student.id,
              username: student.username,
              fullName: student.fullName,
              status: "ACTIVE",
              studentOrder: existingEnrollment.studentOrder,
            };
          } else {
            const joinErr = checkClassJoinError({
              code: cls.code,
              isOpen: cls.isOpen,
              maxCapacity: cls.maxCapacity,
              currentCount: cls._count.enrollments,
            });
            if (joinErr) {
              throw new DomainError(409, joinErr);
            }

            const createdEnrollment = await tx.classEnrollment.create({
              data: {
                classId,
                studentId: student.id,
                studentOrder: null,
              },
              select: { studentOrder: true },
            });
            nextEnrolledAt = now;
            enrolledStudent = {
              id: student.id,
              username: student.username,
              fullName: student.fullName,
              status: "ACTIVE",
              studentOrder: createdEnrollment.studentOrder,
            };
          }
        }
        nextStatus = "CONFIRMED";
      }

      const updated = await tx.classMaterialOrder.update({
        where: { id: existingOrder.id },
        data: {
          status: nextStatus,
          ...(effectiveAction === "approve_and_enroll"
            ? { paymentConfirmed: true, enrolledAt: nextEnrolledAt }
            : {}),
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

      return {
        cls,
        updated,
        enrolledStudent,
        alreadyEnrolled,
        accountActivated,
        accountMissing,
      };
    });

    revalidateTag("classes", { expire: 0 });
    revalidateTag("home-public", { expire: 0 });

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action:
        effectiveAction === "approve_and_enroll"
          ? "TEACHER_APPROVE_ORDER_ENROLL"
          : "TEACHER_UPDATE_MATERIAL_ORDER",
      detail: `Đơn ${result.updated.orderCode} (${result.cls.code}) -> ${result.updated.status}${
        result.enrolledStudent
          ? ` | Đã duyệt ${result.enrolledStudent.username} vào lớp`
          : ""
      }`,
      ...extractClientIpInfo(request),
    });

    let message = `Đã cập nhật trạng thái đơn ${result.updated.orderCode}.`;
    if (effectiveAction === "approve_and_enroll") {
      if (result.enrolledStudent && !result.alreadyEnrolled) {
        message = `Đã xác nhận thanh toán đơn ${result.updated.orderCode}${
          result.accountActivated ? ", kích hoạt tài khoản" : ""
        } và thêm ${result.enrolledStudent.username} vào lớp ${result.cls.code}!`;
      } else if (result.enrolledStudent && result.alreadyEnrolled) {
        message = `Đã xác nhận đơn ${result.updated.orderCode} (tài khoản ${result.enrolledStudent.username} đã có trong lớp ${result.cls.code}).`;
      } else if (result.accountMissing) {
        message = `Đã xác nhận đơn ${result.updated.orderCode}. Lưu ý: chưa tìm thấy tài khoản MSSV trên hệ thống để xếp lớp tự động — khi sinh viên đăng ký tài khoản hoặc được tạo TK, bạn có thể duyệt/thêm vào lớp.`;
      }
    }

    return NextResponse.json({
      order: {
        ...result.updated,
        createdAt: result.updated.createdAt.toISOString(),
        enrolledAt: result.updated.enrolledAt?.toISOString() ?? null,
        reviewedAt: result.updated.reviewedAt?.toISOString() ?? null,
      },
      enrolledStudent: result.enrolledStudent,
      alreadyEnrolled: result.alreadyEnrolled,
      accountMissing: result.accountMissing,
      message,
    });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
