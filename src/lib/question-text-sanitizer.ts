/**
 * Làm sạch chữ header/footer tài liệu bị trộn vào nội dung câu hỏi/đáp án/giải thích
 * khi bóc tách từ file Word/PDF của học phần Ngoại ngữ FBU.
 */

const HEADER_FBU_RE =
  /(?:^|\s)(?:\d{1,3}\s+)?FBU\s*[-–—]\s*Institute\s+of\s+Foreign\s+Languages(?:\s+Self\s*[–—-]\s*study\s+English\s*\d*)?(?:\s*[-–—_]{3,})?(?:\s*(?:Page|Trang)\s+\d{1,4}\s*(?:of|của|\/)\s*\d{1,4})?/gi;

const HEADER_SELF_STUDY_RE =
  /(?:^|\s)Self\s*[–—-]\s*study\s+English\s*\d*(?:\s*[-–—_]{3,}|\s+(?:Page|Trang)\s+\d{1,4}\s*(?:of|của|\/)\s*\d{1,4})(?:\s*(?:Page|Trang)\s+\d{1,4}\s*(?:of|của|\/)\s*\d{1,4})?/gi;

const FOOTER_PAGE_X_OF_Y_RE =
  /(?:^|\s)(?:[-–—_]{3,}\s*)?\b(?:Page|Trang)\s+\d{1,4}\s*(?:of|của|\/)\s*\d{1,4}\b(?:\s*[-–—_]{3,})?/gi;

const STANDALONE_RULE_LINE_RE = /^\s*[-–—_=*]{10,}\s*$/gm;

export function stripDocumentHeaderFooterNoise(
  raw: string | null | undefined
): string {
  if (!raw) return "";
  const cleaned = raw
    .replace(HEADER_FBU_RE, " ")
    .replace(HEADER_SELF_STUDY_RE, " ")
    .replace(FOOTER_PAGE_X_OF_Y_RE, " ")
    .replace(STANDALONE_RULE_LINE_RE, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return cleaned;
}

export function isHeaderFooterNoiseLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return stripDocumentHeaderFooterNoise(trimmed).length === 0;
}
