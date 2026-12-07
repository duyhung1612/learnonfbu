export const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_AUDIO_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_QUESTIONS_PER_FILE = 200;

export type ChoiceLabel = "A" | "B" | "C" | "D";

export const CHOICE_LABELS: ChoiceLabel[] = ["A", "B", "C", "D"];

export type QuestionKind = "MULTIPLE_CHOICE" | "ESSAY" | "LISTENING" | "MATCHING";
export type EssaySubtypeKind = "EN_TO_VI" | "VI_TO_EN" | "SENTENCE_REWRITE";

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
  index: number; // Số thứ tự 1-based hiển thị cho giáo viên
  sourceLabel?: string; // Ví dụ "Câu 3" hoặc "Slide 4" hoặc "Dòng 5"
  questionType: QuestionKind;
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
  explanation: string;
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
    // MULTIPLE_CHOICE & LISTENING: A/B bắt buộc, C/D tùy chọn (bỏ trống C/D không bị coi là lỗi)
    const nonEmptyChoices = q.choices.filter((c) => c.content.trim().length > 0);
    if (nonEmptyChoices.length < 2) {
      errors.push(
        `${prefix}Cần ít nhất 2 lựa chọn hợp lệ (hiện chỉ đọc được ${nonEmptyChoices.length} lựa chọn).`
      );
    }

    const labelSet = new Set<string>();
    for (const choice of nonEmptyChoices) {
      if (labelSet.has(choice.label)) {
        errors.push(`${prefix}Lựa chọn ${choice.label} bị trùng lặp.`);
      }
      labelSet.add(choice.label);
    }

    if (!q.correctOption) {
      errors.push(`${prefix}Thiếu dòng "Đáp án đúng: A/B/C/D".`);
    } else if (!nonEmptyChoices.some((c) => c.label === q.correctOption)) {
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
