import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { canUserManageClass } from "@/lib/class-service";
import {
  hasValidAudioSignature,
  validateAudioMetadata,
} from "@/lib/audio-validation";
import {
  deleteUploadedStorageFile,
  hasStorageObjectPrefix,
  parseAndValidateStorageKey,
  saveUploadedAudioFile,
  StorageUploadError,
} from "@/lib/storage";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `audio_upload:${guard.user.id}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn tải file nghe quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const rawClassId = String(formData.get("classId") || "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file âm thanh (.mp3, .wav, .m4a)." },
        { status: 400 }
      );
    }

    const metaCheck = validateAudioMetadata({
      fileName: file.name,
      fileSize: file.size,
    });
    if (!metaCheck.ok) {
      return NextResponse.json({ error: metaCheck.error }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!hasValidAudioSignature(buffer, metaCheck.mime)) {
      return NextResponse.json(
        {
          error:
            "Nội dung tệp không khớp với phần mở rộng âm thanh .mp3, .wav hoặc .m4a.",
        },
        { status: 400 }
      );
    }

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
    }

    const audioFileKey = await saveUploadedAudioFile({
      scopeId: guard.user.id,
      uploaderName: `${guard.user.username} (${guard.user.fullName})`,
      classId: resolvedClassId,
      classCode: resolvedClassCode,
      originalName: metaCheck.safeFileName,
      buffer,
      contentType: metaCheck.mime,
    });

    return NextResponse.json({
      audioFileKey,
      audioFileName: metaCheck.safeFileName,
      audioFileSize: buffer.length,
      audioMimeType: metaCheck.mime,
      previewUrl: `/api/audio?key=${encodeURIComponent(audioFileKey)}`,
    });
  } catch (err) {
    console.error("Audio upload error:", err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    const detail =
      err instanceof Error && err.message ? err.message.slice(0, 180) : "";
    return NextResponse.json(
      {
        error: detail
          ? `Không thể tải file nghe lên Google Drive: ${detail}`
          : "Không thể tải file nghe lên Google Drive lúc này.",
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
    typeof body?.audioFileKey === "string" ? body.audioFileKey.trim() : "";
  if (!key) {
    return NextResponse.json(
      { error: "Thiếu khóa file nghe cần xóa." },
      { status: 400 }
    );
  }
  if (!parseAndValidateStorageKey(key, ["audio"])) {
    return NextResponse.json(
      { error: "Khóa file nghe không hợp lệ." },
      { status: 400 }
    );
  }

  const usedCount = await prisma.question.count({
    where: { audioFileKey: key },
  });
  if (usedCount > 0) {
    return NextResponse.json(
      {
        error: `File nghe đang được gắn cho ${usedCount} câu hỏi trong hệ thống. Vui lòng gỡ khỏi câu hỏi hoặc xóa bài kiểm tra trước khi gỡ file.`,
      },
      { status: 400 }
    );
  }

  if (
    guard.user.role !== "ADMIN" &&
    !hasStorageObjectPrefix(key, "audio", `${guard.user.id}/`)
  ) {
    const ownedQuestion = await prisma.question.findFirst({
      where: {
        audioFileKey: key,
        exam: { creatorId: guard.user.id },
      },
      select: { id: true },
    });
    if (!ownedQuestion) {
      return NextResponse.json(
        { error: "Bạn không có quyền gỡ file nghe này." },
        { status: 403 }
      );
    }
  }

  await deleteUploadedStorageFile(key);
  return NextResponse.json({ ok: true });
}
