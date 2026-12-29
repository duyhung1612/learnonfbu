import { NextResponse } from "next/server";
import { LearningResourceStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { canTeacherManageLearningResource } from "@/lib/learning-resources/access";
import { notifyClassStudentsOfLearningResource } from "@/lib/learning-resources/notifications";
import {
  MAX_PPTX_SLIDES,
  MAX_XLSX_SHEETS,
  type LearningResourceStatusValue,
  type RenderedSlideDeck,
  type RenderedSpreadsheetWorkbook,
} from "@/lib/learning-resources/types";
import { reassignLearningResourceDriveFolder } from "@/lib/storage";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const slideRunSchema = z.object({
  text: z.string().max(4000),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
});

const slideParagraphSchema = z.object({
  runs: z.array(slideRunSchema).max(120),
  bulletLevel: z.number().int().min(0).max(8).optional(),
  isHeading: z.boolean().optional(),
  align: z.enum(["l", "c", "r"]).optional(),
});

const slideBlockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    role: z.enum(["title", "subtitle", "body"]),
    paragraphs: z.array(slideParagraphSchema).max(200),
  }),
  z.object({
    type: z.literal("table"),
    rows: z.array(z.array(z.string().max(2000)).max(50)).max(150),
  }),
  z.object({
    type: z.literal("image"),
    assetId: z.string().trim().max(120).optional(),
    // Chặn tuyệt đối base64 ảnh lớn (> 8 KB) để không bao giờ phình Database
    dataUrl: z.string().max(8192).optional(),
    alt: z.string().max(300),
  }),
  z.object({
    type: z.literal("notice"),
    message: z.string().max(1000),
  }),
]);

const renderedSlideSchema = z.object({
  index: z.number().int().min(0),
  number: z.number().int().min(1),
  title: z.string().max(300),
  backgroundHex: z.string().max(20).nullable(),
  blocks: z.array(slideBlockSchema).max(200),
  notes: z.string().max(4000).nullable(),
});

const renderedSlideDeckSchema = z.object({
  version: z.literal(1),
  kind: z.literal("PPTX_LECTURE"),
  aspectRatio: z.enum(["16:9", "4:3"]),
  slideCount: z.number().int().min(1).max(MAX_PPTX_SLIDES),
  slides: z.array(renderedSlideSchema).min(1).max(MAX_PPTX_SLIDES),
  warnings: z.array(z.string().max(500)).max(50),
});

const renderedCellSchema = z
  .object({
    v: z.string().max(4000),
    b: z.boolean().optional(),
    i: z.boolean().optional(),
    a: z.enum(["l", "c", "r"]).optional(),
    num: z.boolean().optional(),
    bg: z.string().max(20).optional(),
    fg: z.string().max(20).optional(),
  })
  .nullable();

const renderedSheetSchema = z.object({
  index: z.number().int().min(0),
  name: z.string().trim().min(1).max(80),
  rowCount: z.number().int().min(0).max(500),
  colCount: z.number().int().min(0).max(40),
  totalRowsInFile: z.number().int().min(0),
  totalColsInFile: z.number().int().min(0),
  truncated: z.boolean(),
  colWidths: z.array(z.number()).max(60),
  merges: z
    .array(
      z.object({
        r1: z.number().int().min(0),
        c1: z.number().int().min(0),
        r2: z.number().int().min(0),
        c2: z.number().int().min(0),
      })
    )
    .max(500),
  rows: z.array(z.array(renderedCellSchema).max(40)).max(500),
});

const renderedWorkbookSchema = z.object({
  version: z.literal(1),
  kind: z.literal("XLSX_PRACTICE"),
  sheetCount: z.number().int().min(1).max(MAX_XLSX_SHEETS),
  sheets: z.array(renderedSheetSchema).min(1).max(MAX_XLSX_SHEETS),
  warnings: z.array(z.string().max(500)).max(50),
});

const patchSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  chapter: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(600).nullable().optional(),
  classId: z.string().trim().min(1).max(80).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).optional(),
  isOpen: z.boolean().optional(),
  maxViews: z.number().int().min(1).max(1000).nullable().optional(),
  maxViewDurationMinutes: z.number().int().min(1).max(480).nullable().optional(),
  renderedContent: z
    .union([renderedSlideDeckSchema, renderedWorkbookSchema])
    .optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const includeContent = searchParams.get("includeContent") === "1";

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

  const [resource, enrollments, views, driveRecord] = await Promise.all([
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
        status: true,
        isOpen: true,
        publishedAt: true,
        maxViews: true,
        maxViewDurationMinutes: true,
        sourceFileName: true,
        sourceFileSize: true,
        renderedItemCount: true,
        ...(includeContent ? { renderedContent: true } : {}),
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
    prisma.driveFileRecord.findFirst({
      where: { storageKey: access.resource.sourceFileKey },
      select: { driveFolderPath: true, storageProvider: true },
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
      driveFolderPath: driveRecord?.driveFolderPath ?? null,
      publishedAt: resource.publishedAt ? resource.publishedAt.toISOString() : null,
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
  const prev = access.resource;

  // Kiểm tra quyền nếu giảng viên đổi lớp học phần ở Bước 3
  let targetClass = prev.class;
  let updatedDriveFolderPath: string | null = null;
  if (d.classId && d.classId !== prev.classId) {
    const nextCls = await prisma.class.findUnique({
      where: { id: d.classId },
      select: { id: true, code: true, name: true, teacherId: true },
    });
    if (!nextCls) {
      return NextResponse.json(
        { error: "Không tìm thấy lớp học phần đích." },
        { status: 404 }
      );
    }
    if (!canUserManageClass(guard.user, nextCls)) {
      return NextResponse.json(
        { error: "Bạn chỉ được chuyển bài giảng vào lớp mình phụ trách." },
        { status: 403 }
      );
    }
    targetClass = nextCls;
  }

  // Chuẩn hóa nội dung nếu giảng viên sửa/xóa slide hoặc sheet ở Bước 2
  let normalizedRenderedContent: Prisma.InputJsonValue | undefined;
  let nextRenderedItemCount: number | undefined;
  if (d.renderedContent !== undefined) {
    if (d.renderedContent.kind !== prev.kind) {
      return NextResponse.json(
        { error: "Loại nội dung xem trước không khớp với tài liệu gốc." },
        { status: 400 }
      );
    }
    if (d.renderedContent.kind === "PPTX_LECTURE") {
      const normalizedSlides = d.renderedContent.slides.map((s, idx) => ({
        ...s,
        index: idx,
        number: idx + 1,
      }));
      const deck: RenderedSlideDeck = {
        ...d.renderedContent,
        slideCount: normalizedSlides.length,
        slides: normalizedSlides,
      };
      normalizedRenderedContent = deck as unknown as Prisma.InputJsonValue;
      nextRenderedItemCount = normalizedSlides.length;
    } else {
      const normalizedSheets = d.renderedContent.sheets.map((sh, idx) => ({
        ...sh,
        index: idx,
      }));
      const wb: RenderedSpreadsheetWorkbook = {
        ...d.renderedContent,
        sheetCount: normalizedSheets.length,
        sheets: normalizedSheets,
      };
      normalizedRenderedContent = wb as unknown as Prisma.InputJsonValue;
      nextRenderedItemCount = normalizedSheets.length;
    }
  }

  // Đồng bộ chặt giữa status (DRAFT / PUBLISHED / CLOSED) và isOpen
  let nextStatus: LearningResourceStatusValue = prev.status;
  if (d.status !== undefined) {
    nextStatus = d.status;
  } else if (d.isOpen !== undefined) {
    nextStatus = d.isOpen
      ? "PUBLISHED"
      : prev.status === "DRAFT"
      ? "DRAFT"
      : "CLOSED";
  }
  const nextIsOpen = nextStatus === "PUBLISHED";
  const becamePublished =
    nextStatus === "PUBLISHED" &&
    (prev.status !== "PUBLISHED" || !prev.publishedAt || targetClass.id !== prev.classId);

  if (targetClass.id !== prev.classId) {
    updatedDriveFolderPath = await reassignLearningResourceDriveFolder({
      resourceId: prev.id,
      sourceFileKey: prev.sourceFileKey,
      newClassId: targetClass.id,
      newClassCode: targetClass.code,
    });
  }

  const updated = await prisma.learningResource.update({
    where: { id },
    data: {
      ...(d.title !== undefined ? { title: d.title } : {}),
      ...(d.chapter !== undefined ? { chapter: d.chapter?.trim() || null } : {}),
      ...(d.description !== undefined
        ? { description: d.description?.trim() || null }
        : {}),
      ...(targetClass.id !== prev.classId ? { classId: targetClass.id } : {}),
      ...(d.sortOrder !== undefined ? { sortOrder: d.sortOrder } : {}),
      status: nextStatus as LearningResourceStatus,
      isOpen: nextIsOpen,
      ...(nextStatus === "PUBLISHED" && !prev.publishedAt
        ? { publishedAt: new Date() }
        : {}),
      ...(d.maxViews !== undefined ? { maxViews: d.maxViews } : {}),
      ...(d.maxViewDurationMinutes !== undefined
        ? { maxViewDurationMinutes: d.maxViewDurationMinutes }
        : {}),
      ...(normalizedRenderedContent !== undefined
        ? {
            renderedContent: normalizedRenderedContent,
            renderedItemCount: nextRenderedItemCount,
          }
        : {}),
    },
    select: {
      id: true,
      classId: true,
      kind: true,
      title: true,
      chapter: true,
      description: true,
      sortOrder: true,
      status: true,
      isOpen: true,
      publishedAt: true,
      maxViews: true,
      maxViewDurationMinutes: true,
      renderedItemCount: true,
      updatedAt: true,
    },
  });

  let notifiedStudentCount = 0;
  if (becamePublished) {
    notifiedStudentCount = await notifyClassStudentsOfLearningResource({
      resourceId: updated.id,
      classId: targetClass.id,
      classCode: targetClass.code,
      className: targetClass.name,
      title: updated.title,
      kind: updated.kind,
      renderedItemCount: updated.renderedItemCount,
      actorId: guard.user.id,
      actorName: guard.user.fullName,
    });
  }

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "UPDATE_LEARNING_RESOURCE",
    detail: `Cập nhật "${updated.title}" lớp ${targetClass.code} (trạng thái: ${updated.status}, ${updated.renderedItemCount} mục)`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    resource: {
      ...updated,
      classCode: targetClass.code,
      className: targetClass.name,
      driveFolderPath: updatedDriveFolderPath,
      publishedAt: updated.publishedAt ? updated.publishedAt.toISOString() : null,
      updatedAt: updated.updatedAt.toISOString(),
    },
    notifiedStudentCount,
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
