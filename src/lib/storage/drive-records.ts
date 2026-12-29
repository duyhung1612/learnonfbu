import crypto from "crypto";
import { prisma } from "@/lib/db/prisma";
import {
  isGoogleDriveConfigured,
  moveGoogleDriveFileToClassFolder,
  sanitizeDriveClassFolderName,
  type DriveFileCategory,
} from "./google-drive";

export type DriveFileProcessingStatus =
  | "UPLOADED"
  | "CONVERTED"
  | "READY"
  | "FAILED"
  | "ARCHIVED";

export type DriveFileEntityType =
  | "EXAM"
  | "LEARNING_RESOURCE"
  | "SLIDE_IMAGE"
  | "QUESTION_AUDIO"
  | "QUESTION_IMAGE"
  | "ORDER_BILL";

export function computeBufferSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export async function recordDriveFileMetadata(params: {
  fileName: string;
  fileCategory: DriveFileCategory;
  mimeType?: string | null;
  fileSize: number;
  classId?: string | null;
  classCode?: string | null;
  uploadedById?: string | null;
  uploadedByName?: string | null;
  storageProvider: "GOOGLE_DRIVE" | "LOCAL";
  driveFileId: string;
  driveFolderId?: string | null;
  driveFolderPath: string;
  storageKey: string;
  partition: string;
  ownerScope?: string | null;
  contentSha256?: string | null;
  processingStatus?: DriveFileProcessingStatus;
  processingError?: string | null;
  entityType?: DriveFileEntityType | null;
  entityId?: string | null;
}): Promise<{ id: string }> {
  const row = await prisma.driveFileRecord.upsert({
    where: { storageKey: params.storageKey },
    update: {
      fileName: params.fileName,
      fileCategory: params.fileCategory,
      mimeType: params.mimeType ?? null,
      fileSize: params.fileSize,
      ...(params.classId !== undefined ? { classId: params.classId } : {}),
      ...(params.classCode !== undefined ? { classCode: params.classCode } : {}),
      ...(params.driveFolderId !== undefined
        ? { driveFolderId: params.driveFolderId }
        : {}),
      driveFolderPath: params.driveFolderPath,
      processingStatus: params.processingStatus ?? "READY",
      processingError: params.processingError ?? null,
      ...(params.entityType !== undefined ? { entityType: params.entityType } : {}),
      ...(params.entityId !== undefined ? { entityId: params.entityId } : {}),
    },
    create: {
      fileName: params.fileName,
      fileCategory: params.fileCategory,
      mimeType: params.mimeType ?? null,
      fileSize: params.fileSize,
      classId: params.classId ?? null,
      classCode: params.classCode ?? null,
      uploadedById: params.uploadedById ?? null,
      uploadedByName: params.uploadedByName ?? null,
      storageProvider: params.storageProvider,
      driveFileId: params.driveFileId,
      driveFolderId: params.driveFolderId ?? null,
      driveFolderPath: params.driveFolderPath,
      storageKey: params.storageKey,
      partition: params.partition,
      ownerScope: params.ownerScope ?? null,
      contentSha256: params.contentSha256 ?? null,
      processingStatus: params.processingStatus ?? "READY",
      processingError: params.processingError ?? null,
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
    },
    select: { id: true },
  });
  return row;
}

export async function findReusableDriveSourceRecord(params: {
  uploadedById: string;
  contentSha256: string;
  fileCategory: Extract<DriveFileCategory, "Word" | "PDF">;
  classCode?: string | null;
}): Promise<{ storageKey: string; driveFolderPath: string } | null> {
  const expectedProvider = isGoogleDriveConfigured() ? "GOOGLE_DRIVE" : "LOCAL";
  const normalizedClass = params.classCode
    ? sanitizeDriveClassFolderName(params.classCode)
    : undefined;

  const existing = await prisma.driveFileRecord.findFirst({
    where: {
      uploadedById: params.uploadedById,
      contentSha256: params.contentSha256,
      fileCategory: params.fileCategory,
      storageProvider: expectedProvider,
      processingStatus: { in: ["UPLOADED", "CONVERTED", "READY"] },
      ...(normalizedClass ? { classCode: normalizedClass } : {}),
    },
    orderBy: { uploadedAt: "desc" },
    select: { storageKey: true, driveFolderPath: true },
  });

  return existing ?? null;
}

/**
 * Gắn các file đề thi (Word/PDF, Audio, Ảnh câu hỏi) vào đúng lớp `[Mã lớp]` trên Google Drive
 * ngay khi giảng viên lưu hoặc xuất bản bài kiểm tra.
 * Nếu file trước đó nằm ở `CHUA-GAN-LOP` hoặc `CHUNG`, tự động chuyển vào `Learn on FBU/[Nhóm]/[Mã lớp]/`
 * mà vẫn giữ nguyên `driveFileId` và `storageKey`.
 */
export async function assignDriveAssetsToClass(params: {
  storageKeys: Array<string | null | undefined>;
  classId: string;
  classCode: string;
  entityId: string;
}): Promise<void> {
  const uniqueKeys = Array.from(
    new Set(
      params.storageKeys
        .map((k) => (typeof k === "string" ? k.trim() : ""))
        .filter((k) => k.startsWith("gdrive://") || k.startsWith("local://"))
    )
  );
  if (uniqueKeys.length === 0) return;

  const records = await prisma.driveFileRecord.findMany({
    where: { storageKey: { in: uniqueKeys } },
    select: {
      id: true,
      storageProvider: true,
      driveFileId: true,
      fileCategory: true,
      classCode: true,
      entityId: true,
    },
  });
  if (records.length === 0) return;

  const targetClassCode = sanitizeDriveClassFolderName(params.classCode);

  for (const rec of records) {
    const needsMove =
      rec.storageProvider === "GOOGLE_DRIVE" &&
      isGoogleDriveConfigured() &&
      (!rec.classCode ||
        rec.classCode === "CHUA-GAN-LOP" ||
        rec.classCode === "CHUNG");

    let nextFolderId: string | undefined;
    let nextFolderPath: string | undefined;

    if (needsMove) {
      try {
        const moved = await moveGoogleDriveFileToClassFolder({
          driveFileId: rec.driveFileId,
          category: rec.fileCategory as DriveFileCategory,
          classCode: targetClassCode,
        });
        nextFolderId = moved.driveFolderId;
        nextFolderPath = moved.driveFolderPath;
      } catch (err) {
        // Best-effort move: vẫn giữ nguyên file hợp lệ ở thư mục hiện tại, không làm hỏng thao tác lưu đề
        console.error("Assign Drive asset to class folder error:", err);
      }
    }

    await prisma.driveFileRecord
      .update({
        where: { id: rec.id },
        data: {
          ...(!rec.classCode ||
          rec.classCode === "CHUA-GAN-LOP" ||
          rec.classCode === "CHUNG"
            ? {
                classId: params.classId,
                classCode: targetClassCode,
              }
            : {}),
          ...(nextFolderId ? { driveFolderId: nextFolderId } : {}),
          ...(nextFolderPath ? { driveFolderPath: nextFolderPath } : {}),
          ...(!rec.entityId ? { entityId: params.entityId } : {}),
          processingStatus: "READY",
        },
      })
      .catch(() => {});
  }
}

export async function reassignLearningResourceDriveFolder(params: {
  resourceId: string;
  sourceFileKey: string;
  newClassId: string;
  newClassCode: string;
}): Promise<string | null> {
  const targetClassCode = sanitizeDriveClassFolderName(params.newClassCode);
  const records = await prisma.driveFileRecord.findMany({
    where: {
      OR: [
        { storageKey: params.sourceFileKey },
        { entityType: "LEARNING_RESOURCE", entityId: params.resourceId },
        { entityType: "SLIDE_IMAGE", entityId: params.resourceId },
      ],
    },
    select: {
      id: true,
      storageKey: true,
      storageProvider: true,
      driveFileId: true,
      fileCategory: true,
      classCode: true,
      driveFolderPath: true,
    },
  });

  let updatedSourceFolderPath: string | null = null;

  for (const rec of records) {
    let nextFolderId: string | undefined;
    let nextFolderPath: string | undefined;

    if (
      rec.storageProvider === "GOOGLE_DRIVE" &&
      isGoogleDriveConfigured() &&
      rec.classCode !== targetClassCode
    ) {
      try {
        const moved = await moveGoogleDriveFileToClassFolder({
          driveFileId: rec.driveFileId,
          category: rec.fileCategory as DriveFileCategory,
          classCode: targetClassCode,
        });
        nextFolderId = moved.driveFolderId;
        nextFolderPath = moved.driveFolderPath;
      } catch (err) {
        console.error("Reassign learning resource Drive folder error:", err);
      }
    }

    if (rec.storageKey === params.sourceFileKey) {
      updatedSourceFolderPath = nextFolderPath ?? rec.driveFolderPath;
    }

    await prisma.driveFileRecord
      .update({
        where: { id: rec.id },
        data: {
          classId: params.newClassId,
          classCode: targetClassCode,
          ...(nextFolderId ? { driveFolderId: nextFolderId } : {}),
          ...(nextFolderPath ? { driveFolderPath: nextFolderPath } : {}),
        },
      })
      .catch(() => {});
  }

  return updatedSourceFolderPath;
}

export async function markDriveFileRecordArchived(storageKey: string): Promise<void> {
  await prisma.driveFileRecord
    .updateMany({
      where: { storageKey },
      data: { processingStatus: "ARCHIVED" },
    })
    .catch(() => {});
}
