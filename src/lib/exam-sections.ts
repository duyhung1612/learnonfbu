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
export const SENTENCE_WRITING_LABEL = "Viết câu tiếng Anh (Sentence Writing)";

const VIETNAMESE_DIACRITIC_RE =
  /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i;

const EXPLICIT_EN_TO_VI_RE =
  /(?:dịch(?:\s+câu(?:\s+sau)?)?\s+sang\s+tiếng\s+việt|english\s*(?:->|→|-|to)\s*vietnamese|anh\s*(?:->|→|-|sang)\s*việt|translate(?:\s+the\s+following(?:\s+sentences?)?)?\s+into\s+vietnamese)/i;

const EXPLICIT_VI_TO_EN_RE =
  /(?:dịch(?:\s+câu(?:\s+sau)?)?\s+sang\s+tiếng\s+anh|vietnamese\s*(?:->|→|-|to)\s*english|việt\s*(?:->|→|-|sang)\s*anh|translate(?:\s+the\s+following(?:\s+sentences?)?)?\s+into\s+english)/i;

const EXPLICIT_REORDER_PREFIX_RE =
  /^\s*(?:câu\s*\d+\s*[.:]\s*)?(?:sắp\s*xếp(?:\s+lại)?(?:\s+(?:các\s+)?(?:từ|cụm(?:\s*từ)?|câu))?|xếp\s*lại(?:\s+(?:các\s+)?(?:từ|cụm(?:\s*từ)?|câu))?|rearrang(?:e|ing)(?:\s+the\s+words)?|reorder(?:ing)?(?:\s+the\s+words)?|unscrambl(?:e|ing))\s*[:–\-]\s*/i;

const EXPLICIT_WRITING_PREFIX_RE =
  /^\s*(?:câu\s*\d+\s*[.:]\s*)?(?:viết\s+câu(?:\s+hoàn\s+chỉnh)?|đặt\s+câu|dùng\s+(?:các\s+)?từ\s+gợi\s+ý(?:\s+để)?\s+viết(?:\s+câu)?|xây\s+dựng\s+câu|make\s+(?:a\s+)?(?:complete\s+)?sentence(?:s)?|build\s+(?:a\s+)?(?:complete\s+)?sentence(?:s)?|write\s+(?:a\s+)?(?:complete\s+)?sentence(?:s)?|use\s+the\s+(?:given\s+)?words?\s+to\s+write)\s*[:–\-]\s*/i;

const SENTENCE_REORDER_CUE_RE =
  /(?:sắp\s*xếp(?:\s+lại)?|xếp\s*lại\s*(?:các\s*)?(?:từ|cụm|câu)|rearrang(?:e|ing)|reorder(?:ing)?|unscrambl(?:e|ing)|put\s+(?:the\s+)?(?:words|phrases|sentences?)\s+(?:in(?:to)?\s+)?(?:the\s+)?(?:correct|right)\s+order|arrange\s+(?:the\s+)?(?:words|phrases|sentences?)|correct\s+order\s+to\s+(?:make|form)|make\s+a\s+(?:meaningful|complete)\s+sentence\s+from)/i;

const SENTENCE_WRITING_CUE_RE =
  /(?:viết\s+câu(?!\s+trả\s+lời)(?:\s+hoàn\s+chỉnh)?|dùng\s+(?:các\s+)?từ\s+gợi\s+ý(?:\s+để)?\s+viết|use\s+the\s+(?:given\s+)?words?\s+to\s+write|build\s+(?:a\s+)?(?:complete\s+)?sentence|write\s+(?:a\s+)?(?:complete\s+)?sentence(?:\s+using|\s+from))/i;

const SENTENCE_REWRITE_CUE_RE =
  /(?:viết\s*lại|rewrite|rephrase|paraphrase|same\s+meaning|complete\s+the\s+second\s+sentence|begin\s+with|start\s+with)/i;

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

function stripWritingOrReorderPrefix(text: string): {
  body: string;
  explicitKind: "REORDER" | "WRITING" | null;
} {
  const trimmed = text.trim();
  if (EXPLICIT_REORDER_PREFIX_RE.test(trimmed)) {
    return {
      body: trimmed.replace(EXPLICIT_REORDER_PREFIX_RE, "").trim(),
      explicitKind: "REORDER",
    };
  }
  if (EXPLICIT_WRITING_PREFIX_RE.test(trimmed)) {
    return {
      body: trimmed.replace(EXPLICIT_WRITING_PREFIX_RE, "").trim(),
      explicitKind: "WRITING",
    };
  }
  return { body: trimmed, explicitKind: null };
}

function hasSlashSeparatedEnglishTokens(text: string): boolean {
  const { body } = stripWritingOrReorderPrefix(text);
  const firstLine = body.split(/\r?\n/)[0]?.trim() || body;
  const parts = firstLine
    .split("/")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length < 3) return false;
  const validParts = parts.filter(
    (p) =>
      !VIETNAMESE_DIACRITIC_RE.test(p) &&
      /[A-Za-z0-9]/.test(p) &&
      /^[A-Za-z0-9"'“”‘’(\[]?[A-Za-z0-9'’‘"\s.,!?%$€£¥&\-–—()\[\]]*$/.test(p)
  );
  if (validParts.length < 3) return false;
  const alphaParts = validParts.filter((p) => /[A-Za-z]/.test(p));
  return alphaParts.length >= 2;
}

function computeTokenOverlapStats(
  promptBody: string,
  sampleAnswer: string
): { sharedRatioInSample: number; sharedRatioInPrompt: number } | null {
  const promptTokens = normalizeOverlapTokens(promptBody);
  const sampleTokens = normalizeOverlapTokens(sampleAnswer);
  if (promptTokens.length < 3 || sampleTokens.length < 3) return null;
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
  return {
    sharedRatioInSample: shared / sampleTokens.length,
    sharedRatioInPrompt: shared / promptTokens.length,
  };
}

/**
 * Nhận diện câu hỏi dạng viết câu tiếng Anh từ từ/cụm từ gợi ý (VD: "Viết câu: you/ book/ 90 days/ advance?").
 * Ưu tiên tiền tố "Viết câu:" để tránh các động từ tiếng Anh trong đề như "translate" hay "answer" bị nhận nhầm là bài dịch/đọc hiểu.
 */
export function isSentenceWritingPrompt(
  content: string | null | undefined,
  sampleAnswer?: string | null,
  promptHint?: string | null
): boolean {
  const contentRaw = (content || "").trim();
  const hintRaw = (promptHint || "").trim();
  const combined = `${contentRaw} ${hintRaw}`.trim();
  if (!combined) return false;
  if (EXPLICIT_EN_TO_VI_RE.test(combined) || EXPLICIT_VI_TO_EN_RE.test(combined)) {
    return false;
  }

  const contentPrefix = stripWritingOrReorderPrefix(contentRaw);
  const hintPrefix = stripWritingOrReorderPrefix(hintRaw);
  if (
    contentPrefix.explicitKind === "REORDER" ||
    hintPrefix.explicitKind === "REORDER"
  ) {
    return false;
  }

  const sampleTrim = (sampleAnswer || "").trim();
  const sampleIsVi = sampleTrim ? VIETNAMESE_DIACRITIC_RE.test(sampleTrim) : false;
  if (sampleIsVi) return false;

  if (
    contentPrefix.explicitKind === "WRITING" ||
    hintPrefix.explicitKind === "WRITING"
  ) {
    return true;
  }

  const instructionPart = combined.replace(/['"“”‘’][^'"“”‘’]*['"“”‘’]/g, " ");
  if (
    SENTENCE_REORDER_CUE_RE.test(instructionPart) ||
    SENTENCE_REWRITE_CUE_RE.test(instructionPart) ||
    TRANSLATION_OR_READING_QA_RE.test(instructionPart)
  ) {
    return false;
  }
  if (SENTENCE_WRITING_CUE_RE.test(instructionPart)) {
    return true;
  }

  // Trường hợp câu gợi ý tiếng Anh tách bằng dấu "/" không kèm tiền tố (VD: "She/ leave/ Apple/ 2021."):
  // nếu có đáp án mẫu và số từ dùng chung thấp hơn ngưỡng sắp xếp thì là dạng Viết câu từ gợi ý.
  if (
    sampleTrim &&
    (hasSlashSeparatedEnglishTokens(contentRaw) ||
      hasSlashSeparatedEnglishTokens(hintRaw))
  ) {
    const overlap = computeTokenOverlapStats(
      contentPrefix.body || hintPrefix.body,
      sampleTrim
    );
    if (
      overlap &&
      (overlap.sharedRatioInSample < 0.7 || overlap.sharedRatioInPrompt < 0.5)
    ) {
      return true;
    }
  }

  return false;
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
  const contentRaw = (content || "").trim();
  const hintRaw = (promptHint || "").trim();
  const combined = `${contentRaw} ${hintRaw}`.trim();
  if (!combined) return false;
  if (EXPLICIT_EN_TO_VI_RE.test(combined) || EXPLICIT_VI_TO_EN_RE.test(combined)) {
    return false;
  }

  const contentPrefix = stripWritingOrReorderPrefix(contentRaw);
  const hintPrefix = stripWritingOrReorderPrefix(hintRaw);
  if (
    contentPrefix.explicitKind === "WRITING" ||
    hintPrefix.explicitKind === "WRITING"
  ) {
    return false;
  }

  const sampleTrim = (sampleAnswer || "").trim();
  const sampleIsVi = sampleTrim ? VIETNAMESE_DIACRITIC_RE.test(sampleTrim) : false;
  if (sampleIsVi) return false;

  if (
    contentPrefix.explicitKind === "REORDER" ||
    hintPrefix.explicitKind === "REORDER"
  ) {
    return true;
  }

  const instructionPart = combined.replace(/['"“”‘’][^'"“”‘’]*['"“”‘’]/g, " ");
  if (SENTENCE_REORDER_CUE_RE.test(instructionPart)) {
    return true;
  }
  if (
    SENTENCE_WRITING_CUE_RE.test(instructionPart) ||
    SENTENCE_REWRITE_CUE_RE.test(instructionPart) ||
    TRANSLATION_OR_READING_QA_RE.test(instructionPart)
  ) {
    return false;
  }

  if (
    hasSlashSeparatedEnglishTokens(contentRaw) ||
    hasSlashSeparatedEnglishTokens(hintRaw)
  ) {
    if (sampleTrim) {
      const overlap = computeTokenOverlapStats(
        contentPrefix.body || hintPrefix.body,
        sampleTrim
      );
      if (
        overlap &&
        (overlap.sharedRatioInSample < 0.7 || overlap.sharedRatioInPrompt < 0.5)
      ) {
        return false;
      }
    }
    return true;
  }

  // Trường hợp câu gốc tiếng Anh và đáp án mẫu tiếng Anh dùng chung ≥ 70% tập từ (đảo vị trí từ)
  const promptBody = `${contentPrefix.body} ${hintPrefix.body}`.trim();
  if (sampleTrim && !VIETNAMESE_DIACRITIC_RE.test(promptBody)) {
    const overlap = computeTokenOverlapStats(promptBody, sampleTrim);
    if (
      overlap &&
      overlap.sharedRatioInSample >= 0.7 &&
      overlap.sharedRatioInPrompt >= 0.5
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Nhận diện câu hỏi tự luận tiếng Anh dạng Viết lại / Viết câu / Sắp xếp câu (dùng cho parser và hiển thị).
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
  if (
    isSentenceReorderPrompt(content, sampleAnswer, promptHint) ||
    isSentenceWritingPrompt(content, sampleAnswer, promptHint)
  ) {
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
 * Chuẩn hóa nhãn dạng câu Tự luận khi hiển thị, đồng thời tự sửa nhãn nếu câu sắp xếp/viết câu/viết lại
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
  if (effective === "SENTENCE_REWRITE" && context) {
    if (
      isSentenceReorderPrompt(
        context.content,
        context.sampleAnswer,
        context.promptHint
      )
    ) {
      return SENTENCE_REORDER_LABEL;
    }
    if (
      isSentenceWritingPrompt(
        context.content,
        context.sampleAnswer,
        context.promptHint
      )
    ) {
      return SENTENCE_WRITING_LABEL;
    }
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
