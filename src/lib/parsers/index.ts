import { parseDocxBuffer } from "./docx";
import { parsePdfBuffer } from "./pdf";
import { parsePptxBuffer } from "./pptx";
import { parseSpreadsheetBuffer } from "./xlsx";
import {
  isUnrecoverableFatalError,
  runAiExamImportNormalizer,
} from "./ai-normalizer";
import { MAX_FILE_SIZE_BYTES, ParseResult, ParsedQuestion } from "./types";

const DANGEROUS_HTML_RE =
  /<\s*(?:script|iframe|object|embed|svg)\b[^>]*>[\s\S]*?<\s*\/\s*(?:script|iframe|object|embed|svg)\s*>|<\s*(?:script|iframe|object|embed)\b[^>]*\/?>/gi;
const INLINE_HANDLER_RE = /\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

function stripUnsafeMarkup(raw: string): string {
  if (!raw || (!raw.includes("<") && !raw.includes("javascript:"))) return raw;
  return raw
    .replace(DANGEROUS_HTML_RE, "")
    .replace(INLINE_HANDLER_RE, "")
    .replace(/javascript\s*:/gi, "")
    .trim();
}

function sanitizeParseResult(result: ParseResult): ParseResult {
  const cleanQuestions: ParsedQuestion[] = result.questions.map((q) => ({
    ...q,
    content: stripUnsafeMarkup(q.content),
    explanation: stripUnsafeMarkup(q.explanation),
    essayPromptHint: q.essayPromptHint
      ? stripUnsafeMarkup(q.essayPromptHint)
      : q.essayPromptHint,
    essaySampleAnswer: q.essaySampleAnswer
      ? stripUnsafeMarkup(q.essaySampleAnswer)
      : q.essaySampleAnswer,
    essayAcceptableAnswers: q.essayAcceptableAnswers?.map(stripUnsafeMarkup),
    choices: q.choices.map((c) => ({
      ...c,
      content: stripUnsafeMarkup(c.content),
    })),
    matchingPairs: q.matchingPairs?.map((p) => ({
      ...p,
      left: stripUnsafeMarkup(p.left),
      right: stripUnsafeMarkup(p.right),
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
