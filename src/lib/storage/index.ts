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

export async function saveUploadedSourceFile(params: {
  examId: string;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeName = sanitizeFilename(params.originalName);
  const objectKey = `exams/${params.examId}/${Date.now()}-${safeName}`;
  const sb = getSupabaseConfig();

  if (sb) {
    const client = createClient(sb.url, sb.key, {
      auth: { persistSession: false },
    });
    const { error } = await client.storage
      .from(sb.bucket)
      .upload(objectKey, params.buffer, {
        contentType: params.contentType,
        upsert: true,
      });

    if (error) {
      throw new Error(`Không thể lưu file lên Cloud Storage: ${error.message}`);
    }
    return `supabase://${sb.bucket}/${objectKey}`;
  }

  if (process.env.VERCEL) {
    throw new Error(
      "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để lưu file bền vững trên môi trường deploy."
    );
  }

  const targetPath = path.join(LOCAL_UPLOAD_DIR, objectKey);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, params.buffer);
  return `local://${objectKey}`;
}

export async function saveUploadedAudioFile(params: {
  scopeId: string;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const safeName = sanitizeFilename(params.originalName);
  const objectKey = `audio/${params.scopeId}/${Date.now()}-${safeName}`;
  const sb = getSupabaseConfig();

  if (sb) {
    const client = createClient(sb.url, sb.key, {
      auth: { persistSession: false },
    });
    const { error } = await client.storage
      .from(sb.bucket)
      .upload(objectKey, params.buffer, {
        contentType: params.contentType,
        upsert: true,
      });

    if (error) {
      throw new Error(`Không thể lưu file nghe lên Cloud Storage: ${error.message}`);
    }
    return `supabase://${sb.bucket}/${objectKey}`;
  }

  if (process.env.VERCEL) {
    throw new Error(
      "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để lưu file nghe trên môi trường deploy."
    );
  }

  const targetPath = path.join(LOCAL_UPLOAD_DIR, objectKey);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, params.buffer);
  return `local://${objectKey}`;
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
