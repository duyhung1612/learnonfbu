import crypto from "crypto";
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings, getStartOfTodayVietnamUtc } from "@/lib/app-settings";
import {
  detectSupportedExtension,
  MAX_FILE_SIZE_BYTES,
  parseUploadedExamFile,
  validateExamFileMagicBytes,
} from "@/lib/parsers";
import { saveUploadedSourceFile } from "@/lib/storage";
import { validateZipBufferSafety } from "@/lib/parsers/zip-safety";
import { sweepExpiredDraftFiles } from "@/lib/storage/cleanup";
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
            error: `Chế độ Premium đang bật: tài khoản giáo viên miễn phí chỉ được tạo tối đa ${settings.freeTeacherMaxUploadsPerDay} bài kiểm tra mỗi ngày.`,
          },
          { status: 403 }
        );
      }
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const rawMode = formData.get("mode");
    const mode = rawMode === "extract" ? "extract" : "full";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file đề kiểm tra để tải lên." },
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
    if (
      ext === "docx" ||
      ext === "xlsx" ||
      ext === "pptx" ||
      ext === "pdf" ||
      ext === "csv"
    ) {
      const magicCheck = validateExamFileMagicBytes(ext, buffer);
      if (!magicCheck.valid) {
        return NextResponse.json(
          {
            error:
              magicCheck.error ||
              "Nội dung tệp không khớp định dạng đề thi hợp lệ.",
          },
          { status: 400 }
        );
      }
      if (ext === "docx" || ext === "xlsx" || ext === "pptx") {
        const zipSafety = await validateZipBufferSafety(buffer);
        if (!zipSafety.ok) {
          return NextResponse.json({ error: zipSafety.error }, { status: 400 });
        }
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

    const draftKeyId = `draft-${guard.user.id}-${crypto.randomUUID()}`;
    const sourceFileKey = await saveUploadedSourceFile({
      examId: draftKeyId,
      originalName: file.name,
      buffer,
      contentType: file.type || "application/octet-stream",
    });
    void sweepExpiredDraftFiles().catch(() => {});

    // Giữ nguyên dấu gạch ngang (-) trong tên file, nhưng tự bỏ hậu tố "Learn on FBU" nếu tên file nguồn chứa tên web
    const baseTitle = file.name
      .replace(/\.[^.]+$/, "")
      .replace(/_+/g, " ")
      .replace(/\s*(?:[—–\-|]\s*)?Learn\s+on\s+FBU\s*$/i, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    return NextResponse.json({
      fileName: file.name,
      fileType: parseResult.fileType,
      fileSize: file.size,
      sourceFileKey,
      defaultTitle: baseTitle || "Bài kiểm tra mới",
      questions: parseResult.questions,
      warnings: parseResult.warnings,
      aiReport: parseResult.aiReport ?? null,
    });
  } catch (err) {
    console.error("Teacher upload parse error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi đọc file tài liệu. Vui lòng thử lại.",
      },
      { status: 500 }
    );
  }
}
