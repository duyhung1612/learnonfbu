import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import zlib from "zlib";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createGoogleDriveResumableUploadSession,
  downloadGoogleDriveFileBuffer,
  DRIVE_ROOT_FOLDER_NAME,
  getGoogleDriveConfig,
  getMissingGoogleDriveEnvNames,
  isGoogleDriveConfigured,
  sanitizeDriveClassFolderName,
  sanitizeDriveDisplayFileName,
  StorageUploadError,
  streamGoogleDriveFileResponse,
  uploadBufferToGoogleDrive,
  type DriveFileCategory,
} from "./google-drive";
import {
  computeBufferSha256,
  markDriveFileRecordArchived,
  recordDriveFileMetadata,
  type DriveFileEntityType,
  type DriveFileProcessingStatus,
} from "./drive-records";

export {
  getGoogleDriveFileMetadata,
  getMissingGoogleDriveEnvNames,
  isGoogleDriveConfigured,
  sanitizeDriveClassFolderName,
  StorageUploadError,
  type DriveFileCategory,
  type StorageErrorCode,
} from "./google-drive";
export {
  assignDriveAssetsToClass,
  computeBufferSha256,
  findReusableDriveSourceRecord,
  reassignLearningResourceDriveFolder,
  recordDriveFileMetadata,
  type DriveFileEntityType,
  type DriveFileProcessingStatus,
} from "./drive-records";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), ".uploads");

let cachedSupabaseClient: {
  url: string;
  key: string;
  client: SupabaseClient;
} | null = null;

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "exam-sources";
  if (url && key) {
    return { url, key, bucket };
  }
  return null;
}

function getSupabaseClient(url: string, key: string): SupabaseClient {
  if (
    cachedSupabaseClient &&
    cachedSupabaseClient.url === url &&
    cachedSupabaseClient.key === key
  ) {
    return cachedSupabaseClient.client;
  }
  const client = createClient(url, key, {
    auth: { persistSession: false },
  });
  cachedSupabaseClient = { url, key, client };
  return client;
}

export const STORAGE_PARTITIONS = [
  "exams",
  "audio",
  "question-images",
  "order-bills",
  "learning-resources",
  "slide-images",
] as const;

export type StoragePartition = (typeof STORAGE_PARTITIONS)[number];

export interface ParsedStorageKey {
  scheme: "gdrive" | "supabase" | "local";
  bucket?: string;
  driveFileId?: string;
  objectKey: string;
  partition: StoragePartition;
}

/**
 * Kiểm tra và phân tách khóa lưu trữ chuẩn:
 * - `gdrive://<partition>/<scope>/<driveFileId>`
 * - `supabase://<bucket>/<partition>/...` (giữ tương thích đọc file cũ)
 * - `local://<partition>/...` (dev/test cục bộ)
 * Chặn path traversal (`..`, `\`, ký tự điều khiển, encode `%2e`/`%2f`) và kiểm tra phân vùng cho phép.
 */
export function parseAndValidateStorageKey(
  fileKey: string,
  allowedPartitions?: readonly StoragePartition[]
): ParsedStorageKey | null {
  if (!fileKey || typeof fileKey !== "string") return null;
  if (fileKey !== fileKey.trim()) return null;
  if (/[\0\\?#]/.test(fileKey) || /%(?:2e|2f|5c|00)/i.test(fileKey)) {
    return null;
  }

  let scheme: "gdrive" | "supabase" | "local";
  let bucket: string | undefined;
  let driveFileId: string | undefined;
  let objectKey: string;

  if (fileKey.startsWith("gdrive://")) {
    scheme = "gdrive";
    objectKey = fileKey.slice("gdrive://".length);
  } else if (fileKey.startsWith("supabase://")) {
    scheme = "supabase";
    const withoutScheme = fileKey.slice("supabase://".length);
    const firstSlash = withoutScheme.indexOf("/");
    if (firstSlash <= 0) return null;
    bucket = withoutScheme.slice(0, firstSlash);
    objectKey = withoutScheme.slice(firstSlash + 1);
    if (!/^[a-zA-Z0-9._-]+$/.test(bucket) || bucket.includes("..")) {
      return null;
    }
  } else if (fileKey.startsWith("local://")) {
    scheme = "local";
    objectKey = fileKey.slice("local://".length);
  } else {
    return null;
  }

  if (!objectKey || objectKey.startsWith("/") || objectKey.endsWith("/")) {
    return null;
  }
  const segments = objectKey.split("/");
  if (segments.length < 2) return null;
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return null;
  }
  if (path.posix.normalize(objectKey) !== objectKey) {
    return null;
  }

  const partition = segments[0] as StoragePartition;
  if (!(STORAGE_PARTITIONS as readonly string[]).includes(partition)) {
    return null;
  }
  if (allowedPartitions && !allowedPartitions.includes(partition)) {
    return null;
  }

  if (scheme === "gdrive") {
    if (segments.length < 3) return null;
    const candidateId = segments[segments.length - 1];
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(candidateId)) {
      return null;
    }
    driveFileId = candidateId;
  }

  return { scheme, bucket, driveFileId, objectKey, partition };
}

/**
 * Kiểm tra khóa thuộc đúng phân vùng và bắt đầu bằng tiền tố thư mục con (vd: `${userId}/`).
 */
export function hasStorageObjectPrefix(
  fileKey: string,
  partition: StoragePartition,
  prefixWithinPartition: string
): boolean {
  const parsed = parseAndValidateStorageKey(fileKey, [partition]);
  if (!parsed) return false;
  const rest = parsed.objectKey.slice(partition.length + 1);
  return rest.startsWith(prefixWithinPartition);
}

/**
 * Kiểm tra khóa tệp nguồn draft/tài khoản thuộc quyền sở hữu của giảng viên:
 * - Định dạng Google Drive mới: `gdrive://exams/u-<userId>/<driveFileId>`
 * - Định dạng cũ: `exams/draft-<userId>-.../<file>` hoặc `exams/u-<userId>/<sha256>.<ext>[.gz]`
 */
export function isOwnedDraftSourceKey(
  fileKey: string,
  userId: string,
  role: string
): boolean {
  const parsed = parseAndValidateStorageKey(fileKey, ["exams"]);
  if (!parsed) return false;
  if (role === "ADMIN") return true;
  const segments = parsed.objectKey.split("/");
  if (segments.length !== 3) return false;
  const safeUser = sanitizeOwnerSegment(userId);
  return (
    segments[1].startsWith(`draft-${userId}-`) ||
    segments[1] === `u-${safeUser}`
  );
}

export function sanitizeOwnerSegment(ownerId: string): string {
  return ownerId.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function sanitizeExtensionSegment(ext: string): string {
  const cleaned = ext.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  return cleaned || "bin";
}

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function buildGdriveStorageKey(
  partition: StoragePartition,
  scopeSegment: string,
  driveFileId: string
): string {
  const safeScope = sanitizeOwnerSegment(scopeSegment || "shared");
  return `gdrive://${partition}/${safeScope}/${driveFileId}`;
}

const SOURCE_GZIP_MIN_BYTES = 512;
const SOURCE_GZIP_MAX_RATIO = 0.9;
const MAX_GUNZIP_SOURCE_BYTES = 5 * 1024 * 1024;

export function maybeCompressSourceBuffer(buffer: Buffer): {
  storedBuffer: Buffer;
  gzipped: boolean;
} {
  if (buffer.length < SOURCE_GZIP_MIN_BYTES) {
    return { storedBuffer: buffer, gzipped: false };
  }
  const compressed = zlib.gzipSync(buffer, { level: 9 });
  if (compressed.length <= Math.floor(buffer.length * SOURCE_GZIP_MAX_RATIO)) {
    return { storedBuffer: compressed, gzipped: true };
  }
  return { storedBuffer: buffer, gzipped: false };
}

export function buildCanonicalSourceStorageKey(objectKey: string): string {
  const sb = getSupabaseConfig();
  if (sb && !isGoogleDriveConfigured()) {
    return `supabase://${sb.bucket}/${objectKey}`;
  }
  return `local://${objectKey}`;
}

export function computeSourceObjectKeyCandidates(params: {
  ownerId: string;
  ext: string;
  buffer: Buffer;
}): {
  hash: string;
  folder: string;
  plainObjectKey: string;
  gzipObjectKey: string;
  candidateKeys: string[];
} {
  const hash = crypto.createHash("sha256").update(params.buffer).digest("hex");
  const folder = `u-${sanitizeOwnerSegment(params.ownerId)}`;
  const safeExt = sanitizeExtensionSegment(params.ext);
  const plainObjectKey = `exams/${folder}/${hash}.${safeExt}`;
  const gzipObjectKey = `${plainObjectKey}.gz`;
  const sb = getSupabaseConfig();
  const keys = [`local://${plainObjectKey}`, `local://${gzipObjectKey}`];
  if (sb) {
    keys.unshift(`supabase://${sb.bucket}/${gzipObjectKey}`);
    keys.unshift(`supabase://${sb.bucket}/${plainObjectKey}`);
  }
  return {
    hash,
    folder,
    plainObjectKey,
    gzipObjectKey,
    candidateKeys: keys,
  };
}

async function saveToLocalFallback(
  objectKey: string,
  buffer: Buffer
): Promise<string> {
  if (
    !objectKey ||
    objectKey.includes("..") ||
    path.posix.normalize(objectKey) !== objectKey
  ) {
    throw new StorageUploadError(
      "Khóa lưu trữ tệp cục bộ không hợp lệ.",
      400,
      "STORAGE_UPLOAD_FAILED"
    );
  }
  const targetPath = path.resolve(LOCAL_UPLOAD_DIR, objectKey);
  const rootResolved = path.resolve(LOCAL_UPLOAD_DIR);
  if (!targetPath.startsWith(rootResolved + path.sep)) {
    throw new StorageUploadError(
      "Đường dẫn lưu trữ tệp không hợp lệ.",
      400,
      "STORAGE_UPLOAD_FAILED"
    );
  }
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, buffer);
  return `local://${objectKey}`;
}

function assertCloudStorageReadyOnVercel(featureLabel: string) {
  if (process.env.VERCEL && !isGoogleDriveConfigured()) {
    const missing = getMissingGoogleDriveEnvNames();
    throw new StorageUploadError(
      `Chưa cấu hình khóa kết nối Google Drive để ${featureLabel} (thiếu biến môi trường: ${missing.join(
        ", "
      )}). Vui lòng báo quản trị viên cấu hình trên Vercel.`,
      500,
      "DRIVE_NOT_CONFIGURED"
    );
  }
}

export interface SaveDriveBackedResult {
  fileKey: string;
  recordId: string | null;
  driveFileId: string | null;
  driveFolderPath: string;
  storedBytes: number;
  originalBytes: number;
  storageProvider: "GOOGLE_DRIVE" | "LOCAL";
}

async function saveToDriveOrLocal(params: {
  partition: StoragePartition;
  category: DriveFileCategory;
  classId?: string | null;
  classCode?: string | null;
  scopeSegment: string;
  localObjectKey: string;
  originalName: string;
  buffer: Buffer;
  contentType: string;
  uploadedById?: string | null;
  uploadedByName?: string | null;
  entityType?: DriveFileEntityType | null;
  entityId?: string | null;
  processingStatus?: DriveFileProcessingStatus;
  featureLabel: string;
  description?: string;
}): Promise<SaveDriveBackedResult> {
  const sha256 = computeBufferSha256(params.buffer);
  const safeClassFolder = sanitizeDriveClassFolderName(params.classCode);
  const displayName = sanitizeDriveDisplayFileName(params.originalName);

  if (isGoogleDriveConfigured()) {
    const uploaded = await uploadBufferToGoogleDrive({
      category: params.category,
      classCode: safeClassFolder,
      fileName: displayName,
      buffer: params.buffer,
      mimeType: params.contentType,
      description: params.description,
    });
    const fileKey = buildGdriveStorageKey(
      params.partition,
      params.scopeSegment,
      uploaded.driveFileId
    );
    const rec = await recordDriveFileMetadata({
      fileName: uploaded.fileName,
      fileCategory: params.category,
      mimeType: uploaded.mimeType,
      fileSize: uploaded.fileSize,
      classId: params.classId ?? null,
      classCode: uploaded.classFolderName,
      uploadedById: params.uploadedById ?? null,
      uploadedByName: params.uploadedByName ?? null,
      storageProvider: "GOOGLE_DRIVE",
      driveFileId: uploaded.driveFileId,
      driveFolderId: uploaded.driveFolderId,
      driveFolderPath: uploaded.driveFolderPath,
      storageKey: fileKey,
      partition: params.partition,
      ownerScope: params.scopeSegment,
      contentSha256: sha256,
      processingStatus: params.processingStatus ?? "READY",
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
    }).catch((err) => {
      console.error("Record DriveFileRecord metadata error:", err);
      return null;
    });

    return {
      fileKey,
      recordId: rec?.id ?? null,
      driveFileId: uploaded.driveFileId,
      driveFolderPath: uploaded.driveFolderPath,
      storedBytes: uploaded.fileSize,
      originalBytes: params.buffer.length,
      storageProvider: "GOOGLE_DRIVE",
    };
  }

  // Trên Vercel bắt buộc phải cấu hình Google Drive, tuyệt đối không rơi về Supabase Storage đã khóa 402
  assertCloudStorageReadyOnVercel(params.featureLabel);

  const fileKey = await saveToLocalFallback(params.localObjectKey, params.buffer);
  const localFolderPath = `${DRIVE_ROOT_FOLDER_NAME}/${params.category}/${safeClassFolder}`;
  const localFileId = `local_${crypto.randomBytes(12).toString("hex")}`;
  const rec = await recordDriveFileMetadata({
    fileName: displayName,
    fileCategory: params.category,
    mimeType: params.contentType,
    fileSize: params.buffer.length,
    classId: params.classId ?? null,
    classCode: safeClassFolder,
    uploadedById: params.uploadedById ?? null,
    uploadedByName: params.uploadedByName ?? null,
    storageProvider: "LOCAL",
    driveFileId: localFileId,
    driveFolderId: null,
    driveFolderPath: localFolderPath,
    storageKey: fileKey,
    partition: params.partition,
    ownerScope: params.scopeSegment,
    contentSha256: sha256,
    processingStatus: params.processingStatus ?? "READY",
    entityType: params.entityType ?? null,
    entityId: params.entityId ?? null,
  }).catch((err) => {
    console.error("Record local DriveFileRecord metadata error:", err);
    return null;
  });

  return {
    fileKey,
    recordId: rec?.id ?? null,
    driveFileId: localFileId,
    driveFolderPath: localFolderPath,
    storedBytes: params.buffer.length,
    originalBytes: params.buffer.length,
    storageProvider: "LOCAL",
  };
}

export async function saveUploadedSourceFile(params: {
  ownerId?: string;
  ownerName?: string | null;
  examId?: string;
  classId?: string | null;
  classCode?: string | null;
  originalName: string;
  ext?: string;
  buffer: Buffer;
  contentType: string;
}): Promise<{
  fileKey: string;
  driveFolderPath: string;
  storedBytes: number;
  originalBytes: number;
  gzipped: boolean;
}> {
  const extFromName = sanitizeExtensionSegment(
    params.ext ||
      (params.originalName.lastIndexOf(".") >= 0
        ? params.originalName.slice(params.originalName.lastIndexOf(".") + 1)
        : "bin")
  );
  const category: DriveFileCategory = extFromName === "pdf" ? "PDF" : "Word";
  const scopeSegment = params.ownerId
    ? `u-${sanitizeOwnerSegment(params.ownerId)}`
    : params.examId || "misc";
  const safeName = sanitizeFilename(params.originalName);
  const localObjectKey = `exams/${scopeSegment}/${Date.now()}-${safeName}`;
  const effectiveClassCode = params.classCode?.trim() || "CHUA-GAN-LOP";

  const saved = await saveToDriveOrLocal({
    partition: "exams",
    category,
    classId: params.classId ?? null,
    classCode: effectiveClassCode,
    scopeSegment,
    localObjectKey,
    originalName: params.originalName,
    buffer: params.buffer,
    contentType:
      extFromName === "pdf"
        ? "application/pdf"
        : extFromName === "docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : params.contentType,
    uploadedById: params.ownerId ?? null,
    uploadedByName: params.ownerName ?? null,
    entityType: "EXAM",
    entityId: params.examId ?? null,
    processingStatus: "READY",
    featureLabel: `lưu file đề ${category}`,
  });

  return {
    fileKey: saved.fileKey,
    driveFolderPath: saved.driveFolderPath,
    storedBytes: saved.storedBytes,
    originalBytes: saved.originalBytes,
    gzipped: false,
  };
}

export function isSupabaseStorageConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function isCloudFileStorageConfigured(): boolean {
  return isGoogleDriveConfigured();
}

export async function createSignedAudioUploadUrl(params: {
  scopeId: string;
  classCode?: string | null;
  originalName: string;
  fileSize: number;
  mimeType: string;
  origin?: string | null;
}): Promise<{
  mode: "google-drive-resumable";
  uploadUrl: string;
  driveFolderId: string;
  driveFolderPath: string;
  classFolderName: string;
  fileName: string;
}> {
  assertCloudStorageReadyOnVercel("tạo phiên tải file nghe lên Google Drive");
  const session = await createGoogleDriveResumableUploadSession({
    category: "Audio",
    classCode: params.classCode || "CHUNG",
    fileName: params.originalName,
    fileSize: params.fileSize,
    mimeType: params.mimeType,
    origin: params.origin,
  });
  return {
    mode: "google-drive-resumable",
    ...session,
  };
}

export async function saveUploadedAudioFile(params: {
  scopeId: string;
  uploaderName?: string | null;
  classId?: string | null;
  classCode?: string | null;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeName = sanitizeFilename(params.originalName);
  const localObjectKey = `audio/${sanitizeOwnerSegment(
    params.scopeId
  )}/${Date.now()}-${safeName}`;
  const saved = await saveToDriveOrLocal({
    partition: "audio",
    category: "Audio",
    classId: params.classId ?? null,
    classCode: params.classCode?.trim() || "CHUNG",
    scopeSegment: params.scopeId,
    localObjectKey,
    originalName: params.originalName,
    buffer: params.buffer,
    contentType: params.contentType,
    uploadedById: params.scopeId,
    uploadedByName: params.uploaderName ?? null,
    entityType: "QUESTION_AUDIO",
    processingStatus: "READY",
    featureLabel: "lưu file âm thanh bài nghe",
  });
  return saved.fileKey;
}

export async function saveUploadedQuestionImageFile(params: {
  scopeId: string;
  uploaderName?: string | null;
  classId?: string | null;
  classCode?: string | null;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeName = sanitizeFilename(params.originalName);
  const localObjectKey = `question-images/${sanitizeOwnerSegment(
    params.scopeId
  )}/${Date.now()}-${safeName}`;
  const saved = await saveToDriveOrLocal({
    partition: "question-images",
    category: "Ảnh",
    classId: params.classId ?? null,
    classCode: params.classCode?.trim() || "CHUNG",
    scopeSegment: params.scopeId,
    localObjectKey,
    originalName: params.originalName,
    buffer: params.buffer,
    contentType: params.contentType,
    uploadedById: params.scopeId,
    uploadedByName: params.uploaderName ?? null,
    entityType: "QUESTION_IMAGE",
    processingStatus: "READY",
    featureLabel: "lưu ảnh câu hỏi",
  });
  return saved.fileKey;
}

export async function saveUploadedOrderBillFile(params: {
  orderCode: string;
  orderId?: string | null;
  classId?: string | null;
  classCode?: string | null;
  uploadedById?: string | null;
  uploadedByName?: string | null;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeCode = params.orderCode.replace(/[^A-Za-z0-9_-]/g, "");
  const safeName = sanitizeFilename(params.originalName || "bill.png");
  const localObjectKey = `order-bills/${safeCode}/${Date.now()}-${safeName}`;
  const saved = await saveToDriveOrLocal({
    partition: "order-bills",
    category: "Bill",
    classId: params.classId ?? null,
    classCode: params.classCode?.trim() || "CHUNG",
    scopeSegment: safeCode,
    localObjectKey,
    originalName: `${safeCode}-${params.originalName || "bill.png"}`,
    buffer: params.buffer,
    contentType: params.contentType,
    uploadedById: params.uploadedById ?? null,
    uploadedByName: params.uploadedByName ?? null,
    entityType: "ORDER_BILL",
    entityId: params.orderId ?? null,
    processingStatus: "READY",
    featureLabel: "lưu ảnh bill chuyển khoản",
  });
  return saved.fileKey;
}

export async function saveUploadedLearningResourceFile(params: {
  classId: string;
  classCode: string;
  kind: "PPTX_LECTURE" | "XLSX_PRACTICE";
  uploadedById: string;
  uploadedByName?: string | null;
  resourceId?: string | null;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<SaveDriveBackedResult> {
  const safeClassId = params.classId.replace(/[^A-Za-z0-9_-]/g, "");
  const safeName = sanitizeFilename(params.originalName || "resource");
  const localObjectKey = `learning-resources/${safeClassId}/${Date.now()}-${safeName}`;
  const category: DriveFileCategory =
    params.kind === "PPTX_LECTURE" ? "PowerPoint" : "Excel";

  return saveToDriveOrLocal({
    partition: "learning-resources",
    category,
    classId: params.classId,
    classCode: params.classCode,
    scopeSegment: safeClassId,
    localObjectKey,
    originalName: params.originalName,
    buffer: params.buffer,
    contentType: params.contentType,
    uploadedById: params.uploadedById,
    uploadedByName: params.uploadedByName ?? null,
    entityType: "LEARNING_RESOURCE",
    entityId: params.resourceId ?? null,
    processingStatus: "CONVERTED",
    featureLabel:
      params.kind === "PPTX_LECTURE"
        ? "lưu bài giảng PowerPoint"
        : "lưu bài thực hành Excel",
  });
}

export async function saveUploadedSlideImageFile(params: {
  classId: string;
  classCode: string;
  resourceId: string;
  uploadedById: string;
  uploadedByName?: string | null;
  slideNumber: number;
  imageIndex: number;
  ext: string;
  buffer: Buffer;
  contentType: string;
}): Promise<{ assetId: string; fileKey: string; driveFolderPath: string }> {
  const safeClassId = params.classId.replace(/[^A-Za-z0-9_-]/g, "");
  const safeExt = sanitizeExtensionSegment(params.ext);
  const displayName = `slide-${params.resourceId.slice(-8)}-s${
    params.slideNumber
  }-img${params.imageIndex}.${safeExt}`;
  const localObjectKey = `slide-images/${safeClassId}/${Date.now()}-${displayName}`;

  const saved = await saveToDriveOrLocal({
    partition: "slide-images",
    category: "Ảnh",
    classId: params.classId,
    classCode: params.classCode,
    scopeSegment: safeClassId,
    localObjectKey,
    originalName: displayName,
    buffer: params.buffer,
    contentType: params.contentType,
    uploadedById: params.uploadedById,
    uploadedByName: params.uploadedByName ?? null,
    entityType: "SLIDE_IMAGE",
    entityId: params.resourceId,
    processingStatus: "READY",
    featureLabel: "lưu ảnh minh họa slide PowerPoint",
  });

  if (!saved.recordId) {
    throw new StorageUploadError(
      "Không thể lưu thông tin ảnh minh họa slide vào Database.",
      500,
      "STORAGE_UPLOAD_FAILED"
    );
  }

  return {
    assetId: saved.recordId,
    fileKey: saved.fileKey,
    driveFolderPath: saved.driveFolderPath,
  };
}

/**
 * Bảo vệ tuyệt đối file Drive & file Supabase Storage cũ:
 * - Với `gdrive://`: KHÔNG tự xóa file trên Google Drive (chỉ đánh dấu ARCHIVED trong DB).
 * - Với `supabase://`: Giữ nguyên file cũ trên Supabase Storage cho tới khi chủ web chủ động dọn.
 * - Với `local://`: Xóa file tạm cục bộ trên ổ đĩa dev.
 */
export async function deleteUploadedStorageFile(fileKey: string): Promise<void> {
  const parsed = parseAndValidateStorageKey(fileKey);
  if (!parsed) return;

  if (parsed.scheme === "gdrive") {
    await markDriveFileRecordArchived(fileKey);
    return;
  }

  if (parsed.scheme === "supabase") {
    // Giữ nguyên file cũ ở Supabase Storage theo yêu cầu an toàn dữ liệu
    return;
  }

  const resolved = path.resolve(LOCAL_UPLOAD_DIR, parsed.objectKey);
  const rootResolved = path.resolve(LOCAL_UPLOAD_DIR);
  if (!resolved.startsWith(rootResolved + path.sep)) return;
  await fs.unlink(resolved).catch(() => {});
  await markDriveFileRecordArchived(fileKey);
}

export async function listDraftStorageEntries(options?: {
  excludeFolders?: ReadonlySet<string>;
  excludeKeys?: ReadonlySet<string>;
}): Promise<Array<{ fileKey: string; updatedAtMs: number }>> {
  // Không bao giờ tự quét/xóa file trên Google Drive hoặc Supabase Storage cũ
  if (isGoogleDriveConfigured() || process.env.VERCEL) {
    return [];
  }

  const examsDir = path.join(LOCAL_UPLOAD_DIR, "exams");
  const out: Array<{ fileKey: string; updatedAtMs: number }> = [];
  let dirEntries: Array<{ name: string; isDirectory: () => boolean }> = [];
  try {
    dirEntries = await fs.readdir(examsDir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const entry of dirEntries) {
    if (!entry.isDirectory()) continue;
    const isLegacyDraft = entry.name.startsWith("draft-");
    const isPerUserDedup = entry.name.startsWith("u-");
    if (!isLegacyDraft && !isPerUserDedup) continue;
    if (isLegacyDraft && options?.excludeFolders?.has(entry.name)) continue;
    const draftDir = path.join(examsDir, entry.name);
    const files = await fs.readdir(draftDir).catch(() => [] as string[]);
    for (const fileName of files) {
      const fileKey = `local://exams/${entry.name}/${fileName}`;
      if (options?.excludeKeys?.has(fileKey)) continue;
      const fullPath = path.join(draftDir, fileName);
      const stat = await fs.stat(fullPath).catch(() => null);
      if (!stat || !stat.isFile()) continue;
      out.push({ fileKey, updatedAtMs: stat.mtimeMs });
    }
  }
  return out;
}

function maybeDecompressSourceBuffer(
  parsed: ParsedStorageKey,
  buffer: Buffer
): Buffer {
  if (parsed.partition === "exams" && parsed.objectKey.endsWith(".gz")) {
    return zlib.gunzipSync(buffer, {
      maxOutputLength: MAX_GUNZIP_SOURCE_BYTES,
    });
  }
  return buffer;
}

export async function readUploadedSourceFile(fileKey: string): Promise<Buffer> {
  const parsed = parseAndValidateStorageKey(fileKey);
  if (!parsed) {
    throw new StorageUploadError(
      "Đường dẫn file lưu trữ không hợp lệ.",
      400,
      "DRIVE_NOT_FOUND"
    );
  }

  if (parsed.scheme === "gdrive" && parsed.driveFileId) {
    if (!getGoogleDriveConfig()) {
      const missing = getMissingGoogleDriveEnvNames();
      throw new StorageUploadError(
        `Thiếu cấu hình Google Drive để đọc file gốc (${missing.join(", ")}).`,
        500,
        "DRIVE_NOT_CONFIGURED"
      );
    }
    return downloadGoogleDriveFileBuffer(parsed.driveFileId);
  }

  if (parsed.scheme === "supabase") {
    const sb = getSupabaseConfig();
    if (!sb) {
      throw new StorageUploadError(
        "File cũ này được lưu trên Supabase Storage nhưng máy chủ chưa cấu hình kết nối Supabase Storage.",
        404,
        "STORAGE_CONFIG_MISSING"
      );
    }
    if (parsed.bucket !== sb.bucket) {
      throw new StorageUploadError(
        "Bucket lưu trữ file không hợp lệ.",
        400,
        "DRIVE_NOT_FOUND"
      );
    }

    const client = getSupabaseClient(sb.url, sb.key);
    const { data, error } = await client.storage
      .from(sb.bucket)
      .download(parsed.objectKey);
    if (error || !data) {
      const msg = error?.message || "Không rõ lỗi";
      const isQuota = /exceed_egress_quota|402|quota/i.test(msg);
      throw new StorageUploadError(
        isQuota
          ? "File cũ này đang nằm ở Supabase Storage và kho Supabase hiện bị khóa hạn mức băng thông (HTTP 402). Các file tải lên mới từ nay sẽ lưu trực tiếp trên Google Drive."
          : `Không thể tải file cũ từ Supabase Storage: ${msg}`,
        isQuota ? 402 : 404,
        isQuota ? "STORAGE_QUOTA_EXCEEDED" : "DRIVE_DOWNLOAD_FAILED"
      );
    }
    const arrayBuffer = await data.arrayBuffer();
    return maybeDecompressSourceBuffer(parsed, Buffer.from(arrayBuffer));
  }

  const resolved = path.resolve(LOCAL_UPLOAD_DIR, parsed.objectKey);
  const rootResolved = path.resolve(LOCAL_UPLOAD_DIR);
  if (!resolved.startsWith(rootResolved + path.sep)) {
    throw new StorageUploadError(
      "Đường dẫn file không hợp lệ.",
      400,
      "DRIVE_NOT_FOUND"
    );
  }
  const raw = await fs.readFile(resolved);
  return maybeDecompressSourceBuffer(parsed, raw);
}

/**
 * Stream file trực tiếp từ Google Drive (hỗ trợ HTTP Range cho file nghe để tránh nạp cả file vào RAM).
 */
export async function streamDriveAudioFile(
  fileKey: string,
  rangeHeader?: string | null
): Promise<Response | null> {
  const parsed = parseAndValidateStorageKey(fileKey);
  if (!parsed || parsed.scheme !== "gdrive" || !parsed.driveFileId) {
    return null;
  }
  return streamGoogleDriveFileResponse(parsed.driveFileId, rangeHeader);
}

/**
 * Tạo URL đọc ngắn hạn (chỉ dùng phía server cho file cũ `supabase://` để stream proxy Range).
 */
export async function createSignedStorageReadUrl(
  fileKey: string,
  expiresInSeconds = 60
): Promise<string | null> {
  const parsed = parseAndValidateStorageKey(fileKey);
  if (!parsed || parsed.scheme !== "supabase") return null;
  const sb = getSupabaseConfig();
  if (!sb || parsed.bucket !== sb.bucket) return null;
  const client = getSupabaseClient(sb.url, sb.key);
  const { data, error } = await client.storage
    .from(sb.bucket)
    .createSignedUrl(parsed.objectKey, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
