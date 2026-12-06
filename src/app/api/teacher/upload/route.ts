import crypto from "crypto";
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import {
  MAX_FILE_SIZE_BYTES,
  parseUploadedExamFile,
} from "@/lib/parsers";
import { saveUploadedSourceFile } from "@/lib/storage";

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");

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
    const parseResult = await parseUploadedExamFile({
      filename: file.name,
      buffer,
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

    const baseTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

    return NextResponse.json({
      fileName: file.name,
      fileType: parseResult.fileType,
      fileSize: file.size,
      sourceFileKey,
      defaultTitle: baseTitle || "Bài kiểm tra mới",
      questions: parseResult.questions,
      warnings: parseResult.warnings,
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
