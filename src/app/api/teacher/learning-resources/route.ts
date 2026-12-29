import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  LearningResourceKind,
  LearningResourceStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import {
  saveUploadedLearningResourceFile,
  saveUploadedSlideImageFile,
  StorageUploadError,
} from "@/lib/storage";
import {
  bindResolvedSlideImageAssets,
  type ExtractedSlideImage,
} from "@/lib/learning-resources/pptx-converter";
import {
  MAX_LEARNING_RESOURCE_SIZE_BYTES,
  validateLearningResourceFilename,
  type LearningResourceKindValue,
  type LearningResourceStatusValue,
  type RenderedSlideDeck,
} from "@/lib/learning-resources/types";
import { notifyClassStudentsOfLearningResource } from "@/lib/learning-resources/notifications";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

function parseOptionalPositiveInt(
  raw: FormDataEntryValue | null,
  max: number
): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const n = Number(str);
  if (!Number.isInteger(n) || n < 1 || n > max) return NaN;
  return n;
}

function resolveIncomingStatus(
  rawStatus: FormDataEntryValue | null,
  rawIsOpen: FormDataEntryValue | null
): LearningResourceStatusValue {
  const s = String(rawStatus || "").trim().toUpperCase();
  if (s === "DRAFT" || s === "PUBLISHED" || s === "CLOSED") {
    return s;
  }
  const openFlag = String(rawIsOpen ?? "true") !== "false";
  return openFlag ? "PUBLISHED" : "CLOSED";
}

function inferTitleFromFileName(fileName: string): string {
  const cleaned = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length >= 2) {
    return cleaned.slice(0, 160);
  }
  return "Bài giảng mới";
}

async function uploadExtractedSlideImages(params: {
  images: ExtractedSlideImage[];
  classId: string;
  classCode: string;
  resourceId: string;
  uploadedById: string;
  uploadedByName: string;
}): Promise<{ resolvedMap: Map<string, string>; failedCount: number }> {
  const resolvedMap = new Map<string, string>();
  let failedCount = 0;
  if (params.images.length === 0) {
    return { resolvedMap, failedCount };
  }

  // Tải song song tối đa 4 ảnh/lượt để giữ nhanh mà không vượt rate-limit Google Drive
  const CONCURRENCY = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < params.images.length) {
      const img = params.images[cursor++];
      try {
        const saved = await saveUploadedSlideImageFile({
          classId: params.classId,
          classCode: params.classCode,
          resourceId: params.resourceId,
          uploadedById: params.uploadedById,
          uploadedByName: params.uploadedByName,
          slideNumber: img.firstSlideNumber,
          imageIndex: img.imageIndex,
          ext: img.ext,
          buffer: img.buffer,
          contentType: img.mimeType,
        });
        resolvedMap.set(img.placeholderId, saved.assetId);
      } catch (err) {
        failedCount++;
        console.error(
          `Slide image upload failed (slide ${img.firstSlideNumber}, img ${img.imageIndex}):`,
          err
        );
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, params.images.length) }, () =>
      worker()
    )
  );

  return { resolvedMap, failedCount };
}

export async function GET(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const classIdFilter = searchParams.get("classId")?.trim() || undefined;
  const kindFilter = searchParams.get("kind")?.trim();
  const statusFilter = searchParams.get("status")?.trim().toUpperCase();

  const where: Prisma.LearningResourceWhereInput = {
    deletedAt: null,
    ...(classIdFilter ? { classId: classIdFilter } : {}),
    ...(kindFilter === "PPTX_LECTURE" || kindFilter === "XLSX_PRACTICE"
      ? { kind: kindFilter as LearningResourceKind }
      : {}),
    ...(statusFilter === "DRAFT" ||
    statusFilter === "PUBLISHED" ||
    statusFilter === "CLOSED"
      ? { status: statusFilter as LearningResourceStatus }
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
      status: true,
      isOpen: true,
      publishedAt: true,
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
                  student: {
                    role: "STUDENT",
                    status: "ACTIVE",
                    isTestAccount: false,
                  },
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
      status: r.status,
      isOpen: r.isOpen,
      publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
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

  let stage: "VALIDATE" | "CONVERT" | "UPLOAD_DRIVE" | "SAVE_DB" = "VALIDATE";

  try {
    const formData = await request.formData();
    const rawKind = String(formData.get("kind") || "").trim();
    if (rawKind !== "PPTX_LECTURE" && rawKind !== "XLSX_PRACTICE") {
      return NextResponse.json(
        {
          error:
            "Vui lòng chọn đúng loại nội dung: Bài giảng PowerPoint hoặc Bài thực hành Excel.",
        },
        { status: 400 }
      );
    }
    const kind = rawKind as LearningResourceKindValue;

    const classId = String(formData.get("classId") || "").trim();
    const status = resolveIncomingStatus(
      formData.get("status"),
      formData.get("isOpen")
    );
    const isOpen = status === "PUBLISHED";
    const publishedAt = status === "PUBLISHED" ? new Date() : null;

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
      return NextResponse.json(
        { error: "File tải lên bị rỗng (0 byte)." },
        { status: 400 }
      );
    }
    if (file.size > MAX_LEARNING_RESOURCE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `Dung lượng file (${(file.size / (1024 * 1024)).toFixed(
            2
          )} MB) vượt quá giới hạn tối đa 15 MB.`,
        },
        { status: 400 }
      );
    }

    const rawTitle = String(formData.get("title") || "").trim();
    const title =
      status === "DRAFT" && rawTitle.length < 2
        ? inferTitleFromFileName(file.name)
        : rawTitle;
    const chapter = String(formData.get("chapter") || "").trim() || null;
    const description =
      String(formData.get("description") || "").trim() || null;
    const sortOrderRaw = Number(
      String(formData.get("sortOrder") || "1").trim() || "1"
    );
    const sortOrder =
      Number.isInteger(sortOrderRaw) &&
      sortOrderRaw >= 0 &&
      sortOrderRaw <= 9999
        ? sortOrderRaw
        : 0;

    const maxViews = parseOptionalPositiveInt(formData.get("maxViews"), 1000);
    if (Number.isNaN(maxViews)) {
      return NextResponse.json(
        {
          error:
            "Giới hạn số lần xem phải là số nguyên từ 1 đến 1000 (hoặc để trống).",
        },
        { status: 400 }
      );
    }

    const maxViewDurationMinutes = parseOptionalPositiveInt(
      formData.get("maxViewDurationMinutes"),
      480
    );
    if (Number.isNaN(maxViewDurationMinutes)) {
      return NextResponse.json(
        {
          error:
            "Giới hạn thời lượng xem mỗi lần phải là số nguyên từ 1 đến 480 phút (hoặc để trống).",
        },
        { status: 400 }
      );
    }

    if (!classId) {
      return NextResponse.json(
        { error: "Vui lòng chọn lớp học phần." },
        { status: 400 }
      );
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
      return NextResponse.json(
        { error: "Không tìm thấy lớp học phần." },
        { status: 404 }
      );
    }
    if (!canUserManageClass(guard.user, cls)) {
      return NextResponse.json(
        {
          error:
            "Bạn chỉ được đăng bài giảng / bài thực hành vào lớp mình phụ trách.",
        },
        { status: 403 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    stage = "CONVERT";

    let pptxDeck: RenderedSlideDeck | null = null;
    let extractedImages: ExtractedSlideImage[] = [];
    let renderedContent: Prisma.InputJsonValue;
    let renderedItemCount = 0;
    let warnings: string[] = [];

    if (kind === "PPTX_LECTURE") {
      const { convertPptxBufferToDeck } = await import(
        "@/lib/learning-resources/pptx-converter"
      );
      const converted = await convertPptxBufferToDeck(buffer);
      if (!converted.ok) {
        return NextResponse.json(
          { error: `Lỗi chuyển đổi PowerPoint: ${converted.error}` },
          { status: 400 }
        );
      }
      pptxDeck = converted.deck;
      extractedImages = converted.extractedImages;
      renderedItemCount = converted.deck.slideCount;
      warnings = [...converted.deck.warnings];
      renderedContent = pptxDeck as unknown as Prisma.InputJsonValue;
    } else {
      const { convertXlsxBufferToWorkbook } = await import(
        "@/lib/learning-resources/xlsx-converter"
      );
      const converted = await convertXlsxBufferToWorkbook(buffer);
      if (!converted.ok) {
        return NextResponse.json(
          { error: `Lỗi chuyển đổi Excel: ${converted.error}` },
          { status: 400 }
        );
      }
      renderedContent = converted.workbook as unknown as Prisma.InputJsonValue;
      renderedItemCount = converted.workbook.sheetCount;
      warnings = [...converted.workbook.warnings];
    }

    const sourceMimeType =
      kind === "PPTX_LECTURE"
        ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    const resourceId = `lr_${crypto.randomBytes(12).toString("hex")}`;
    const uploaderLabel = `${guard.user.username} (${guard.user.fullName})`;

    stage = "UPLOAD_DRIVE";
    const savedSource = await saveUploadedLearningResourceFile({
      classId: cls.id,
      classCode: cls.code,
      kind,
      uploadedById: guard.user.id,
      uploadedByName: uploaderLabel,
      resourceId,
      originalName: file.name,
      buffer,
      contentType: sourceMimeType,
    });

    // Tách ảnh slide lớn (> 4 KB) lên Google Drive thư mục Learn on FBU/Ảnh/[Mã lớp]/ để Database không bị phình base64
    if (pptxDeck && extractedImages.length > 0) {
      const { resolvedMap, failedCount } = await uploadExtractedSlideImages({
        images: extractedImages,
        classId: cls.id,
        classCode: cls.code,
        resourceId,
        uploadedById: guard.user.id,
        uploadedByName: uploaderLabel,
      });
      pptxDeck = bindResolvedSlideImageAssets(pptxDeck, resolvedMap);
      if (failedCount > 0) {
        warnings.push(
          `Có ${failedCount} hình minh họa slide chưa lưu được lên kho ảnh Google Drive; toàn bộ văn bản và bảng của slide vẫn hiển thị đầy đủ.`
        );
      }
      renderedContent = pptxDeck as unknown as Prisma.InputJsonValue;
    }

    stage = "SAVE_DB";
    const created = await prisma.learningResource.create({
      data: {
        id: resourceId,
        classId: cls.id,
        creatorId: guard.user.id,
        kind: kind as LearningResourceKind,
        title,
        chapter,
        description,
        sortOrder,
        status: status as LearningResourceStatus,
        isOpen,
        publishedAt,
        maxViews,
        maxViewDurationMinutes,
        sourceFileName: file.name,
        sourceFileKey: savedSource.fileKey,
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
        createdAt: true,
      },
    });

    let notifiedStudentCount = 0;
    if (status === "PUBLISHED") {
      notifiedStudentCount = await notifyClassStudentsOfLearningResource({
        resourceId: created.id,
        classId: cls.id,
        classCode: cls.code,
        className: cls.name,
        title: created.title,
        kind,
        renderedItemCount: created.renderedItemCount,
        actorId: guard.user.id,
        actorName: guard.user.fullName,
      });
    }

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action:
        kind === "PPTX_LECTURE"
          ? "UPLOAD_PPTX_LECTURE"
          : "UPLOAD_XLSX_PRACTICE",
      detail: `${status === "DRAFT" ? "Tải nháp" : "Đăng"} ${
        kind === "PPTX_LECTURE"
          ? "bài giảng PowerPoint"
          : "bài thực hành Excel"
      } "${created.title}" vào lớp ${cls.code} (${created.renderedItemCount} ${
        kind === "PPTX_LECTURE" ? "slide" : "sheet"
      }) → ${savedSource.driveFolderPath}`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json(
      {
        resource: {
          ...created,
          classCode: cls.code,
          className: cls.name,
          driveFolderPath: savedSource.driveFolderPath,
          publishedAt: created.publishedAt
            ? created.publishedAt.toISOString()
            : null,
          createdAt: created.createdAt.toISOString(),
        },
        renderedContent,
        warnings,
        notifiedStudentCount,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error(`Upload learning resource error [${stage}]:`, err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      return NextResponse.json(
        {
          error: `Lỗi lưu thông tin bài giảng vào Database (${err.code}). Vui lòng kiểm tra dung lượng Database hoặc thử lại.`,
          errorCode: "DATABASE_ERROR",
        },
        { status: 500 }
      );
    }
    const rawMsg =
      err instanceof Error && err.message
        ? err.message.slice(0, 200)
        : "Không rõ chi tiết lỗi";
    const stagePrefix =
      stage === "CONVERT"
        ? "Lỗi chuyển đổi nội dung file"
        : stage === "UPLOAD_DRIVE"
        ? "Lỗi tải file lên Google Drive"
        : stage === "SAVE_DB"
        ? "Lỗi lưu bài giảng vào Database"
        : "Lỗi kiểm tra dữ liệu tải lên";
    return NextResponse.json(
      { error: `${stagePrefix}: ${rawMsg}` },
      { status: 500 }
    );
  }
}
