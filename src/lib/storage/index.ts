import fs from "fs/promises";
import path from "path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), ".uploads");

let cachedSupabaseClient: { url: string; key: string; client: SupabaseClient } | null = null;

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
  if (cachedSupabaseClient && cachedSupabaseClient.url === url && cachedSupabaseClient.key === key) {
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
] as const;

export type StoragePartition = (typeof STORAGE_PARTITIONS)[number];

export interface ParsedStorageKey {
  scheme: "supabase" | "local";
  bucket?: string;
  objectKey: string;
  partition: StoragePartition;
}

/**
 * Kiểm tra và phân tách khóa lưu trữ chuẩn (`supabase://<bucket>/<partition>/...` hoặc `local://<partition>/...`),
 * chặn path traversal (`..`, `\`, ký tự điều khiển, encode `%2e`/`%2f`) và kiểm tra phân vùng cho phép.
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

  let scheme: "supabase" | "local";
  let bucket: string | undefined;
  let objectKey: string;

  if (fileKey.startsWith("supabase://")) {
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

  return { scheme, bucket, objectKey, partition };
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
 * Kiểm tra khóa tệp nguồn draft thuộc quyền sở hữu của giáo viên (`exams/draft-<userId>-.../`).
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
  return segments.length === 3 && segments[1].startsWith(`draft-${userId}-`);
}

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export class StorageUploadError extends Error {
  statusCode?: number;
  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "StorageUploadError";
    this.statusCode = statusCode;
  }
}

function extractStorageErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const obj = err as { statusCode?: unknown; status?: unknown };
  for (const raw of [obj.statusCode, obj.status]) {
    if (typeof raw === "number" && Number.isFinite(raw)) return raw;
    if (typeof raw === "string" && /^\d{3}$/.test(raw.trim())) {
      return Number(raw.trim());
    }
  }
  return undefined;
}

async function saveUploadedObjectFile(params: {
  objectKey: string;
  buffer: Buffer;
  contentType: string;
  cloudErrorPrefix: string;
  vercelMissingConfigMessage: string;
}): Promise<string> {
  if (
    !params.objectKey ||
    params.objectKey.includes("..") ||
    path.posix.normalize(params.objectKey) !== params.objectKey
  ) {
    throw new Error("Khóa lưu trữ tệp không hợp lệ.");
  }
  const sb = getSupabaseConfig();

  if (sb) {
    const client = getSupabaseClient(sb.url, sb.key);
    const { error } = await client.storage
      .from(sb.bucket)
      .upload(params.objectKey, params.buffer, {
        contentType: params.contentType,
        upsert: true,
      });

    if (error) {
      const statusCode = extractStorageErrorStatus(error);
      throw new StorageUploadError(
        `${params.cloudErrorPrefix}${
          statusCode ? ` (HTTP ${statusCode})` : ""
        }: ${error.message}`,
        statusCode
      );
    }
    return `supabase://${sb.bucket}/${params.objectKey}`;
  }

  if (process.env.VERCEL) {
    throw new Error(params.vercelMissingConfigMessage);
  }

  const targetPath = path.resolve(LOCAL_UPLOAD_DIR, params.objectKey);
  const rootResolved = path.resolve(LOCAL_UPLOAD_DIR);
  if (!targetPath.startsWith(rootResolved + path.sep)) {
    throw new Error("Đường dẫn lưu trữ tệp không hợp lệ.");
  }
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, params.buffer);
  return `local://${params.objectKey}`;
}

export async function saveUploadedSourceFile(params: {
  examId: string;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeName = sanitizeFilename(params.originalName);
  const objectKey = `exams/${params.examId}/${Date.now()}-${safeName}`;
  return saveUploadedObjectFile({
    objectKey,
    buffer: params.buffer,
    contentType: params.contentType,
    cloudErrorPrefix: "Không thể lưu file lên Cloud Storage",
    vercelMissingConfigMessage:
      "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để lưu file bền vững trên môi trường deploy.",
  });
}

export function isSupabaseStorageConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export async function createSignedAudioUploadUrl(params: {
  scopeId: string;
  originalName: string;
}): Promise<{
  signedUrl: string;
  token: string;
  objectKey: string;
  audioFileKey: string;
}> {
  const sb = getSupabaseConfig();
  if (!sb) {
    throw new Error(
      "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để tạo URL tải file nghe."
    );
  }
  const safeName = sanitizeFilename(params.originalName);
  const objectKey = `audio/${params.scopeId}/${Date.now()}-${safeName}`;
  if (
    !objectKey ||
    objectKey.includes("..") ||
    path.posix.normalize(objectKey) !== objectKey
  ) {
    throw new Error("Khóa lưu trữ tệp không hợp lệ.");
  }

  const client = getSupabaseClient(sb.url, sb.key);
  const { data, error } = await client.storage
    .from(sb.bucket)
    .createSignedUploadUrl(objectKey, { upsert: true });

  if (error || !data?.signedUrl) {
    throw new Error(
      `Không thể khởi tạo phiên tải file nghe lên Cloud Storage: ${
        error?.message || "Không rõ lỗi"
      }`
    );
  }

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    objectKey,
    audioFileKey: `supabase://${sb.bucket}/${objectKey}`,
  };
}

export async function saveUploadedAudioFile(params: {
  scopeId: string;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeName = sanitizeFilename(params.originalName);
  const objectKey = `audio/${params.scopeId}/${Date.now()}-${safeName}`;
  return saveUploadedObjectFile({
    objectKey,
    buffer: params.buffer,
    contentType: params.contentType,
    cloudErrorPrefix: "Không thể lưu file nghe lên Cloud Storage",
    vercelMissingConfigMessage:
      "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để lưu file nghe trên môi trường deploy.",
  });
}

export async function saveUploadedQuestionImageFile(params: {
  scopeId: string;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeName = sanitizeFilename(params.originalName);
  const objectKey = `question-images/${params.scopeId}/${Date.now()}-${safeName}`;
  return saveUploadedObjectFile({
    objectKey,
    buffer: params.buffer,
    contentType: params.contentType,
    cloudErrorPrefix: "Không thể lưu ảnh câu hỏi lên Cloud Storage",
    vercelMissingConfigMessage:
      "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để lưu ảnh bài nghe trên môi trường deploy.",
  });
}

export async function saveUploadedOrderBillFile(params: {
  orderCode: string;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeCode = params.orderCode.replace(/[^A-Za-z0-9_-]/g, "");
  const safeName = sanitizeFilename(params.originalName || "bill.png");
  const objectKey = `order-bills/${safeCode}/${Date.now()}-${safeName}`;
  return saveUploadedObjectFile({
    objectKey,
    buffer: params.buffer,
    contentType: params.contentType,
    cloudErrorPrefix: "Không thể lưu ảnh bill chuyển khoản lên Cloud Storage",
    vercelMissingConfigMessage:
      "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để lưu ảnh bill chuyển khoản.",
  });
}

export async function deleteUploadedStorageFile(fileKey: string): Promise<void> {
  const parsed = parseAndValidateStorageKey(fileKey);
  if (!parsed) return;

  if (parsed.scheme === "supabase") {
    const sb = getSupabaseConfig();
    if (!sb || parsed.bucket !== sb.bucket) return;
    const client = getSupabaseClient(sb.url, sb.key);
    await client.storage.from(sb.bucket).remove([parsed.objectKey]).catch(() => {});
    return;
  }

  const resolved = path.resolve(LOCAL_UPLOAD_DIR, parsed.objectKey);
  const rootResolved = path.resolve(LOCAL_UPLOAD_DIR);
  if (!resolved.startsWith(rootResolved + path.sep)) return;
  await fs.unlink(resolved).catch(() => {});
}

export async function listDraftStorageEntries(options?: {
  excludeFolders?: ReadonlySet<string>;
}): Promise<Array<{ fileKey: string; updatedAtMs: number }>> {
  const sb = getSupabaseConfig();
  if (sb) {
    const client = getSupabaseClient(sb.url, sb.key);
    const { data: folders, error } = await client.storage
      .from(sb.bucket)
      .list("exams", { limit: 200 });
    if (error || !folders) return [];

    const out: Array<{ fileKey: string; updatedAtMs: number }> = [];
    for (const folder of folders) {
      if (!folder.name.startsWith("draft-")) continue;
      if (options?.excludeFolders?.has(folder.name)) continue;
      const { data: files } = await client.storage
        .from(sb.bucket)
        .list(`exams/${folder.name}`, { limit: 50 });
      for (const f of files || []) {
        if (!f.name || f.id === null) continue;
        const tsFromName = Number(f.name.split("-")[0]);
        const updatedAtMs =
          f.updated_at && !Number.isNaN(Date.parse(f.updated_at))
            ? Date.parse(f.updated_at)
            : Number.isFinite(tsFromName) && tsFromName > 1_000_000_000_000
            ? tsFromName
            : Date.now();
        out.push({
          fileKey: `supabase://${sb.bucket}/exams/${folder.name}/${f.name}`,
          updatedAtMs,
        });
      }
    }
    return out;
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
    if (!entry.isDirectory() || !entry.name.startsWith("draft-")) continue;
    if (options?.excludeFolders?.has(entry.name)) continue;
    const draftDir = path.join(examsDir, entry.name);
    const files = await fs.readdir(draftDir).catch(() => [] as string[]);
    for (const fileName of files) {
      const fullPath = path.join(draftDir, fileName);
      const stat = await fs.stat(fullPath).catch(() => null);
      if (!stat || !stat.isFile()) continue;
      out.push({
        fileKey: `local://exams/${entry.name}/${fileName}`,
        updatedAtMs: stat.mtimeMs,
      });
    }
  }
  return out;
}

export async function readUploadedSourceFile(fileKey: string): Promise<Buffer> {
  const parsed = parseAndValidateStorageKey(fileKey);
  if (!parsed) {
    throw new Error("Đường dẫn file lưu trữ không hợp lệ.");
  }

  if (parsed.scheme === "supabase") {
    const sb = getSupabaseConfig();
    if (!sb) {
      throw new Error("Thiếu cấu hình Supabase Storage để tải file gốc.");
    }
    if (parsed.bucket !== sb.bucket) {
      throw new Error("Bucket lưu trữ file không hợp lệ.");
    }

    const client = getSupabaseClient(sb.url, sb.key);
    const { data, error } = await client.storage.from(sb.bucket).download(parsed.objectKey);
    if (error || !data) {
      throw new Error(`Không thể tải file từ Cloud Storage: ${error?.message ?? "Không rõ lỗi"}`);
    }
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  const resolved = path.resolve(LOCAL_UPLOAD_DIR, parsed.objectKey);
  const rootResolved = path.resolve(LOCAL_UPLOAD_DIR);
  if (!resolved.startsWith(rootResolved + path.sep)) {
    throw new Error("Đường dẫn file không hợp lệ.");
  }
  return fs.readFile(resolved);
}

/**
 * Tạo URL đọc ngắn hạn (chỉ dùng phía server để stream proxy Range trực tiếp từ Supabase Storage,
 * không tải toàn bộ file audio nhiều MB vào RAM Node trên mỗi lần seek).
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
