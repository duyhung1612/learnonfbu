import { parseDocxBuffer } from "./docx";
import { parsePdfBuffer } from "./pdf";
import { parsePptxBuffer } from "./pptx";
import { parseSpreadsheetBuffer } from "./xlsx";
import { stripUnsafeMarkup } from "./common";
import { stripDocumentHeaderFooterNoise } from "../question-text-sanitizer";
import {
  extractInitialExamPreview,
  isUnrecoverableFatalError,
  runAiExamImportNormalizer,
} from "./ai-normalizer";
import { MAX_FILE_SIZE_BYTES, ParseResult, ParsedQuestion } from "./types";

function sanitizeQuestionText(raw: string): string {
  return stripDocumentHeaderFooterNoise(stripUnsafeMarkup(raw));
}

function sanitizeParseResult(result: ParseResult): ParseResult {
  const cleanQuestions: ParsedQuestion[] = result.questions.map((q) => ({
    ...q,
    readingPassage: q.readingPassage
      ? sanitizeQuestionText(q.readingPassage)
      : q.readingPassage,
    content: sanitizeQuestionText(q.content),
    explanation: sanitizeQuestionText(q.explanation),
    essayPromptHint: q.essayPromptHint
      ? sanitizeQuestionText(q.essayPromptHint)
      : q.essayPromptHint,
    essaySampleAnswer: q.essaySampleAnswer
      ? sanitizeQuestionText(q.essaySampleAnswer)
      : q.essaySampleAnswer,
    essayAcceptableAnswers: q.essayAcceptableAnswers?.map(sanitizeQuestionText),
    choices: q.choices.map((c) => ({
      ...c,
      content: sanitizeQuestionText(c.content),
    })),
    matchingPairs: q.matchingPairs?.map((p) => ({
      ...p,
      left: sanitizeQuestionText(p.left),
      right: sanitizeQuestionText(p.right),
    })),
  }));
  return { ...result, questions: cleanQuestions };
}

export * from "./types";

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
      return { valid: true };
  }
}

export async function parseUploadedExamFile(params: {
  filename: string;
  buffer: Buffer;
  mode?: "full" | "extract";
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

  if (
    ext === "docx" ||
    ext === "xlsx" ||
    ext === "pptx" ||
    ext === "pdf" ||
    ext === "csv"
  ) {
    const magicCheck = validateExamFileMagicBytes(ext, params.buffer);
    if (!magicCheck.valid) {
      return {
        success: false,
        fileType: ext as ParseResult["fileType"],
        questions: [],
        warnings: [],
        fatalError: magicCheck.error || "Nội dung tệp không khớp định dạng khai báo.",
      };
    }
  }

  let strictResult: ParseResult;
  switch (ext) {
    case "docx":
      strictResult = await parseDocxBuffer(params.buffer);
      break;
    case "pdf":
      strictResult = await parsePdfBuffer(params.buffer);
      break;
    case "pptx":
      strictResult = await parsePptxBuffer(params.buffer);
      break;
    case "xlsx":
      strictResult = await parseSpreadsheetBuffer(params.buffer, "xlsx");
      break;
    case "csv":
      strictResult = await parseSpreadsheetBuffer(params.buffer, "csv");
      break;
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

  if (params.mode === "extract") {
    return sanitizeParseResult(
      await extractInitialExamPreview({
        ext: ext as "docx" | "pdf" | "pptx" | "xlsx" | "csv",
        buffer: params.buffer,
        strictResult,
      })
    );
  }

  // Giữ nguyên tốc độ xử lý nhanh cho file đã đúng chuẩn (0 lỗi câu hỏi)
  const needsAiRecovery =
    !isUnrecoverableFatalError(strictResult.fatalError) &&
    (!strictResult.success ||
      strictResult.questions.length === 0 ||
      strictResult.questions.some((q) => q.errors.length > 0));

  if (!needsAiRecovery) {
    return sanitizeParseResult(strictResult);
  }

  return sanitizeParseResult(
    await runAiExamImportNormalizer({
      ext: ext as "docx" | "pdf" | "pptx" | "xlsx" | "csv",
      buffer: params.buffer,
      strictResult,
    })
  );
}
