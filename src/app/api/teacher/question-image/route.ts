import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { validateUploadedImageFile } from "@/lib/image-validation";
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

    const validated = await validateUploadedImageFile(
      file,
      MAX_QUESTION_IMAGE_SIZE_BYTES
    );
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const imageFileKey = await saveUploadedQuestionImageFile({
      scopeId: guard.user.id,
      originalName: validated.fileName,
      buffer: validated.buffer,
      contentType: validated.mimeType,
    });

    return NextResponse.json({
      imageFileKey,
      imageFileName: validated.fileName,
      imageFileSize: validated.buffer.length,
      imageMimeType: validated.mimeType,
      previewUrl: `/api/question-image?key=${encodeURIComponent(imageFileKey)}`,
    });
  } catch (err) {
    console.error("Question image upload error:", err);
    return NextResponse.json(
      { error: "Không thể tải ảnh câu hỏi lên lúc này." },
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
