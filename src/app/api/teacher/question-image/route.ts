import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { MAX_QUESTION_IMAGE_SIZE_BYTES } from "@/lib/parsers/types";
import {
  deleteUploadedStorageFile,
  hasStorageObjectPrefix,
  parseAndValidateStorageKey,
  saveUploadedQuestionImageFile,
} from "@/lib/storage";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const ALLOWED_IMAGE_EXTENSIONS: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function detectImageMimeBySignature(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

function resolveRequestedImageMime(fileName: string, rawType: string): string | null {
  const lower = fileName.toLowerCase();
  for (const [ext, mime] of Object.entries(ALLOWED_IMAGE_EXTENSIONS)) {
    if (lower.endsWith(ext)) return mime;
  }
  const cleanType = rawType.toLowerCase().trim();
  if (cleanType === "image/png" || cleanType === "image/jpeg" || cleanType === "image/webp") {
    return cleanType;
  }
  return null;
}

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `question_img_upload:${guard.user.id}`,
    maxRequests: 40,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn tải ảnh câu hỏi quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp ảnh (.png, .jpg, .webp)." },
        { status: 400 }
      );
    }

    const declaredMime = resolveRequestedImageMime(file.name, file.type);
    if (!declaredMime) {
      return NextResponse.json(
        { error: "Định dạng ảnh chưa hỗ trợ. Chỉ chấp nhận PNG, JPG/JPEG hoặc WebP." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "Tệp ảnh bị rỗng." },
        { status: 400 }
      );
    }

    if (file.size > MAX_QUESTION_IMAGE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `Dung lượng ảnh vượt quá tối đa ${Math.round(
            MAX_QUESTION_IMAGE_SIZE_BYTES / (1024 * 1024)
          )} MB.`,
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedMime = detectImageMimeBySignature(buffer);
    if (!detectedMime) {
      return NextResponse.json(
        {
          error:
            "Nội dung tệp không khớp định dạng ảnh PNG, JPG hoặc WebP hợp lệ.",
        },
        { status: 400 }
      );
    }

    const imageFileKey = await saveUploadedQuestionImageFile({
      scopeId: guard.user.id,
      originalName: file.name,
      buffer,
      contentType: detectedMime,
    });

    return NextResponse.json({
      imageFileKey,
      imageFileName: file.name,
      imageFileSize: file.size,
      imageMimeType: detectedMime,
      previewUrl: `/api/question-image?key=${encodeURIComponent(imageFileKey)}`,
    });
  } catch (err) {
    console.error("Question image upload error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Không thể tải ảnh câu hỏi lên lúc này.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const key =
    typeof body?.imageFileKey === "string" ? body.imageFileKey.trim() : "";
  if (!key) {
    return NextResponse.json(
      { error: "Thiếu khóa ảnh cần xóa." },
      { status: 400 }
    );
  }
  if (!parseAndValidateStorageKey(key, ["question-images"])) {
    return NextResponse.json(
      { error: "Khóa ảnh không hợp lệ." },
      { status: 400 }
    );
  }

  const { prisma } = await import("@/lib/db/prisma");
  const usedCount = await prisma.question.count({
    where: { imageFileKey: key },
  });
  if (usedCount > 0) {
    return NextResponse.json(
      {
        error: `Ảnh này đang được gắn cho ${usedCount} câu hỏi trong hệ thống. Vui lòng gỡ khỏi câu hỏi trước khi xóa tệp.`,
      },
      { status: 400 }
    );
  }

  if (
    guard.user.role !== "ADMIN" &&
    !hasStorageObjectPrefix(key, "question-images", `${guard.user.id}/`)
  ) {
    const ownedQuestion = await prisma.question.findFirst({
      where: {
        imageFileKey: key,
        exam: { creatorId: guard.user.id },
      },
      select: { id: true },
    });
    if (!ownedQuestion) {
      return NextResponse.json(
        { error: "Bạn không có quyền xóa ảnh này." },
        { status: 403 }
      );
    }
  }

  await deleteUploadedStorageFile(key);
  return NextResponse.json({ ok: true });
}
