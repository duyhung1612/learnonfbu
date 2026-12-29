import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  canUserManageClass,
  mapAndSortClassStudents,
  normalizeClassCode,
  VISIBLE_ENROLLMENT_COUNT_SELECT,
} from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const patchTeacherClassSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Mã lớp phải có ít nhất 2 ký tự.")
    .max(30, "Mã lớp tối đa 30 ký tự.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Mã lớp chỉ được chứa chữ cái không dấu, chữ số, dấu gạch ngang (-) hoặc gạch dưới (_)."
    )
    .optional(),
  name: z
    .string()
    .trim()
    .min(2, "Tên lớp phải có ít nhất 2 ký tự.")
    .max(120, "Tên lớp tối đa 120 ký tự.")
    .optional(),
  maxCapacity: z
    .preprocess(
      (val) => (val === undefined ? undefined : Number(val)),
      z
        .number({ message: "Sĩ số tối đa phải là số nguyên lớn hơn 0" })
        .refine(
          (n) => Number.isInteger(n) && n >= 1,
          "Sĩ số tối đa phải là số nguyên lớn hơn 0"
        )
        .refine((n) => n <= 1000, "Sĩ số tối đa tối đa là 1000.")
    )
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
        .number({ message: "Giá tài liệu phải là số nguyên không âm" })
        .int("Giá tài liệu phải là số nguyên VNĐ")
        .min(0, "Giá tài liệu không được âm")
        .max(50_000_000, "Giá tài liệu tối đa 50.000.000đ")
        .nullable()
    )
    .optional(),
  materialPaymentNote: z
    .string()
    .trim()
    .max(1000, "Ghi chú thanh toán tối đa 1000 ký tự.")
    .optional()
    .nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchTeacherClassSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: issue?.message || "Dữ liệu cập nhật lớp không hợp lệ.",
        field: issue?.path?.[0] ? String(issue.path[0]) : undefined,
      },
      { status: 400 }
    );
  }

  const existing = await prisma.class.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          ...VISIBLE_ENROLLMENT_COUNT_SELECT,
          examAssignments: true,
        },
      },
    },
  });

  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy lớp học phần." },
      { status: 404 }
    );
  }

  if (!canUserManageClass(guard.user, existing)) {
    return NextResponse.json(
      { error: "Bạn chỉ được chỉnh sửa lớp học phần do mình phụ trách." },
      { status: 403 }
    );
  }

  const nextCode =
    parsed.data.code !== undefined
      ? normalizeClassCode(parsed.data.code)
      : undefined;

  if (nextCode !== undefined && nextCode !== existing.code) {
    const duplicate = await prisma.class.findUnique({
      where: { code: nextCode },
      select: { id: true },
    });
    if (duplicate && duplicate.id !== id) {
      return NextResponse.json(
        { error: "Mã lớp này đã tồn tại", field: "code" },
        { status: 409 }
      );
    }
  }

  if (
    parsed.data.maxCapacity !== undefined &&
    parsed.data.maxCapacity < existing._count.enrollments
  ) {
    return NextResponse.json(
      {
        error: `Sĩ số tối đa không được nhỏ hơn số sinh viên hiện tại (${existing._count.enrollments})`,
        field: "maxCapacity",
      },
      { status: 400 }
    );
  }

  const updated = await prisma.class.update({
    where: { id },
    data: {
      ...(nextCode !== undefined ? { code: nextCode } : {}),
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.maxCapacity !== undefined
        ? { maxCapacity: parsed.data.maxCapacity }
        : {}),
      ...(parsed.data.isOpen !== undefined ? { isOpen: parsed.data.isOpen } : {}),
      ...(parsed.data.materialPurchaseEnabled !== undefined
        ? { materialPurchaseEnabled: parsed.data.materialPurchaseEnabled }
        : {}),
      ...(parsed.data.materialPrice !== undefined
        ? {
            materialPrice:
              parsed.data.materialPrice !== null &&
              parsed.data.materialPrice >= 0
                ? parsed.data.materialPrice
                : null,
          }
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
        where: { student: { isTestAccount: false } },
        select: {
          studentOrder: true,
          student: {
            select: {
              id: true,
              fullName: true,
              username: true,
              status: true,
              role: true,
              isTestAccount: true,
            },
          },
        },
      },
      _count: {
        select: {
          ...VISIBLE_ENROLLMENT_COUNT_SELECT,
          examAssignments: true,
        },
      },
    },
  });

  const students = mapAndSortClassStudents(updated.enrollments);

  const shouldBustHomePublic =
    (nextCode !== undefined && nextCode !== existing.code) ||
    (parsed.data.name !== undefined && parsed.data.name !== existing.name) ||
    (parsed.data.maxCapacity !== undefined &&
      parsed.data.maxCapacity !== existing.maxCapacity) ||
    parsed.data.materialPaymentNote !== undefined ||
    (parsed.data.isOpen === true && !existing.isOpen);

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.publicClasses,
    CACHE_TAGS.registerClasses,
    ...(shouldBustHomePublic ? [CACHE_TAGS.homePublic] : [])
  );
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_UPDATE_CLASS",
    detail: `Cập nhật lớp ${updated.code} (tối đa ${updated.maxCapacity}, ${updated.isOpen ? "Mở" : "Đóng"})`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    class: {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      teacherId: updated.teacherId,
      maxCapacity: updated.maxCapacity,
      isOpen: updated.isOpen,
      materialPurchaseEnabled: updated.materialPurchaseEnabled,
      materialPrice: updated.materialPrice,
      materialPaymentNote: updated.materialPaymentNote,
      isMyClass: updated.teacherId === guard.user.id,
      teacher: updated.teacher,
      _count: {
        enrollments: students.length,
        examAssignments: updated._count.examAssignments,
      },
      students,
    },
    message: `Đã cập nhật lớp học phần ${updated.code}.`,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const existing = await prisma.class.findUnique({
    where: { id },
    include: { _count: { select: { enrollments: true } } },
  });

  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy lớp học phần." },
      { status: 404 }
    );
  }

  if (!canUserManageClass(guard.user, existing)) {
    return NextResponse.json(
      { error: "Bạn chỉ được xóa lớp học phần do mình phụ trách." },
      { status: 403 }
    );
  }

  if (existing._count.enrollments > 0) {
    return NextResponse.json(
      {
        error: `Lớp ${existing.code} đang có ${existing._count.enrollments} sinh viên. Vui lòng chuyển hết sinh viên sang lớp khác hoặc xóa khỏi lớp trước khi xóa lớp học phần.`,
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
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_DELETE_CLASS",
    detail: `Xóa lớp học phần trống ${existing.code}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    message: `Đã xóa lớp học phần ${existing.code}.`,
  });
}
