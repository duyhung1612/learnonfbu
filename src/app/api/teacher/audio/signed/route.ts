import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApi } from "@/lib/auth/api-guard";
import {
  hasValidAudioSignature,
  resolveAudioMimeByExtension,
  validateAudioMetadata,
} from "@/lib/audio-validation";
import { MAX_AUDIO_SIZE_BYTES } from "@/lib/parsers/types";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import {
  createSignedAudioUploadUrl,
  deleteUploadedStorageFile,
  hasStorageObjectPrefix,
  isSupabaseStorageConfigured,
  parseAndValidateStorageKey,
  readUploadedSourceFile,
} from "@/lib/storage";

const initSignedSchema = z.object({
  fileName: z.string().trim().min(1).max(300),
  fileSize: z.number().int().min(1),
});

const confirmSignedSchema = z.object({
  audioFileKey: z.string().trim().min(1),
  fileName: z.string().trim().min(1).max(300),
});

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

  const body = await request.json().catch(() => null);
  const parsed = initSignedSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thông tin file âm thanh không hợp lệ." },
      { status: 400 }
    );
  }

  const metaCheck = validateAudioMetadata({
    fileName: parsed.data.fileName,
    fileSize: parsed.data.fileSize,
  });
  if (!metaCheck.ok) {
    return NextResponse.json({ error: metaCheck.error }, { status: 400 });
  }

  if (!isSupabaseStorageConfigured()) {
    if (process.env.VERCEL) {
      return NextResponse.json(
        {
          error:
            "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để tải file nghe lớn hơn 4 MB trên Vercel.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ mode: "server" });
  }

  try {
    const signed = await createSignedAudioUploadUrl({
      scopeId: guard.user.id,
      originalName: metaCheck.safeFileName,
    });
    return NextResponse.json({
      mode: "supabase-signed",
      signedUrl: signed.signedUrl,
      audioFileKey: signed.audioFileKey,
      audioFileName: metaCheck.safeFileName,
      audioMimeType: metaCheck.mime,
    });
  } catch (err) {
    console.error("Signed audio URL error:", err);
    return NextResponse.json(
      { error: "Không thể khởi tạo phiên tải file nghe lên lúc này." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `audio_confirm:${guard.user.id}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn xác nhận file nghe quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = confirmSignedSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thiếu thông tin xác nhận file nghe." },
      { status: 400 }
    );
  }

  const { audioFileKey, fileName } = parsed.data;
  const keyMeta = parseAndValidateStorageKey(audioFileKey, ["audio"]);
  if (
    !keyMeta ||
    !hasStorageObjectPrefix(audioFileKey, "audio", `${guard.user.id}/`)
  ) {
    return NextResponse.json(
      { error: "Khóa file nghe không hợp lệ hoặc không thuộc quyền sở hữu." },
      { status: 403 }
    );
  }

  const extMeta = resolveAudioMimeByExtension(fileName);
  if (!extMeta) {
    await deleteUploadedStorageFile(audioFileKey).catch(() => {});
    return NextResponse.json(
      { error: "Định dạng file nghe chưa hợp lệ." },
      { status: 400 }
    );
  }

  try {
    const buffer = await readUploadedSourceFile(audioFileKey);
    if (buffer.length === 0 || buffer.length > MAX_AUDIO_SIZE_BYTES) {
      await deleteUploadedStorageFile(audioFileKey).catch(() => {});
      return NextResponse.json(
        {
          error:
            buffer.length === 0
              ? "File âm thanh bị rỗng."
              : `Dung lượng file nghe vượt quá giới hạn tối đa ${Math.round(
                  MAX_AUDIO_SIZE_BYTES / (1024 * 1024)
                )} MB.`,
        },
        { status: 400 }
      );
    }

    if (!hasValidAudioSignature(buffer, extMeta.mime)) {
      await deleteUploadedStorageFile(audioFileKey).catch(() => {});
      return NextResponse.json(
        {
          error:
            "Nội dung tệp không khớp với phần mở rộng âm thanh .mp3, .wav hoặc .m4a.",
        },
        { status: 400 }
      );
    }

    const metaCheck = validateAudioMetadata({
      fileName,
      fileSize: buffer.length,
    });
    if (!metaCheck.ok) {
      await deleteUploadedStorageFile(audioFileKey).catch(() => {});
      return NextResponse.json({ error: metaCheck.error }, { status: 400 });
    }

    return NextResponse.json({
      audioFileKey,
      audioFileName: metaCheck.safeFileName,
      audioFileSize: buffer.length,
      audioMimeType: metaCheck.mime,
      previewUrl: `/api/audio?key=${encodeURIComponent(audioFileKey)}`,
    });
  } catch (err) {
    console.error("Confirm signed audio error:", err);
    return NextResponse.json(
      { error: "Không thể xác nhận tệp âm thanh vừa tải lên." },
      { status: 500 }
    );
  }
}
