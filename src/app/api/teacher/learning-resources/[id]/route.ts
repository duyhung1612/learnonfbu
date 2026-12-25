import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageLearningResource } from "@/lib/learning-resources/access";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const patchSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  chapter: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(600).nullable().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  isOpen: z.boolean().optional(),
  maxViews: z.number().int().min(1).max(1000).nullable().optional(),
  maxViewDurationMinutes: z.number().int().min(1).max(480).nullable().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageLearningResource({
    userId: guard.user.id,
    role: guard.user.role,
    resourceId: id,
  });
  if (!access.allowed || !access.resource) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem thống kê tài liệu này." },
      { status: 403 }
    );
  }

  const [resource, enrollments, views] = await Promise.all([
    prisma.learningResource.findUnique({
      where: { id },
      select: {
        id: true,
        classId: true,
        kind: true,
        title: true,
        chapter: true,
        description: true,
        sortOrder: true,
        isOpen: true,
        maxViews: true,
        maxViewDurationMinutes: true,
        sourceFileName: true,
        sourceFileSize: true,
        renderedItemCount: true,
        createdAt: true,
        updatedAt: true,
        class: { select: { id: true, code: true, name: true } },
      },
    }),
    prisma.classEnrollment.findMany({
      where: {
        classId: access.resource.classId,
        approvalStatus: "APPROVED",
        student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
      },
      orderBy: { student: { username: "asc" } },
      select: {
        studentOrder: true,
        student: { select: { id: true, fullName: true, username: true } },
      },
    }),
    prisma.learningResourceView.findMany({
      where: {
        resourceId: id,
        student: { isTestAccount: false, status: "ACTIVE" },
      },
      select: {
        studentId: true,
        viewCount: true,
        totalDurationSeconds: true,
        lastItemIndex: true,
        lastItemLabel: true,
        maxItemReached: true,
        lastViewedAt: true,
      },
    }),
  ]);

  if (!resource) {
    return NextResponse.json({ error: "Không tìm thấy tài liệu." }, { status: 404 });
  }

  const viewByStudent = new Map(views.map((v) => [v.studentId, v]));
  const studentRows = enrollments.map((enr) => {
    const v = viewByStudent.get(enr.student.id);
    const viewed = Boolean(v && v.viewCount > 0);
    return {
      studentId: enr.student.id,
      studentOrder: enr.studentOrder,
      username: enr.student.username,
      fullName: enr.student.fullName,
      viewed,
      viewCount: v?.viewCount ?? 0,
      totalDurationSeconds: v?.totalDurationSeconds ?? 0,
      lastItemIndex: v?.lastItemIndex ?? 0,
      lastItemLabel: v?.lastItemLabel ?? null,
      maxItemReached: v?.maxItemReached ?? 0,
      lastViewedAt: v?.lastViewedAt ? v.lastViewedAt.toISOString() : null,
    };
  });

  const viewedRows = studentRows.filter((s) => s.viewed);
  const mostViewed =
    viewedRows.length > 0
      ? [...viewedRows].sort((a, b) => b.viewCount - a.viewCount)[0]
      : null;
  const longestViewed =
    viewedRows.length > 0
      ? [...viewedRows].sort(
          (a, b) => b.totalDurationSeconds - a.totalDurationSeconds
        )[0]
      : null;

  return NextResponse.json({
    resource: {
      ...resource,
      createdAt: resource.createdAt.toISOString(),
      updatedAt: resource.updatedAt.toISOString(),
    },
    summary: {
      totalStudents: studentRows.length,
      viewedCount: viewedRows.length,
      unviewedCount: studentRows.length - viewedRows.length,
      mostViewed: mostViewed
        ? {
            username: mostViewed.username,
            fullName: mostViewed.fullName,
            viewCount: mostViewed.viewCount,
          }
        : null,
      longestViewed: longestViewed
        ? {
            username: longestViewed.username,
            fullName: longestViewed.fullName,
            totalDurationSeconds: longestViewed.totalDurationSeconds,
          }
        : null,
    },
    students: studentRows,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageLearningResource({
    userId: guard.user.id,
    role: guard.user.role,
    resourceId: id,
  });
  if (!access.allowed || !access.resource) {
    return NextResponse.json(
      { error: "Bạn không có quyền chỉnh sửa tài liệu này." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const updated = await prisma.learningResource.update({
    where: { id },
    data: {
      ...(d.title !== undefined ? { title: d.title } : {}),
      ...(d.chapter !== undefined ? { chapter: d.chapter?.trim() || null } : {}),
      ...(d.description !== undefined
        ? { description: d.description?.trim() || null }
        : {}),
      ...(d.sortOrder !== undefined ? { sortOrder: d.sortOrder } : {}),
      ...(d.isOpen !== undefined ? { isOpen: d.isOpen } : {}),
      ...(d.maxViews !== undefined ? { maxViews: d.maxViews } : {}),
      ...(d.maxViewDurationMinutes !== undefined
        ? { maxViewDurationMinutes: d.maxViewDurationMinutes }
        : {}),
    },
    select: {
      id: true,
      title: true,
      chapter: true,
      description: true,
      sortOrder: true,
      isOpen: true,
      maxViews: true,
      maxViewDurationMinutes: true,
      updatedAt: true,
    },
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "UPDATE_LEARNING_RESOURCE",
    detail: `Cập nhật "${updated.title}" (mở: ${updated.isOpen ? "Có" : "Không"})`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    resource: { ...updated, updatedAt: updated.updatedAt.toISOString() },
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageLearningResource({
    userId: guard.user.id,
    role: guard.user.role,
    resourceId: id,
  });
  if (!access.allowed || !access.resource) {
    return NextResponse.json(
      { error: "Bạn không có quyền xóa tài liệu này." },
      { status: 403 }
    );
  }

  await prisma.learningResource.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "DELETE_LEARNING_RESOURCE",
    detail: `Xóa "${access.resource.title}" khỏi lớp ${access.resource.class.code}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({ ok: true });
}
