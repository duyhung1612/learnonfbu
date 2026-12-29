import { parseDocxBuffer } from "./docx";
import { parsePdfBuffer } from "./pdf";
import { stripUnsafeMarkup } from "./common";
import { stripDocumentHeaderFooterNoise } from "../question-text-sanitizer";
import {
  extractInitialExamPreview,
  isUnrecoverableFatalError,
  runAiExamImportNormalizer,
} from "./ai-normalizer";
import { MAX_FILE_SIZE_BYTES, ParseResult, ParsedQuestion } from "./types";
import {
  detectSupportedExtension,
  isLikelyPlainTextCsv,
  isPdfMagicBytes,
  isZipMagicBytes,
  validateExamFileMagicBytes,
} from "./file-signatures";

export {
  detectSupportedExtension,
  isLikelyPlainTextCsv,
  isPdfMagicBytes,
  isZipMagicBytes,
  validateExamFileMagicBytes,
};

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
    case "ppt":
      return {
        success: false,
        fileType: "pptx",
        questions: [],
        warnings: [],
        fatalError:
          "File PowerPoint (.pptx) chỉ dùng để tải lên Bài giảng PowerPoint (cho sinh viên xem slide), không dùng để tạo bộ câu hỏi. Vui lòng chọn loại nội dung 'Bài giảng PowerPoint'.",
      };
    case "xlsx":
    case "xls":
    case "csv":
      return {
        success: false,
        fileType: "xlsx",
        questions: [],
        warnings: [],
        fatalError:
          "File Excel (.xlsx) chỉ dùng để tải lên Bài thực hành Excel (cho sinh viên xem bảng tính), không dùng để tạo bộ câu hỏi. Vui lòng chọn loại nội dung 'Bài thực hành Excel'.",
      };
    case "doc":
      return {
        success: false,
        fileType: "docx",
        questions: [],
        warnings: [],
        fatalError:
          'Định dạng .doc cũ chưa được hỗ trợ. Vui lòng mở file bằng Word và chọn "Save As" sang .docx.',
      };
    default:
      return {
        success: false,
        fileType: "docx",
        questions: [],
        warnings: [],
        fatalError: `Định dạng ".${ext || "không rõ"}" không được hỗ trợ cho Bộ câu hỏi. Hệ thống chỉ nhận Word (.docx) và PDF (.pdf).`,
      };
  }

  if (params.mode === "extract") {
    return sanitizeParseResult(
      await extractInitialExamPreview({
        ext: ext as "docx" | "pdf",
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
      ext: ext as "docx" | "pdf",
      buffer: params.buffer,
      strictResult,
    })
  );
}
