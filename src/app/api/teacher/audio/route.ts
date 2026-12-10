import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { MAX_AUDIO_SIZE_BYTES } from "@/lib/parsers/types";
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

function hasValidAudioSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  const b0 = buffer[0];
  const b1 = buffer[1];
  const b2 = buffer[2];
  const b3 = buffer[3];

  if (mimeType === "audio/wav") {
    return (
      buffer.length >= 12 &&
      b0 === 0x52 &&
      b1 === 0x49 &&
      b2 === 0x46 &&
      b3 === 0x46 &&
      buffer.subarray(8, 12).toString("ascii") === "WAVE"
    );
  }

  if (mimeType === "audio/mpeg") {
    // ID3 tag hoặc frame sync MPEG audio hợp lệ (Layer III/II/I, bitrate index != 0xF)
    const isId3 = b0 === 0x49 && b1 === 0x44 && b2 === 0x33;
    const isMpegFrame =
      b0 === 0xff &&
      (b1 & 0xe0) === 0xe0 &&
      (b1 & 0x06) !== 0x00 &&
      (b2 & 0xf0) !== 0xf0;
    return isId3 || isMpegFrame;
  }

  if (mimeType === "audio/mp4") {
    // M4A ISO Base Media (`ftyp`) hoặc ADTS AAC frame sync (`0xFF` + `0xF0`/`0xF1` layer=00)
    const isFtyp =
      buffer.length >= 8 &&
      buffer.subarray(4, 8).toString("ascii") === "ftyp";
    const isAdts = b0 === 0xff && (b1 & 0xf6) === 0xf0;
    return isFtyp || isAdts;
  }

  return false;
}

const ALLOWED_AUDIO_EXTENSIONS: Array<{ ext: string; mime: string }> = [
  { ext: ".mp3", mime: "audio/mpeg" },
  { ext: ".wav", mime: "audio/wav" },
  { ext: ".m4a", mime: "audio/mp4" },
];

function resolveAudioMimeByExtension(
  fileName: string
): { ext: string; mime: string } | null {
  const lower = (fileName || "").trim().toLowerCase();
  for (const item of ALLOWED_AUDIO_EXTENSIONS) {
    if (lower.endsWith(item.ext)) {
      return item;
    }
  }
  return null;
}

function normalizeAudioFileName(fileName: string, canonicalExt: string): string {
  const baseName = (fileName || "audio").split(/[\\/]/).pop() || "audio";
  const stem = baseName.replace(/\.[^.]+$/, "") || "audio";
  return `${stem}${canonicalExt}`;
}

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

    const audioMeta = resolveAudioMimeByExtension(file.name);
    if (!audioMeta) {
      return NextResponse.json(
        {
          error:
            "Định dạng file nghe chưa hợp lệ. Chỉ hỗ trợ tệp đuôi .mp3, .wav hoặc .m4a.",
        },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "File âm thanh bị rỗng." },
        { status: 400 }
      );
    }

    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `Dung lượng file nghe vượt quá giới hạn tối đa ${Math.round(
            MAX_AUDIO_SIZE_BYTES / (1024 * 1024)
          )} MB.`,
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!hasValidAudioSignature(buffer, audioMeta.mime)) {
      return NextResponse.json(
        {
          error:
            "Nội dung tệp không khớp với phần mở rộng âm thanh .mp3, .wav hoặc .m4a.",
        },
        { status: 400 }
      );
    }
    const safeFileName = normalizeAudioFileName(file.name, audioMeta.ext);
    const audioFileKey = await saveUploadedAudioFile({
      scopeId: guard.user.id,
      originalName: safeFileName,
      buffer,
      contentType: audioMeta.mime,
    });

    return NextResponse.json({
      audioFileKey,
      audioFileName: safeFileName,
      audioFileSize: file.size,
      audioMimeType: audioMeta.mime,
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

  // Cho phép giáo viên xóa file draft của chính mình; file đã gắn vào DB có thể cập nhật trong đề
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
