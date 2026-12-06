import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";

const patchTeacherClassSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Tên lớp phải có ít nhất 2 ký tự.")
    .max(120, "Tên lớp tối đa 120 ký tự.")
    .optional(),
  maxCapacity: z.coerce
    .number()
    .int("Sĩ số tối đa phải là số nguyên.")
    .min(1, "Sĩ số tối đa phải lớn hơn hoặc bằng 1.")
    .max(1000, "Sĩ số tối đa tối đa là 1000.")
    .optional(),
  isOpen: z.boolean().optional(),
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
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật lớp không hợp lệ." },
      { status: 400 }
    );
  }

  const existing = await prisma.class.findUnique({
    where: { id },
    include: {
      _count: { select: { enrollments: true, examAssignments: true } },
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

  if (
    parsed.data.maxCapacity !== undefined &&
    parsed.data.maxCapacity < existing._count.enrollments
  ) {
    return NextResponse.json(
      {
        error: `Sĩ số tối đa (${parsed.data.maxCapacity}) không thể nhỏ hơn số học sinh hiện có trong lớp (${existing._count.enrollments}).`,
      },
      { status: 400 }
    );
  }

  const updated = await prisma.class.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.maxCapacity !== undefined
        ? { maxCapacity: parsed.data.maxCapacity }
        : {}),
      ...(parsed.data.isOpen !== undefined ? { isOpen: parsed.data.isOpen } : {}),
    },
    include: {
      teacher: { select: { id: true, fullName: true, username: true } },
      enrollments: {
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              username: true,
              status: true,
              role: true,
            },
          },
        },
      },
      _count: { select: { enrollments: true, examAssignments: true } },
    },
  });

  const students = updated.enrollments
    .map((e) => e.student)
    .filter((s) => s.role === "STUDENT")
    .sort((a, b) => a.username.localeCompare(b.username));

  revalidateTag("classes", { expire: 0 });
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_UPDATE_CLASS",
    detail: `Cập nhật lớp ${updated.code} (tối đa ${updated.maxCapacity}, ${updated.isOpen ? "Mở" : "Đóng"})`,
    ipAddress: extractClientIp(request),
  });

  return NextResponse.json({
    class: {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      teacherId: updated.teacherId,
      maxCapacity: updated.maxCapacity,
      isOpen: updated.isOpen,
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
        error: `Lớp ${existing.code} đang có ${existing._count.enrollments} học sinh. Vui lòng chuyển hết học sinh sang lớp khác hoặc xóa khỏi lớp trước khi xóa lớp học phần.`,
      },
      { status: 400 }
    );
  }

  await prisma.class.delete({ where: { id } });

  revalidateTag("classes", { expire: 0 });
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_DELETE_CLASS",
    detail: `Xóa lớp học phần trống ${existing.code}`,
    ipAddress: extractClientIp(request),
  });

  return NextResponse.json({
    ok: true,
    message: `Đã xóa lớp học phần ${existing.code}.`,
  });
}
