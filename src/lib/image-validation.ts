import { MAX_QUESTION_IMAGE_SIZE_BYTES } from "@/lib/parsers/types";

export const ALLOWED_IMAGE_EXTENSIONS: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

/**
 * Kiểm tra magic bytes để tránh giả mạo đuôi tệp ảnh (.png, .jpg/.jpeg, .webp).
 */
export function detectImageMimeBySignature(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function resolveRequestedImageMime(
  fileName: string,
  rawType: string
): string | null {
  const lower = fileName.toLowerCase();
  for (const [ext, mime] of Object.entries(ALLOWED_IMAGE_EXTENSIONS)) {
    if (lower.endsWith(ext)) return mime;
  }
  const cleanType = rawType.toLowerCase().trim();
  if (
    cleanType === "image/png" ||
    cleanType === "image/jpeg" ||
    cleanType === "image/webp"
  ) {
    return cleanType;
  }
  return null;
}

export function guessImageContentType(
  fileName: string | null,
  savedMime: string | null
): string {
  const lower = (fileName || "").toLowerCase();
  if (savedMime === "image/png" || lower.endsWith(".png")) return "image/png";
  if (savedMime === "image/webp" || lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

export async function validateUploadedImageFile(
  file: File,
  maxBytes = MAX_QUESTION_IMAGE_SIZE_BYTES
): Promise<
  | { ok: true; buffer: Buffer; mimeType: string; fileName: string }
  | { ok: false; error: string }
> {
  const declaredMime = resolveRequestedImageMime(file.name, file.type);
  if (!declaredMime) {
    return {
      ok: false,
      error: "Định dạng ảnh chưa hỗ trợ. Chỉ chấp nhận PNG, JPG/JPEG hoặc WebP.",
    };
  }
  if (file.size === 0) {
    return { ok: false, error: "Tệp ảnh bị rỗng." };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `Dung lượng ảnh vượt quá tối đa ${Math.round(
        maxBytes / (1024 * 1024)
      )} MB.`,
    };
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectImageMimeBySignature(buffer);
  if (!detectedMime) {
    return {
      ok: false,
      error: "Nội dung tệp không khớp định dạng ảnh PNG, JPG hoặc WebP hợp lệ.",
    };
  }
  return {
    ok: true,
    buffer,
    mimeType: detectedMime,
    fileName: file.name || "image.png",
  };
}
