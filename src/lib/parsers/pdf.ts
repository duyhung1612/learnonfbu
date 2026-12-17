import { extractText } from "unpdf";
import { parseQuestionTextLines } from "./common";
import {
  isHeaderFooterNoiseLine,
  stripDocumentHeaderFooterNoise,
} from "../question-text-sanitizer";
import { ParseResult } from "./types";

const STANDALONE_PAGE_NUM_RE =
  /^(?:(?:trang|page)\s*)?\d+(?:\s*\/\s*\d+)?$|^-\s*\d+\s*-$/i;

export async function parsePdfBuffer(buffer: Buffer): Promise<ParseResult> {
  if (
    buffer.length < 5 ||
    buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
  ) {
    return {
      success: false,
      fileType: "pdf",
      questions: [],
      warnings: [],
      fatalError:
        "File không đúng chuẩn PDF. Vui lòng kiểm tra lại định dạng trước khi tải lên.",
    };
  }

  try {
    const { totalPages, text } = await extractText(new Uint8Array(buffer), {
      mergePages: false,
    });
    if (totalPages > 120) {
      return {
        success: false,
        fileType: "pdf",
        questions: [],
        warnings: [],
        fatalError:
          "File PDF vượt quá giới hạn tối đa 120 trang mỗi lần tải lên.",
      };
    }

    const pages = Array.isArray(text) ? text : [String(text || "")];
    const combinedText = pages.join("\n").trim();
    const nonSpaceLen = combinedText.replace(/\s+/g, "").length;
    const hasQuizMarkers = /(?:câu|question|\bA\s*[.)])/i.test(combinedText);

    if (
      nonSpaceLen < 25 ||
      (totalPages > 0 && nonSpaceLen / totalPages < 15 && !hasQuizMarkers)
    ) {
      return {
        success: false,
        fileType: "pdf",
        questions: [],
        warnings: [],
        fatalError:
          "File PDF này là bản scan hoặc ảnh chụp (không có lớp chữ thật) nên hệ thống chưa thể đọc tự động. Vui lòng dùng file PDF xuất trực tiếp từ Word/Google Docs, hoặc tải lên file .docx / .xlsx.",
      };
    }

    const rawLines = pages
      .flatMap((pageText) => pageText.split(/\r?\n/))
      .map((l) => stripDocumentHeaderFooterNoise(l))
      .filter(
        (l) =>
          l.length > 0 &&
          !STANDALONE_PAGE_NUM_RE.test(l) &&
          !isHeaderFooterNoiseLine(l)
      );

    const parsed = parseQuestionTextLines(rawLines);
    return {
      success: !parsed.fatalError,
      fileType: "pdf",
      questions: parsed.questions,
      fatalError: parsed.fatalError,
      warnings: parsed.warnings,
    };
  } catch (err) {
    return {
      success: false,
      fileType: "pdf",
      questions: [],
      warnings: [],
      fatalError:
        err instanceof Error
          ? `Không thể đọc file PDF: ${err.message}`
          : "Không thể đọc file PDF. Vui lòng kiểm tra file có bị đặt mật khẩu hoặc bị hỏng không.",
    };
  }
}
