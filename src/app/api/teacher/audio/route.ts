import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import {
  hasValidAudioSignature,
  validateAudioMetadata,
} from "@/lib/audio-validation";
import {
  deleteUploadedStorageFile,
  hasStorageObjectPrefix,
  parseAndValidateStorageKey,
  saveUploadedAudioFile,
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
    const audioFileKey = await saveUploadedAudioFile({
      scopeId: guard.user.id,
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
    return NextResponse.json(
      { error: "Không thể tải file nghe lên lúc này." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const key = typeof body?.audioFileKey === "string" ? body.audioFileKey.trim() : "";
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

  const { prisma } = await import("@/lib/db/prisma");
  const usedCount = await prisma.question.count({
    where: { audioFileKey: key },
  });
  if (usedCount > 0) {
    return NextResponse.json(
      {
        error: `File nghe đang được gắn cho ${usedCount} câu hỏi trong hệ thống. Vui lòng gỡ khỏi câu hỏi hoặc xóa bài kiểm tra trước khi xóa file.`,
      },
      { status: 400 }
    );
  }

  // Cho phép giảng viên xóa file draft của chính mình; file đã gắn vào DB có thể cập nhật trong đề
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
        { error: "Bạn không có quyền xóa file nghe này." },
        { status: 403 }
      );
    }
  }

  await deleteUploadedStorageFile(key);
  return NextResponse.json({ ok: true });
}
