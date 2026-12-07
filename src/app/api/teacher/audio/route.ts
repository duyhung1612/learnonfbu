import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { MAX_AUDIO_SIZE_BYTES } from "@/lib/parsers/types";
import {
  deleteUploadedStorageFile,
  saveUploadedAudioFile,
} from "@/lib/storage";

const ALLOWED_AUDIO_EXTENSIONS: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
};

function resolveAudioMimeType(fileName: string, rawType: string): string | null {
  const lower = fileName.toLowerCase();
  for (const [ext, mime] of Object.entries(ALLOWED_AUDIO_EXTENSIONS)) {
    if (lower.endsWith(ext)) {
      return mime;
    }
  }
  const cleanType = rawType.toLowerCase().trim();
  if (
    cleanType === "audio/mpeg" ||
    cleanType === "audio/mp3" ||
    cleanType === "audio/wav" ||
    cleanType === "audio/x-wav" ||
    cleanType === "audio/wave" ||
    cleanType === "audio/mp4" ||
    cleanType === "audio/m4a" ||
    cleanType === "audio/x-m4a" ||
    cleanType === "audio/aac"
  ) {
    return cleanType;
  }
  return null;
}

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file âm thanh (.mp3, .wav, .m4a)." },
        { status: 400 }
      );
    }

    const mimeType = resolveAudioMimeType(file.name, file.type);
    if (!mimeType) {
      return NextResponse.json(
        {
          error:
            "Định dạng file nghe chưa hợp lệ. Chỉ hỗ trợ tệp .mp3, .wav hoặc .m4a.",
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
    const audioFileKey = await saveUploadedAudioFile({
      scopeId: guard.user.id,
      originalName: file.name,
      buffer,
      contentType: mimeType,
    });

    return NextResponse.json({
      audioFileKey,
      audioFileName: file.name,
      audioFileSize: file.size,
      audioMimeType: mimeType,
      previewUrl: `/api/audio?key=${encodeURIComponent(audioFileKey)}`,
    });
  } catch (err) {
    console.error("Audio upload error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Không thể tải file nghe lên lúc này.",
      },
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
  const expectedSegment = `/audio/${guard.user.id}/`;
  if (guard.user.role !== "ADMIN" && !key.includes(expectedSegment)) {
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
