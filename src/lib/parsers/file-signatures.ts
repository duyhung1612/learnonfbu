export function detectSupportedExtension(filename: string): string {
  const lower = filename.trim().toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot === -1 ? "" : lower.slice(dot + 1);
}

export function isZipMagicBytes(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

export function isPdfMagicBytes(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

export function isLikelyPlainTextCsv(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  if (buffer.includes(0x00)) return false;
  if (isZipMagicBytes(buffer) || isPdfMagicBytes(buffer)) return false;
  if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) return false;
  return true;
}

export function validateExamFileMagicBytes(
  ext: string,
  buffer: Buffer
): { valid: boolean; error?: string } {
  if (buffer.length === 0) {
    return { valid: false, error: "File tải lên bị rỗng (0 byte)." };
  }
  switch (ext) {
    case "docx":
      return isZipMagicBytes(buffer)
        ? { valid: true }
        : {
            valid: false,
            error:
              'Nội dung tệp không khớp chữ ký ZIP chuẩn của Word (.docx). Nếu đây là file .doc cũ, vui lòng mở bằng Word và "Save As" sang .docx.',
          };
    case "xlsx":
      return isZipMagicBytes(buffer)
        ? { valid: true }
        : {
            valid: false,
            error: "Nội dung tệp không khớp chữ ký ZIP chuẩn của Excel (.xlsx).",
          };
    case "pptx":
      return isZipMagicBytes(buffer)
        ? { valid: true }
        : {
            valid: false,
            error:
              'Nội dung tệp không khớp chữ ký ZIP chuẩn của PowerPoint (.pptx). Nếu đây là file .ppt cũ, vui lòng mở bằng PowerPoint và "Save As" sang .pptx.',
          };
    case "pdf":
      return isPdfMagicBytes(buffer)
        ? { valid: true }
        : {
            valid: false,
            error: "Nội dung tệp không khớp chữ ký %PDF chuẩn của định dạng PDF.",
          };
    case "csv":
      return isLikelyPlainTextCsv(buffer)
        ? { valid: true }
        : {
            valid: false,
            error: "Nội dung tệp không phải văn bản CSV hợp lệ.",
          };
    default:
      return { valid: false, error: `Định dạng .${ext} không được hỗ trợ.` };
  }
}
