import {
  ChoiceLabel,
  EssaySubtypeKind,
  ImportCategory,
  MAX_QUESTIONS_PER_FILE,
  MatchingPairItem,
  ParsedChoice,
  ParsedQuestion,
  QuestionKind,
  validateParsedQuestion,
} from "./types";

const DANGEROUS_HTML_RE =
  /<\s*(?:script|iframe|object|embed|svg)\b[^>]*>[\s\S]*?<\s*\/\s*(?:script|iframe|object|embed|svg)\s*>|<\s*(?:script|iframe|object|embed)\b[^>]*\/?>/gi;
const INLINE_HANDLER_RE = /\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

export function stripUnsafeMarkup(raw: string): string {
  if (!raw || (!raw.includes("<") && !raw.includes("javascript:"))) return raw;
  return raw
    .replace(DANGEROUS_HTML_RE, "")
    .replace(INLINE_HANDLER_RE, "")
    .replace(/javascript\s*:/gi, "")
    .trim();
}

const TRAILING_SECTION_BANNER_RE =
  /(?:^|\n)\s*(?:\[?\s*(?:PART\s+(?:[IVX]+|\d+)|PHẦN\s+(?:[IVX\d]+|[A-Z])|REVISION\s+\d+|[A-Z]\s*[.)]\s*(?:BÀI\s*TẬP|TỪ\s*LOẠI|CHỌN\s*ĐÁP\s*ÁN|WORD\s*FORMATION|MULTIPLE\s*CHOICE)|TÓM\s*TẮT\s+TỪ\s*VỰNG(?:\s+TRỌNG\s*TÂM)?|GHI\s*CHÚ\s+ÔN\s*TẬP(?:\s+NGỮ\s*PHÁP)?)(?:[\s.:–\-(]|$))[\s\S]*$/i;

/**
 * Loại bỏ các dòng tiêu đề mục / phần tổng kết ôn tập ("PART 2...", "PART 3...",
 * "TÓM TẮT TỪ VỰNG...", "GHI CHÚ ÔN TẬP...") bị lẫn vào cuối lời giải thích câu hỏi.
 */
export function sanitizeQuestionExplanation(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = stripUnsafeMarkup(raw);
  return cleaned.replace(TRAILING_SECTION_BANNER_RE, "").trim();
}

const KEEP_TRAILING_UPPER_LETTER_WORDS = new Set([
  "plan",
  "option",
  "vitamin",
  "type",
  "grade",
  "class",
  "level",
  "group",
  "part",
  "unit",
  "section",
  "band",
  "category",
  "model",
  "phase",
  "stage",
  "zone",
  "block",
  "room",
  "form",
  "table",
  "team",
  "series",
  "track",
  "list",
  "exit",
  "gate",
  "tier",
  "size",
  "cup",
  "line",
  "route",
]);

/**
 * Làm sạch đáp án mẫu Tự luận/Ngắn sau khi tách từ Word/Bảng:
 * - Cắt bỏ dòng tiêu đề mục hoặc câu hỏi kế tiếp vô tình dính vào sau đáp án (vd: "14.We ... BELIEF")
 * - Loại bỏ chữ cái trắc nghiệm lạc ("impressive A" -> "impressive", "C B" -> "C")
 */
export function sanitizeEssaySampleAnswer(raw: string | null | undefined): string {
  if (!raw) return "";
  let cleaned = stripUnsafeMarkup(raw)
    .replace(TRAILING_SECTION_BANNER_RE, "")
    .trim();
  if (!cleaned) return "";

  // Cắt bỏ câu hỏi kế tiếp bị dính sau xuống dòng hoặc khoảng trắng (vd: "14.We ... BELIEF")
  cleaned = cleaned
    .replace(/\r?\n\s*(?:câu(?:\s+hỏi)?\s*\d+\s*[:.)\-–]|\d{1,3}\s*[.)]\s*[A-Za-zÀ-ỹ"“'(])[\s\S]*$/i, "")
    .replace(/\s+\d{1,3}\s*[.)]\s*[A-Za-zÀ-ỹ"“'(][\s\S]*(?:___|…|\.\.\.|[A-Z]{3,})[\s\S]*$/, "")
    .trim();

  // Hai chữ cái trắc nghiệm dính nhau kiểu "C B" -> giữ đáp án đầu tiên ("C")
  const dualLetter = cleaned.match(/^([A-D])\s*[,;/|\s]\s*([A-D])$/);
  if (dualLetter) {
    return dualLetter[1];
  }

  // Đáp án từ loại viết thường bị dính 1 chữ cái trắc nghiệm A/B/C/D ở cuối (vd: "impressive A" -> "impressive")
  const trailingSingleCap = cleaned.match(/^([a-z]{2,}(?:[\s'-][a-z]+)*)\s+([A-D])$/);
  if (trailingSingleCap) {
    const words = trailingSingleCap[1].toLowerCase().split(/[\s'-]+/);
    const lastWord = words[words.length - 1] || "";
    if (!KEEP_TRAILING_UPPER_LETTER_WORDS.has(lastWord)) {
      cleaned = trailingSingleCap[1].trim();
    }
  }

  return cleaned.replace(/[ \t]{2,}/g, " ").trim();
}

export const QUESTION_HEADER_RE =
  /^(?:câu(?:\s+hỏi)?|question|q)\s*(\d+)\s*[:.)\-–]?\s*(.*)$/i;

export const ANSWER_LINE_RE =
  /^(?:đáp\s*án(?:\s*(?:đúng|mẫu))?|dap\s*an(?:\s*(?:dung|mau))?|correct\s*answer|sample\s*answer|answer|key)\s*(?:[:.=–\-]\s*(.*)|(?=\s+[A-D](?:\s*$|[.):\-\s]))\s+(.*))$/i;

export const ACCEPTABLE_ANSWERS_LINE_RE =
  /^(?:(?:các\s+)?đáp\s*án\s*chấp\s*nhận(?:\s*được)?|chấp\s*nhận(?:\s*thêm)?|acceptable(?:\s*answers?)?|alternatives?)\s*[:.\-–]?\s*(.*)$/i;

export const HINT_LINE_RE =
  /^(?:câu\s*gốc|gợi\s*ý|goi\s*y|prompt|hint|source)\s*[:.\-–]?\s*(.*)$/i;

export const EXPLANATION_LINE_RE =
  /^(?:giải\s*thích|giai\s*thich|explanation|explain|lời\s*giải)\s*[:.\-–]?\s*(.*)$/i;

export const READING_PASSAGE_LINE_RE =
  /^(?:\[?\s*(?:đoạn\s*văn(?:\s*bài\s*đọc)?|bài\s*đọc(?:\s*(?:tham\s*khảo|sau))?|ngữ\s*cảnh|reading\s*(?:passage|text)(?:\s*\d+)?|passage(?:\s*\d+)?)\s*\]?\s*[:.\-–]|read\s+the\s+(?:following\s+)?passage(?:\s+and\s+answer.*)?[:.]?)\s*(.*)$/i;

export const AUDIO_TAG_LINE_RE =
  /^\[?\s*audio(?:\s*file)?\s*[:=]\s*([^\]\n]+?)\s*\]?$/i;

export const INLINE_AUDIO_TAG_RE =
  /\s*\[\s*audio(?:\s*file)?\s*[:=]\s*([^\]\n]+?)\s*\]/gi;

export function stripAudioTagsFromText(text: string): {
  cleaned: string;
  audioFileName: string | null;
} {
  let foundName: string | null = null;
  const lineMatch = text.trim().match(AUDIO_TAG_LINE_RE);
  if (lineMatch) {
    return { cleaned: "", audioFileName: lineMatch[1].trim() };
  }
  const cleaned = text
    .replace(INLINE_AUDIO_TAG_RE, (_, fname: string) => {
      if (!foundName && fname?.trim()) foundName = fname.trim();
      return "";
    })
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return { cleaned, audioFileName: foundName };
}

const CHOICE_START_RE = /^([A-D])\s*[.)]\s+(.*)$/i;
const MATCH_TERM_LINE_RE = /^(\d+)\s*[.)]\s+(.+)$/;
const MATCH_DEF_LINE_RE = /^([A-Z])\s*[.)]\s+(.+)$/;
const MATCH_INLINE_WITH_LETTER_RE =
  /^(\d+)\s*[.)]\s+(.+?)\s+(?:<->|<=>|=>|->|→|↔|\||::|\t|—|–|-|\s{2,})\s*([A-Z])\s*[.)]\s+(.+)$/;
const MATCH_INLINE_COL_RE =
  /^(\d+)\s*[.)]\s+(.+?)(?:\t|\s{3,})([A-Z])\s*[.)]\s+(.+)$/;

const MATCH_PAIR_PREFIX_RE =
  /^(?:\d+|[A-Ha-h])\s*[.)]\s*(.+?)\s*(?:<->|<=>|=>|->|→|↔|\||::|\t|\s—\s|\s–\s|\s-\s|\s{2,})\s*(.+)$/;
const MATCH_PAIR_PLAIN_RE =
  /^(.+?)\s*(?:<->|<=>|=>|->|→|↔|\||::|\t|\s—\s|\s–\s|\s-\s|\s{2,})\s*(.+)$/;

interface SectionDirective {
  questionType?: QuestionKind;
  essaySubtype?: EssaySubtypeKind;
  importCategory?: ImportCategory;
  isTopBanner?: boolean;
  isSummaryBanner?: boolean;
}

function detectSectionDirective(line: string): SectionDirective | null {
  const clean = line.trim();
  if (!clean || clean.length > 110 || /[?]$/.test(clean)) {
    return null;
  }

  const looksLikeVocabOrGrammarSummaryBanner =
    /^(?:TÓM\s*TẮT\s+TỪ\s*VỰNG(?:\s+TRỌNG\s*TÂM)?|GHI\s*CHÚ\s+ÔN\s*TẬP(?:\s+NGỮ\s*PHÁP)?|SUMMARY\s+OF\s+(?:VOCABULARY|GRAMMAR)|GRAMMAR\s+NOTES?|VOCABULARY\s+SUMMARY)\s*[:–\-]?\s*$/i.test(
      clean
    ) ||
    /^(?:REVISION\s+\d+|TỔNG\s*HỢP\s+(?:TỪ\s*VỰNG|NGỮ\s*PHÁP))\b/i.test(clean);

  if (looksLikeVocabOrGrammarSummaryBanner) {
    return {
      isTopBanner: true,
      isSummaryBanner: true,
    };
  }

  const looksLikeExplicitPartBanner =
    /^\[?(?:phần|phan|part|mục|muc|section)(?:\s+(?:[IVX\d]+|[A-Z]))?(?:\s*[.:–\-]|\s|$)/i.test(
      clean
    ) ||
    /^\[(?:trắc\s*nghiệm|tự\s*luận|nghe|listening|đọc(?:\s*hiểu)?|bài\s*đọc|reading|viết|writing|matching|nối\s*(?:từ|cặp)|english|vietnamese).*\]$/i.test(
      clean
    ) ||
    /^(?:trắc\s*nghiệm|multiple[\s\-]*choice|tự\s*luận|listening|nghe(?:\s*\(\s*listening\s*\))?|đọc(?:\s*hiểu)?|bài\s*đọc|reading(?:\s+comprehension)?|viết(?:\s+lại\s+câu)?|bài\s*viết|writing|matching|nối\s*(?:từ|cặp)|ghép\s*cột)(?:\s*\([^)]{1,25}\))?\s*[:\-–]?\s*$/i.test(
      clean
    );

  // Chỉ nhận dạng "1. Trắc nghiệm" / "II. Listening" khi dòng đủ ngắn và thuần tiêu đề mục (tránh tách nhầm thân câu văn "2. Listening comprehension helps...")
  const looksLikeNumberedPureHeader =
    clean.length <= 55 &&
    !/[,;]/.test(clean) &&
    !/\b(?:is|are|was|were|can|could|will|would|should|has|have|had|helps?|makes?|means?|does|do|là|được|có\s+thể|giúp)\b/i.test(
      clean
    ) &&
    /^(?:[IVX]+|\d+)\s*[.)\-–:]\s*(?:phần\s*)?(?:trắc\s*nghiệm|trac\s*nghiem|multiple\s*choice|tự\s*luận|tu\s*luan|essay|bài\s*viết|viết(?:\s+lại\s+câu)?|writing(?:\s+part|\s+section)?|bài\s*đọc|đọc(?:\s*hiểu)?|reading(?:\s+comprehension|\s+part|\s+section)?|bài\s*nghe|nghe(?:\s*\(\s*listening\s*\))?|listening(?:\s+section|\s+part)?|matching|nối\s*(?:từ|cặp)|noi\s*(?:tu|cap)|ghép\s*nối)(?:\s*[:–\-]\s*.*|\s*\([^)]{0,25}\))?$/i.test(
      clean
    );

  const looksLikeLetteredExerciseBanner =
    clean.length <= 90 &&
    !/[?]$/.test(clean) &&
    (/^[A-Z]\s*[.)]\s*(?:bài\s*tập|từ\s*loại|chọn\s*đáp\s*án|viết\s*lại\s*câu)\b/i.test(
      clean
    ) ||
      /^[A-Z]\s*[.)]\s*(?:WORD[\s\-]*FORMATION|MULTIPLE[\s\-]*CHOICE|SENTENCE[\s\-]*REWRITE|READING[\s\-]*COMPREHENSION|GRAMMAR\s*&?\s*VOCABULARY)\b/.test(
        clean
      ));

  if (
    looksLikeExplicitPartBanner ||
    looksLikeNumberedPureHeader ||
    looksLikeLetteredExerciseBanner
  ) {
    if (/(?:nghe|listening)/i.test(clean)) {
      return {
        questionType: "LISTENING",
        importCategory: "LISTENING",
        isTopBanner: true,
      };
    }
    if (/(?:matching|nối\s*(?:từ|cặp)|noi\s*(?:tu|cap)|ghép\s*nối)/i.test(clean)) {
      return {
        questionType: "MATCHING",
        importCategory: "MATCHING",
        isTopBanner: true,
      };
    }
    if (/(?:bài\s*đọc|đọc\s*hiểu|\bđọc\b|reading)/i.test(clean)) {
      return {
        questionType: "READING",
        importCategory: "READING",
        isTopBanner: true,
      };
    }
    if (/(?:bài\s*viết|\bviết\b|writing|viết\s*lại\s*câu|sentence\s*rewrite)/i.test(clean) && !/(?:tự\s*luận|tu\s*luan)/i.test(clean)) {
      if (/(?:english|anh)\s*(?:->|→|-|sang)\s*(?:vietnamese|việt|viet)/i.test(clean)) {
        return {
          questionType: "ESSAY",
          essaySubtype: "EN_TO_VI",
          importCategory: "ESSAY",
          isTopBanner: true,
        };
      }
      if (/(?:vietnamese|việt|viet)\s*(?:->|→|-|sang)\s*(?:english|anh)/i.test(clean)) {
        return {
          questionType: "ESSAY",
          essaySubtype: "VI_TO_EN",
          importCategory: "ESSAY",
          isTopBanner: true,
        };
      }
      return {
        questionType: "ESSAY",
        essaySubtype: "SENTENCE_REWRITE",
        importCategory: "WRITING",
        isTopBanner: true,
      };
    }
    if (/(?:tự\s*luận|tu\s*luan|essay|writing|dịch|viết\s*lại)/i.test(clean)) {
      if (/(?:english|anh)\s*(?:->|→|-|sang)\s*(?:vietnamese|việt|viet)/i.test(clean)) {
        return {
          questionType: "ESSAY",
          essaySubtype: "EN_TO_VI",
          importCategory: "ESSAY",
          isTopBanner: true,
        };
      }
      if (/(?:vietnamese|việt|viet)\s*(?:->|→|-|sang)\s*(?:english|anh)/i.test(clean)) {
        return {
          questionType: "ESSAY",
          essaySubtype: "VI_TO_EN",
          importCategory: "ESSAY",
          isTopBanner: true,
        };
      }
      if (/(?:viết\s*lại\s*câu|sentence\s*rewrite)/i.test(clean)) {
        return {
          questionType: "ESSAY",
          essaySubtype: "SENTENCE_REWRITE",
          importCategory: "WRITING",
          isTopBanner: true,
        };
      }
      return {
        questionType: "ESSAY",
        importCategory: "ESSAY",
        isTopBanner: true,
      };
    }
    if (/(?:trắc\s*nghiệm|trac\s*nghiem|multiple[\s\-]*choice|chọn\s*đáp\s*án)/i.test(clean)) {
      return {
        questionType: "MULTIPLE_CHOICE",
        importCategory: "MULTIPLE_CHOICE",
        isTopBanner: true,
      };
    }
    if (/(?:từ\s*loại|word\s*formation)/i.test(clean)) {
      return {
        questionType: "ESSAY",
        essaySubtype: "EN_TO_VI",
        importCategory: "ESSAY",
        isTopBanner: true,
      };
    }
    if (looksLikeLetteredExerciseBanner) {
      return {
        isTopBanner: true,
      };
    }
    if (
      /^\[?(?:phần|phan|part|mục|muc|section)\s+(?:[IVX\d]+|[A-Z])(?:\s*[.:–\-]|\s)/i.test(
        clean
      )
    ) {
      return {
        isTopBanner: true,
      };
    }
  }

  // Sub-heading ngay bên trong Phần Tự luận: "a. English -> Vietnamese..." hoặc "b. Vietnamese -> English..."
  if (
    clean.length <= 80 &&
    /^(?:[ab12]\s*[.)]\s*)?(?:english|tiếng\s*anh)\s*(?:->|→|-|sang)\s*(?:vietnamese|tiếng\s*việt)(?:\s*[:–\-].*)?$/i.test(
      clean
    )
  ) {
    return { questionType: "ESSAY", essaySubtype: "EN_TO_VI" };
  }
  if (
    clean.length <= 80 &&
    /^(?:[ab12]\s*[.)]\s*)?(?:vietnamese|tiếng\s*việt)\s*(?:->|→|-|sang)\s*(?:english|tiếng\s*anh)(?:\s*[:–\-].*)?$/i.test(
      clean
    )
  ) {
    return { questionType: "ESSAY", essaySubtype: "VI_TO_EN" };
  }
  if (
    clean.length <= 80 &&
    /^(?:[abc123]\s*[.)]\s*)?(?:dạng\s*)?viết\s*lại\s*câu(?:\s*\([^)]{0,30}\))?(?:\s*[:–\-].*)?$/i.test(
      clean
    )
  ) {
    return { questionType: "ESSAY", essaySubtype: "SENTENCE_REWRITE" };
  }

  return null;
}

export { detectSectionDirective };

function stripInlineQuestionTags(rawText: string): {
  cleaned: string;
  tagType?: QuestionKind;
  tagSubtype?: EssaySubtypeKind;
} {
  let text = rawText.trim();
  let tagType: QuestionKind | undefined;
  let tagSubtype: EssaySubtypeKind | undefined;

  const bracketMatch = text.match(/^\[([^\]]+)\]\s*(.*)$/);
  if (bracketMatch) {
    const tag = bracketMatch[1].trim();
    const rest = bracketMatch[2].trim();
    if (/nghe|listening/i.test(tag)) {
      tagType = "LISTENING";
      text = rest;
    } else if (/bài\s*đọc|đọc\s*hiểu|reading/i.test(tag)) {
      tagType = "READING";
      text = rest;
    } else if (/matching|nối\s*cặp/i.test(tag)) {
      tagType = "MATCHING";
      text = rest;
    } else if (/en\s*->\s*vi|anh\s*->\s*việt|en\s*→\s*vi/i.test(tag)) {
      tagType = "ESSAY";
      tagSubtype = "EN_TO_VI";
      text = rest;
    } else if (/vi\s*->\s*en|việt\s*->\s*anh|vi\s*→\s*en/i.test(tag)) {
      tagType = "ESSAY";
      tagSubtype = "VI_TO_EN";
      text = rest;
    } else if (/viết\s*lại|rewrite/i.test(tag)) {
      tagType = "ESSAY";
      tagSubtype = "SENTENCE_REWRITE";
      text = rest;
    } else if (/tự\s*luận|essay/i.test(tag)) {
      tagType = "ESSAY";
      text = rest;
    } else if (/trắc\s*nghiệm|mcq/i.test(tag)) {
      tagType = "MULTIPLE_CHOICE";
      text = rest;
    }
  }

  return { cleaned: text, tagType, tagSubtype };
}

/**
 * Tách các lựa chọn nằm trên cùng 1 dòng, ví dụ:
 * "A. go   B. goes   C. going   D. gone"
 */
export function extractInlineChoices(line: string): ParsedChoice[] | null {
  const trimmed = line.trim();
  if (!CHOICE_START_RE.test(trimmed)) {
    return null;
  }

  // Chỉ match nhãn đáp án A./B./C./D. viết HOA để không cắt nhầm "a. m." hay "d. c." trong câu
  const markerRe = /(?:^|\s)([A-D])\s*[.)]\s+/g;
  const matches: Array<{
    label: ChoiceLabel;
    start: number;
    contentStart: number;
  }> = [];
  let match: RegExpExecArray | null;

  while ((match = markerRe.exec(trimmed)) !== null) {
    const label = match[1].toUpperCase() as ChoiceLabel;
    matches.push({
      label,
      start: match.index,
      contentStart: match.index + match[0].length,
    });
  }

  if (matches.length === 0 || matches[0].start !== 0) return null;

  const choices: ParsedChoice[] = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart =
      i + 1 < matches.length ? matches[i + 1].start : trimmed.length;
    const content = trimmed.slice(cur.contentStart, nextStart).trim();
    choices.push({ label: cur.label, content });
  }

  return choices;
}

export function normalizeCorrectOption(raw: string): {
  label: ChoiceLabel | null;
  error?: string;
} {
  const cleaned = raw.trim();
  if (!cleaned) {
    return { label: null };
  }
  const exact = cleaned.match(/^([A-D])(?:\s*[.):\-].*)?$/i);
  if (exact) {
    return { label: exact[1].toUpperCase() as ChoiceLabel };
  }
  return {
    label: null,
    error: `Giá trị đáp án đúng "${cleaned}" không hợp lệ (chỉ chấp nhận A, B, C hoặc D).`,
  };
}

function tryParseMatchingLine(line: string, idx: number): MatchingPairItem | null {
  const cleaned = line.replace(/^[-•*]\s*/, "").trim();
  const mWithLetter = cleaned.match(MATCH_INLINE_WITH_LETTER_RE);
  if (mWithLetter) {
    return {
      id: `p${idx + 1}`,
      left: mWithLetter[2].trim(),
      right: mWithLetter[4].trim(),
    };
  }
  const m1 = cleaned.match(MATCH_PAIR_PREFIX_RE);
  if (m1) {
    return {
      id: `p${idx + 1}`,
      left: m1[1].trim(),
      right: m1[2].trim(),
    };
  }
  const m2 = cleaned.match(MATCH_PAIR_PLAIN_RE);
  if (m2) {
    return {
      id: `p${idx + 1}`,
      left: m2[1].trim(),
      right: m2[2].trim(),
    };
  }
  return null;
}

function extractMatchingKeyPairs(rawText: string): Map<number, string> {
  const map = new Map<number, string>();
  const re = /(\d+)\s*(?:–|—|-|:|=>|->|→|\.)\s*([A-Za-z])\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawText)) !== null) {
    map.set(Number(m[1]), m[2].toUpperCase());
  }
  return map;
}

function splitCompoundMatchingLine(line: string): string[] | null {
  const clean = line.trim();
  const strippedCol1 = clean.replace(/^(?:cột|cot|column)\s*1\s*[:.\-–]\s*/i, "").trim();
  const strippedCol2 = clean.replace(/^(?:cột|cot|column)\s*2\s*[:.\-–]\s*/i, "").trim();

  const numMatches = Array.from(
    strippedCol1.matchAll(/(?:^|\s)(\d{1,2})\s*[.)]\s+/g)
  );
  if (
    numMatches.length >= 2 ||
    (/^(?:cột|cot|column)\s*1\s*[:.\-–]/i.test(clean) && numMatches.length >= 1)
  ) {
    const out: string[] = [];
    for (let i = 0; i < numMatches.length; i++) {
      const start = numMatches[i].index!;
      const end =
        i + 1 < numMatches.length ? numMatches[i + 1].index! : strippedCol1.length;
      const part = strippedCol1.slice(start, end).trim();
      if (part) out.push(part);
    }
    if (out.length > 0) return out;
  }

  const defMatches = Array.from(
    strippedCol2.matchAll(/(?:^|\s)([A-Z])\s*[.)]\s+/g)
  );
  if (
    defMatches.length >= 2 ||
    (/^(?:cột|cot|column)\s*2\s*[:.\-–]/i.test(clean) && defMatches.length >= 1)
  ) {
    if (defMatches[0]?.[1] === "A" || /^(?:cột|cot|column)\s*2\s*[:.\-–]/i.test(clean)) {
      const out: string[] = [];
      for (let i = 0; i < defMatches.length; i++) {
        const start = defMatches[i].index!;
        const end =
          i + 1 < defMatches.length ? defMatches[i + 1].index! : strippedCol2.length;
        const part = strippedCol2.slice(start, end).trim();
        if (part) out.push(part);
      }
      if (out.length > 0) return out;
    }
  }

  return null;
}

function parseMatchingBodyLines(
  bodyLines: string[],
  sourceLabel: string,
  initialStemLines: string[]
): {
  stem: string;
  pairs: MatchingPairItem[];
  explanation: string;
  errors: string[];
} {
  const expandedBodyLines = bodyLines.flatMap((l) => splitCompoundMatchingLine(l) ?? [l]);
  const stemLines = [...initialStemLines];
  const explanationLines: string[] = [];
  const answerRawChunks: string[] = [];

  const numberedTerms: Array<{ num: number; text: string }> = [];
  const letteredDefs = new Map<string, string>();
  const letteredDefOrder: string[] = [];
  const inlineLetterPairs: Array<{ num: number; left: string; letter: string; right: string }> = [];
  const inlinePlainPairs: MatchingPairItem[] = [];

  let mode: "STEM" | "LEFT" | "RIGHT" | "ANSWER" | "EXPLANATION" = "STEM";
  let lastDefLetter: string | null = null;

  for (const rawLine of expandedBodyLines) {
    const line = rawLine.trim();
    if (!line) continue;

    const expM = line.match(EXPLANATION_LINE_RE);
    if (expM) {
      mode = "EXPLANATION";
      if (expM[1]?.trim()) explanationLines.push(expM[1].trim());
      continue;
    }

    const ansM = line.match(ANSWER_LINE_RE);
    if (ansM) {
      mode = "ANSWER";
      if (ansM[1]?.trim()) answerRawChunks.push(ansM[1].trim());
      continue;
    }

    if (mode === "ANSWER") {
      if (/\d+\s*(?:–|—|-|:|=>|->|→)\s*[A-Za-z]/.test(line)) {
        answerRawChunks.push(line);
        continue;
      }
    }

    if (mode === "EXPLANATION") {
      explanationLines.push(line);
      continue;
    }

    // Dạng bảng 2 cột từ Word/PowerPoint: "1. term   A. definition" hoặc inline "1. term — G. definition"
    const colM = line.match(MATCH_INLINE_COL_RE) || line.match(MATCH_INLINE_WITH_LETTER_RE);
    if (colM) {
      mode = "LEFT";
      const num = Number(colM[1]);
      const left = colM[2].trim();
      const letter = colM[3].toUpperCase();
      const right = colM[4].trim();
      numberedTerms.push({ num, text: left });
      if (!letteredDefs.has(letter)) {
        letteredDefs.set(letter, right);
        letteredDefOrder.push(letter);
      }
      inlineLetterPairs.push({ num, left, letter, right });
      lastDefLetter = null;
      continue;
    }

    // Dạng tách cột/danh sách: "1. milestone" ... rồi "A. officially say..."
    const defM = line.match(MATCH_DEF_LINE_RE);
    if (defM) {
      const letter = defM[1].toUpperCase();
      const text = defM[2].trim();
      // Tránh nhận nhầm dòng tiếng Anh thường nếu chưa có term và chữ đứng sau không giống list định nghĩa
      if (numberedTerms.length > 0 || letter === "A" || letteredDefs.size > 0) {
        mode = "RIGHT";
        letteredDefs.set(letter, text);
        if (!letteredDefOrder.includes(letter)) letteredDefOrder.push(letter);
        lastDefLetter = letter;
        continue;
      }
    }

    const plainInline = tryParseMatchingLine(line, inlinePlainPairs.length);
    if (plainInline && MATCH_TERM_LINE_RE.test(line.replace(/^[-•*]\s*/, ""))) {
      mode = "LEFT";
      inlinePlainPairs.push(plainInline);
      lastDefLetter = null;
      continue;
    }

    const termM = line.match(MATCH_TERM_LINE_RE);
    if (termM) {
      mode = "LEFT";
      numberedTerms.push({ num: Number(termM[1]), text: termM[2].trim() });
      lastDefLetter = null;
      continue;
    }

    if (plainInline && numberedTerms.length === 0 && letteredDefs.size === 0) {
      mode = "LEFT";
      inlinePlainPairs.push(plainInline);
      lastDefLetter = null;
      continue;
    }

    // Dòng xuống hàng thuộc nội dung term / definition đang mở (hay gặp khi extract PDF)
    if (mode === "RIGHT" && lastDefLetter && letteredDefs.has(lastDefLetter)) {
      letteredDefs.set(
        lastDefLetter,
        `${letteredDefs.get(lastDefLetter)} ${line}`.trim()
      );
    } else if (mode === "LEFT" && numberedTerms.length > 0) {
      const lastTerm = numberedTerms[numberedTerms.length - 1];
      lastTerm.text = `${lastTerm.text} ${line}`.trim();
    } else {
      stemLines.push(line);
    }
  }

  const errors: string[] = [];
  const keyMap = extractMatchingKeyPairs(answerRawChunks.join("; "));
  let resolvedPairs: MatchingPairItem[] = [];

  if (
    numberedTerms.length > 0 &&
    (letteredDefs.size > 0 || keyMap.size > 0)
  ) {
    if (keyMap.size === 0) {
      if (
        letteredDefs.size > 0 &&
        numberedTerms.length !== letteredDefs.size
      ) {
        errors.push(
          `${sourceLabel}: Số từ cột trái (${numberedTerms.length}) không khớp số định nghĩa cột phải (${letteredDefs.size}).`
        );
      }
      // Nếu là dạng inline có chữ ("1. milestone — G. ...") mà không có dòng "Đáp án:", nối thẳng từng dòng
      if (
        inlineLetterPairs.length === numberedTerms.length &&
        inlineLetterPairs.length > 0
      ) {
        resolvedPairs = inlineLetterPairs.map((p, i) => ({
          id: `p${i + 1}`,
          left: p.left,
          right: p.right,
        }));
      } else {
        errors.push(
          `${sourceLabel}: Thiếu dòng đáp án Matching (ví dụ: Đáp án: 1–G; 2–C; ...).`
        );
      }
    } else {
      const usedLetters = new Map<string, number>();
      let hasTermMappingError = false;
      resolvedPairs = numberedTerms.map((term, i) => {
        const mappedLetter = keyMap.get(term.num);
        if (!mappedLetter) {
          hasTermMappingError = true;
          errors.push(
            `${sourceLabel}: Thiếu đáp án ghép nối cho từ số ${term.num} ("${term.text}").`
          );
          return { id: `p${i + 1}`, left: term.text, right: "" };
        }
        const prevTermNum = usedLetters.get(mappedLetter);
        if (prevTermNum !== undefined) {
          hasTermMappingError = true;
          errors.push(
            `${sourceLabel}: Chữ cái ${mappedLetter} bị gán trùng cho từ số ${prevTermNum} và số ${term.num}.`
          );
        }
        usedLetters.set(mappedLetter, term.num);

        const defText = letteredDefs.get(mappedLetter);
        if (!defText) {
          hasTermMappingError = true;
          errors.push(
            `${sourceLabel}: Đáp án từ số ${term.num} trỏ tới chữ "${mappedLetter}" nhưng không tìm thấy định nghĩa ${mappedLetter}.`
          );
          return { id: `p${i + 1}`, left: term.text, right: "" };
        }
        return {
          id: `p${i + 1}`,
          left: term.text,
          right: defText,
        };
      });
      // Chỉ báo lệch số lượng khi Cột 2 ít hơn Cột 1 (hoặc có lỗi mapping), cho phép Cột 2 có nghĩa nhiễu dư hợp lệ
      if (
        !hasTermMappingError &&
        letteredDefs.size > 0 &&
        letteredDefs.size < numberedTerms.length
      ) {
        errors.push(
          `${sourceLabel}: Số định nghĩa cột phải (${letteredDefs.size}) ít hơn số từ cột trái (${numberedTerms.length}).`
        );
      }
    }
  } else if (inlinePlainPairs.length > 0) {
    resolvedPairs = inlinePlainPairs.map((p, i) => ({
      id: `p${i + 1}`,
      left: p.left,
      right: p.right,
    }));
  } else if (numberedTerms.length >= 2) {
    errors.push(
      `${sourceLabel}: Phần Matching thiếu danh sách định nghĩa (A, B, C...) hoặc vế phải cho các cặp nối.`
    );
  }

  return {
    stem:
      stemLines.join("\n").trim() ||
      (resolvedPairs.length > 0
        ? "Match each term with the correct definition."
        : ""),
    pairs: resolvedPairs,
    explanation: explanationLines.join("\n").trim(),
    errors,
  };
}

/**
 * Parse mảng dòng văn bản hỗ trợ 4 phần: Trắc nghiệm, Tự luận (EN→VI / VI→EN / Viết lại câu),
 * Nghe (Listening) và Matching (Nối từ với định nghĩa). Hoàn toàn tương thích ngược với đề Trắc nghiệm truyền thống.
 */
export function parseQuestionTextLines(
  rawLines: string[],
  options?: {
    allowImplicitSingleQuestion?: boolean;
    sourceLabelOverride?: string;
    defaultQuestionType?: QuestionKind;
    defaultEssaySubtype?: EssaySubtypeKind;
  }
): {
  questions: ParsedQuestion[];
  warnings: string[];
  fatalError?: string;
  lastQuestionType: QuestionKind;
  lastEssaySubtype?: EssaySubtypeKind;
} {
  const lines = rawLines
    .map((l) => l.replace(/\u00a0/g, " ").trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return {
      questions: [],
      warnings: [],
      fatalError: "Tài liệu không có nội dung văn bản để đọc.",
      lastQuestionType: options?.defaultQuestionType || "MULTIPLE_CHOICE",
      lastEssaySubtype: options?.defaultEssaySubtype,
    };
  }

  type RawBlock = {
    sourceLabel: string;
    initialContent: string;
    questionType: QuestionKind;
    essaySubtype?: EssaySubtypeKind;
    importCategory?: ImportCategory;
    readingPassage?: string;
    bodyLines: string[];
    implicitMatching?: boolean;
  };

  const blocks: RawBlock[] = [];
  let current: RawBlock | null = null;
  let activeType: QuestionKind =
    options?.defaultQuestionType || "MULTIPLE_CHOICE";
  let activeEssaySubtype: EssaySubtypeKind | undefined =
    options?.defaultEssaySubtype;
  let activeImportCategory: ImportCategory | undefined = undefined;
  let activeReadingPassageLines: string[] = [];
  let capturingPassageHeader = false;
  let skippingTrailingSummarySection = false;
  const orphanLinesBeforeFirstQuestion: string[] = [];

  for (const line of lines) {
    const dir = detectSectionDirective(line);
    if (dir && !QUESTION_HEADER_RE.test(line)) {
      if (dir.isSummaryBanner) {
        if (current) {
          blocks.push(current);
          current = null;
        }
        skippingTrailingSummarySection = true;
        continue;
      }
      skippingTrailingSummarySection = false;
      if (dir.questionType && dir.questionType !== activeType && current) {
        blocks.push(current);
        current = null;
      } else if (dir.isTopBanner && current) {
        blocks.push(current);
        current = null;
      } else if (
        dir.essaySubtype &&
        current &&
        current.questionType === "ESSAY" &&
        current.bodyLines.length > 0
      ) {
        blocks.push(current);
        current = null;
      }

      if (dir.isTopBanner || (dir.questionType && dir.questionType !== "READING")) {
        activeReadingPassageLines = [];
        capturingPassageHeader = false;
      }
      if (dir.questionType) activeType = dir.questionType;
      if (dir.importCategory) {
        activeImportCategory = dir.importCategory;
      } else if (dir.questionType) {
        activeImportCategory = undefined;
      }
      if (dir.essaySubtype) activeEssaySubtype = dir.essaySubtype;
      else if (dir.questionType && dir.questionType !== "ESSAY") {
        activeEssaySubtype = undefined;
      }
      continue;
    }

    const qMatch = line.match(QUESTION_HEADER_RE);
    if (qMatch) {
      skippingTrailingSummarySection = false;
      capturingPassageHeader = false;
      if (current) {
        // Nếu đang ở chế độ Matching ngầm định mà chưa có term/cặp nối nào trước "Câu X:", gộp phần hướng dẫn ngắn vào câu mới hoặc bỏ block rỗng
        const hasMatchingContent =
          current.implicitMatching &&
          current.bodyLines.some(
            (b) =>
              MATCH_TERM_LINE_RE.test(b) ||
              MATCH_DEF_LINE_RE.test(b) ||
              Boolean(tryParseMatchingLine(b, 0))
          );
        if (!current.implicitMatching || hasMatchingContent) {
          blocks.push(current);
        }
      }
      const num = qMatch[1];
      const { cleaned, tagType, tagSubtype } = stripInlineQuestionTags(
        qMatch[2] || ""
      );
      const qType = tagType || activeType;
      const eSubtype =
        tagSubtype ||
        (qType === "ESSAY" ? activeEssaySubtype || "EN_TO_VI" : undefined);

      current = {
        sourceLabel: options?.sourceLabelOverride || `Câu ${num}`,
        initialContent: cleaned,
        questionType: qType,
        essaySubtype: eSubtype,
        importCategory: !tagType ? activeImportCategory : undefined,
        readingPassage:
          qType === "READING" && activeReadingPassageLines.length > 0
            ? activeReadingPassageLines.join("\n").trim()
            : undefined,
        bodyLines: [],
      };
    } else if (skippingTrailingSummarySection) {
      continue;
    } else if (activeType === "READING" && READING_PASSAGE_LINE_RE.test(line)) {
      if (current) {
        blocks.push(current);
        current = null;
      }
      const pMatch = line.match(READING_PASSAGE_LINE_RE);
      activeReadingPassageLines = [];
      if (pMatch?.[1]?.trim()) {
        activeReadingPassageLines.push(pMatch[1].trim());
      }
      capturingPassageHeader = true;
    } else if (
      activeType === "READING" &&
      !current &&
      (capturingPassageHeader || !options?.allowImplicitSingleQuestion)
    ) {
      activeReadingPassageLines.push(line);
    } else if (current) {
      current.bodyLines.push(line);
    } else if (activeType === "MATCHING") {
      // Cho phép phần Matching không bắt buộc có "Câu X:" ở đầu
      const isMatchingContent =
        MATCH_TERM_LINE_RE.test(line) ||
        MATCH_DEF_LINE_RE.test(line) ||
        Boolean(tryParseMatchingLine(line, 0)) ||
        Boolean(splitCompoundMatchingLine(line));
      current = {
        sourceLabel: options?.sourceLabelOverride || "Phần Matching",
        initialContent: isMatchingContent ? "" : line,
        questionType: "MATCHING",
        importCategory: "MATCHING",
        bodyLines: isMatchingContent ? [line] : [],
        implicitMatching: true,
      };
    } else {
      orphanLinesBeforeFirstQuestion.push(line);
    }
  }

  if (current) {
    blocks.push(current);
  }

    if (blocks.length === 0 && options?.allowImplicitSingleQuestion) {
    const remainingNonBanner = lines.filter(
      (l) => !detectSectionDirective(l) && !READING_PASSAGE_LINE_RE.test(l)
    );
    if (remainingNonBanner.length > 0) {
      blocks.push({
        sourceLabel: options.sourceLabelOverride || "Câu 1",
        initialContent: remainingNonBanner[0],
        questionType: activeType,
        essaySubtype: activeEssaySubtype,
        readingPassage:
          activeType === "READING" && activeReadingPassageLines.length > 0
            ? activeReadingPassageLines.join("\n").trim()
            : undefined,
        bodyLines: remainingNonBanner.slice(1),
      });
    } else {
      return {
        questions: [],
        warnings: [],
        lastQuestionType: activeType,
        lastEssaySubtype: activeEssaySubtype,
      };
    }
  }

  if (blocks.length === 0) {
    return {
      questions: [],
      warnings: [],
      fatalError:
        'Không tìm thấy câu hỏi nào đúng mẫu. Mỗi câu cần bắt đầu bằng "Câu 1:", "Câu 2:" hoặc "Question 1:", theo sau là A., B., C., D., "Đáp án đúng: X" (hoặc tiêu đề PART/PHẦN Tự luận, Nghe, Matching tương ứng).',
      lastQuestionType: activeType,
      lastEssaySubtype: activeEssaySubtype,
    };
  }

  const warnings: string[] = [];
  if (
    orphanLinesBeforeFirstQuestion.length > 0 &&
    !options?.allowImplicitSingleQuestion
  ) {
    warnings.push(
      `Có ${orphanLinesBeforeFirstQuestion.length} dòng nằm trước câu hỏi đầu tiên (có thể là tiêu đề tài liệu) đã được bỏ qua.`
    );
  }

  // Cảnh báo nếu đánh số Câu bị trùng hoặc không tăng dần (R11.5)
  const seenLabels = new Map<string, number>();
  let prevNum = 0;
  for (let i = 0; i < blocks.length; i++) {
    const lbl = blocks[i].sourceLabel;
    const numMatch = lbl.match(/^(?:Câu|Question)\s+(\d+)/i);
    if (numMatch) {
      const n = Number(numMatch[1]);
      const prevIdx = seenLabels.get(lbl.toLowerCase());
      if (prevIdx !== undefined) {
        warnings.push(`Nhãn "${lbl}" bị trùng lặp trong file (vị trí câu ${prevIdx + 1} và ${i + 1}).`);
      } else if (n < prevNum) {
        warnings.push(`Thứ tự đánh số không tăng dần tại "${lbl}" (đứng sau Câu ${prevNum}).`);
      }
      seenLabels.set(lbl.toLowerCase(), i);
      prevNum = n;
    }
  }

  if (blocks.length > MAX_QUESTIONS_PER_FILE) {
    return {
      questions: [],
      warnings,
      fatalError: `File chứa ${blocks.length} câu hỏi, vượt quá giới hạn tối đa ${MAX_QUESTIONS_PER_FILE} câu mỗi lần upload. Vui lòng chia nhỏ file.`,
      lastQuestionType: activeType,
      lastEssaySubtype: activeEssaySubtype,
    };
  }

  const questions: ParsedQuestion[] = blocks.map((block, idx) => {
    const stemLines: string[] = [];
    if (block.initialContent) {
      stemLines.push(block.initialContent);
    }

    if (block.questionType === "MATCHING") {
      const mRes = parseMatchingBodyLines(
        block.bodyLines,
        block.sourceLabel,
        stemLines
      );
      const validated = validateParsedQuestion({
        index: idx + 1,
        sourceLabel: block.sourceLabel,
        questionType: "MATCHING",
        importCategory: block.importCategory || "MATCHING",
        matchingPairs: mRes.pairs.length > 0 ? mRes.pairs : undefined,
        content: mRes.stem,
        choices: [],
        correctOption: null,
        explanation: mRes.explanation,
      });
      if (mRes.errors.length > 0) {
        validated.errors = [...mRes.errors, ...validated.errors];
      }
      return validated;
    }

    const choices: ParsedChoice[] = [];
    let correctOption: ChoiceLabel | null = null;
    let audioFileName: string | null = null;
    const explanationLines: string[] = [];
    const hintLines: string[] = [];
    const sampleAnswerLines: string[] = [];
    const acceptableAnswers: string[] = [];
    const extraErrors: string[] = [];

    if (stemLines.length > 0) {
      stemLines.forEach((s, i) => {
        const res = stripAudioTagsFromText(s);
        if (res.audioFileName && !audioFileName) audioFileName = res.audioFileName;
        stemLines[i] = res.cleaned;
      });
    }

    let cursorMode:
      | "STEM"
      | "CHOICE"
      | "ANSWER"
      | "EXPLANATION"
      | "HINT"
      | "ACCEPTABLE"
      | "DONE" = "STEM";

    for (const rawBodyLine of block.bodyLines) {
      const audioRes = stripAudioTagsFromText(rawBodyLine);
      if (audioRes.audioFileName && !audioFileName) {
        audioFileName = audioRes.audioFileName;
      }
      const line = audioRes.cleaned;
      if (!line) continue;

      const expMatch = line.match(EXPLANATION_LINE_RE);
      if (expMatch) {
        cursorMode = "EXPLANATION";
        if (expMatch[1]?.trim()) {
          explanationLines.push(expMatch[1].trim());
        }
        continue;
      }

      if (block.questionType === "ESSAY") {
        const hintMatch = line.match(HINT_LINE_RE);
        if (hintMatch) {
          cursorMode = "HINT";
          if (hintMatch[1]?.trim()) {
            hintLines.push(hintMatch[1].trim());
          }
          continue;
        }

        const accMatch = line.match(ACCEPTABLE_ANSWERS_LINE_RE);
        if (accMatch) {
          cursorMode = "ACCEPTABLE";
          const rawAcc = (accMatch[1] || "").trim();
          if (rawAcc) {
            rawAcc
              .split(/\s*[|;]\s*/)
              .map((x) => x.trim())
              .filter(Boolean)
              .forEach((x) => acceptableAnswers.push(x));
          }
          continue;
        }

        const ansMatch = line.match(ANSWER_LINE_RE);
        if (ansMatch) {
          if (cursorMode === "EXPLANATION" && sampleAnswerLines.length > 0) {
            explanationLines.push(line);
          } else {
            cursorMode = "ANSWER";
            if (ansMatch[1]?.trim()) {
              sampleAnswerLines.push(ansMatch[1].trim());
            }
          }
          continue;
        }

        if (cursorMode === "STEM") stemLines.push(line);
        else if (cursorMode === "HINT") hintLines.push(line);
        else if (cursorMode === "ANSWER") {
          const looksLikeNextNumberedItem =
            sampleAnswerLines.length > 0 &&
            /^\d{1,3}\s*[.)]\s*[A-Za-zÀ-ỹ"“'(]/.test(line);
          const looksLikeStrayChoiceLetter =
            sampleAnswerLines.length > 0 && /^[A-D]$/i.test(line);
          if (
            detectSectionDirective(line) ||
            looksLikeNextNumberedItem ||
            looksLikeStrayChoiceLetter ||
            Boolean(extractInlineChoices(line))
          ) {
            cursorMode = "DONE";
          } else {
            sampleAnswerLines.push(line);
          }
        } else if (cursorMode === "ACCEPTABLE") {
          line
            .split(/\s*[|;]\s*/)
            .map((x) => x.replace(/^[-•*]\s*/, "").trim())
            .filter(Boolean)
            .forEach((x) => acceptableAnswers.push(x));
        } else if (cursorMode === "EXPLANATION") {
          if (!detectSectionDirective(line)) {
            explanationLines.push(line);
          } else {
            cursorMode = "DONE";
          }
        }
        continue;
      }

      // MULTIPLE_CHOICE hoặc LISTENING
      const ansMatch = line.match(ANSWER_LINE_RE);
      if (ansMatch) {
        cursorMode = "ANSWER";
        const parsedAns = normalizeCorrectOption(ansMatch[1] || "");
        if (parsedAns.label) {
          correctOption = parsedAns.label;
        } else if (parsedAns.error) {
          extraErrors.push(`${block.sourceLabel}: ${parsedAns.error}`);
        }
        continue;
      }

      const inlineChoices = extractInlineChoices(line);
      if (inlineChoices && inlineChoices.length > 0) {
        cursorMode = "CHOICE";
        choices.push(...inlineChoices);
        continue;
      }

      if (cursorMode === "STEM") {
        stemLines.push(line);
      } else if (cursorMode === "CHOICE" && choices.length > 0) {
        choices[choices.length - 1].content = `${
          choices[choices.length - 1].content
        } ${line}`.trim();
      } else if (cursorMode === "EXPLANATION") {
        if (!detectSectionDirective(line)) {
          explanationLines.push(line);
        } else {
          cursorMode = "DONE";
        }
      } else if (cursorMode === "ANSWER" && !correctOption) {
        const parsedAns = normalizeCorrectOption(line);
        if (parsedAns.label) {
          correctOption = parsedAns.label;
        }
      }
    }

    if (explanationLines.length > 0) {
      const joined = sanitizeQuestionExplanation(explanationLines.join("\n"));
      explanationLines.length = 0;
      if (joined) explanationLines.push(joined);
    }

    const validated = validateParsedQuestion({
      index: idx + 1,
      sourceLabel: block.sourceLabel,
      questionType: block.questionType,
      importCategory: block.importCategory,
      readingPassage: block.readingPassage,
      essaySubtype: block.essaySubtype || null,
      essayPromptHint: hintLines.join("\n").trim() || undefined,
      essaySampleAnswer:
        sanitizeEssaySampleAnswer(sampleAnswerLines.join(" ")) || undefined,
      essayAcceptableAnswers:
        acceptableAnswers.length > 0 ? acceptableAnswers : undefined,
      audioFileName: audioFileName || undefined,
      content: stemLines.filter(Boolean).join("\n").trim(),
      choices,
      correctOption,
      explanation: explanationLines.join("\n").trim(),
    });

    if (extraErrors.length > 0) {
      validated.errors = [...extraErrors, ...validated.errors];
    }

    return validated;
  });

  return {
    questions,
    warnings,
    lastQuestionType: activeType,
    lastEssaySubtype: activeEssaySubtype,
  };
}
