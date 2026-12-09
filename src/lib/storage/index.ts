import fs from "fs/promises";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), ".uploads");

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "exam-sources";
  if (url && key) {
    return { url, key, bucket };
  }
  return null;
}

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function saveUploadedObjectFile(params: {
  objectKey: string;
  buffer: Buffer;
  contentType: string;
  cloudErrorPrefix: string;
  vercelMissingConfigMessage: string;
}): Promise<string> {
  const sb = getSupabaseConfig();

  if (sb) {
    const client = createClient(sb.url, sb.key, {
      auth: { persistSession: false },
    });
    const { error } = await client.storage
      .from(sb.bucket)
      .upload(params.objectKey, params.buffer, {
        contentType: params.contentType,
        upsert: true,
      });

    if (error) {
      throw new Error(`${params.cloudErrorPrefix}: ${error.message}`);
    }
    return `supabase://${sb.bucket}/${params.objectKey}`;
  }

  if (process.env.VERCEL) {
    throw new Error(params.vercelMissingConfigMessage);
  }

  const targetPath = path.join(LOCAL_UPLOAD_DIR, params.objectKey);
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
  if (!fileKey) return;
  if (fileKey.startsWith("supabase://")) {
    const sb = getSupabaseConfig();
    if (!sb) return;
    const withoutScheme = fileKey.slice("supabase://".length);
    const firstSlash = withoutScheme.indexOf("/");
    if (firstSlash <= 0) return;
    const bucket = withoutScheme.slice(0, firstSlash);
    const objectKey = withoutScheme.slice(firstSlash + 1);
    const client = createClient(sb.url, sb.key, {
      auth: { persistSession: false },
    });
    await client.storage.from(bucket).remove([objectKey]).catch(() => {});
    return;
  }

  if (fileKey.startsWith("local://")) {
    const relKey = fileKey.slice("local://".length);
    const resolved = path.resolve(LOCAL_UPLOAD_DIR, relKey);
    const rootResolved = path.resolve(LOCAL_UPLOAD_DIR);
    if (!resolved.startsWith(rootResolved + path.sep)) return;
    await fs.unlink(resolved).catch(() => {});
  }
}

export async function listDraftStorageEntries(): Promise<
  Array<{ fileKey: string; updatedAtMs: number }>
> {
  const sb = getSupabaseConfig();
  if (sb) {
    const client = createClient(sb.url, sb.key, {
      auth: { persistSession: false },
    });
    const { data: folders, error } = await client.storage
      .from(sb.bucket)
      .list("exams", { limit: 200 });
    if (error || !folders) return [];

    const out: Array<{ fileKey: string; updatedAtMs: number }> = [];
    for (const folder of folders) {
      if (!folder.name.startsWith("draft-")) continue;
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
  if (fileKey.startsWith("supabase://")) {
    const sb = getSupabaseConfig();
    if (!sb) {
      throw new Error("Thiếu cấu hình Supabase Storage để tải file gốc.");
    }
    const withoutScheme = fileKey.slice("supabase://".length);
    const firstSlash = withoutScheme.indexOf("/");
    const bucket = withoutScheme.slice(0, firstSlash);
    const objectKey = withoutScheme.slice(firstSlash + 1);

    const client = createClient(sb.url, sb.key, {
      auth: { persistSession: false },
    });
    const { data, error } = await client.storage.from(bucket).download(objectKey);
    if (error || !data) {
      throw new Error(`Không thể tải file từ Cloud Storage: ${error?.message ?? "Không rõ lỗi"}`);
    }
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  if (fileKey.startsWith("local://")) {
    const relKey = fileKey.slice("local://".length);
    const resolved = path.resolve(LOCAL_UPLOAD_DIR, relKey);
    const rootResolved = path.resolve(LOCAL_UPLOAD_DIR);
    if (!resolved.startsWith(rootResolved + path.sep)) {
      throw new Error("Đường dẫn file không hợp lệ.");
    }
    return fs.readFile(resolved);
  }

  throw new Error("Định dạng khóa lưu trữ file không hợp lệ.");
}
