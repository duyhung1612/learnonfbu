import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { MaterialKind } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const createMaterialSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Tên tài liệu phải có ít nhất 2 ký tự.")
    .max(160, "Tên tài liệu tối đa 160 ký tự."),
  description: z
    .string()
    .trim()
    .max(600, "Mô tả tài liệu tối đa 600 ký tự.")
    .optional()
    .nullable(),
  kind: z.nativeEnum(MaterialKind).optional().default("DOCUMENT"),
  formatLabel: z
    .string()
    .trim()
    .max(60, "Nhãn định dạng tối đa 60 ký tự.")
    .optional()
    .nullable(),
  isVisible: z.boolean().optional().default(true),
});

const patchMaterialSchema = z.object({
  materialId: z.string().trim().min(1, "Thiếu mã tài liệu."),
  title: z
    .string()
    .trim()
    .min(2, "Tên tài liệu phải có ít nhất 2 ký tự.")
    .max(160, "Tên tài liệu tối đa 160 ký tự.")
    .optional(),
  description: z
    .string()
    .trim()
    .max(600, "Mô tả tài liệu tối đa 600 ký tự.")
    .optional()
    .nullable(),
  kind: z.nativeEnum(MaterialKind).optional(),
  formatLabel: z
    .string()
    .trim()
    .max(60, "Nhãn định dạng tối đa 60 ký tự.")
    .optional()
    .nullable(),
  isVisible: z.boolean().optional(),
});

const deleteMaterialSchema = z.object({
  materialId: z.string().trim().min(1, "Thiếu mã tài liệu cần xóa."),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = createMaterialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu tài liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const cls = await prisma.class.findUnique({
    where: { id: classId },
    select: { id: true, code: true, teacherId: true },
  });
  if (!cls) {
    return NextResponse.json({ error: "Không tìm thấy lớp học phần." }, { status: 404 });
  }
  if (!canUserManageClass(guard.user, cls)) {
    return NextResponse.json(
      { error: "Bạn chỉ được quản lý tài liệu của lớp mình phụ trách." },
      { status: 403 }
    );
  }

  const maxSort = await prisma.classMaterial.aggregate({
    where: { classId },
    _max: { sortOrder: true },
  });

  const material = await prisma.classMaterial.create({
    data: {
      classId,
      title: parsed.data.title,
      description: parsed.data.description?.trim() || null,
      kind: parsed.data.kind,
      formatLabel: parsed.data.formatLabel?.trim() || null,
      isVisible: parsed.data.isVisible,
      sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
      createdById: guard.user.id,
    },
    select: {
      id: true,
      title: true,
      description: true,
      kind: true,
      formatLabel: true,
      sortOrder: true,
      isVisible: true,
      createdAt: true,
    },
  });

  revalidateCacheTagsNow(CACHE_TAGS.publicClasses, CACHE_TAGS.homePublic);
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_CREATE_CLASS_MATERIAL",
    detail: `Thêm tài liệu "${material.title}" vào lớp ${cls.code}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json(
    {
      material: { ...material, createdAt: material.createdAt.toISOString() },
      message: `Đã thêm tài liệu "${material.title}" vào lớp ${cls.code}.`,
    },
    { status: 201 }
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchMaterialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ." },
      { status: 400 }
    );
  }

  const [cls, existingMaterial] = await Promise.all([
    prisma.class.findUnique({
      where: { id: classId },
      select: { id: true, code: true, teacherId: true },
    }),
    prisma.classMaterial.findUnique({
      where: { id: parsed.data.materialId },
      select: { id: true, classId: true, title: true },
    }),
  ]);

  if (!cls) {
    return NextResponse.json({ error: "Không tìm thấy lớp học phần." }, { status: 404 });
  }
  if (!canUserManageClass(guard.user, cls)) {
    return NextResponse.json(
      { error: "Bạn chỉ được sửa tài liệu của lớp mình phụ trách." },
      { status: 403 }
    );
  }
  if (!existingMaterial || existingMaterial.classId !== classId) {
    return NextResponse.json(
      { error: "Không tìm thấy tài liệu trong lớp này." },
      { status: 404 }
    );
  }

  const updated = await prisma.classMaterial.update({
    where: { id: existingMaterial.id },
    data: {
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.description !== undefined
        ? { description: parsed.data.description?.trim() || null }
        : {}),
      ...(parsed.data.kind !== undefined ? { kind: parsed.data.kind } : {}),
      ...(parsed.data.formatLabel !== undefined
        ? { formatLabel: parsed.data.formatLabel?.trim() || null }
        : {}),
      ...(parsed.data.isVisible !== undefined
        ? { isVisible: parsed.data.isVisible }
        : {}),
    },
    select: {
      id: true,
      title: true,
      description: true,
      kind: true,
      formatLabel: true,
      sortOrder: true,
      isVisible: true,
      createdAt: true,
    },
  });

  revalidateCacheTagsNow(CACHE_TAGS.publicClasses, CACHE_TAGS.homePublic);
  return NextResponse.json({
    material: { ...updated, createdAt: updated.createdAt.toISOString() },
    message: `Đã cập nhật tài liệu "${updated.title}".`,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = deleteMaterialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thiếu mã tài liệu cần xóa." },
      { status: 400 }
    );
  }

  const [cls, existingMaterial] = await Promise.all([
    prisma.class.findUnique({
      where: { id: classId },
      select: { id: true, code: true, teacherId: true },
    }),
    prisma.classMaterial.findUnique({
      where: { id: parsed.data.materialId },
      select: { id: true, classId: true, title: true },
    }),
  ]);

  if (!cls) {
    return NextResponse.json({ error: "Không tìm thấy lớp học phần." }, { status: 404 });
  }
  if (!canUserManageClass(guard.user, cls)) {
    return NextResponse.json(
      { error: "Bạn chỉ được xóa tài liệu của lớp mình phụ trách." },
      { status: 403 }
    );
  }
  if (!existingMaterial || existingMaterial.classId !== classId) {
    return NextResponse.json(
      { error: "Không tìm thấy tài liệu trong lớp này." },
      { status: 404 }
    );
  }

  await prisma.classMaterial.delete({ where: { id: existingMaterial.id } });
  revalidateCacheTagsNow(CACHE_TAGS.publicClasses, CACHE_TAGS.homePublic);
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_DELETE_CLASS_MATERIAL",
    detail: `Xóa tài liệu "${existingMaterial.title}" khỏi lớp ${cls.code}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    removedMaterialId: existingMaterial.id,
    message: `Đã xóa tài liệu "${existingMaterial.title}" khỏi lớp ${cls.code}.`,
  });
}
