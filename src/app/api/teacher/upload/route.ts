import { after, NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { canUserManageClass } from "@/lib/class-service";
import { getAppSettings, getStartOfTodayVietnamUtc } from "@/lib/app-settings";
import {
  detectSupportedExtension,
  MAX_FILE_SIZE_BYTES,
  parseUploadedExamFile,
  validateExamFileMagicBytes,
} from "@/lib/parsers";
import {
  computeBufferSha256,
  findReusableDriveSourceRecord,
  saveUploadedSourceFile,
  StorageUploadError,
} from "@/lib/storage";
import { validateZipBufferSafety } from "@/lib/parsers/zip-safety";
import { sweepExpiredDraftFilesThrottled } from "@/lib/storage/cleanup";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `upload_user:${guard.user.id}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác tải đề quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  try {
    const settings = await getAppSettings();
    if (
      settings.premiumEnabled &&
      guard.user.role === "TEACHER" &&
      !guard.user.isPremium
    ) {
      const startToday = getStartOfTodayVietnamUtc();
      const todayCount = await prisma.exam.count({
        where: {
          creatorId: guard.user.id,
          createdAt: { gte: startToday },
        },
      });
      if (todayCount >= settings.freeTeacherMaxUploadsPerDay) {
        return NextResponse.json(
          {
            error: `Chế độ Premium đang bật: tài khoản giảng viên miễn phí chỉ được tạo tối đa ${settings.freeTeacherMaxUploadsPerDay} bài kiểm tra mỗi ngày.`,
          },
          { status: 403 }
        );
      }
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const rawMode = formData.get("mode");
    const rawClassId = String(formData.get("classId") || "").trim();
    const mode = rawMode === "extract" ? "extract" : "full";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file đề kiểm tra để tải lên." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "File đề kiểm tra bị rỗng (0 byte)." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `Dung lượng file (${(file.size / (1024 * 1024)).toFixed(
            2
          )} MB) vượt quá giới hạn tối đa ${Math.round(
            MAX_FILE_SIZE_BYTES / (1024 * 1024)
          )} MB.`,
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = detectSupportedExtension(file.name);
    if (ext === "pptx" || ext === "ppt") {
      return NextResponse.json(
        {
          error: `File PowerPoint (.${ext}) không dùng cho Bộ câu hỏi Word/PDF. Vui lòng chuyển sang mục "Bài giảng PowerPoint" (cho sinh viên xem slide).`,
        },
        { status: 400 }
      );
    }
    if (ext === "xlsx" || ext === "xls") {
      return NextResponse.json(
        {
          error: `File Excel (.${ext}) không dùng cho Bộ câu hỏi Word/PDF. Vui lòng chuyển sang mục "Bài thực hành Excel" (cho sinh viên xem bảng tính).`,
        },
        { status: 400 }
      );
    }
    if (ext === "csv") {
      return NextResponse.json(
        {
          error:
            'File .csv không dùng cho Bộ câu hỏi Word/PDF. Nếu là bảng tính thực hành, hãy lưu sang .xlsx và chuyển sang mục "Bài thực hành Excel"; nếu là bài giảng slide, chuyển sang mục "Bài giảng PowerPoint".',
        },
        { status: 400 }
      );
    }
    if (ext === "doc") {
      return NextResponse.json(
        {
          error:
            'Định dạng .doc cũ chưa được hỗ trợ. Vui lòng mở bằng Word và lưu thành .docx rồi tải lên mục "Bộ câu hỏi Word/PDF".',
        },
        { status: 400 }
      );
    }
    if (ext !== "docx" && ext !== "pdf") {
      return NextResponse.json(
        {
          error: `Định dạng ".${ext || "không rõ"}" không hợp lệ cho Bộ câu hỏi. Mục này chỉ nhận file Word (.docx) hoặc PDF (.pdf).`,
        },
        { status: 400 }
      );
    }

    const magicCheck = validateExamFileMagicBytes(ext, buffer);
    if (!magicCheck.valid) {
      return NextResponse.json(
        {
          error:
            magicCheck.error ||
            "Nội dung tệp không khớp định dạng bộ câu hỏi Word/PDF hợp lệ.",
        },
        { status: 400 }
      );
    }
    if (ext === "docx") {
      const zipSafety = await validateZipBufferSafety(buffer);
      if (!zipSafety.ok) {
        return NextResponse.json({ error: zipSafety.error }, { status: 400 });
      }
      if (!zipSafety.zip.file("word/document.xml")) {
        return NextResponse.json(
          {
            error:
              "Tệp .docx không chứa cấu trúc Word hợp lệ (thiếu word/document.xml). Vui lòng kiểm tra lại không đổi đuôi nhầm từ PPTX/XLSX sang DOCX.",
          },
          { status: 400 }
        );
      }
    }

    // Xác định lớp để phân loại ngay vào Learn on FBU/Word/[Mã lớp] hoặc Learn on FBU/PDF/[Mã lớp]
    let resolvedClassId: string | null = null;
    let resolvedClassCode: string | null = null;
    if (rawClassId) {
      const cls = await prisma.class.findUnique({
        where: { id: rawClassId },
        select: { id: true, code: true, teacherId: true },
      });
      if (cls && canUserManageClass(guard.user, cls)) {
        resolvedClassId = cls.id;
        resolvedClassCode = cls.code;
      }
    } else if (guard.user.role === "TEACHER") {
      const ownedClasses = await prisma.class.findMany({
        where: { teacherId: guard.user.id },
        select: { id: true, code: true },
        take: 2,
      });
      if (ownedClasses.length === 1) {
        resolvedClassId = ownedClasses[0].id;
        resolvedClassCode = ownedClasses[0].code;
      }
    }

    const parseResult = await parseUploadedExamFile({
      filename: file.name,
      buffer,
      mode,
    });

    if (!parseResult.success || parseResult.fatalError) {
      return NextResponse.json(
        {
          error:
            parseResult.fatalError ||
            "Không thể đọc nội dung câu hỏi từ file này.",
        },
        { status: 400 }
      );
    }

    let sourceFileKey: string | null = null;
    let storageWarning: string | null = null;
    const fileCategory = ext === "pdf" ? "PDF" : "Word";
    const sha256 = computeBufferSha256(buffer);

    const existingDriveRecord = await findReusableDriveSourceRecord({
      uploadedById: guard.user.id,
      contentSha256: sha256,
      fileCategory,
      classCode: resolvedClassCode,
    }).catch(() => null);

    if (existingDriveRecord?.storageKey) {
      sourceFileKey = existingDriveRecord.storageKey;
    } else {
      try {
        const saved = await saveUploadedSourceFile({
          ownerId: guard.user.id,
          ownerName: `${guard.user.username} (${guard.user.fullName})`,
          classId: resolvedClassId,
          classCode: resolvedClassCode,
          originalName: file.name,
          ext,
          buffer,
          contentType: file.type || "application/octet-stream",
        });
        sourceFileKey = saved.fileKey;
        after(async () => {
          await sweepExpiredDraftFilesThrottled().catch(() => {});
        });
      } catch (storageErr) {
        console.error("Teacher upload Drive storage error:", storageErr);
        if (storageErr instanceof StorageUploadError) {
          storageWarning = `Đã đọc câu hỏi thành công, nhưng chưa lưu được file gốc lên Google Drive: ${storageErr.message} Bạn vẫn có thể tiếp tục chuẩn hóa và xuất bản bài kiểm tra.`;
        } else {
          const detail =
            storageErr instanceof Error && storageErr.message
              ? storageErr.message.slice(0, 180)
              : "Không rõ nguyên nhân";
          storageWarning = `Đã đọc câu hỏi thành công, nhưng lỗi khi lưu file gốc lên Google Drive: ${detail}. Bạn vẫn có thể duyệt và xuất bản bài kiểm tra.`;
        }
      }
    }

    // Giữ nguyên dấu gạch ngang (-) trong tên file, nhưng tự bỏ hậu tố "Learn on FBU" nếu tên file nguồn chứa tên web
    const baseTitle = file.name
      .replace(/\.[^.]+$/, "")
      .replace(/_+/g, " ")
      .replace(/\s*(?:[—–\-|]\s*)?Learn\s+on\s+FBU\s*$/i, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    const warnings = storageWarning
      ? [...parseResult.warnings, storageWarning]
      : parseResult.warnings;

    return NextResponse.json({
      fileName: file.name,
      fileType: parseResult.fileType,
      fileSize: file.size,
      sourceFileKey,
      storageWarning,
      defaultTitle: baseTitle || "Bài kiểm tra mới",
      questions: parseResult.questions,
      warnings,
      aiReport: parseResult.aiReport ?? null,
    });
  } catch (err) {
    console.error("Teacher upload parse error:", err);
    const detail =
      err instanceof Error && err.message
        ? err.message.slice(0, 180)
        : "Không rõ chi tiết lỗi";
    return NextResponse.json(
      { error: `Lỗi khi đọc và xử lý file tài liệu: ${detail}` },
      { status: 500 }
    );
  }
}
