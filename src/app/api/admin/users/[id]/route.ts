import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { Role, UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  hashPassword,
  normalizeVietnameseFullName,
} from "@/lib/auth/password";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

const patchUserSchema = z.object({
  status: z.nativeEnum(UserStatus).optional(),
  resetToDefaultPassword: z.boolean().optional(),
  customPassword: z.string().min(4).optional(),
  fullName: z.string().trim().min(2).optional(),
  role: z.nativeEnum(Role).optional(),
  isPremium: z.boolean().optional(),
  classIds: z.array(z.string()).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu cập nhật tài khoản không hợp lệ." },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản." },
      { status: 404 }
    );
  }

  if (target.id === guard.user.id && parsed.data.status === "LOCKED") {
    return NextResponse.json(
      { error: "Không thể tự khóa chính tài khoản Quản trị viên đang đăng nhập." },
      { status: 400 }
    );
  }

  let newPlainPassword: string | undefined;
  let passwordHashUpdate: string | undefined;
  let isDefaultPasswordUpdate: boolean | undefined;
  let bumpTokenVersion = false;

  const normalizedFullName = parsed.data.fullName
    ? normalizeVietnameseFullName(parsed.data.fullName)
    : undefined;

  if (parsed.data.resetToDefaultPassword) {
    newPlainPassword = "123456";
    passwordHashUpdate = await hashPassword(newPlainPassword);
    isDefaultPasswordUpdate = true;
    bumpTokenVersion = true;
  } else if (parsed.data.customPassword) {
    newPlainPassword = parsed.data.customPassword.trim();
    passwordHashUpdate = await hashPassword(newPlainPassword);
    isDefaultPasswordUpdate = false;
    bumpTokenVersion = true;
  }

  if (parsed.data.status === "LOCKED" || (parsed.data.role && parsed.data.role !== target.role)) {
    bumpTokenVersion = true;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id },
      data: {
        ...(normalizedFullName ? { fullName: normalizedFullName } : {}),
        ...(parsed.data.role ? { role: parsed.data.role } : {}),
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.isPremium !== undefined
          ? { isPremium: parsed.data.isPremium }
          : {}),
        ...(passwordHashUpdate ? { passwordHash: passwordHashUpdate } : {}),
        ...(isDefaultPasswordUpdate !== undefined
          ? { isDefaultPassword: isDefaultPasswordUpdate }
          : {}),
        ...(bumpTokenVersion ? { tokenVersion: { increment: 1 } } : {}),
      },
      select: {
        id: true,
        fullName: true,
        username: true,
        role: true,
        status: true,
        isDefaultPassword: true,
        isPremium: true,
      },
    });

    if (parsed.data.classIds) {
      await tx.classEnrollment.deleteMany({ where: { studentId: id } });
      if (parsed.data.classIds.length > 0) {
        await tx.classEnrollment.createMany({
          data: parsed.data.classIds.map((classId) => ({
            classId,
            studentId: id,
          })),
          skipDuplicates: true,
        });
      }
    }

    return u;
  });

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action:
      target.status === "PENDING" && updated.status === "ACTIVE"
        ? "ADMIN_APPROVE_USER"
        : "ADMIN_UPDATE_USER",
    detail: `Cập nhật ${updated.username}: ${
      parsed.data.status ? `status=${parsed.data.status} ` : ""
    }${newPlainPassword ? "đặt lại mật khẩu" : ""}`.trim(),
    ipAddress: extractClientIp(request),
  });

  if (parsed.data.classIds || parsed.data.status) {
    revalidateTag("classes", { expire: 0 });
  }

  return NextResponse.json({
    user: updated,
    resetPassword: newPlainPassword,
    message:
      target.status === "PENDING" && updated.status === "ACTIVE"
        ? `Đã duyệt tài khoản ${updated.username} thành công.`
        : "Cập nhật tài khoản thành công.",
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, fullName: true, status: true },
  });

  if (!target) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản." },
      { status: 404 }
    );
  }

  if (target.status !== "PENDING") {
    return NextResponse.json(
      {
        error:
          "Chỉ có thể xóa yêu cầu đăng ký đang ở trạng thái chờ duyệt. Với tài khoản đã duyệt, vui lòng dùng chức năng Khóa.",
      },
      { status: 400 }
    );
  }

  await prisma.user.delete({ where: { id } });
  revalidateTag("classes", { expire: 0 });

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_REJECT_USER",
    detail: `Từ chối và xóa yêu cầu đăng ký chờ duyệt: ${target.username} (${target.fullName})`,
    ipAddress: extractClientIp(request),
  });

  return NextResponse.json({
    ok: true,
    message: `Đã từ chối yêu cầu đăng ký của ${target.username}.`,
  });
}
