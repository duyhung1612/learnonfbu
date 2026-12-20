import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import { sendAccountApprovedEmail } from "@/lib/email";

const updateStudentStatusSchema = z.object({
  status: z.enum([UserStatus.ACTIVE, UserStatus.PENDING, UserStatus.LOCKED]),
});

const rejectPendingSchema = z.object({
  reason: z.string().trim().min(3, "Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự)."),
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
      {
        error:
          "Trạng thái tài khoản chỉ hỗ trợ Đã duyệt (Hoạt động), Chờ duyệt hoặc Đã khóa.",
      },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      fullName: true,
      email: true,
      role: true,
      status: true,
      approvedAt: true,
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
    const canManage = target.enrollments.some((e) =>
      canUserManageClass(guard.user, e.class)
    );
    if (!canManage) {
      return NextResponse.json(
        { error: "Bạn chỉ có thể khóa/mở khóa học sinh thuộc lớp do mình phụ trách." },
        { status: 403 }
      );
    }
  }

  const nextStatus = parsed.data.status;
  const isPendingApprove = target.status === "PENDING" && nextStatus === "ACTIVE";
  const isSetPending = target.status !== "PENDING" && nextStatus === "PENDING";
  const approvedAtUpdate =
    nextStatus === "PENDING"
      ? { approvedAt: null }
      : nextStatus === "ACTIVE" &&
        (target.status === "PENDING" || !target.approvedAt)
      ? { approvedAt: new Date() }
      : {};
  const updated = await prisma.user.update({
    where: { id },
    data: {
      status: nextStatus,
      ...approvedAtUpdate,
      // Vô hiệu hóa ngay phiên đăng nhập hiện tại nếu tài khoản bị khóa hoặc chuyển về chờ duyệt
      ...(nextStatus !== "ACTIVE" ? { tokenVersion: { increment: 1 } } : {}),
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      status: true,
      approvedAt: true,
    },
  });

  if (target.status !== nextStatus) {
    revalidateCacheTagsNow(
      CACHE_TAGS.classes,
      CACHE_TAGS.registerClasses,
      CACHE_TAGS.studentStatusCounts
    );
  }

  if (isPendingApprove && target.email) {
    await sendAccountApprovedEmail({
      userId: updated.id,
      email: target.email,
      fullName: updated.fullName,
      username: updated.username,
    }).catch(() => null);
  }

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: isPendingApprove
      ? "TEACHER_APPROVE_STUDENT"
      : isSetPending
      ? "TEACHER_SET_STUDENT_PENDING"
      : "TEACHER_UPDATE_STUDENT_STATUS",
    detail: `${
      isPendingApprove
        ? "Duyệt tài khoản chờ"
        : isSetPending
        ? "Chuyển về chờ duyệt"
        : nextStatus === "LOCKED"
        ? "Khóa"
        : "Mở khóa"
    } học sinh ${updated.username} (${updated.fullName})`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    student: updated,
    message: isPendingApprove
      ? `Đã duyệt tài khoản ${updated.username} (${updated.fullName}).`
      : isSetPending
      ? `Đã chuyển tài khoản ${updated.username} (${updated.fullName}) về chờ duyệt.`
      : nextStatus === "LOCKED"
      ? `Đã khóa tài khoản ${updated.username} (${updated.fullName}).`
      : `Đã mở khóa tài khoản ${updated.username} (${updated.fullName}).`,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = rejectPendingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự).",
      },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      fullName: true,
      email: true,
      role: true,
      status: true,
      approvedAt: true,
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

  if (target.role !== "STUDENT" || target.status !== "PENDING") {
    return NextResponse.json(
      {
        error:
          "Chỉ có thể từ chối và xóa yêu cầu đăng ký đang ở trạng thái chờ duyệt.",
      },
      { status: 400 }
    );
  }

  if (guard.user.role === "TEACHER") {
    const canManage = target.enrollments.some((e) =>
      canUserManageClass(guard.user, e.class)
    );
    if (!canManage) {
      return NextResponse.json(
        {
          error:
            "Bạn chỉ có thể từ chối học sinh đăng ký vào lớp do mình phụ trách.",
        },
        { status: 403 }
      );
    }
  }

  await prisma.user.delete({ where: { id } });
  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.studentStatusCounts
  );

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_REJECT_STUDENT",
    detail: `Từ chối đăng ký chờ duyệt: ${target.username} (${target.fullName}) — Lý do: ${parsed.data.reason}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    rejectedId: target.id,
    message: `Đã từ chối yêu cầu đăng ký của ${target.username} (${target.fullName}).`,
  });
}
