import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow, type CacheTagName } from "@/lib/cache-revalidate";
import { UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  generateRandomTempPassword,
  hashPassword,
} from "@/lib/auth/password";
import {
  sendAccountApprovedEmail,
  sendApprovalRejectedEmail,
} from "@/lib/email";
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";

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
      deletedAt: true,
      isDefaultPassword: true,
      mustChangePassword: true,
      approvedAt: true,
      enrollments: {
        select: {
          id: true,
          classId: true,
          approvalStatus: true,
          class: {
            select: { id: true, code: true, teacherId: true },
          },
        },
      },
    },
  });

  if (!target || target.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản sinh viên." },
      { status: 404 }
    );
  }

  if (target.role !== "STUDENT") {
    return NextResponse.json(
      { error: "Chỉ được phép khóa hoặc mở khóa tài khoản sinh viên." },
      { status: 403 }
    );
  }

  if (guard.user.role === "TEACHER") {
    const canManage = target.enrollments.some((e) =>
      canUserManageClass(guard.user, e.class)
    );
    if (!canManage) {
      return NextResponse.json(
        { error: "Bạn chỉ có thể khóa/mở khóa sinh viên thuộc lớp do mình phụ trách." },
        { status: 403 }
      );
    }
  }

  const nextStatus = parsed.data.status;
  const now = new Date();
  const isPendingApprove = target.status === "PENDING" && nextStatus === "ACTIVE";
  const isSetPending = target.status !== "PENDING" && nextStatus === "PENDING";
  let issuedTempPassword: string | null = null;
  let newPasswordHash: string | null = null;
  if (isPendingApprove && target.isDefaultPassword && target.mustChangePassword) {
    issuedTempPassword = generateRandomTempPassword(10);
    newPasswordHash = await hashPassword(issuedTempPassword);
  }
  const approvedAtUpdate =
    nextStatus === "PENDING"
      ? { approvedAt: null, approvedById: null }
      : nextStatus === "ACTIVE" &&
        (target.status === "PENDING" || !target.approvedAt)
      ? {
          approvedAt: now,
          approvedById: guard.user.id,
          rejectedAt: null,
          rejectedById: null,
          rejectionReason: null,
        }
      : {};
  const managedPendingEnrollIds =
    isPendingApprove
      ? target.enrollments
          .filter(
            (e) =>
              e.approvalStatus === "PENDING" &&
              (guard.user.role === "ADMIN" || canUserManageClass(guard.user, e.class))
          )
          .map((e) => e.id)
      : [];
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id },
      data: {
        status: nextStatus,
        ...approvedAtUpdate,
        ...(nextStatus === "LOCKED"
          ? {
              lockedAt: now,
              lockedUntil: null,
              lockReason: `Giảng viên/Admin ${guard.user.username} tạm khóa tài khoản.`,
              lockedById: guard.user.id,
            }
          : nextStatus === "ACTIVE" && target.status === "LOCKED"
          ? {
              lockedAt: null,
              lockedUntil: null,
              lockReason: null,
              lockedById: null,
            }
          : {}),
        ...(newPasswordHash
          ? {
              passwordHash: newPasswordHash,
              isDefaultPassword: true,
              mustChangePassword: true,
            }
          : {}),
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
    if (managedPendingEnrollIds.length > 0) {
      await tx.classEnrollment.updateMany({
        where: { id: { in: managedPendingEnrollIds } },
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
    return u;
  });

  if (target.status !== nextStatus) {
    const tagsToBust: CacheTagName[] = [
      CACHE_TAGS.classes,
      CACHE_TAGS.studentStatusCounts,
    ];
    if (nextStatus !== "ACTIVE") {
      tagsToBust.push(CACHE_TAGS.leaderboard, CACHE_TAGS.homePublic);
    }
    revalidateCacheTagsNow(...tagsToBust);
  }

  let approvalEmailSent = false;
  let approvalEmailStatus: string | null = null;
  const approvalEmailTarget = isPendingApprove ? target.email || null : null;
  if (isPendingApprove && issuedTempPassword && target.email) {
    const approvedClassCodes = target.enrollments
      .filter((e) => managedPendingEnrollIds.includes(e.id))
      .map((e) => e.class.code)
      .join(", ");
    const appMail = await sendAccountApprovedEmail({
      userId: updated.id,
      email: target.email,
      fullName: updated.fullName,
      username: updated.username,
      classNameOrCode: approvedClassCodes || undefined,
      isAutoIssuedTempPassword: true,
      tempPassword: issuedTempPassword,
    }).catch(() => ({ delivered: false, status: "FAILED" }));
    approvalEmailSent = appMail.delivered;
    approvalEmailStatus = appMail.status;
  } else if (isPendingApprove) {
    const { createDedupedUserNotifications } = await import(
      "@/lib/account-lifecycle"
    );
    const approvedClassCodes = target.enrollments
      .filter((e) => managedPendingEnrollIds.includes(e.id))
      .map((e) => e.class.code)
      .join(", ");
    await createDedupedUserNotifications([
      {
        userId: updated.id,
        type: "CLASS_ENROLLED",
        title: "Tài khoản đã được duyệt",
        message: approvedClassCodes
          ? `Tài khoản ${updated.username} đã được duyệt và mở lớp: ${approvedClassCodes}.`
          : `Tài khoản ${updated.username} đã được duyệt và có thể vào học ngay.`,
        actionUrl: "/student/classes",
        refId: `approved:${updated.id}`,
        createdById: guard.user.id,
      },
    ]);
    approvalEmailStatus = "WEB_ONLY";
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
    } sinh viên ${updated.username} (${updated.fullName})`,
    ...extractClientIpInfo(request),
  });

  const bellSummary = await getLiveBellWorkSummary(
    guard.user.id,
    guard.user.role
  );

  return NextResponse.json({
    student: updated,
    approvalEmailSent,
    approvalEmailStatus,
    approvalEmailTarget,
    bellSummary,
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
      deletedAt: true,
      isDefaultPassword: true,
      mustChangePassword: true,
      approvedAt: true,
      enrollments: {
        select: {
          id: true,
          classId: true,
          approvalStatus: true,
          class: {
            select: { id: true, code: true, teacherId: true },
          },
        },
      },
    },
  });

  if (!target || target.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản sinh viên." },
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
            "Bạn chỉ có thể từ chối sinh viên đăng ký vào lớp do mình phụ trách.",
        },
        { status: 403 }
      );
    }
  }

  // Không xóa cứng khi từ chối: lưu trạng thái REJECTED, lý do, người từ chối và gửi Gmail thông báo
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: {
        status: "REJECTED",
        rejectedAt: now,
        rejectedById: guard.user.id,
        rejectionReason: parsed.data.reason,
        tokenVersion: { increment: 1 },
      },
    });
    await tx.classEnrollment.updateMany({
      where: { studentId: id, approvalStatus: "PENDING" },
      data: {
        approvalStatus: "REJECTED",
        rejectedAt: now,
        rejectedById: guard.user.id,
        rejectionReason: parsed.data.reason,
      },
    });
  });
  revalidateCacheTagsNow(CACHE_TAGS.classes, CACHE_TAGS.studentStatusCounts);

  if (target.email) {
    await sendApprovalRejectedEmail({
      dedupKey: `user_rejected:${target.id}:${Date.now()}`,
      userId: target.id,
      email: target.email,
      fullName: target.fullName,
      username: target.username,
      targetLabel: `yêu cầu đăng ký tài khoản (${target.username})`,
      reason: parsed.data.reason,
    }).catch(() => null);
  }

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_REJECT_STUDENT",
    detail: `Từ chối đăng ký chờ duyệt (lưu trạng thái REJECTED): ${target.username} (${target.fullName}) — Lý do: ${parsed.data.reason}`,
    ...extractClientIpInfo(request),
  });

  const bellSummary = await getLiveBellWorkSummary(
    guard.user.id,
    guard.user.role
  );

  return NextResponse.json({
    ok: true,
    rejectedId: target.id,
    bellSummary,
    message: `Đã từ chối yêu cầu đăng ký của ${target.username} (${target.fullName}).`,
  });
}
