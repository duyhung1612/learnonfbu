import { NextResponse } from "next/server";
import { LearningResourceKind, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { saveUploadedLearningResourceFile } from "@/lib/storage";
import { convertPptxBufferToDeck } from "@/lib/learning-resources/pptx-converter";
import { convertXlsxBufferToWorkbook } from "@/lib/learning-resources/xlsx-converter";
import {
  MAX_LEARNING_RESOURCE_SIZE_BYTES,
  validateLearningResourceFilename,
  type LearningResourceKindValue,
} from "@/lib/learning-resources/types";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

function parseOptionalPositiveInt(raw: FormDataEntryValue | null, max: number): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const n = Number(str);
  if (!Number.isInteger(n) || n < 1 || n > max) return NaN;
  return n;
}

export async function GET(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const classIdFilter = searchParams.get("classId")?.trim() || undefined;
  const kindFilter = searchParams.get("kind")?.trim();

  const where: Prisma.LearningResourceWhereInput = {
    deletedAt: null,
    ...(classIdFilter ? { classId: classIdFilter } : {}),
    ...(kindFilter === "PPTX_LECTURE" || kindFilter === "XLSX_PRACTICE"
      ? { kind: kindFilter as LearningResourceKind }
      : {}),
    ...(guard.user.role === "ADMIN"
      ? {}
      : { class: { teacherId: guard.user.id } }),
  };

  const resources = await prisma.learningResource.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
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
      class: {
        select: {
          id: true,
          code: true,
          name: true,
          _count: {
            select: {
              enrollments: {
                where: {
                  approvalStatus: "APPROVED",
                  student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
                },
              },
            },
          },
        },
      },
      _count: {
        select: {
          views: {
            where: {
              viewCount: { gt: 0 },
              student: { isTestAccount: false, status: "ACTIVE" },
            },
          },
        },
      },
    },
  });

  return NextResponse.json({
    resources: resources.map((r) => ({
      id: r.id,
      classId: r.classId,
      classCode: r.class.code,
      className: r.class.name,
      totalStudents: r.class._count.enrollments,
      viewedStudents: r._count.views,
      kind: r.kind,
      title: r.title,
      chapter: r.chapter,
      description: r.description,
      sortOrder: r.sortOrder,
      isOpen: r.isOpen,
      maxViews: r.maxViews,
      maxViewDurationMinutes: r.maxViewDurationMinutes,
      sourceFileName: r.sourceFileName,
      sourceFileSize: r.sourceFileSize,
      renderedItemCount: r.renderedItemCount,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `lr_upload:${guard.user.id}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn tải bài giảng / bài thực hành quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  try {
    const formData = await request.formData();
    const rawKind = String(formData.get("kind") || "").trim();
    if (rawKind !== "PPTX_LECTURE" && rawKind !== "XLSX_PRACTICE") {
      return NextResponse.json(
        { error: "Vui lòng chọn đúng loại nội dung: Bài giảng PowerPoint hoặc Bài thực hành Excel." },
        { status: 400 }
      );
    }
    const kind = rawKind as LearningResourceKindValue;

    const classId = String(formData.get("classId") || "").trim();
    const title = String(formData.get("title") || "").trim();
    const chapter = String(formData.get("chapter") || "").trim() || null;
    const description = String(formData.get("description") || "").trim() || null;
    const sortOrderRaw = Number(String(formData.get("sortOrder") || "0").trim() || "0");
    const sortOrder =
      Number.isInteger(sortOrderRaw) && sortOrderRaw >= 0 && sortOrderRaw <= 9999
        ? sortOrderRaw
        : 0;
    const isOpen = String(formData.get("isOpen") ?? "true") !== "false";

    const maxViews = parseOptionalPositiveInt(formData.get("maxViews"), 1000);
    if (Number.isNaN(maxViews)) {
      return NextResponse.json(
        { error: "Giới hạn số lần xem phải là số nguyên từ 1 đến 1000 (hoặc để trống)." },
        { status: 400 }
      );
    }

    const maxViewDurationMinutes = parseOptionalPositiveInt(
      formData.get("maxViewDurationMinutes"),
      480
    );
    if (Number.isNaN(maxViewDurationMinutes)) {
      return NextResponse.json(
        { error: "Giới hạn thời lượng xem mỗi lần phải là số nguyên từ 1 đến 480 phút (hoặc để trống)." },
        { status: 400 }
      );
    }

    if (!classId) {
      return NextResponse.json({ error: "Vui lòng chọn lớp học phần." }, { status: 400 });
    }
    if (title.length < 2 || title.length > 160) {
      return NextResponse.json(
        { error: "Tên bài giảng / bài thực hành phải từ 2 đến 160 ký tự." },
        { status: 400 }
      );
    }

    const cls = await prisma.class.findUnique({
      where: { id: classId },
      select: { id: true, code: true, name: true, teacherId: true },
    });
    if (!cls) {
      return NextResponse.json({ error: "Không tìm thấy lớp học phần." }, { status: 404 });
    }
    if (!canUserManageClass(guard.user, cls)) {
      return NextResponse.json(
        { error: "Bạn chỉ được đăng bài giảng / bài thực hành vào lớp mình phụ trách." },
        { status: 403 }
      );
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        {
          error:
            kind === "PPTX_LECTURE"
              ? "Vui lòng chọn file PowerPoint (.pptx) để tải lên."
              : "Vui lòng chọn file Excel (.xlsx) để tải lên.",
        },
        { status: 400 }
      );
    }

    const nameCheck = validateLearningResourceFilename(file.name, kind);
    if (!nameCheck.ok) {
      return NextResponse.json({ error: nameCheck.error }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "File tải lên bị rỗng (0 byte)." }, { status: 400 });
    }
    if (file.size > MAX_LEARNING_RESOURCE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `Dung lượng file (${(file.size / (1024 * 1024)).toFixed(2)} MB) vượt quá giới hạn tối đa 15 MB.`,
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let renderedContent: Prisma.InputJsonValue;
    let renderedItemCount = 0;
    let warnings: string[] = [];

    if (kind === "PPTX_LECTURE") {
      const converted = await convertPptxBufferToDeck(buffer);
      if (!converted.ok) {
        return NextResponse.json({ error: converted.error }, { status: 400 });
      }
      renderedContent = converted.deck as unknown as Prisma.InputJsonValue;
      renderedItemCount = converted.deck.slideCount;
      warnings = converted.deck.warnings;
    } else {
      const converted = await convertXlsxBufferToWorkbook(buffer);
      if (!converted.ok) {
        return NextResponse.json({ error: converted.error }, { status: 400 });
      }
      renderedContent = converted.workbook as unknown as Prisma.InputJsonValue;
      renderedItemCount = converted.workbook.sheetCount;
      warnings = converted.workbook.warnings;
    }

    const sourceMimeType =
      kind === "PPTX_LECTURE"
        ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    const sourceFileKey = await saveUploadedLearningResourceFile({
      classId: cls.id,
      originalName: file.name,
      buffer,
      contentType: sourceMimeType,
    });

    const created = await prisma.learningResource.create({
      data: {
        classId: cls.id,
        creatorId: guard.user.id,
        kind: kind as LearningResourceKind,
        title,
        chapter,
        description,
        sortOrder,
        isOpen,
        maxViews,
        maxViewDurationMinutes,
        sourceFileName: file.name,
        sourceFileKey,
        sourceFileSize: file.size,
        sourceMimeType,
        renderedContent,
        renderedItemCount,
      },
      select: {
        id: true,
        classId: true,
        kind: true,
        title: true,
        chapter: true,
        sortOrder: true,
        isOpen: true,
        maxViews: true,
        maxViewDurationMinutes: true,
        renderedItemCount: true,
        createdAt: true,
      },
    });

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action:
        kind === "PPTX_LECTURE"
          ? "UPLOAD_PPTX_LECTURE"
          : "UPLOAD_XLSX_PRACTICE",
      detail: `Đăng ${
        kind === "PPTX_LECTURE" ? "bài giảng PowerPoint" : "bài thực hành Excel"
      } "${created.title}" vào lớp ${cls.code} (${created.renderedItemCount} ${
        kind === "PPTX_LECTURE" ? "slide" : "sheet"
      })`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json(
      {
        resource: {
          ...created,
          classCode: cls.code,
          className: cls.name,
          createdAt: created.createdAt.toISOString(),
        },
        warnings,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Upload learning resource error:", err);
    return NextResponse.json(
      { error: "Không thể tải lên và chuyển đổi file. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
