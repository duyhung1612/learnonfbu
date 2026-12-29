export const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_AUDIO_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_QUESTION_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_QUESTIONS_PER_FILE = 500;

export type ChoiceLabel = "A" | "B" | "C" | "D";

export const CHOICE_LABELS: ChoiceLabel[] = ["A", "B", "C", "D"];

export type QuestionKind =
  | "MULTIPLE_CHOICE"
  | "READING"
  | "LISTENING"
  | "ESSAY"
  | "MATCHING";
export type EssaySubtypeKind = "EN_TO_VI" | "VI_TO_EN" | "SENTENCE_REWRITE";

/**
 * 5 phần chính thức trên web:
 * Trắc nghiệm, Bài đọc, Nghe, Tự luận, Nối (Matching).
 * (Giữ "WRITING" tương thích ngược cho draft cũ -> ánh xạ về Tự luận / Viết lại câu.)
 */
export type ImportCategory =
  | "MULTIPLE_CHOICE"
  | "READING"
  | "LISTENING"
  | "ESSAY"
  | "MATCHING"
  | "WRITING";

export const IMPORT_CATEGORY_OPTIONS: Array<{
  value: ImportCategory;
  label: string;
  shortLabel: string;
  questionType: QuestionKind;
  defaultEssaySubtype?: EssaySubtypeKind;
  badgeCls: string;
}> = [
  {
    value: "MULTIPLE_CHOICE",
    label: "Trắc nghiệm",
    shortLabel: "Trắc nghiệm",
    questionType: "MULTIPLE_CHOICE",
    badgeCls: "bg-blue-100 text-blue-800 border-blue-200",
  },
  {
    value: "READING",
    label: "Bài đọc (Reading)",
    shortLabel: "Bài đọc",
    questionType: "READING",
    badgeCls: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  {
    value: "LISTENING",
    label: "Nghe (Listening)",
    shortLabel: "Nghe",
    questionType: "LISTENING",
    badgeCls: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  {
    value: "ESSAY",
    label: "Tự luận (Dịch & Viết)",
    shortLabel: "Tự luận",
    questionType: "ESSAY",
    defaultEssaySubtype: "EN_TO_VI",
    badgeCls: "bg-purple-100 text-purple-800 border-purple-200",
  },
  {
    value: "MATCHING",
    label: "Nối (Matching)",
    shortLabel: "Nối",
    questionType: "MATCHING",
    badgeCls: "bg-amber-100 text-amber-800 border-amber-200",
  },
];

export function mapImportCategoryToQuestionType(category: ImportCategory): {
  questionType: QuestionKind;
  defaultEssaySubtype?: EssaySubtypeKind;
} {
  switch (category) {
    case "READING":
      return { questionType: "READING" };
    case "WRITING":
      return { questionType: "ESSAY", defaultEssaySubtype: "SENTENCE_REWRITE" };
    case "ESSAY":
      return { questionType: "ESSAY", defaultEssaySubtype: "EN_TO_VI" };
    case "LISTENING":
      return { questionType: "LISTENING" };
    case "MATCHING":
      return { questionType: "MATCHING" };
    default:
      return { questionType: "MULTIPLE_CHOICE" };
  }
}

export function inferImportCategory(q: {
  questionType?: QuestionKind;
  essaySubtype?: EssaySubtypeKind | null;
  importCategory?: ImportCategory;
  content?: string;
  sourceLabel?: string;
  readingPassage?: string;
}): ImportCategory {
  if (q.questionType === "READING") return "READING";
  if (
    q.importCategory &&
    IMPORT_CATEGORY_OPTIONS.some((opt) => opt.value === q.importCategory)
  ) {
    return q.importCategory;
  }
  if (q.questionType === "LISTENING") return "LISTENING";
  if (q.questionType === "MATCHING") return "MATCHING";
  if (q.questionType === "ESSAY") return "ESSAY";
  if (
    q.readingPassage?.trim() ||
    /\b(?:bài\s*đọc|đọc\s*hiểu|reading\s+(?:passage|text|comprehension)|read\s+the\s+(?:following\s+)?(?:passage|text|email|e-mail|notice|note|poster|message|advertisement|ad|letter|article|memo))\b/i.test(
      `${q.sourceLabel || ""} ${q.content || ""}`
    )
  ) {
    return "READING";
  }
  return "MULTIPLE_CHOICE";
}

const REAL_AMBIGUITY_REASON_RE =
  /mâu\s*thuẫn|conflict|không\s*khớp\s*đáp\s*án|đặt\s*lệch|thuộc\s*về\s*câu\s*trước|trùng\s*nhãn|đã\s*tự\s*đánh\s*lại|duplicate|thiếu\s*ký\s*hiệu\s*["“']?A\.?|khôi\s*phục\s*phương\s*án\s*A|nhiều\s*hơn\s*1\s*phương\s*án|in\s*đậm\s*nhiều|chuyển\s*sang\s*tự\s*luận|mơ\s*hồ|ambiguous/i;

const RESOLVED_MISSING_ANSWER_REASON_RE =
  /chưa\s*tìm\s*thấy\s*đáp\s*án|chưa\s*có\s*đáp\s*án|thiếu\s*đáp\s*án|cần\s*(?:giáo\s*viên\s*)?(?:tự\s*)?chọn\s*đáp\s*án|missing\s*answer/i;

const TRIVIAL_NORMALIZATION_REASON_RE =
  /không\s*có\s*số\s*thứ\s*tự|thiếu\s*số\s*thứ\s*tự|điền\s*khuyết|chỗ\s*trống|cloze|đánh\s*số|tách\s*(?:các\s*)?lựa\s*chọn|chữ\s*thường|gắn\s*đáp\s*án|bảng\s*đáp\s*án|đoạn\s*văn\s*bài\s*đọc|tách\s*thẻ\s*(?:file\s*)?audio|file\s*âm\s*thanh|chuẩn\s*hóa\s*(?:định\s*dạng|cấu\s*trúc|ký\s*hiệu)/i;

/**
 * Chỉ giữ cờ "Cần xem kỹ" (`aiUncertain`) cho những câu thực sự có lỗi hoặc mơ hồ nghiêm trọng
 * (mâu thuẫn đáp án, thiếu đáp án, trùng nhãn A/B/C/D, đáp án đặt lệch, thiếu chữ A.).
 * Các bước làm sạch định dạng thông thường (câu đọc không đánh số, điền khuyết cloze, gắn đáp án rõ ràng...)
 * chỉ lưu lịch sử ở `aiChanges` và không báo thừa.
 */
export function finalizeAiUncertainty(q: ParsedQuestion): ParsedQuestion {
  if (q.errors.length > 0) {
    return {
      ...q,
      aiUncertain: true,
      aiUncertaintyReason: q.aiUncertaintyReason?.trim() || q.errors[0],
    };
  }

  if (!q.aiUncertain) {
    if (q.aiUncertaintyReason) {
      return { ...q, aiUncertaintyReason: undefined };
    }
    return q;
  }

  const reason = (q.aiUncertaintyReason || "").trim();
  const hasResolvedAnswer =
    q.questionType === "ESSAY"
      ? Boolean(q.essaySampleAnswer?.trim()) && Boolean(q.essaySubtype)
      : q.questionType === "MATCHING"
      ? (q.matchingPairs?.length ?? 0) >= 2
      : Boolean(q.correctOption);

  let shouldClear = false;
  if (!reason) {
    shouldClear = true;
  } else if (!REAL_AMBIGUITY_REASON_RE.test(reason)) {
    if (RESOLVED_MISSING_ANSWER_REASON_RE.test(reason) && hasResolvedAnswer) {
      shouldClear = true;
    } else if (
      /chưa\s*chắc\s*chắn\s*dạng\s*tự\s*luận/i.test(reason) &&
      q.questionType === "ESSAY" &&
      Boolean(q.essaySubtype) &&
      Boolean(q.essaySampleAnswer?.trim())
    ) {
      shouldClear = true;
    } else if (TRIVIAL_NORMALIZATION_REASON_RE.test(reason) && hasResolvedAnswer) {
      shouldClear = true;
    }
  }

  if (!shouldClear) {
    return q;
  }

  const hasChanges = Boolean(q.aiChanges && q.aiChanges.length > 0);
  return {
    ...q,
    aiUncertain: false,
    aiUncertaintyReason: undefined,
    aiNormalized: hasChanges ? q.aiNormalized : undefined,
  };
}

export interface ParsedChoice {
  label: ChoiceLabel;
  content: string;
}

export interface MatchingPairItem {
  id: string;
  left: string;
  right: string;
}

export interface ParsedQuestion {
  index: number; // Số thứ tự 1-based hiển thị cho giảng viên
  sourceLabel?: string; // Ví dụ "Câu 3" hoặc "Slide 4" hoặc "Dòng 5"
  questionType: QuestionKind;
  importCategory?: ImportCategory;
  readingPassage?: string;
  content: string;
  choices: ParsedChoice[];
  correctOption: ChoiceLabel | null;
  essaySubtype?: EssaySubtypeKind | null;
  essayPromptHint?: string;
  essaySampleAnswer?: string;
  essayAcceptableAnswers?: string[];
  matchingPairs?: MatchingPairItem[];
  audioFileName?: string | null;
  audioFileKey?: string | null;
  audioFileSize?: number | null;
  audioMimeType?: string | null;
  imageFileName?: string | null;
  imageFileKey?: string | null;
  imageFileSize?: number | null;
  imageMimeType?: string | null;
  explanation: string;
  rawSnippet?: string;
  aiNormalized?: boolean;
  aiChanges?: string[];
  aiUncertain?: boolean;
  aiUncertaintyReason?: string;
  errors: string[];
}

export interface AiImportReport {
  aiAssisted: boolean;
  formatStatus?: "VALID_STANDARD" | "AI_REPAIRED" | "NEEDS_REVIEW";
  engine: "heuristic" | "gemini" | "hybrid";
  summary: string;
  originalStrictCount: number;
  normalizedCount: number;
  validCount?: number;
  errorCount?: number;
  skippedCount?: number;
  repairedQuestionsCount: number;
  uncertainCount: number;
  highlights: string[];
}

export interface ParseResult {
  success: boolean;
  fileType: "docx" | "pdf" | "pptx" | "xlsx" | "csv";
  questions: ParsedQuestion[];
  fatalError?: string;
  warnings: string[];
  aiReport?: AiImportReport;
}

export function validateParsedQuestion(
  q: Omit<ParsedQuestion, "errors" | "questionType"> & {
    questionType?: QuestionKind;
  },
  options?: { requireListeningAudio?: boolean }
): ParsedQuestion {
  const questionType: QuestionKind = q.questionType || "MULTIPLE_CHOICE";
  const errors: string[] = [];
  const prefix = q.sourceLabel ? `${q.sourceLabel}: ` : `Câu ${q.index}: `;

  if (!q.content.trim()) {
    errors.push(`${prefix}Thiếu nội dung câu hỏi / đề bài.`);
  }

  if (questionType === "ESSAY") {
    if (!q.essaySubtype) {
      errors.push(
        `${prefix}Chưa chọn dạng Tự luận (English → Vietnamese, Vietnamese → English hoặc Viết lại câu).`
      );
    }
    if (!q.essaySampleAnswer?.trim()) {
      errors.push(`${prefix}Thiếu đáp án mẫu để web đối chiếu tự động.`);
    }
  } else if (questionType === "MATCHING") {
    const pairs = (q.matchingPairs || []).filter(
      (p) => p.left.trim().length > 0 || p.right.trim().length > 0
    );
    if (pairs.length < 2) {
      errors.push(`${prefix}Câu Matching cần ít nhất 2 cặp nối trái – phải.`);
    }
    const rightSeen = new Set<string>();
    pairs.forEach((pair, pIdx) => {
      if (!pair.left.trim() || !pair.right.trim()) {
        errors.push(`${prefix}Cặp nối #${pIdx + 1} đang bị thiếu vế trái hoặc vế phải.`);
      } else {
        const rightNorm = pair.right.trim().toLowerCase();
        if (rightSeen.has(rightNorm)) {
          errors.push(
            `${prefix}Cặp nối #${pIdx + 1} có nội dung định nghĩa cột phải trùng với cặp trước ("${pair.right.trim()}").`
          );
        }
        rightSeen.add(rightNorm);
      }
    });
  } else {
    // MULTIPLE_CHOICE & LISTENING: nếu câu Nghe có ảnh minh họa (Picture Description) cho phép để trống text A/B/C/D (chọn theo audio), còn lại cần ít nhất 2 lựa chọn có chữ
    const isListeningPictureQuestion =
      questionType === "LISTENING" && Boolean(q.imageFileKey?.trim());
    const validChoices = q.choices.filter((c) =>
      isListeningPictureQuestion ? true : c.content.trim().length > 0
    );
    if (validChoices.length < 2) {
      errors.push(
        `${prefix}Cần ít nhất 2 lựa chọn hợp lệ (hiện chỉ đọc được ${validChoices.length} lựa chọn).`
      );
    }

    const labelSet = new Set<string>();
    for (const choice of validChoices) {
      if (labelSet.has(choice.label)) {
        errors.push(`${prefix}Lựa chọn ${choice.label} bị trùng lặp.`);
      }
      labelSet.add(choice.label);
    }

    if (!q.correctOption) {
      errors.push(`${prefix}Thiếu dòng "Đáp án đúng: A/B/C/D".`);
    } else if (!validChoices.some((c) => c.label === q.correctOption)) {
      errors.push(
        `${prefix}Đáp án đúng là ${q.correctOption} nhưng lựa chọn ${q.correctOption} đang trống.`
      );
    }

    if (
      questionType === "LISTENING" &&
      options?.requireListeningAudio &&
      !q.audioFileKey?.trim()
    ) {
      errors.push(`${prefix}Câu Nghe chưa gắn file âm thanh (.mp3 / .wav / .m4a).`);
    }
  }

  return {
    ...q,
    questionType,
    errors,
  };
}

function formatQuestionIndexRanges(indices: number[]): string {
  const sorted = Array.from(new Set(indices)).sort((a, b) => a - b);
  if (sorted.length === 0) return "";
  const groups: string[] = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      groups.push(start === end ? `Câu ${start}` : `Câu ${start}–${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  groups.push(start === end ? `Câu ${start}` : `Câu ${start}–${end}`);
  return groups.join(", ");
}

export function getQuestionMissingReasons(q: ParsedQuestion): string[] {
  const reasons: string[] = [];
  if (!q.content.trim()) {
    reasons.push("thiếu nội dung câu hỏi");
  }
  if (q.questionType === "LISTENING" && !q.audioFileKey?.trim()) {
    reasons.push("thiếu file nghe");
  }
  if (q.questionType === "ESSAY") {
    if (!q.essaySubtype) reasons.push("thiếu dạng Tự luận");
    if (!q.essaySampleAnswer?.trim()) reasons.push("thiếu đáp án mẫu");
  } else if (q.questionType === "MATCHING") {
    if (q.errors.some((e) => /ít nhất 2 cặp|vế trái|vế phải/i.test(e))) {
      reasons.push("thiếu cặp nối hợp lệ");
    }
    if (q.errors.some((e) => /trùng/i.test(e))) {
      reasons.push("trùng nghĩa cột phải");
    }
  } else {
    if (q.errors.some((e) => /ít nhất 2 lựa chọn|trùng lặp/i.test(e))) {
      reasons.push(
        q.questionType === "LISTENING" && !q.imageFileKey?.trim()
          ? "thiếu lựa chọn (hoặc ảnh minh họa)"
          : "thiếu lựa chọn"
      );
    }
    if (!q.correctOption) {
      reasons.push("thiếu đáp án đúng");
    } else if (q.errors.some((e) => /đang trống/i.test(e))) {
      reasons.push(`lựa chọn ${q.correctOption} đang trống`);
    }
  }
  if (reasons.length === 0 && q.errors.length > 0) {
    reasons.push(q.errors[0].replace(/^Câu\s*\d+(?:\s*\([^)]*\))?\s*:\s*/i, ""));
  }
  return reasons;
}

export function describeQuestionValidationBlockers(
  questions: ParsedQuestion[],
  actionLabel = "trước khi tiếp tục"
): {
  hasBlockers: boolean;
  toastTitle: string;
  message: string;
} {
  const missingAudio = questions.filter(
    (q) => q.questionType === "LISTENING" && !q.audioFileKey?.trim()
  );
  const broken = questions.filter((q) => {
    const hasMissingAudio =
      q.questionType === "LISTENING" && !q.audioFileKey?.trim();
    return q.errors.length > 0 || hasMissingAudio;
  });

  if (broken.length === 0) {
    return { hasBlockers: false, toastTitle: "", message: "" };
  }

  const perQuestionDetails = broken
    .slice(0, 8)
    .map((q) => `Câu ${q.index}: ${getQuestionMissingReasons(q).join(", ")}`)
    .join("; ");
  const extraSuffix =
    broken.length > 8 ? ` (và ${broken.length - 8} câu khác)` : "";

  if (missingAudio.length > 0) {
    const audioRange = formatQuestionIndexRanges(
      missingAudio.map((q) => q.index)
    );
    return {
      hasBlockers: true,
      toastTitle: "Thiếu file âm thanh Nghe",
      message: `Thiếu file nghe ở ${audioRange}, vui lòng tải file nghe (.mp3/.wav/.m4a) lên ${actionLabel}. Chi tiết: ${perQuestionDetails}${extraSuffix}.`,
    };
  }

  return {
    hasBlockers: true,
    toastTitle: "Cần bổ sung dữ liệu câu hỏi",
    message: `Còn ${broken.length} câu chưa đủ điều kiện (${perQuestionDetails}${extraSuffix}). Vui lòng sửa trước khi tiếp tục.`,
  };
}
