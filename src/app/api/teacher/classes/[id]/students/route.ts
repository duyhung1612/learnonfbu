import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { normalizeUsername } from "@/lib/auth/password";
import {
  canUserManageClass,
  checkClassJoinError,
  getClassWithEnrollmentCount,
  validateAndCheckStudentOrder,
} from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";

const postStudentSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    studentId: z.string().optional(),
    username: z.string().trim().optional(),
    studentOrder: z
      .union([z.coerce.number().int(), z.literal(""), z.null(), z.undefined()])
      .optional(),
  }),
  z.object({
    action: z.literal("transfer"),
    studentId: z.string().min(1, "Thiếu ID học sinh cần chuyển."),
    targetClassId: z.string().min(1, "Vui lòng chọn lớp đích để chuyển."),
  }),
]);

const patchStudentOrderSchema = z.object({
  studentId: z.string().min(1, "Thiếu ID học sinh cần cập nhật STT."),
  studentOrder: z.union([z.coerce.number().int(), z.literal(""), z.null()]),
});

class DomainError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = postStudentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu thao tác học sinh không hợp lệ." },
      { status: 400 }
    );
  }

  try {
    if (parsed.data.action === "add") {
      const { studentId, username, studentOrder } = parsed.data;
      if (!studentId && !username) {
        return NextResponse.json(
          { error: "Vui lòng chọn học sinh hoặc nhập MSV cần thêm vào lớp." },
          { status: 400 }
        );
      }

      const student = await prisma.user.findFirst({
        where: studentId
          ? { id: studentId, role: "STUDENT" }
          : { username: normalizeUsername(username || ""), role: "STUDENT" },
        select: { id: true, fullName: true, username: true, status: true },
      });

      if (!student) {
        return NextResponse.json(
          { error: "Không tìm thấy tài khoản học sinh tương ứng trong hệ thống." },
          { status: 404 }
        );
      }
      if (student.status === "LOCKED") {
        return NextResponse.json(
          {
            error: `Tài khoản ${student.username} đang bị khóa. Vui lòng mở khóa trước khi xếp vào lớp.`,
          },
          { status: 400 }
        );
      }
      if (student.status === "PENDING") {
        return NextResponse.json(
          {
            error: `Tài khoản ${student.username} (${student.fullName}) đang chờ duyệt. Vui lòng duyệt tài khoản trước khi thêm vào lớp học phần.`,
          },
          { status: 400 }
        );
      }

      const result = await prisma.$transaction(async (tx) => {
        const cls = await getClassWithEnrollmentCount(tx, classId);
        if (!cls) throw new DomainError(404, "Không tìm thấy lớp học phần.");
        if (!canUserManageClass(guard.user, cls)) {
          throw new DomainError(403, "Bạn chỉ được quản lý học sinh trong lớp mình phụ trách.");
        }

        const already = await tx.classEnrollment.findUnique({
          where: { classId_studentId: { classId, studentId: student.id } },
          select: { id: true, approvalStatus: true, studentOrder: true },
        });
        if (already && already.approvalStatus === "APPROVED") {
          throw new DomainError(
            409,
            `Học sinh ${student.username} đã nằm trong lớp ${cls.code}.`
          );
        }

        const joinError = checkClassJoinError({
          code: cls.code,
          isOpen: cls.isOpen,
          maxCapacity: cls.maxCapacity,
          currentCount: cls._count.enrollments,
        });
        if (joinError) throw new DomainError(409, joinError);

        const normalizedOrder =
          studentOrder === undefined ||
          studentOrder === null ||
          studentOrder === ""
            ? null
            : Number(studentOrder);

        const orderErr = await validateAndCheckStudentOrder(tx, {
          classId,
          classCode: cls.code,
          maxCapacity: cls.maxCapacity,
          studentOrder: normalizedOrder,
          excludeStudentId: already ? student.id : undefined,
          includeStudentIdentity: true,
        });
        if (orderErr) throw new DomainError(orderErr.status, orderErr.error);

        const now = new Date();
        let effectiveOrder = normalizedOrder;
        let previousStatus: "PENDING" | "REJECTED" | null = null;
        if (already) {
          previousStatus =
            already.approvalStatus === "PENDING" ? "PENDING" : "REJECTED";
          effectiveOrder =
            normalizedOrder !== null ? normalizedOrder : already.studentOrder;
          await tx.classEnrollment.update({
            where: { id: already.id },
            data: {
              approvalStatus: "APPROVED",
              studentOrder: effectiveOrder,
              requestSource: "ADMIN_CREATED",
              approvedAt: now,
              approvedById: guard.user.id,
              rejectedAt: null,
              rejectedById: null,
              rejectionReason: null,
            },
          });
        } else {
          await tx.classEnrollment.create({
            data: {
              classId,
              studentId: student.id,
              studentOrder: normalizedOrder,
              approvalStatus: "APPROVED",
              requestSource: "ADMIN_CREATED",
              requestedAt: now,
              approvedAt: now,
              approvedById: guard.user.id,
            },
          });
        }

        return {
          cls,
          previousStatus,
          student: { ...student, studentOrder: effectiveOrder },
        };
      });

      revalidateCacheTagsNow(CACHE_TAGS.classes);
      const { createDedupedUserNotifications } = await import(
        "@/lib/account-lifecycle"
      );
      await createDedupedUserNotifications([
        {
          userId: result.student.id,
          type: "CLASS_ENROLLED",
          title: `Đã vào lớp ${result.cls.code}`,
          message: `Bạn đã được thêm vào lớp ${result.cls.code} (${result.cls.name}).`,
          actionUrl: "/student/classes",
          refId: `class_add:${result.cls.id}:${result.student.id}`,
          createdById: guard.user.id,
        },
      ]);
      recordAccessLogAsync({
        userId: guard.user.id,
        username: guard.user.username,
        action: "TEACHER_ADD_STUDENT_CLASS",
        detail:
          result.previousStatus === "PENDING"
            ? `Duyệt & thêm ${result.student.username} (từ chờ duyệt ẩn) vào lớp ${result.cls.code}`
            : result.previousStatus === "REJECTED"
            ? `Thêm lại ${result.student.username} (từ trạng thái từ chối) vào lớp ${result.cls.code}`
            : `Thêm ${result.student.username} vào lớp ${result.cls.code}`,
        ...extractClientIpInfo(request),
      });

      const bellSummary =
        result.previousStatus === "PENDING"
          ? await getLiveBellWorkSummary(guard.user.id, guard.user.role)
          : undefined;

      return NextResponse.json({
        ok: true,
        student: result.student,
        ...(bellSummary ? { bellSummary } : {}),
        message:
          result.previousStatus === "PENDING"
            ? `Đã duyệt và thêm học sinh ${result.student.fullName} (${result.student.username}) vào lớp ${result.cls.code}.`
            : result.previousStatus === "REJECTED"
            ? `Đã thêm lại học sinh ${result.student.fullName} (${result.student.username}) vào lớp ${result.cls.code}.`
            : `Đã thêm học sinh ${result.student.fullName} (${result.student.username}) vào lớp ${result.cls.code}.`,
      });
    }

    // Chuyển học sinh sang lớp khác
    const { studentId, targetClassId } = parsed.data;
    if (targetClassId === classId) {
      return NextResponse.json(
        { error: "Lớp chuyển đến phải khác lớp hiện tại." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const [sourceCls, targetCls, student, existingSource] = await Promise.all([
        getClassWithEnrollmentCount(tx, classId),
        getClassWithEnrollmentCount(tx, targetClassId),
        tx.user.findUnique({
          where: { id: studentId },
          select: { id: true, fullName: true, username: true, role: true, status: true },
        }),
        tx.classEnrollment.findUnique({
          where: { classId_studentId: { classId, studentId } },
        }),
      ]);

      if (!sourceCls) throw new DomainError(404, "Không tìm thấy lớp nguồn.");
      if (!targetCls) throw new DomainError(404, "Không tìm thấy lớp đích.");
      if (!student || student.role !== "STUDENT") {
        throw new DomainError(404, "Không tìm thấy tài khoản học sinh.");
      }
      if (!canUserManageClass(guard.user, sourceCls) || !canUserManageClass(guard.user, targetCls)) {
        throw new DomainError(
          403,
          "Bạn chỉ được chuyển học sinh giữa các lớp học phần bạn phụ trách."
        );
      }
      if (!existingSource) {
        throw new DomainError(
          404,
          `Học sinh ${student.username} hiện không thuộc lớp ${sourceCls.code}.`
        );
      }

      const existingTarget = await tx.classEnrollment.findUnique({
        where: { classId_studentId: { classId: targetClassId, studentId } },
      });

      let assignedOrder: number | null = existingTarget?.studentOrder ?? null;

      if (!existingTarget) {
        const joinError = checkClassJoinError({
          code: targetCls.code,
          isOpen: targetCls.isOpen,
          maxCapacity: targetCls.maxCapacity,
          currentCount: targetCls._count.enrollments,
        });
        if (joinError) throw new DomainError(409, joinError);

        const existingTargetOrders = await tx.classEnrollment.findMany({
          where: { classId: targetClassId, studentOrder: { not: null } },
          select: { studentOrder: true },
        });
        const usedTargetOrders = new Set(
          existingTargetOrders
            .map((e) => e.studentOrder)
            .filter((o): o is number => o !== null)
        );

        const prevOrder = existingSource.studentOrder;
        if (
          prevOrder !== null &&
          prevOrder >= 1 &&
          prevOrder <= targetCls.maxCapacity &&
          !usedTargetOrders.has(prevOrder)
        ) {
          assignedOrder = prevOrder;
        } else if (prevOrder !== null) {
          for (let candidate = 1; candidate <= targetCls.maxCapacity; candidate++) {
            if (!usedTargetOrders.has(candidate)) {
              assignedOrder = candidate;
              break;
            }
          }
        }

        await tx.classEnrollment.create({
          data: {
            classId: targetClassId,
            studentId,
            studentOrder: assignedOrder,
            approvalStatus: "APPROVED",
            requestSource: "ADMIN_CREATED",
            requestedAt: new Date(),
            approvedAt: new Date(),
            approvedById: guard.user.id,
          },
        });
      } else if (existingTarget.approvalStatus !== "APPROVED") {
        const joinError = checkClassJoinError({
          code: targetCls.code,
          isOpen: targetCls.isOpen,
          maxCapacity: targetCls.maxCapacity,
          currentCount: targetCls._count.enrollments,
        });
        if (joinError) throw new DomainError(409, joinError);

        await tx.classEnrollment.update({
          where: { id: existingTarget.id },
          data: {
            approvalStatus: "APPROVED",
            requestSource: "ADMIN_CREATED",
            approvedAt: new Date(),
            approvedById: guard.user.id,
            rejectedAt: null,
            rejectedById: null,
            rejectionReason: null,
          },
        });
      }

      await tx.classEnrollment.delete({
        where: { classId_studentId: { classId, studentId } },
      });

      return {
        sourceCls,
        targetCls,
        student: { ...student, studentOrder: assignedOrder },
      };
    });

    revalidateCacheTagsNow(CACHE_TAGS.classes);
    const { createDedupedUserNotifications } = await import(
      "@/lib/account-lifecycle"
    );
    await createDedupedUserNotifications([
      {
        userId: result.student.id,
        type: "CLASS_ENROLLED",
        title: `Đã chuyển sang lớp ${result.targetCls.code}`,
        message: `Bạn đã được chuyển từ lớp ${result.sourceCls.code} sang lớp ${result.targetCls.code} (${result.targetCls.name}).`,
        actionUrl: "/student/classes",
        refId: `class_transfer:${result.targetCls.id}:${result.student.id}`,
        createdById: guard.user.id,
      },
    ]);
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "TEACHER_TRANSFER_STUDENT",
      detail: `Chuyển ${result.student.username} từ ${result.sourceCls.code} sang ${result.targetCls.code}`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({
      ok: true,
      student: result.student,
      message: `Đã chuyển ${result.student.fullName} (${result.student.username}) từ lớp ${result.sourceCls.code} sang lớp ${result.targetCls.code}.`,
    });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Teacher class student action error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật học sinh trong lớp lúc này." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const { searchParams } = new URL(request.url);
  const body = await request.json().catch(() => null);
  const studentId =
    (typeof body?.studentId === "string" && body.studentId) ||
    searchParams.get("studentId") ||
    "";

  if (!studentId) {
    return NextResponse.json(
      { error: "Thiếu thông tin học sinh cần xóa khỏi lớp." },
      { status: 400 }
    );
  }

  const cls = await prisma.class.findUnique({
    where: { id: classId },
    select: { id: true, code: true, teacherId: true },
  });

  if (!cls) {
    return NextResponse.json(
      { error: "Không tìm thấy lớp học phần." },
      { status: 404 }
    );
  }

  if (!canUserManageClass(guard.user, cls)) {
    return NextResponse.json(
      { error: "Bạn chỉ được xóa học sinh khỏi lớp do mình phụ trách." },
      { status: 403 }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const existingEnr = await tx.classEnrollment.findUnique({
      where: { classId_studentId: { classId, studentId } },
      select: { studentOrder: true },
    });
    if (!existingEnr) return null;

    const submittedCount = await tx.attempt.count({
      where: {
        studentId,
        deletedAt: null,
        status: { not: "IN_PROGRESS" },
      },
    });

    await tx.classEnrollment.deleteMany({
      where: { classId, studentId },
    });

    const departure = await tx.classDepartureLog.create({
      data: {
        classId,
        studentId,
        studentOrder: existingEnr.studentOrder,
        attemptsCount: submittedCount,
        reason: "Xóa khỏi danh sách lớp học phần",
        removedById: guard.user.id,
      },
      include: {
        student: { select: { fullName: true, username: true } },
      },
    });

    return { submittedCount, departure };
  });

  if (!result) {
    return NextResponse.json(
      { error: "Học sinh không nằm trong lớp này." },
      { status: 404 }
    );
  }

  revalidateCacheTagsNow(CACHE_TAGS.classes);
  const { createDedupedUserNotifications } = await import(
    "@/lib/account-lifecycle"
  );
  await createDedupedUserNotifications([
    {
      userId: studentId,
      type: "CLASS_REMOVED",
      title: `Đã rời lớp ${cls.code}`,
      message: `Bạn đã được gỡ khỏi danh sách lớp ${cls.code}.`,
      actionUrl: "/student/classes",
      refId: `class_remove:${cls.id}:${studentId}`,
      createdById: guard.user.id,
    },
  ]);
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_REMOVE_STUDENT_CLASS",
    detail: `Xóa studentId=${studentId} khỏi lớp ${cls.code} (đã rời lớp, ${result.submittedCount} bài làm)`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    submittedCount: result.submittedCount,
    leftStatusLabel: "Đã rời lớp",
    departure: {
      id: result.departure.id,
      studentId: result.departure.studentId,
      fullName: result.departure.student.fullName,
      username: result.departure.student.username,
      attemptsCount: result.departure.attemptsCount,
      leftAt: result.departure.leftAt.toISOString(),
    },
    message:
      result.submittedCount > 0
        ? `Đã xóa học sinh khỏi lớp ${cls.code} (trạng thái: Đã rời lớp). Lưu ý: ${result.submittedCount} lượt làm bài lịch sử của sinh viên vẫn được giữ nguyên trên Bảng Phong Thần.`
        : `Đã xóa học sinh khỏi lớp ${cls.code} (trạng thái: Đã rời lớp).`,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchStudentOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật STT không hợp lệ." },
      { status: 400 }
    );
  }

  const normalizedOrder =
    parsed.data.studentOrder === null || parsed.data.studentOrder === ""
      ? null
      : Number(parsed.data.studentOrder);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const [cls, enrollment] = await Promise.all([
        tx.class.findUnique({
          where: { id: classId },
          select: { id: true, code: true, teacherId: true, maxCapacity: true },
        }),
        tx.classEnrollment.findUnique({
          where: {
            classId_studentId: { classId, studentId: parsed.data.studentId },
          },
          include: {
            student: { select: { id: true, username: true, fullName: true } },
          },
        }),
      ]);

      if (!cls) throw new DomainError(404, "Không tìm thấy lớp học phần.");
      if (!canUserManageClass(guard.user, cls)) {
        throw new DomainError(
          403,
          "Bạn chỉ được sửa STT học sinh thuộc lớp do mình phụ trách."
        );
      }
      if (!enrollment) {
        throw new DomainError(
          404,
          "Học sinh không thuộc lớp học phần này."
        );
      }

      const orderErr = await validateAndCheckStudentOrder(tx, {
        classId,
        classCode: cls.code,
        maxCapacity: cls.maxCapacity,
        studentOrder: normalizedOrder,
        excludeStudentId: parsed.data.studentId,
        includeStudentIdentity: true,
      });
      if (orderErr) throw new DomainError(orderErr.status, orderErr.error);

      await tx.classEnrollment.update({
        where: {
          classId_studentId: { classId, studentId: parsed.data.studentId },
        },
        data: { studentOrder: normalizedOrder },
      });

      return { cls, student: enrollment.student };
    });

    revalidateCacheTagsNow(CACHE_TAGS.classes);
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "TEACHER_UPDATE_STUDENT_ORDER",
      detail: `Cập nhật STT ${normalizedOrder ?? "chưa gán"} cho ${result.student.username} ở lớp ${result.cls.code}`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({
      ok: true,
      studentOrder: normalizedOrder,
      message:
        normalizedOrder !== null
          ? `Đã cập nhật STT ${normalizedOrder} cho ${result.student.fullName} (${result.student.username}) trong lớp ${result.cls.code}.`
          : `Đã bỏ gán STT cố định cho ${result.student.fullName} (${result.student.username}).`,
    });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Update studentOrder error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật số thứ tự lúc này." },
      { status: 500 }
    );
  }
}
