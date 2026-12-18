import mammoth from "mammoth";
import { validateZipBufferSafety } from "./zip-safety";
import { detectSectionDirective, parseQuestionTextLines } from "./common";
import {
  isHeaderFooterNoiseLine,
  stripDocumentHeaderFooterNoise,
} from "../question-text-sanitizer";
import { ParseResult } from "./types";

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+/g, " ")
  ).trim();
}

/**
 * Chuyển HTML từ mammoth thành các dòng văn bản, đồng thời bảo toàn danh sách
 * đánh số tự động của Word (<ol><li>...</li></ol>) cho các lựa chọn A/B/C/D.
 */
function splitTopLevelBlocks(
  html: string
): Array<{ tag: string; attrs: string; inner: string }> {
  const out: Array<{ tag: string; attrs: string; inner: string }> = [];
  const tokenRe = /<(\/?)(p|h[1-6]|ol|ul|tr)\b([^>]*)>/gi;
  const stack: Array<{ tag: string; attrs: string; innerStart: number }> = [];
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(html)) !== null) {
    const isClose = m[1] === "/";
    const tag = m[2].toLowerCase();
    const attrs = m[3] || "";
    if (!isClose) {
      stack.push({ tag, attrs, innerStart: m.index + m[0].length });
    } else {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          const entry = stack.splice(i, 1)[0];
          if (i === 0) {
            out.push({
              tag: entry.tag,
              attrs: entry.attrs,
              inner: html.slice(entry.innerStart, m.index),
            });
          }
          break;
        }
      }
    }
  }
  return out;
}

function htmlToStructuredLines(html: string): string[] {
  const lines: string[] = [];
  const blocks = splitTopLevelBlocks(html);

  let lastWasQuestionStem = false;
  let inMatchingSection = false;
  let matchingOlIndex = 0;

  for (const blk of blocks) {
    const { tag, attrs, inner } = blk;

    if (tag === "ol" || tag === "ul") {
      const liItems: string[] = [];
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRe.exec(inner)) !== null) {
        const text = stripHtmlTags(liMatch[1]);
        if (text) liItems.push(text);
      }

      if (liItems.length === 0) continue;

      const looksAlreadyLabeled = liItems.every((t) =>
        /^(?:câu|question|[A-Z]\s*[.)]|\d+\s*[.)])/i.test(t)
      );

      if (!looksAlreadyLabeled && tag === "ol" && inMatchingSection && liItems.length >= 2) {
        const isLetterList =
          /\btype=["']?[aA]["']?/.test(attrs) ||
          /upper-alpha|lower-alpha/i.test(attrs) ||
          matchingOlIndex >= 1;
        matchingOlIndex++;
        if (isLetterList && liItems.length <= 26) {
          liItems.forEach((item, idx) => {
            lines.push(`${String.fromCharCode(65 + idx)}. ${item}`);
          });
        } else {
          liItems.forEach((item, idx) => {
            lines.push(`${idx + 1}. ${item}`);
          });
        }
        lastWasQuestionStem = false;
      } else if (
        !looksAlreadyLabeled &&
        tag === "ol" &&
        lastWasQuestionStem &&
        liItems.length >= 2 &&
        liItems.length <= 4
      ) {
        const labels = ["A", "B", "C", "D"];
        liItems.forEach((item, idx) => {
          lines.push(`${labels[idx]}. ${item}`);
        });
        lastWasQuestionStem = false;
      } else {
        for (const item of liItems) {
          for (const sub of item.split("\n")) {
            const clean = sub.trim();
            if (clean) {
              lines.push(clean);
              const secDir = detectSectionDirective(clean);
              if (secDir?.questionType) {
                inMatchingSection = secDir.questionType === "MATCHING";
                matchingOlIndex = 0;
              }
              lastWasQuestionStem = /^(?:câu(?:\s+hỏi)?\s*\d+|question\s*\d+|\d{1,3}\s*[.)])/i.test(clean);
            }
          }
        }
      }
      continue;
    }

    if (tag === "tr") {
      const cells: string[] = [];
      const cellRe = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRe.exec(inner)) !== null) {
        const text = stripHtmlTags(cellMatch[1]);
        if (text) cells.push(text);
      }
      if (cells.length > 0) {
        const multiNumberedKeyCells =
          !inMatchingSection &&
          cells.length >= 2 &&
          cells.every((c) =>
            /^(?:câu(?:\s+hỏi)?\s*\d+|question\s*\d+|\d{1,3}\s*[.):\-–]\s*\S)/i.test(c)
          );
        if (multiNumberedKeyCells) {
          for (const c of cells) lines.push(c);
        } else {
          lines.push(cells.join("   "));
        }
      }
      continue;
    }

    const text = stripHtmlTags(inner);
    if (!text) continue;
    for (const sub of text.split("\n")) {
      const clean = sub.trim();
      if (!clean) continue;
      lines.push(clean);
      const secDir = detectSectionDirective(clean);
      if (secDir?.questionType) {
        inMatchingSection = secDir.questionType === "MATCHING";
        matchingOlIndex = 0;
      }
      if (/^(?:câu(?:\s+hỏi)?\s*\d+|question\s*\d+|\d{1,3}\s*[.)])/i.test(clean)) {
        lastWasQuestionStem = true;
      } else if (
        /^(?:đáp\s*án|answer|giải\s*thích|explanation)/i.test(clean)
      ) {
        lastWasQuestionStem = false;
      }
    }
  }

  return lines;
}

export async function parseDocxBuffer(buffer: Buffer): Promise<ParseResult> {
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    return {
      success: false,
      fileType: "docx",
      questions: [],
      warnings: [],
      fatalError:
        'File không đúng chuẩn Word (.docx). Nếu đây là file .doc cũ, vui lòng mở bằng Microsoft Word và chọn "Save As" sang định dạng .docx rồi tải lên lại.',
    };
  }

  try {
    const zipCheck = await validateZipBufferSafety(buffer);
    if (!zipCheck.ok) {
      return {
        success: false,
        fileType: "docx",
        questions: [],
        warnings: [],
        fatalError: zipCheck.error,
      };
    }

    const htmlResult = await mammoth.convertToHtml({ buffer });
    let lines = htmlToStructuredLines(htmlResult.value);

    // Fallback sang extractRawText nếu HTML không tách được dòng
    if (lines.length === 0) {
      const rawResult = await mammoth.extractRawText({ buffer });
      lines = rawResult.value
        .split(/\r?\n/)
        .map((l) => stripDocumentHeaderFooterNoise(l))
        .filter((l) => Boolean(l) && !isHeaderFooterNoiseLine(l));
    } else {
      lines = lines
        .map((l) => stripDocumentHeaderFooterNoise(l))
        .filter((l) => Boolean(l) && !isHeaderFooterNoiseLine(l));
    }

    const parsed = parseQuestionTextLines(lines);
    return {
      success: !parsed.fatalError,
      fileType: "docx",
      questions: parsed.questions,
      fatalError: parsed.fatalError,
      warnings: parsed.warnings,
    };
  } catch (err) {
    return {
      success: false,
      fileType: "docx",
      questions: [],
      warnings: [],
      fatalError:
        err instanceof Error
          ? `Không thể đọc file Word (.docx): ${err.message}`
          : "Không thể đọc file Word (.docx). Vui lòng kiểm tra file có bị hỏng hoặc đặt mật khẩu không.",
    };
  }
}
