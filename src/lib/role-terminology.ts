/**
 * Chuẩn hóa thuật ngữ vai trò khi hiển thị (bao gồm cả dữ liệu thông báo cũ trong DB)
 * mà KHÔNG làm mất hay làm hỏng nội dung, đường dẫn URL hay mã học phần/mã sinh viên.
 *
 * Quy tắc:
 * - "Học sinh" → "Sinh viên" (giữ nguyên chữ hoa/thường: HỌC SINH, Học Sinh, Học sinh, học sinh)
 * - "Giáo viên" → "Giảng viên" (giữ nguyên chữ hoa/thường: GIÁO VIÊN, Giáo Viên, Giáo viên, giáo viên)
 * - "HS" đứng độc lập → "SV" (tránh đụng HSD, HSK, HSSV, HTTPS, mã HS2026...)
 * - "hs" đứng độc lập ngoài đường dẫn URL → "sv"
 */

const URL_SPLIT_RE = /(https?:\/\/[^\s)]+)/gi;

function replacePhrasePreservingCase(
  segment: string,
  pattern: RegExp,
  variants: {
    allUpper: string;
    titleCase: string;
    sentenceCase: string;
    lowerCase: string;
  }
): string {
  return segment.replace(pattern, (match) => {
    if (match === match.toUpperCase()) return variants.allUpper;
    const words = match.split(/\s+/);
    const firstUpper = words[0] && words[0][0] === words[0][0].toUpperCase();
    const secondUpper = words[1] && words[1][0] === words[1][0].toUpperCase();
    if (firstUpper && secondUpper) return variants.titleCase;
    if (firstUpper) return variants.sentenceCase;
    return variants.lowerCase;
  });
}

function normalizeNonUrlSegment(segment: string): string {
  if (!segment) return segment;
  let out = segment;

  out = replacePhrasePreservingCase(out, /học\s+sinh/giu, {
    allUpper: "SINH VIÊN",
    titleCase: "Sinh Viên",
    sentenceCase: "Sinh viên",
    lowerCase: "sinh viên",
  });

  out = replacePhrasePreservingCase(out, /giáo\s+viên/giu, {
    allUpper: "GIẢNG VIÊN",
    titleCase: "Giảng Viên",
    sentenceCase: "Giảng viên",
    lowerCase: "giảng viên",
  });

  // Chỉ đổi "HS" / "hs" khi đứng độc lập (không gắn chữ cái/chữ số/gạch dưới xung quanh)
  // Bảo toàn HSD, HSK, HSSV, HS2026, VHS...
  out = out.replace(/(?<![\p{L}\p{N}_])HS(?![\p{L}\p{N}_])/gu, "SV");
  out = out.replace(/(?<![\p{L}\p{N}_/.:-])hs(?![\p{L}\p{N}_/.:-])/gu, "sv");

  return out;
}

export function normalizeRoleTerminologyForDisplay(text: string): string {
  if (!text) return text;
  if (!/(?:học\s+sinh|giáo\s+viên|(?<![\p{L}\p{N}_])hs(?![\p{L}\p{N}_]))/iu.test(text)) {
    return text;
  }

  const parts = text.split(URL_SPLIT_RE);
  if (parts.length === 1) {
    return normalizeNonUrlSegment(text);
  }

  return parts
    .map((part, idx) => (idx % 2 === 1 ? part : normalizeNonUrlSegment(part)))
    .join("");
}

export function normalizeOptionalRoleTerminology(
  text: string | null | undefined
): string | null {
  if (text === null || text === undefined) return null;
  return normalizeRoleTerminologyForDisplay(text);
}
