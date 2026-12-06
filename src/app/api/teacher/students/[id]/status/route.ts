import { NextResponse } from "next/server";
import { UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";

const updateStudentStatusSchema = z.object({
  status: z.enum([UserStatus.ACTIVE, UserStatus.LOCKED]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = updateStudentStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Trạng thái tài khoản chỉ hỗ trợ Hoạt động (mở khóa) hoặc Đã khóa." },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      status: true,
      enrollments: {
        select: {
          class: {
            select: { id: true, teacherId: true },
          },
        },
      },
    },
  });

  if (!target) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản học sinh." },
      { status: 404 }
    );
  }

  if (target.role !== "STUDENT") {
    return NextResponse.json(
      { error: "Chỉ được phép khóa hoặc mở khóa tài khoản học sinh." },
      { status: 403 }
    );
  }

  if (guard.user.role === "TEACHER") {
    const canManage = target.enrollments.some(
      (e) => e.class.teacherId === guard.user.id || e.class.teacherId === null
    );
    if (!canManage) {
      return NextResponse.json(
        { error: "Bạn chỉ có thể khóa/mở khóa học sinh thuộc lớp do mình phụ trách." },
        { status: 403 }
      );
    }
  }

  const nextStatus = parsed.data.status;
  const updated = await prisma.user.update({
    where: { id },
    data: {
      status: nextStatus,
      // Vô hiệu hóa ngay phiên đăng nhập hiện tại nếu tài khoản bị khóa
      ...(nextStatus === "LOCKED" ? { tokenVersion: { increment: 1 } } : {}),
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      status: true,
    },
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_UPDATE_STUDENT_STATUS",
    detail: `${nextStatus === "LOCKED" ? "Khóa" : "Mở khóa"} học sinh ${updated.username} (${updated.fullName})`,
    ipAddress: extractClientIp(request),
  });

  return NextResponse.json({
    student: updated,
    message:
      nextStatus === "LOCKED"
        ? `Đã khóa tài khoản ${updated.username} (${updated.fullName}).`
        : `Đã mở khóa tài khoản ${updated.username} (${updated.fullName}).`,
  });
}
