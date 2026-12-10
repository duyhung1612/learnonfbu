import { MAX_AUDIO_SIZE_BYTES } from "@/lib/parsers/types";

export const ALLOWED_AUDIO_EXTENSIONS: ReadonlyArray<{
  ext: string;
  mime: "audio/mpeg" | "audio/wav" | "audio/mp4";
}> = [
  { ext: ".mp3", mime: "audio/mpeg" },
  { ext: ".wav", mime: "audio/wav" },
  { ext: ".m4a", mime: "audio/mp4" },
];

export type AllowedAudioMime = (typeof ALLOWED_AUDIO_EXTENSIONS)[number]["mime"];

export function resolveAudioMimeByExtension(
  fileName: string
): { ext: string; mime: AllowedAudioMime } | null {
  const lower = (fileName || "").trim().toLowerCase();
  for (const item of ALLOWED_AUDIO_EXTENSIONS) {
    if (lower.endsWith(item.ext)) {
      return item;
    }
  }
  return null;
}

export function normalizeAudioFileName(
  fileName: string,
  canonicalExt: string
): string {
  const baseName = (fileName || "audio").split(/[\\/]/).pop() || "audio";
  const stem = baseName.replace(/\.[^.]+$/, "") || "audio";
  return `${stem}${canonicalExt}`;
}

export function hasValidAudioSignature(
  buffer: Buffer,
  mimeType: string
): boolean {
  if (buffer.length < 4) return false;

  if (mimeType === "audio/wav") {
    return (
      buffer.length >= 12 &&
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer.subarray(8, 12).toString("ascii") === "WAVE"
    );
  }

  if (mimeType === "audio/mpeg") {
    // Cho phép bỏ qua tối đa 2048 byte padding 0x00 ở đầu một số file MP3 cắt ghép
    const scanLimit = Math.min(buffer.length - 3, 2048);
    let offset = 0;
    while (offset < scanLimit && buffer[offset] === 0x00) {
      offset++;
    }
    if (offset + 3 > buffer.length) return false;

    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const b2 = buffer[offset + 2];
    const isId3 = b0 === 0x49 && b1 === 0x44 && b2 === 0x33;
    const isMpegFrame =
      b0 === 0xff &&
      (b1 & 0xe0) === 0xe0 &&
      (b1 & 0x06) !== 0x00 &&
      (b2 & 0xf0) !== 0xf0;
    return isId3 || isMpegFrame;
  }

  if (mimeType === "audio/mp4") {
    const b0 = buffer[0];
    const b1 = buffer[1];
    const isFtyp =
      buffer.length >= 8 &&
      buffer.subarray(4, 8).toString("ascii") === "ftyp";
    const isAdts = b0 === 0xff && (b1 & 0xf6) === 0xf0;
    return isFtyp || isAdts;
  }

  return false;
}

export function validateAudioMetadata(params: {
  fileName: string;
  fileSize: number;
}):
  | {
      ok: true;
      ext: string;
      mime: AllowedAudioMime;
      safeFileName: string;
    }
  | { ok: false; error: string } {
  const audioMeta = resolveAudioMimeByExtension(params.fileName);
  if (!audioMeta) {
    return {
      ok: false,
      error:
        "Định dạng file nghe chưa hợp lệ. Chỉ hỗ trợ tệp đuôi .mp3, .wav hoặc .m4a.",
    };
  }
  if (!Number.isFinite(params.fileSize) || params.fileSize <= 0) {
    return { ok: false, error: "File âm thanh bị rỗng." };
  }
  if (params.fileSize > MAX_AUDIO_SIZE_BYTES) {
    return {
      ok: false,
      error: `Dung lượng file nghe vượt quá giới hạn tối đa ${Math.round(
        MAX_AUDIO_SIZE_BYTES / (1024 * 1024)
      )} MB.`,
    };
  }
  return {
    ok: true,
    ext: audioMeta.ext,
    mime: audioMeta.mime,
    safeFileName: normalizeAudioFileName(params.fileName, audioMeta.ext),
  };
}
