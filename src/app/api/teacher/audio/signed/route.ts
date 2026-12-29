import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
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
  buildGdriveStorageKey,
  computeBufferSha256,
  createSignedAudioUploadUrl,
  deleteUploadedStorageFile,
  getGoogleDriveFileMetadata,
  getMissingGoogleDriveEnvNames,
  hasStorageObjectPrefix,
  isGoogleDriveConfigured,
  parseAndValidateStorageKey,
  readUploadedSourceFile,
  recordDriveFileMetadata,
  StorageUploadError,
} from "@/lib/storage";

const initSignedSchema = z.object({
  fileName: z.string().trim().min(1).max(300),
  fileSize: z.number().int().min(1),
  classId: z.string().trim().max(100).optional().nullable(),
});

const confirmSignedSchema = z.object({
  driveFileId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{8,128}$/)
    .optional(),
  driveFolderId: z.string().trim().max(128).optional().nullable(),
  driveFolderPath: z.string().trim().max(260).optional().nullable(),
  classId: z.string().trim().max(100).optional().nullable(),
  classCode: z.string().trim().max(80).optional().nullable(),
  audioFileKey: z.string().trim().min(1).optional(),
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

  let resolvedClassId: string | null = null;
  let resolvedClassCode: string | null = null;
  if (parsed.data.classId) {
    const cls = await prisma.class.findUnique({
      where: { id: parsed.data.classId },
      select: { id: true, code: true, teacherId: true },
    });
    if (cls && canUserManageClass(guard.user, cls)) {
      resolvedClassId = cls.id;
      resolvedClassCode = cls.code;
    }
  }

  if (!isGoogleDriveConfigured()) {
    if (process.env.VERCEL) {
      const missing = getMissingGoogleDriveEnvNames();
      return NextResponse.json(
        {
          error: `Chưa cấu hình đầy đủ khóa Google Drive để tải file nghe > 4 MB trên Vercel (thiếu: ${missing.join(
            ", "
          )}).`,
          errorCode: "DRIVE_NOT_CONFIGURED",
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ mode: "server" });
  }

  try {
    const origin = request.headers.get("origin");
    const session = await createSignedAudioUploadUrl({
      scopeId: guard.user.id,
      classCode: resolvedClassCode,
      originalName: metaCheck.safeFileName,
      fileSize: parsed.data.fileSize,
      mimeType: metaCheck.mime,
      origin,
    });
    return NextResponse.json({
      mode: session.mode,
      uploadUrl: session.uploadUrl,
      driveFolderId: session.driveFolderId,
      driveFolderPath: session.driveFolderPath,
      classId: resolvedClassId,
      classCode: session.classFolderName,
      audioFileName: metaCheck.safeFileName,
      audioMimeType: metaCheck.mime,
    });
  } catch (err) {
    console.error("Signed Drive audio URL error:", err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Không thể khởi tạo phiên tải file nghe lên Google Drive." },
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

  const { driveFileId, driveFolderId, driveFolderPath, classId, classCode, fileName } =
    parsed.data;

  const extMeta = resolveAudioMimeByExtension(fileName);
  if (!extMeta) {
    return NextResponse.json(
      { error: "Định dạng file nghe chưa hợp lệ." },
      { status: 400 }
    );
  }

  // Luồng xác nhận Google Drive Resumable Upload
  if (driveFileId) {
    try {
      const meta = await getGoogleDriveFileMetadata(driveFileId);
      if (meta.trashed) {
        return NextResponse.json(
          { error: "File âm thanh trên Google Drive không còn tồn tại." },
          { status: 404 }
        );
      }
      if (driveFolderId && !meta.parents.includes(driveFolderId)) {
        return NextResponse.json(
          { error: "File âm thanh không nằm đúng thư mục Google Drive được cấp phép." },
          { status: 403 }
        );
      }
      if (meta.size <= 0 || meta.size > MAX_AUDIO_SIZE_BYTES) {
        return NextResponse.json(
          {
            error:
              meta.size <= 0
                ? "File âm thanh bị rỗng."
                : `Dung lượng file nghe vượt quá giới hạn tối đa ${Math.round(
                    MAX_AUDIO_SIZE_BYTES / (1024 * 1024)
                  )} MB.`,
          },
          { status: 400 }
        );
      }

      const audioFileKey = buildGdriveStorageKey(
        "audio",
        guard.user.id,
        driveFileId
      );
      const buffer = await readUploadedSourceFile(audioFileKey);
      if (!hasValidAudioSignature(buffer, extMeta.mime)) {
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
        return NextResponse.json({ error: metaCheck.error }, { status: 400 });
      }

      let validClassId: string | null = null;
      let validClassCode = classCode || "CHUNG";
      if (classId) {
        const cls = await prisma.class.findUnique({
          where: { id: classId },
          select: { id: true, code: true, teacherId: true },
        });
        if (cls && canUserManageClass(guard.user, cls)) {
          validClassId = cls.id;
          validClassCode = cls.code;
        }
      }

      await recordDriveFileMetadata({
        fileName: metaCheck.safeFileName,
        fileCategory: "Audio",
        mimeType: metaCheck.mime,
        fileSize: buffer.length,
        classId: validClassId,
        classCode: validClassCode,
        uploadedById: guard.user.id,
        uploadedByName: `${guard.user.username} (${guard.user.fullName})`,
        storageProvider: "GOOGLE_DRIVE",
        driveFileId,
        driveFolderId: driveFolderId || meta.parents[0] || null,
        driveFolderPath:
          driveFolderPath || `Learn on FBU/Audio/${validClassCode}`,
        storageKey: audioFileKey,
        partition: "audio",
        ownerScope: guard.user.id,
        contentSha256: computeBufferSha256(buffer),
        processingStatus: "READY",
        entityType: "QUESTION_AUDIO",
      });

      return NextResponse.json({
        audioFileKey,
        audioFileName: metaCheck.safeFileName,
        audioFileSize: buffer.length,
        audioMimeType: metaCheck.mime,
        previewUrl: `/api/audio?key=${encodeURIComponent(audioFileKey)}`,
      });
    } catch (err) {
      console.error("Confirm Drive signed audio error:", err);
      if (err instanceof StorageUploadError) {
        return NextResponse.json(
          { error: err.message, errorCode: err.code },
          { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
        );
      }
      return NextResponse.json(
        { error: "Không thể xác nhận tệp âm thanh vừa tải lên Google Drive." },
        { status: 500 }
      );
    }
  }

  // Giữ tương thích xác nhận khóa cũ nếu có
  const audioFileKey = parsed.data.audioFileKey || "";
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
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Không thể xác nhận tệp âm thanh vừa tải lên." },
      { status: 500 }
    );
  }
}
