import { EssaySubtypeKind, ParsedQuestion, QuestionKind } from "./parsers/types";

export const DEFAULT_SECTION_POINTS: Record<QuestionKind, number> = {
  MULTIPLE_CHOICE: 2,
  READING: 2,
  LISTENING: 2,
  ESSAY: 2,
  MATCHING: 2,
};

export const SECTION_ORDER: QuestionKind[] = [
  "MULTIPLE_CHOICE",
  "READING",
  "LISTENING",
  "ESSAY",
  "MATCHING",
];

export const SECTION_LABELS: Record<QuestionKind, string> = {
  MULTIPLE_CHOICE: "Phần Trắc nghiệm",
  READING: "Phần Bài đọc (Reading)",
  LISTENING: "Phần Nghe (Listening)",
  ESSAY: "Phần Tự luận (Dịch & Viết lại câu)",
  MATCHING: "Phần Matching (Nối cặp)",
};

export const ESSAY_SUBTYPE_LABELS: Record<EssaySubtypeKind, string> = {
  EN_TO_VI: "English → Vietnamese (Dịch Anh - Việt)",
  VI_TO_EN: "Vietnamese → English (Dịch Việt - Anh)",
  SENTENCE_REWRITE: "Viết lại câu (Sentence Rewrite)",
};

export const SENTENCE_REORDER_LABEL = "Sắp xếp câu tiếng Anh (Sentence Reorder)";

const VIETNAMESE_DIACRITIC_RE =
  /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i;

const EXPLICIT_EN_TO_VI_RE =
  /(?:dịch(?:\s+câu(?:\s+sau)?)?\s+sang\s+tiếng\s+việt|english\s*(?:->|→|-|to)\s*vietnamese|anh\s*(?:->|→|-|sang)\s*việt|translate(?:\s+the\s+following(?:\s+sentences?)?)?\s+into\s+vietnamese)/i;

const EXPLICIT_VI_TO_EN_RE =
  /(?:dịch(?:\s+câu(?:\s+sau)?)?\s+sang\s+tiếng\s+anh|vietnamese\s*(?:->|→|-|to)\s*english|việt\s*(?:->|→|-|sang)\s*anh|translate(?:\s+the\s+following(?:\s+sentences?)?)?\s+into\s+english)/i;

const SENTENCE_REORDER_CUE_RE =
  /(?:sắp\s*xếp(?:\s+lại)?|xếp\s*lại\s*(?:các\s*)?(?:từ|cụm|câu)|rearrang(?:e|ing)|reorder(?:ing)?|unscrambl(?:e|ing)|put\s+(?:the\s+)?(?:words|phrases|sentences?)\s+(?:in(?:to)?\s+)?(?:the\s+)?(?:correct|right)\s+order|arrange\s+(?:the\s+)?(?:words|phrases|sentences?)|correct\s+order\s+to\s+(?:make|form)|make\s+a\s+(?:meaningful|complete)\s+sentence\s+from)/i;

const SENTENCE_REWRITE_CUE_RE =
  /(?:viết\s*lại|rewrite|rephrase|paraphrase|same\s+meaning|complete\s+the\s+second\s+sentence|begin\s+with|start\s+with|use\s+the\s+(?:given\s+)?words?\s+to\s+write|build\s+(?:a\s+)?(?:complete\s+)?sentence)/i;

const TRANSLATION_OR_READING_QA_RE =
  /(?:\b(?:dịch|translate)\b|trả\s*lời(?:\s+ngắn)?|đoạn\s*văn|bài\s*đọc|answer\s+(?:the\s+)?questions?)/i;

function normalizeOverlapTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’‘`]/g, "'")
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

function hasSlashSeparatedEnglishTokens(text: string): boolean {
  const parts = text
    .split("/")
    .map((p) => p.trim())
    .filter((p) => /^[A-Za-z][A-Za-z0-9'\s.,!?-]*$/.test(p));
  return parts.length >= 3;
}

/**
 * Nhận diện câu hỏi dạng sắp xếp từ / cụm từ thành câu tiếng Anh hoàn chỉnh.
 * Không nhầm với bài dịch Anh → Việt có chỉ dẫn rõ hoặc đáp án tiếng Việt có dấu.
 */
export function isSentenceReorderPrompt(
  content: string | null | undefined,
  sampleAnswer?: string | null,
  promptHint?: string | null
): boolean {
  const combined = `${content || ""} ${promptHint || ""}`.trim();
  if (!combined) return false;
  if (EXPLICIT_EN_TO_VI_RE.test(combined) || EXPLICIT_VI_TO_EN_RE.test(combined)) {
    return false;
  }
  const instructionPart = combined.replace(/['"“”‘’][^'"“”‘’]*['"“”‘’]/g, " ");
  if (SENTENCE_REORDER_CUE_RE.test(combined)) {
    return true;
  }
  if (
    SENTENCE_REWRITE_CUE_RE.test(instructionPart) ||
    TRANSLATION_OR_READING_QA_RE.test(instructionPart)
  ) {
    return false;
  }
  const sampleTrim = (sampleAnswer || "").trim();
  const sampleIsVi = sampleTrim ? VIETNAMESE_DIACRITIC_RE.test(sampleTrim) : false;
  if (sampleIsVi) return false;

  if (
    hasSlashSeparatedEnglishTokens(content || "") ||
    hasSlashSeparatedEnglishTokens(promptHint || "")
  ) {
    return true;
  }

  // Trường hợp câu gốc tiếng Anh và đáp án mẫu tiếng Anh dùng chung ≥ 70% tập từ (đảo vị trí từ)
  if (sampleTrim && !VIETNAMESE_DIACRITIC_RE.test(combined)) {
    const promptTokens = normalizeOverlapTokens(combined);
    const sampleTokens = normalizeOverlapTokens(sampleTrim);
    if (promptTokens.length >= 3 && sampleTokens.length >= 3) {
      const promptCounts = new Map<string, number>();
      for (const t of promptTokens) promptCounts.set(t, (promptCounts.get(t) ?? 0) + 1);
      let shared = 0;
      for (const t of sampleTokens) {
        const c = promptCounts.get(t) ?? 0;
        if (c > 0) {
          shared += 1;
          promptCounts.set(t, c - 1);
        }
      }
      if (shared / sampleTokens.length >= 0.7 && shared / promptTokens.length >= 0.5) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Nhận diện câu hỏi tự luận tiếng Anh dạng Viết lại / Sắp xếp câu (dùng cho parser).
 */
export function isLikelySentenceRewritePrompt(
  content: string | null | undefined,
  sampleAnswer?: string | null,
  promptHint?: string | null
): boolean {
  const combined = `${content || ""} ${promptHint || ""}`.trim();
  if (!combined) return false;
  if (EXPLICIT_EN_TO_VI_RE.test(combined) || EXPLICIT_VI_TO_EN_RE.test(combined)) {
    return false;
  }
  if (isSentenceReorderPrompt(content, sampleAnswer, promptHint)) {
    return true;
  }
  const instructionPart = combined.replace(/['"“”‘’][^'"“”‘’]*['"“”‘’]/g, " ");
  if (SENTENCE_REWRITE_CUE_RE.test(instructionPart)) {
    return true;
  }
  if (TRANSLATION_OR_READING_QA_RE.test(instructionPart)) {
    return false;
  }
  return false;
}

/**
 * Chuẩn hóa nhãn dạng câu Tự luận khi hiển thị, đồng thời tự sửa nhãn nếu câu sắp xếp/viết lại
 * tiếng Anh cũ trong DB từng bị gán nhầm thành `EN_TO_VI`.
 */
export function resolveEffectiveEssaySubtype(
  subtype: EssaySubtypeKind | null | undefined,
  context?: {
    content?: string | null;
    promptHint?: string | null;
    sampleAnswer?: string | null;
  }
): EssaySubtypeKind | null {
  if (!subtype) return null;
  if (subtype === "EN_TO_VI" && context) {
    if (
      isLikelySentenceRewritePrompt(
        context.content,
        context.sampleAnswer,
        context.promptHint
      )
    ) {
      return "SENTENCE_REWRITE";
    }
  }
  return subtype;
}

export function getEssaySubtypeLabel(
  subtype: EssaySubtypeKind | null | undefined,
  context?: {
    content?: string | null;
    promptHint?: string | null;
    sampleAnswer?: string | null;
  }
): string {
  const effective = resolveEffectiveEssaySubtype(subtype, context);
  if (!effective) return "";
  if (
    effective === "SENTENCE_REWRITE" &&
    context &&
    isSentenceReorderPrompt(
      context.content,
      context.sampleAnswer,
      context.promptHint
    )
  ) {
    return SENTENCE_REORDER_LABEL;
  }
  return ESSAY_SUBTYPE_LABELS[effective];
}

export interface ExamSectionConfig {
  type: QuestionKind;
  title: string;
  instructions?: string;
  orderIndex: number;
  points: number;
}

export function buildDefaultSectionsForTypes(
  presentTypes: QuestionKind[]
): ExamSectionConfig[] {
  const unique = SECTION_ORDER.filter((t) => presentTypes.includes(t));
  if (unique.length === 0) return [];

  if (unique.length === 1) {
    const only = unique[0];
    return [
      {
        type: only,
        title: SECTION_LABELS[only],
        orderIndex: 1,
        points: 10,
      },
    ];
  }

  return unique.map((type, idx) => ({
    type,
    title: SECTION_LABELS[type],
    orderIndex: idx + 1,
    points: DEFAULT_SECTION_POINTS[type],
  }));
}

export function sumSectionPoints(
  sections: Array<{ points: number }>
): number {
  const total = sections.reduce(
    (sum, s) => sum + (Number.isFinite(s.points) ? s.points : 0),
    0
  );
  return Math.round(total * 100) / 100;
}

export function rebalanceSectionsTo10(
  sections: ExamSectionConfig[]
): ExamSectionConfig[] {
  if (sections.length === 0) return [];
  if (sections.length === 1) {
    return [{ ...sections[0], points: 10 }];
  }

  const allFivePresent = sections.length === SECTION_ORDER.length;
  if (allFivePresent) {
    return sections.map((s) => ({
      ...s,
      points: DEFAULT_SECTION_POINTS[s.type],
    }));
  }

  const rawSum = sections.reduce(
    (sum, s) => sum + Math.max(0.25, DEFAULT_SECTION_POINTS[s.type]),
    0
  );
  let remaining = 10;
  return sections.map((s, idx) => {
    if (idx === sections.length - 1) {
      return { ...s, points: Math.max(0.25, Math.round(remaining * 100) / 100) };
    }
    const raw = (DEFAULT_SECTION_POINTS[s.type] / rawSum) * 10;
    const rounded = Math.max(0.5, Math.round(raw * 2) / 2);
    remaining = Math.round((remaining - rounded) * 100) / 100;
    return { ...s, points: rounded };
  });
}

export function buildSmartSectionTitle(
  type: QuestionKind,
  questions: Pick<ParsedQuestion, "questionType" | "importCategory">[]
): string {
  const ofType = questions.filter((q) => q.questionType === type);
  if (ofType.length === 0) return SECTION_LABELS[type];

  if (type === "MULTIPLE_CHOICE") {
    return SECTION_LABELS.MULTIPLE_CHOICE;
  }

  if (type === "READING") {
    return SECTION_LABELS.READING;
  }

  return SECTION_LABELS[type];
}
