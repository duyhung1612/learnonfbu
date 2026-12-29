import {
  CHOICE_LABELS,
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
import {
  isHeaderFooterNoiseLine,
  stripDocumentHeaderFooterNoise,
} from "../question-text-sanitizer";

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
  return stripDocumentHeaderFooterNoise(
    cleaned.replace(TRAILING_SECTION_BANNER_RE, "").trim()
  );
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

export const PLAIN_NUMBER_LINE_RE =
  /^(\d{1,3})\s*[.)](?:\s+(.*)|(?=[A-D]\s*[.)])(.*))?$/;

export const ANSWER_LINE_RE =
  /^(?:(?:đáp\s*án\s*đúng\s*là|dap\s*an\s*dung\s*la)\s*[:.=–\-]?\s*(.*)|(?:đáp\s*án(?:\s*(?:đúng|mẫu))?|dap\s*an(?:\s*(?:dung|mau))?|correct\s*answer|sample\s*answer|answer|key)\s*(?:[:.=–\-]\s*(.*)|(?=\s+[A-D](?:\s*$|[.):\-–—\s(\[]))\s+(.*)))$/i;

export function matchAnswerLine(
  line: string
): { rawValue: string } | null {
  if (!line || !line.trim()) return null;
  const m = line.trim().match(ANSWER_LINE_RE);
  if (!m) return null;
  const rawValue = (m[1] ?? m[2] ?? m[3] ?? "").trim();
  return { rawValue };
}

export const ACCEPTABLE_ANSWERS_LINE_RE =
  /^(?:(?:các\s+)?đáp\s*án\s*chấp\s*nhận(?:\s*được)?|chấp\s*nhận(?:\s*thêm)?|acceptable(?:\s*answers?)?|alternatives?)\s*[:.\-–]?\s*(.*)$/i;

export const HINT_LINE_RE =
  /^(?:câu\s*gốc|gợi\s*ý|goi\s*y|prompt|hint|source)\s*[:.\-–]?\s*(.*)$/i;

export const EXPLANATION_LINE_RE =
  /^(?:giải\s*thích|giai\s*thich|lời\s*giải|loi\s*giai|explanation|explain)\s*[:.\-–]?\s*(.*)$/i;

const INLINE_EXPLANATION_SPLIT_RE =
  /(?:^|[\s.—–\-|;,])(?:giải\s*thích|giai\s*thich|lời\s*giải|loi\s*giai|explanation|explain)\s*[:.\-–]\s*([\s\S]*)$/i;

/**
 * Tách phần đáp án và phần giải thích nếu bị gộp chung trên cùng 1 dòng.
 * VD: "C (did) — Giải thích: Sau 'did' dùng động từ nguyên mẫu."
 * hoặc "C. Giải thích: ..."
 */
export function splitAnswerAndExplanation(raw: string): {
  answerPart: string;
  explanationPart: string;
  wasCombined: boolean;
} {
  if (!raw || !raw.trim()) {
    return { answerPart: "", explanationPart: "", wasCombined: false };
  }
  const trimmed = raw.trim();
  const m = trimmed.match(INLINE_EXPLANATION_SPLIT_RE);
  if (!m || m.index === undefined) {
    return { answerPart: trimmed, explanationPart: "", wasCombined: false };
  }
  const answerPart = trimmed
    .slice(0, m.index)
    .replace(/[\s—–\-|;,]+$/, "")
    .trim();
  const explanationPart = (m[1] || "").trim();
  return {
    answerPart,
    explanationPart,
    wasCombined: Boolean(answerPart && explanationPart),
  };
}

export const READING_PASSAGE_LINE_RE =
  /^(?:\[?\s*(?:đoạn\s*văn(?:\s*bài\s*đọc)?|bài\s*đọc(?:\s*(?:tham\s*khảo|sau))?|ngữ\s*cảnh|reading\s*(?:passage|text)(?:\s*\d+)?|passage(?:\s*\d+)?)\s*\]?\s*[:.\-–]|read\s+the\s+(?:following\s+)?(?:passage|text|email|e-mail|notice|note|poster|message|advertisement|ad|letter|letters|article|memo|correspondence|table|announcement|information|extract|story|brochure|review|report|schedule|sign|form|chart)\b.*)\s*(.*)$/i;

export const READING_CLUSTER_HEADER_RE =
  /^(?:exercis\s*e\s*\d+(?:\s*$|\s*[:.\-–]\s*.*$)|read\s+the\s+(?:following\s+)?(?:passage|text|email|e-mail|notice|note|poster|message|advertisement|ad|letter|letters|article|memo|correspondence|table|announcement|information|extract|story|brochure|review|report|schedule|sign|form|chart)\b.*|(?:the\s+)?(?:passage|text|email|e-mail|notice|note|poster|message|advertisement|ad|letter|letters|article|memo|correspondence)\s+carefully\s+and\s+(?:then\s+)?choose\s+the\s+best\s+answer.*)$/i;

export const READING_CLUSTER_CONTINUATION_RE =
  /^(?:(?:A,\s*)?(?:B,\s*)?C\s+or\s+D\.?|or\s+D\.?|D\.|the\s+blanks\.?|completes?\s+the\s+blanks\.?|best\s+answer(?:\s+A,\s*B,\s*C\s+or\s+D)?\.?)$/i;

export function isReadingClusterHeader(line: string): boolean {
  if (!line || !line.trim()) return false;
  const clean = line.trim();
  if (clean.length > 180) return false;
  return READING_CLUSTER_HEADER_RE.test(clean);
}

export function isDottedBlankLine(line: string): boolean {
  if (!line) return false;
  const trimmed = line.trim();
  return trimmed.length >= 5 && /^[.\u2026_\-–—\s]+$/.test(trimmed);
}

export const AUDIO_TAG_LINE_RE =
  /^\[?\s*audio(?:\s*file)?\s*[:=]\s*([^\]\n]+?)\s*\]?$/i;

export const INLINE_AUDIO_TAG_RE =
  /\s*\[\s*audio(?:\s*file)?\s*[:=]\s*([^\]\n]+?)\s*\]/gi;

export function stripAudioTagsFromText(text: string): {
  cleaned: string;
  audioFileName: string | null;
} {
  if (!text || !text.trim()) {
    return { cleaned: "", audioFileName: null };
  }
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
const CHOICE_NO_SPACE_RE = /^([A-D])\.(?!\s*[A-Z]\.)([^\s.].*)$/;
const BARE_CHOICE_LABEL_RE = /^([A-D])\s*[.)]\s*$/;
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
    /^(?:[abc123]\s*[.)]\s*)?(?:tự\s*luận\s+)?(?:dạng\s*)?viết\s*lại\s*câu(?:\s*\([^)]{0,30}\))?(?:\s*[:.–\-].*)?$/i.test(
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
  if (!line || !line.trim()) {
    return null;
  }
  const trimmed = line.trim();
  const hasStdStart = CHOICE_START_RE.test(trimmed);
  const hasNoSpaceStart = !hasStdStart && CHOICE_NO_SPACE_RE.test(trimmed);
  if (!hasStdStart && !hasNoSpaceStart) {
    return null;
  }

  // Chỉ match nhãn đáp án A./B./C./D. viết HOA để không cắt nhầm "a. m." hay "d. c." trong câu
  // Hỗ trợ cả thiếu khoảng trắng sau dấu chấm kiểu "A.always ready are B.always are ready" (tránh cắt "A.M." / "U.S.")
  const markerRe = /(?:^|\s)([A-D])\s*[.)](?:\s+|(?=[a-zÀ-ỹ0-9]))/g;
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
  parenthetical?: string;
  error?: string;
} {
  const cleaned = (raw || "").trim();
  if (!cleaned) {
    return { label: null };
  }
  const { answerPart } = splitAnswerAndExplanation(cleaned);
  const target = (answerPart || cleaned).trim();
  const exact = target.match(
    /^[\[(]?([A-D])[\])]?(?:\s*(?:[\[(]([^\]\)]+)[\])]|[.):\-–—|,/]\s*(.*)))?$/i
  );
  if (exact) {
    return {
      label: exact[1].toUpperCase() as ChoiceLabel,
      parenthetical: exact[2]?.trim() || undefined,
    };
  }
  const withParen = target.match(
    /^[\[(]?([A-D])[\])]?\s*[\[(]([^\]\)]+)[\])]/i
  );
  if (withParen) {
    return {
      label: withParen[1].toUpperCase() as ChoiceLabel,
      parenthetical: withParen[2]?.trim() || undefined,
    };
  }
  return {
    label: null,
    error: `Giá trị đáp án đúng "${target}" không hợp lệ (chỉ chấp nhận A, B, C hoặc D).`,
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
  if (!line || !line.trim()) return null;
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

    const ansM = matchAnswerLine(line);
    if (ansM) {
      mode = "ANSWER";
      if (ansM.rawValue) answerRawChunks.push(ansM.rawValue);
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

function isChoiceLineCandidate(line: string, nextLine?: string): boolean {
  if (!line) return false;
  if (CHOICE_START_RE.test(line)) return true;
  if (CHOICE_NO_SPACE_RE.test(line)) return true;
  if (BARE_CHOICE_LABEL_RE.test(line)) return true;
  if (
    /^A\s+\S.{0,45}$/.test(line) &&
    nextLine &&
    /^B(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(nextLine)
  ) {
    return true;
  }
  return false;
}

function looksLikeChoiceSequenceAt(lines: string[], idx: number): boolean {
  const cur = lines[idx] || "";
  const next1 = lines[idx + 1] || "";
  const next2 = lines[idx + 2] || "";
  const next3 = lines[idx + 3] || "";
  if (!cur) return false;
  if (extractInlineChoices(cur)) {
    const first = cur.trim()[0]?.toUpperCase();
    if (first === "A") {
      // Inline "A. ... B. ..." or followed by B. within 2 lines
      if ((extractInlineChoices(cur)?.length ?? 0) >= 2) return true;
      if (
        /^B(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(next1) ||
        /^B(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(next2)
      ) {
        return true;
      }
    }
    // Duplicate B. start: "B. ... / B. ... / C. ..."
    if (
      first === "B" &&
      /^B(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(next1) &&
      (/^C(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(next2) ||
        /^C(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(next3))
    ) {
      return true;
    }
  }
  if (
    BARE_CHOICE_LABEL_RE.test(cur) &&
    cur.trim().toUpperCase().startsWith("A") &&
    (/^B\s*[.)]/.test(next2) || /^B\s*[.)]/.test(next3))
  ) {
    return true;
  }
  return false;
}

function looksLikePlainNumberQuestionStart(
  lines: string[],
  idx: number,
  activeType: QuestionKind
): { num: string; rest: string } | null {
  if (activeType === "MATCHING") return null;
  const line = lines[idx] || "";
  if (!line || /^\d+\s*[–\-]\s*[A-Z]\b/.test(line)) return null;
  if (detectSectionDirective(line) || isReadingClusterHeader(line)) return null;

  const m = line.match(PLAIN_NUMBER_LINE_RE);
  if (!m) return null;
  const num = m[1];
  const rest = (m[2] ?? m[3] ?? "").trim();

  // Case 1: Inline choices right on the same line: "1. A. go  B. goes ..." or "1. A. were"
  if (rest) {
    if (extractInlineChoices(rest)) return { num, rest };
    if (BARE_CHOICE_LABEL_RE.test(rest) && rest.toUpperCase().startsWith("A")) {
      return { num, rest };
    }
    // Missing dot after A: "3. A place" followed by "B. placing"
    if (
      /^A\s+\S/.test(rest) &&
      idx + 1 < lines.length &&
      /^B(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(lines[idx + 1])
    ) {
      return { num, rest };
    }
    // Missing "A." on first cloze option: "2. complained" followed by "B. suggested", "C. ...", "D. ..."
    if (
      idx + 2 < lines.length &&
      /^B(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(lines[idx + 1]) &&
      /^C(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(lines[idx + 2])
    ) {
      return { num, rest };
    }
  }

  // Case 2: Look ahead (up to 10 lines) until next question header / section / reading cluster / another plain number
  const maxLook = Math.min(lines.length, idx + 10);
  for (let j = idx + 1; j < maxLook; j++) {
    const nextLine = lines[j];
    if (
      QUESTION_HEADER_RE.test(nextLine) ||
      detectSectionDirective(nextLine) ||
      isReadingClusterHeader(nextLine)
    ) {
      return null;
    }
    if (PLAIN_NUMBER_LINE_RE.test(nextLine)) {
      return null;
    }
    if (matchAnswerLine(nextLine)) {
      return { num, rest };
    }
    if (isChoiceLineCandidate(nextLine, lines[j + 1])) {
      return { num, rest };
    }
  }
  return null;
}

function tryMatchMissingDotChoice(
  line: string,
  expectedLabels: ChoiceLabel[],
  nextLine?: string
): ParsedChoice | null {
  const m = line.match(/^([A-D])\s+(\S.*)$/);
  if (!m) return null;
  const letter = m[1].toUpperCase() as ChoiceLabel;
  const content = m[2].trim();
  if (!expectedLabels.includes(letter)) return null;
  if (letter === "A") {
    // Tránh bắt nhầm câu tiếng Anh bắt đầu bằng mạo từ "A ..."
    if (content.length > 45) return null;
    if (!nextLine || !/^B(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(nextLine)) {
      return null;
    }
  } else if (content.length > 80) {
    return null;
  }
  return { label: letter, content };
}

function matchesParentheticalToChoice(
  parenText: string | undefined,
  choiceContent: string | undefined
): boolean {
  if (!parenText || !choiceContent) return false;
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[.,!?;:'"“”‘’()]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const a = norm(parenText);
  const b = norm(choiceContent);
  if (!a || !b) return false;
  return a === b || b.includes(a) || a.includes(b);
}

export function isEmbeddedToeicSubQuestionNumber(params: {
  explicitHeaderNum: number | null | undefined;
  candidateNum: number;
  hasChoiceOrAnswer: boolean;
  questionType: QuestionKind;
  headerScopeText: string;
}): boolean {
  if (
    params.explicitHeaderNum === null ||
    params.explicitHeaderNum === undefined ||
    params.hasChoiceOrAnswer
  ) {
    return false;
  }
  if (params.questionType === "ESSAY" || params.questionType === "MATCHING") {
    return false;
  }
  if (!Number.isFinite(params.candidateNum) || params.candidateNum <= 0) {
    return false;
  }
  const rangeMatch = params.headerScopeText.match(
    /questions?\s*(\d{1,3})\s*[-–—]\s*(\d{1,3})/i
  );
  if (rangeMatch) {
    const rStart = Number(rangeMatch[1]);
    const rEnd = Number(rangeMatch[2]);
    if (params.candidateNum >= rStart && params.candidateNum <= rEnd) {
      return true;
    }
  }
  return (
    params.candidateNum >= 100 &&
    params.candidateNum > params.explicitHeaderNum + 20
  );
}

/**
 * Parse mảng dòng văn bản hỗ trợ 5 phần: Trắc nghiệm, Bài đọc, Tự luận (EN→VI / VI→EN / Viết lại câu),
 * Nghe (Listening) và Matching (Nối từ với định nghĩa). Hoàn toàn tương thích ngược với đề chuẩn truyền thống.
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
    .map((l) => stripDocumentHeaderFooterNoise(l.replace(/\u00a0/g, " ")))
    .filter((l) => l.length > 0 && !isHeaderFooterNoiseLine(l));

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
    rawNumber?: number;
    openedByExplicitHeader?: boolean;
    initialContent: string;
    questionType: QuestionKind;
    essaySubtype?: EssaySubtypeKind;
    importCategory?: ImportCategory;
    readingPassage?: string;
    bodyLines: string[];
    implicitMatching?: boolean;
    autoChanges: string[];
    autoUncertain?: boolean;
    autoUncertaintyReason?: string;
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
  let justStartedReadingCluster = false;
  let skippingTrailingSummarySection = false;
  const orphanLinesBeforeFirstQuestion: string[] = [];
  const strayLinesBetweenQuestions: string[] = [];
  let recoveredMisplacedAnswerCount = 0;

  const flushCurrentBlock = () => {
    if (!current) return;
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
    current = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Bỏ qua mảnh xuống dòng ngắn của tiêu đề cụm bài đọc (vd: "C or D.", "D.", "the blanks.")
    if (
      justStartedReadingCluster &&
      READING_CLUSTER_CONTINUATION_RE.test(line)
    ) {
      justStartedReadingCluster = false;
      continue;
    }
    justStartedReadingCluster = false;

    const dir = detectSectionDirective(line);
    if (dir && !QUESTION_HEADER_RE.test(line)) {
      if (dir.isSummaryBanner) {
        flushCurrentBlock();
        skippingTrailingSummarySection = true;
        continue;
      }
      skippingTrailingSummarySection = false;
      if (dir.questionType && dir.questionType !== activeType && current) {
        flushCurrentBlock();
      } else if (dir.isTopBanner && current) {
        flushCurrentBlock();
      } else if (
        dir.essaySubtype &&
        current &&
        current.questionType === "ESSAY" &&
        current.bodyLines.length > 0
      ) {
        flushCurrentBlock();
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

    // A6: Tiêu đề cụm bài đọc không có dòng "Đoạn văn bài đọc:" (vd: "Exercise 2: ...", "Read the passage...")
    const combinedNextHeader =
      i + 1 < lines.length && line.length <= 20
        ? `${line} ${lines[i + 1]}`
        : "";
    const isWrappedClusterHeader =
      Boolean(combinedNextHeader) &&
      !QUESTION_HEADER_RE.test(line) &&
      !PLAIN_NUMBER_LINE_RE.test(line) &&
      !isChoiceLineCandidate(line, lines[i + 1]) &&
      isReadingClusterHeader(combinedNextHeader);

    if (
      (isReadingClusterHeader(line) || isWrappedClusterHeader) &&
      !QUESTION_HEADER_RE.test(line)
    ) {
      skippingTrailingSummarySection = false;
      flushCurrentBlock();
      activeType = "READING";
      activeImportCategory = "READING";
      activeEssaySubtype = undefined;
      activeReadingPassageLines = [];
      capturingPassageHeader = true;
      justStartedReadingCluster = true;
      if (isWrappedClusterHeader) {
        i++; // tiêu thụ luôn dòng tiếp theo của tiêu đề cụm bị ngắt dòng
      }
      continue;
    }

    const qMatch: RegExpMatchArray | null = line.match(QUESTION_HEADER_RE);
    const rawPlainNumMatch: { num: string; rest: string } | null = !qMatch
      ? looksLikePlainNumberQuestionStart(lines, i, activeType)
      : null;
    const isEmbeddedPlainNumInsideExplicitBlock: boolean =
      rawPlainNumMatch !== null &&
      current !== null &&
      Boolean(current.openedByExplicitHeader) &&
      isEmbeddedToeicSubQuestionNumber({
        explicitHeaderNum: current.rawNumber,
        candidateNum: Number(rawPlainNumMatch.num),
        hasChoiceOrAnswer: current.bodyLines.some(
          (b) => isChoiceLineCandidate(b) || Boolean(matchAnswerLine(b))
        ),
        questionType: current.questionType,
        headerScopeText: `${current.initialContent} ${current.bodyLines.join(" ")}`,
      });
    const plainNumMatch: { num: string; rest: string } | null =
      isEmbeddedPlainNumInsideExplicitBlock ? null : rawPlainNumMatch;

    if (qMatch || plainNumMatch) {
      skippingTrailingSummarySection = false;
      capturingPassageHeader = false;
      flushCurrentBlock();

      const num: string = qMatch ? qMatch[1] : plainNumMatch!.num;
      const rawAfterNum: string = qMatch ? qMatch[2] || "" : plainNumMatch!.rest;
      const { cleaned, tagType, tagSubtype } =
        stripInlineQuestionTags(rawAfterNum);
      const qType = tagType || activeType;
      const eSubtype =
        tagSubtype ||
        (qType === "ESSAY" ? activeEssaySubtype || "EN_TO_VI" : undefined);

      const autoChanges: string[] = [];
      if (plainNumMatch) {
        autoChanges.push(
          `Nhận diện đầu câu đánh số trơn "${num}." thành Câu ${num}`
        );
      }

      // Kiểm tra nếu ngay sau số câu là lựa chọn (vd: "1. A. go  B. goes..." hoặc "1. A. were" hoặc "3. A place")
      let initialContent = cleaned;
      const initialBodyLines: string[] = [];
      if (qType !== "ESSAY" && qType !== "MATCHING" && cleaned) {
        const inlineOnHeader = extractInlineChoices(cleaned);
        if (inlineOnHeader && inlineOnHeader.length > 0) {
          initialContent = "";
          initialBodyLines.push(cleaned);
        } else if (BARE_CHOICE_LABEL_RE.test(cleaned)) {
          initialContent = "";
          initialBodyLines.push(cleaned);
        } else if (
          /^A\s+\S/.test(cleaned) &&
          i + 1 < lines.length &&
          /^B(?:\s*[.)](?:\s|$)|\.[^\s.])/.test(lines[i + 1])
        ) {
          initialContent = "";
          initialBodyLines.push(`A. ${cleaned.replace(/^A\s+/, "").trim()}`);
          autoChanges.push(
            'Tự chuẩn hóa nhãn lựa chọn thiếu dấu chấm ("A ..." → "A. ...")'
          );
        }
      }

      current = {
        sourceLabel: options?.sourceLabelOverride || `Câu ${num}`,
        rawNumber: Number(num) || undefined,
        openedByExplicitHeader: Boolean(qMatch),
        initialContent,
        questionType: qType,
        essaySubtype: eSubtype,
        importCategory: !tagType ? activeImportCategory : undefined,
        readingPassage:
          qType === "READING" && activeReadingPassageLines.length > 0
            ? activeReadingPassageLines.join("\n").trim()
            : undefined,
        bodyLines: initialBodyLines,
        autoChanges,
      };
      continue;
    }

    if (skippingTrailingSummarySection) {
      continue;
    }

    if (activeType === "READING" && READING_PASSAGE_LINE_RE.test(line)) {
      flushCurrentBlock();
      const pMatch = line.match(READING_PASSAGE_LINE_RE);
      activeReadingPassageLines = [];
      if (pMatch?.[1]?.trim()) {
        activeReadingPassageLines.push(pMatch[1].trim());
      }
      capturingPassageHeader = true;
      continue;
    }

    if (
      activeType === "READING" &&
      !current &&
      (capturingPassageHeader || !options?.allowImplicitSingleQuestion)
    ) {
      // Nếu dòng "ĐÁP ÁN: ..." bị đặt lạc sau đoạn văn của Exercise mới (thực chất là đáp án câu cuối của Exercise trước)
      if (matchAnswerLine(line)) {
        const prevBlock = blocks[blocks.length - 1];
        if (
          prevBlock &&
          !prevBlock.bodyLines.some((b) => Boolean(matchAnswerLine(b)))
        ) {
          prevBlock.bodyLines.push(line);
          prevBlock.autoChanges.push(
            "Tự ghép lại dòng Đáp án bị đặt lạc sau đoạn văn kế tiếp về đúng câu này"
          );
          recoveredMisplacedAnswerCount++;
          continue;
        }
      }

      // Phát hiện câu hỏi bài đọc bị thiếu số thứ tự nằm ngay trước dãy lựa chọn A/B/C/D (vd: "Who wrote the advertisement?\nB. The husband\nB. The wife...")
      if (
        !isChoiceLineCandidate(line, lines[i + 1]) &&
        !EXPLANATION_LINE_RE.test(line) &&
        i + 1 < lines.length &&
        looksLikeChoiceSequenceAt(lines, i + 1)
      ) {
        capturingPassageHeader = false;
        current = {
          sourceLabel:
            options?.sourceLabelOverride || `Câu ${blocks.length + 1}`,
          initialContent: line,
          questionType: "READING",
          importCategory: "READING",
          readingPassage:
            activeReadingPassageLines.length > 0
              ? activeReadingPassageLines.join("\n").trim()
              : undefined,
          bodyLines: [],
          autoChanges: [
            "Tự nhận diện câu hỏi bài đọc không đánh số đầu dòng trước cụm lựa chọn A/B/C/D",
          ],
        };
        continue;
      }

      activeReadingPassageLines.push(line);
      continue;
    }

    if (current) {
      if (
        activeType === "READING" &&
        !options?.allowImplicitSingleQuestion &&
        current.questionType === "READING" &&
        current.bodyLines.some((b) => Boolean(matchAnswerLine(b))) &&
        !isChoiceLineCandidate(line, lines[i + 1]) &&
        !EXPLANATION_LINE_RE.test(line) &&
        !matchAnswerLine(line) &&
        i + 1 < lines.length &&
        looksLikeChoiceSequenceAt(lines, i + 1)
      ) {
        flushCurrentBlock();
        current = {
          sourceLabel:
            options?.sourceLabelOverride || `Câu ${blocks.length + 1}`,
          initialContent: line,
          questionType: "READING",
          importCategory: "READING",
          readingPassage:
            activeReadingPassageLines.length > 0
              ? activeReadingPassageLines.join("\n").trim()
              : undefined,
          bodyLines: [],
          autoChanges: [
            "Tự nhận diện câu hỏi bài đọc không đánh số đầu dòng trước cụm lựa chọn A/B/C/D",
          ],
        };
        continue;
      }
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
        autoChanges: [],
      };
    } else {
      orphanLinesBeforeFirstQuestion.push(line);
    }
  }

  flushCurrentBlock();

  if (blocks.length === 0 && options?.allowImplicitSingleQuestion) {
    const remainingNonBanner = lines.filter(
      (l) =>
        !detectSectionDirective(l) &&
        !READING_PASSAGE_LINE_RE.test(l) &&
        !isReadingClusterHeader(l)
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
        autoChanges: [],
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
        'Không tìm thấy câu hỏi nào đúng mẫu. Mỗi câu cần bắt đầu bằng "Câu 1:", "Question 1:" hoặc đánh số "1." / "1)" kèm lựa chọn A/B/C/D hoặc dòng Đáp án.',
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

  if (recoveredMisplacedAnswerCount > 0) {
    warnings.push(
      `Hệ thống đã tự ghép lại ${recoveredMisplacedAnswerCount} dòng ĐÁP ÁN bị đặt lạc sau đoạn văn kế tiếp về đúng câu hỏi phía trước (giảng viên nên rà soát lại ở Bước duyệt).`
    );
  }

  // Cảnh báo nếu đánh số Câu bị trùng hoặc không tăng dần (chỉ áp dụng khi không phải bài đọc nhiều cụm đánh số lại từ 1)
  const hasMultipleReadingClusters =
    blocks.filter((b) => b.questionType === "READING").length > 0 &&
    new Set(
      blocks
        .map((b) => b.readingPassage)
        .filter((p): p is string => Boolean(p))
    ).size > 1;

  if (!hasMultipleReadingClusters) {
    const seenLabels = new Map<string, number>();
    let prevNum = 0;
    for (let i = 0; i < blocks.length; i++) {
      const lbl = blocks[i].sourceLabel;
      const numMatch = lbl.match(/^(?:Câu|Question)\s+(\d+)/i);
      if (numMatch) {
        const n = Number(numMatch[1]);
        const prevIdx = seenLabels.get(lbl.toLowerCase());
        if (prevIdx !== undefined) {
          warnings.push(
            `Nhãn "${lbl}" bị trùng lặp trong file (vị trí câu ${prevIdx + 1} và ${i + 1}).`
          );
        } else if (n < prevNum) {
          warnings.push(
            `Thứ tự đánh số không tăng dần tại "${lbl}" (đứng sau Câu ${prevNum}).`
          );
        }
        seenLabels.set(lbl.toLowerCase(), i);
        prevNum = n;
      }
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

  const parenHintByQuestionIndex = new Map<number, string>();
  let duplicateChoiceRelabeledCount = 0;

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
    const autoChanges = [...block.autoChanges];
    let autoUncertain = Boolean(block.autoUncertain);
    let autoUncertaintyReason = block.autoUncertaintyReason;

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
    let pendingBareChoiceLabel: ChoiceLabel | null = null;

    let effectiveQuestionType = block.questionType;
    let effectiveReadingPassage = block.readingPassage;
    let effectiveImportCategory = block.importCategory;
    let effectiveEssaySubtype = block.essaySubtype;

    for (let bi = 0; bi < block.bodyLines.length; bi++) {
      const rawBodyLine = block.bodyLines[bi];
      const audioRes = stripAudioTagsFromText(rawBodyLine);
      if (audioRes.audioFileName && !audioFileName) {
        audioFileName = audioRes.audioFileName;
      }
      const line = audioRes.cleaned;
      if (!line) continue;

      // Bỏ qua dòng chấm điền trống thuần túy (vd: "..........." trong bài Writing)
      if (effectiveQuestionType === "ESSAY" && isDottedBlankLine(line)) {
        continue;
      }

      const expMatch = line.match(EXPLANATION_LINE_RE);
      if (expMatch) {
        pendingBareChoiceLabel = null;
        cursorMode = "EXPLANATION";
        if (expMatch[1]?.trim()) {
          explanationLines.push(expMatch[1].trim());
        }
        continue;
      }

      if (effectiveQuestionType === "ESSAY") {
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

        const ansMatch = matchAnswerLine(line);
        if (ansMatch) {
          if (cursorMode === "EXPLANATION" && sampleAnswerLines.length > 0) {
            explanationLines.push(line);
          } else {
            cursorMode = "ANSWER";
            const split = splitAnswerAndExplanation(ansMatch.rawValue);
            if (split.answerPart) {
              sampleAnswerLines.push(split.answerPart);
            }
            if (split.explanationPart) {
              explanationLines.push(split.explanationPart);
              cursorMode = "EXPLANATION";
              autoChanges.push("Tách đáp án và giải thích gộp chung một dòng");
            }
          }
          continue;
        }

        if (cursorMode === "STEM") {
          stemLines.push(line);
        } else if (cursorMode === "HINT") {
          hintLines.push(line);
        } else if (cursorMode === "ANSWER") {
          const prevAns = sampleAnswerLines[sampleAnswerLines.length - 1] || "";
          const prevLooksCompleteSentence =
            sampleAnswerLines.length > 0 && /[.?!]["'”’)]?$/.test(prevAns.trim());
          const looksLikeNextNumberedItem =
            sampleAnswerLines.length > 0 &&
            /^\d{1,3}\s*[.)]\s*[A-Za-zÀ-ỹ"“'(]/.test(line);
          const looksLikeStrayChoiceLetter =
            sampleAnswerLines.length > 0 && /^[A-D]$/i.test(line);
          if (
            detectSectionDirective(line) ||
            looksLikeNextNumberedItem ||
            looksLikeStrayChoiceLetter ||
            Boolean(extractInlineChoices(line)) ||
            prevLooksCompleteSentence
          ) {
            // A8: Không tự dính dòng lạc vào đáp án câu trước
            strayLinesBetweenQuestions.push(
              `Sau ${block.sourceLabel}: "${line.slice(0, 120)}"`
            );
            cursorMode = "DONE";
          } else {
            sampleAnswerLines.push(line);
          }
        } else if (cursorMode === "DONE") {
          strayLinesBetweenQuestions.push(
            `Sau ${block.sourceLabel}: "${line.slice(0, 120)}"`
          );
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

      // MULTIPLE_CHOICE, READING hoặc LISTENING
      const ansMatch = matchAnswerLine(line);
      if (ansMatch) {
        pendingBareChoiceLabel = null;
        cursorMode = "ANSWER";
        const split = splitAnswerAndExplanation(ansMatch.rawValue);
        const parsedAns = normalizeCorrectOption(split.answerPart);
        if (parsedAns.label) {
          correctOption = parsedAns.label;
          if (parsedAns.parenthetical) {
            parenHintByQuestionIndex.set(idx, parsedAns.parenthetical);
          }
          if (split.wasCombined) {
            autoChanges.push(
              "Tách đáp án và giải thích gộp chung trên cùng một dòng"
            );
          }
        } else if (
          choices.length === 0 &&
          !correctOption &&
          split.answerPart.trim().length > 2 &&
          /\s/.test(split.answerPart.trim()) &&
          (effectiveQuestionType === "READING" ||
            effectiveQuestionType === "MULTIPLE_CHOICE")
        ) {
          // Câu có dòng Đáp án là cả câu/cụm từ và không có lựa chọn A/B/C/D (dù đứng sau cụm Reading/MC) -> chuyển sang ESSAY
          effectiveQuestionType = "ESSAY";
          effectiveReadingPassage = undefined;
          effectiveImportCategory = "WRITING";
          effectiveEssaySubtype = "SENTENCE_REWRITE";
          sampleAnswerLines.push(split.answerPart.trim());
          autoChanges.push(
            "Tự nhận diện câu tự luận/viết câu từ dòng đáp án dạng câu đầy đủ (không có lựa chọn A-D)"
          );
          autoUncertain = true;
          if (!autoUncertaintyReason) {
            autoUncertaintyReason = `Câu ${block.sourceLabel} không có lựa chọn A-D và có đáp án dạng câu đầy đủ nên được chuyển sang Tự luận — vui lòng kiểm tra lại.`;
          }
        } else if (parsedAns.error) {
          extraErrors.push(`${block.sourceLabel}: ${parsedAns.error}`);
        }
        if (split.explanationPart) {
          explanationLines.push(split.explanationPart);
          cursorMode = "EXPLANATION";
        }
        continue;
      }

      // Nếu dòng trước là nhãn lựa chọn đứng một mình ("A.") thì ghép dòng hiện tại vào lựa chọn đó
      if (pendingBareChoiceLabel) {
        const bareAgain = line.match(BARE_CHOICE_LABEL_RE);
        if (!bareAgain && !extractInlineChoices(line)) {
          choices.push({ label: pendingBareChoiceLabel, content: line });
          pendingBareChoiceLabel = null;
          cursorMode = "CHOICE";
          continue;
        }
        pendingBareChoiceLabel = null;
      }

      // Nhãn lựa chọn đứng một mình trên dòng ("A.", "B.", "C.", "D.")
      const bareChoiceM = line.match(BARE_CHOICE_LABEL_RE);
      if (bareChoiceM) {
        pendingBareChoiceLabel = bareChoiceM[1].toUpperCase() as ChoiceLabel;
        cursorMode = "CHOICE";
        continue;
      }

      const inlineChoices = extractInlineChoices(line);
      if (inlineChoices && inlineChoices.length > 0) {
        cursorMode = "CHOICE";
        const cleanedChoices = inlineChoices.map((ch, cIdx) => {
          if (cIdx === inlineChoices.length - 1) {
            const trailingCluster = ch.content.match(
              /^(.+?)\s+(?:exercis\s*e\s*\d+(?:\s*[:.\-–].*)?|read\s+the\s+following\b.*)$/i
            );
            if (trailingCluster?.[1]?.trim()) {
              return { ...ch, content: trailingCluster[1].trim() };
            }
          }
          return ch;
        });
        choices.push(...cleanedChoices);
        continue;
      }

      // Hỗ trợ nhãn lựa chọn thiếu dấu chấm trong ngữ cảnh đã vào cụm lựa chọn (vd: "C must", "D can")
      if (choices.length > 0 && choices.length < 4 && cursorMode === "CHOICE") {
        const expectedNext: ChoiceLabel[] = [];
        const nextIdx = choices.length;
        if (nextIdx < CHOICE_LABELS.length) {
          expectedNext.push(CHOICE_LABELS[nextIdx]);
        }
        const missingDotChoice = tryMatchMissingDotChoice(
          line,
          expectedNext,
          block.bodyLines[bi + 1]
        );
        if (missingDotChoice) {
          choices.push(missingDotChoice);
          autoChanges.push(
            `Tự nhận diện lựa chọn "${missingDotChoice.label}" bị thiếu dấu chấm`
          );
          continue;
        }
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
      } else if (cursorMode === "ANSWER") {
        if (!correctOption) {
          const parsedAns = normalizeCorrectOption(line);
          if (parsedAns.label) {
            correctOption = parsedAns.label;
            if (parsedAns.parenthetical) {
              parenHintByQuestionIndex.set(idx, parsedAns.parenthetical);
            }
          } else {
            strayLinesBetweenQuestions.push(
              `Sau ${block.sourceLabel}: "${line.slice(0, 120)}"`
            );
            cursorMode = "DONE";
          }
        } else {
          strayLinesBetweenQuestions.push(
            `Sau ${block.sourceLabel}: "${line.slice(0, 120)}"`
          );
          cursorMode = "DONE";
        }
      } else if (cursorMode === "DONE") {
        strayLinesBetweenQuestions.push(
          `Sau ${block.sourceLabel}: "${line.slice(0, 120)}"`
        );
      }
    }

    // A7/A8: Câu điền khuyết bài đọc bị thiếu chữ "A." ở phương án đầu (vd: "2. complained\nB. suggested\nC. returned\nD. telephoned")
    if (
      block.questionType === "READING" &&
      choices.length === 3 &&
      choices[0].label === "B" &&
      choices[1].label === "C" &&
      choices[2].label === "D" &&
      stemLines.length === 1 &&
      stemLines[0].trim().length > 0 &&
      stemLines[0].trim().length <= 45 &&
      !/[?_.…]/.test(stemLines[0])
    ) {
      const recoveredA = stemLines.shift()!.trim();
      choices.unshift({ label: "A", content: recoveredA });
      autoChanges.push(
        `Tự khôi phục phương án A bị thiếu nhãn "A." ("${recoveredA}")`
      );
      autoUncertain = true;
      if (!autoUncertaintyReason) {
        autoUncertaintyReason = `Phương án A của ${block.sourceLabel} bị thiếu ký hiệu "A." trong file gốc — giảng viên vui lòng kiểm tra lại.`;
      }
    }

    // A8: Nhãn lựa chọn trùng (vd: B., B., C., D. hoặc A., B., B., D.) → tự đánh lại A, B, C, D kèm cảnh báo
    if (
      block.questionType !== "ESSAY" &&
      choices.length >= 2 &&
      choices.length <= 4 &&
      new Set(choices.map((c) => c.label)).size < choices.length
    ) {
      const origLabels = choices.map((c) => c.label).join(", ");
      const nextLabels: ChoiceLabel[] = [];
      for (let ci = 0; ci < choices.length; ci++) {
        choices[ci] = {
          label: CHOICE_LABELS[ci],
          content: choices[ci].content,
        };
        nextLabels.push(CHOICE_LABELS[ci]);
      }
      duplicateChoiceRelabeledCount++;
      const msg = `Phát hiện nhãn lựa chọn bị trùng (${origLabels}) — đã tự đánh lại thành ${nextLabels.join(
        ", "
      )}, cần giảng viên kiểm tra kỹ đáp án đúng.`;
      autoChanges.push(msg);
      autoUncertain = true;
      autoUncertaintyReason = msg;
    }

    // A7: Câu điền khuyết chỉ có số + lựa chọn A/B/C/D, đề bài nằm trong đoạn văn dạng "(1) ______"
    let finalContent = stemLines.filter(Boolean).join("\n").trim();
    if (
      !finalContent &&
      (block.questionType === "READING" ||
        block.questionType === "MULTIPLE_CHOICE") &&
      choices.length >= 2
    ) {
      const blankNum = block.rawNumber ?? idx + 1;
      finalContent = block.readingPassage?.trim()
        ? `Chọn đáp án đúng cho chỗ trống (${blankNum}) trong đoạn văn.`
        : `Chọn đáp án đúng cho câu (${blankNum}).`;
      autoChanges.push(
        `Tự tạo đề câu điền khuyết cho chỗ trống (${blankNum}) từ đoạn văn bài đọc`
      );
    }

    if (explanationLines.length > 0) {
      const joined = sanitizeQuestionExplanation(explanationLines.join("\n"));
      explanationLines.length = 0;
      if (joined) explanationLines.push(joined);
    }

    const validated = validateParsedQuestion({
      index: idx + 1,
      sourceLabel: block.sourceLabel,
      questionType: effectiveQuestionType,
      importCategory: effectiveImportCategory,
      readingPassage: effectiveReadingPassage,
      essaySubtype: effectiveEssaySubtype || null,
      essayPromptHint: hintLines.join("\n").trim() || undefined,
      essaySampleAnswer:
        sanitizeEssaySampleAnswer(sampleAnswerLines.join(" ")) || undefined,
      essayAcceptableAnswers:
        acceptableAnswers.length > 0 ? acceptableAnswers : undefined,
      audioFileName: audioFileName || undefined,
      content: finalContent,
      choices,
      correctOption,
      explanation: explanationLines.join("\n").trim(),
      aiNormalized: autoChanges.length > 0 || autoUncertain ? true : undefined,
      aiChanges: autoChanges.length > 0 ? Array.from(new Set(autoChanges)) : undefined,
      aiUncertain: autoUncertain || undefined,
      aiUncertaintyReason: autoUncertaintyReason,
    });

    if (extraErrors.length > 0) {
      validated.errors = [...extraErrors, ...validated.errors];
    }

    return validated;
  });

  // Kiểm tra chéo đáp án kèm từ trong ngoặc (vd: "ĐÁP ÁN: C (send)" bị đặt sau câu kế tiếp khi câu trước thiếu đáp án)
  for (let i = 1; i < questions.length; i++) {
    const cur = questions[i];
    const prev = questions[i - 1];
    const parenText = parenHintByQuestionIndex.get(i);
    if (
      !parenText ||
      !cur.correctOption ||
      prev.correctOption ||
      prev.questionType === "ESSAY" ||
      prev.questionType === "MATCHING" ||
      cur.questionType === "ESSAY" ||
      cur.questionType === "MATCHING"
    ) {
      continue;
    }
    const curPicked = cur.choices.find((c) => c.label === cur.correctOption);
    const prevPicked = prev.choices.find((c) => c.label === cur.correctOption);
    if (
      !matchesParentheticalToChoice(parenText, curPicked?.content) &&
      matchesParentheticalToChoice(parenText, prevPicked?.content)
    ) {
      const movedOption = cur.correctOption;
      const movedExplanation = cur.explanation;
      const prevChanges = [
        ...(prev.aiChanges || []),
        `Tự chuyển đáp án ${movedOption} (${parenText}) từ câu kế tiếp về đúng câu này vì khớp với lựa chọn ${movedOption}`,
      ];
      questions[i - 1] = validateParsedQuestion({
        ...prev,
        correctOption: movedOption,
        explanation: prev.explanation || movedExplanation,
        aiNormalized: true,
        aiChanges: Array.from(new Set(prevChanges)),
        aiUncertain: true,
        aiUncertaintyReason: `Đáp án ${movedOption} (${parenText}) bị đặt lệch sau câu kế tiếp trong file gốc — giảng viên vui lòng kiểm tra lại.`,
      });

      const curChanges = [
        ...(cur.aiChanges || []),
        `Dòng "ĐÁP ÁN: ${movedOption} (${parenText})" thuộc câu trước (khớp lựa chọn câu trước), câu này hiện chưa có đáp án trong file gốc`,
      ];
      questions[i] = validateParsedQuestion({
        ...cur,
        correctOption: null,
        explanation: "",
        aiNormalized: true,
        aiChanges: Array.from(new Set(curChanges)),
        aiUncertain: true,
        aiUncertaintyReason: `File gốc không ghi đáp án riêng cho câu này (dòng ĐÁP ÁN đi kèm thuộc về câu trước) — cần giảng viên chọn đáp án đúng.`,
      });
      warnings.push(
        `Câu ${i} và Câu ${i + 1}: phát hiện dòng ĐÁP ÁN "${movedOption} (${parenText})" bị lệch vị trí, đã chuyển về đúng Câu ${i} và đánh dấu Câu ${i + 1} cần giảng viên bổ sung đáp án.`
      );
    }
  }

  if (duplicateChoiceRelabeledCount > 0) {
    warnings.push(
      `Có ${duplicateChoiceRelabeledCount} câu bị trùng nhãn lựa chọn (vd: 2 dòng cùng nhãn B.) đã được tự đánh lại A, B, C, D — giảng viên vui lòng kiểm tra kỹ đáp án đúng.`
    );
  }

  if (strayLinesBetweenQuestions.length > 0) {
    const preview = strayLinesBetweenQuestions.slice(0, 3).join("; ");
    const suffix =
      strayLinesBetweenQuestions.length > 3
        ? ` (và ${strayLinesBetweenQuestions.length - 3} dòng khác)`
        : "";
    warnings.push(
      `Cảnh báo dòng chưa rõ thuộc câu nào (${strayLinesBetweenQuestions.length} dòng lạc giữa hai câu đã được tách riêng, không ghép vào đáp án câu trước): ${preview}${suffix}.`
    );
  }

  return {
    questions,
    warnings,
    lastQuestionType: activeType,
    lastEssaySubtype: activeEssaySubtype,
  };
}
