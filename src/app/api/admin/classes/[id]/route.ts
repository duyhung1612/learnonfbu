import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  VISIBLE_ENROLLMENT_COUNT_SELECT,
  VISIBLE_STUDENT_WHERE,
} from "@/lib/class-service";

const patchClassSchema = z.object({
  name: z.string().trim().min(2).optional(),
  teacherId: z.string().nullable().optional(),
  maxCapacity: z.coerce
    .number()
    .int("Sĩ số tối đa phải là số nguyên.")
    .min(1)
    .max(1000, "Sĩ số tối đa là 1000 sinh viên mỗi lớp.")
    .optional(),
  isOpen: z.boolean().optional(),
  materialPurchaseEnabled: z.boolean().optional(),
  materialPrice: z
    .preprocess(
      (val) => {
        if (val === undefined) return undefined;
        if (val === null || val === "") return null;
        return Number(val);
      },
      z
        .number({ message: "Giá vào lớp / tài liệu phải là số nguyên không âm" })
        .int("Giá vào lớp / tài liệu phải là số nguyên VNĐ")
        .min(0)
        .max(50_000_000)
        .nullable()
    )
    .optional(),
  materialPaymentNote: z.string().trim().max(1000).optional().nullable(),
  studentIds: z.array(z.string()).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchClassSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu cập nhật lớp không hợp lệ." },
      { status: 400 }
    );
  }

  const existing = await prisma.class.findUnique({
    where: { id },
    include: {
      _count: {
        select: VISIBLE_ENROLLMENT_COUNT_SELECT,
      },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const uniqueStudentIds = parsed.data.studentIds
    ? Array.from(new Set(parsed.data.studentIds))
    : null;
  if (uniqueStudentIds && uniqueStudentIds.length > 0) {
    const activeStudents = await prisma.user.findMany({
      where: {
        id: { in: uniqueStudentIds },
        role: "STUDENT",
        status: "ACTIVE",
        deletedAt: null,
      },
      select: { id: true },
    });
    if (activeStudents.length !== uniqueStudentIds.length) {
      return NextResponse.json(
        { error: "Chỉ được xếp các tài khoản sinh viên đang hoạt động (ACTIVE) vào lớp." },
        { status: 400 }
      );
    }
  }
  const targetMaxCapacity = parsed.data.maxCapacity ?? existing.maxCapacity;
  const targetCount = uniqueStudentIds
    ? uniqueStudentIds.length
    : existing._count.enrollments;

  if (targetCount > targetMaxCapacity) {
    return NextResponse.json(
      {
        error: `Lớp đã đủ sĩ số (${targetCount}/${targetMaxCapacity}). Vui lòng tăng sĩ số tối đa hoặc giảm số sinh viên.`,
      },
      { status: 400 }
    );
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    if (uniqueStudentIds) {
      const existingEnrs = await tx.classEnrollment.findMany({
        where: { classId: id },
        select: { id: true, studentId: true, approvalStatus: true },
      });
      const existingByStudentId = new Map(
        existingEnrs.map((e) => [e.studentId, e])
      );

      // Chỉ gỡ các sinh viên đang APPROVED không còn trong danh sách mới;
      // giữ nguyên studentOrder/batchId/expiresAt của SV cũ và không xóa nhầm đơn xin vào lớp đang chờ duyệt.
      await tx.classEnrollment.deleteMany({
        where: {
          classId: id,
          approvalStatus: "APPROVED",
          student: VISIBLE_STUDENT_WHERE,
          ...(uniqueStudentIds.length > 0
            ? { studentId: { notIn: uniqueStudentIds } }
            : {}),
        },
      });

      const toPromoteIds: string[] = [];
      const toCreateIds: string[] = [];
      for (const studentId of uniqueStudentIds) {
        const existingEnr = existingByStudentId.get(studentId);
        if (!existingEnr) {
          toCreateIds.push(studentId);
        } else if (existingEnr.approvalStatus !== "APPROVED") {
          toPromoteIds.push(studentId);
        }
      }

      if (toPromoteIds.length > 0) {
        await tx.classEnrollment.updateMany({
          where: {
            classId: id,
            studentId: { in: toPromoteIds },
          },
          data: {
            approvalStatus: "APPROVED",
            approvedAt: now,
            approvedById: guard.user.id,
            rejectedAt: null,
            rejectedById: null,
            rejectionReason: null,
          },
        });
      }

      if (toCreateIds.length > 0) {
        await tx.classEnrollment.createMany({
          data: toCreateIds.map((studentId) => ({
            classId: id,
            studentId,
            approvalStatus: "APPROVED",
            requestSource: "ADMIN_CREATED",
            requestedAt: now,
            approvedAt: now,
            approvedById: guard.user.id,
          })),
          skipDuplicates: true,
        });
      }
    }

    return tx.class.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.teacherId !== undefined
          ? { teacherId: parsed.data.teacherId }
          : {}),
        ...(parsed.data.maxCapacity !== undefined
          ? { maxCapacity: parsed.data.maxCapacity }
          : {}),
        ...(parsed.data.isOpen !== undefined
          ? { isOpen: parsed.data.isOpen }
          : {}),
        ...(parsed.data.materialPurchaseEnabled !== undefined
          ? { materialPurchaseEnabled: parsed.data.materialPurchaseEnabled }
          : {}),
        ...(parsed.data.materialPrice !== undefined
          ? { materialPrice: parsed.data.materialPrice }
          : {}),
        ...(parsed.data.materialPaymentNote !== undefined
          ? {
              materialPaymentNote:
                parsed.data.materialPaymentNote?.trim() || null,
            }
          : {}),
      },
      include: {
        teacher: { select: { id: true, fullName: true, username: true } },
        enrollments: {
          where: {
            approvalStatus: "APPROVED",
            student: VISIBLE_STUDENT_WHERE,
          },
          include: {
            student: { select: { id: true, fullName: true, username: true } },
          },
        },
        _count: {
          select: {
            enrollments: {
              where: {
                approvalStatus: "APPROVED",
                student: VISIBLE_STUDENT_WHERE,
              },
            },
            examAssignments: { where: { exam: { deletedAt: null } } },
          },
        },
      },
    });
  });

  const shouldBustHomePublic =
    (parsed.data.name !== undefined && parsed.data.name !== existing.name) ||
    (parsed.data.maxCapacity !== undefined &&
      parsed.data.maxCapacity !== existing.maxCapacity) ||
    parsed.data.materialPaymentNote !== undefined ||
    uniqueStudentIds !== null ||
    (parsed.data.isOpen === true && !existing.isOpen);

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.publicClasses,
    CACHE_TAGS.registerClasses,
    ...(shouldBustHomePublic ? [CACHE_TAGS.homePublic] : [])
  );
  return NextResponse.json({ class: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const existing = await prisma.class.findUnique({
    where: { id },
    include: {
      _count: {
        select: VISIBLE_ENROLLMENT_COUNT_SELECT,
      },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }
  if (existing._count.enrollments > 0) {
    return NextResponse.json(
      {
        error: `Lớp ${existing.code} đang có ${existing._count.enrollments} sinh viên. Vui lòng chuyển hết sinh viên sang lớp khác trước khi xóa lớp.`,
      },
      { status: 400 }
    );
  }

  await prisma.class.delete({ where: { id } });
  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.publicClasses,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.homePublic
  );
  return NextResponse.json({ ok: true });
}
