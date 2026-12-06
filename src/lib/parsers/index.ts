import { parseDocxBuffer } from "./docx";
import { parsePdfBuffer } from "./pdf";
import { parsePptxBuffer } from "./pptx";
import { parseSpreadsheetBuffer } from "./xlsx";
import { MAX_FILE_SIZE_BYTES, ParseResult } from "./types";

export * from "./types";

export function detectSupportedExtension(filename: string): string {
  const lower = filename.trim().toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot === -1 ? "" : lower.slice(dot + 1);
}

export async function parseUploadedExamFile(params: {
  filename: string;
  buffer: Buffer;
}): Promise<ParseResult> {
  if (params.buffer.length === 0) {
    return {
      success: false,
      fileType: "docx",
      questions: [],
      warnings: [],
      fatalError: "File tải lên bị rỗng (0 byte).",
    };
  }

  if (params.buffer.length > MAX_FILE_SIZE_BYTES) {
    return {
      success: false,
      fileType: "docx",
      questions: [],
      warnings: [],
      fatalError: `Dung lượng file vượt quá giới hạn tối đa ${Math.round(
        MAX_FILE_SIZE_BYTES / (1024 * 1024)
      )} MB. Vui lòng nén hoặc chia nhỏ tài liệu.`,
    };
  }

  const ext = detectSupportedExtension(params.filename);

  switch (ext) {
    case "docx":
      return parseDocxBuffer(params.buffer);
    case "pdf":
      return parsePdfBuffer(params.buffer);
    case "pptx":
      return parsePptxBuffer(params.buffer);
    case "xlsx":
      return parseSpreadsheetBuffer(params.buffer, "xlsx");
    case "csv":
      return parseSpreadsheetBuffer(params.buffer, "csv");
    case "doc":
      return {
        success: false,
        fileType: "docx",
        questions: [],
        warnings: [],
        fatalError:
          'Định dạng .doc cũ chưa được hỗ trợ. Vui lòng mở file bằng Word và chọn "Save As" sang .docx.',
      };
    case "ppt":
      return {
        success: false,
        fileType: "pptx",
        questions: [],
        warnings: [],
        fatalError:
          'Định dạng .ppt cũ chưa được hỗ trợ. Vui lòng mở file bằng PowerPoint và chọn "Save As" sang .pptx.',
      };
    default:
      return {
        success: false,
        fileType: "docx",
        questions: [],
        warnings: [],
        fatalError: `Định dạng ".${ext || "không rõ"}" không được hỗ trợ. Hệ thống hỗ trợ Word (.docx), PDF (.pdf), PowerPoint (.pptx), Excel (.xlsx) và CSV (.csv).`,
      };
  }
}
