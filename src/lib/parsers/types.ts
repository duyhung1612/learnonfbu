export const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_QUESTIONS_PER_FILE = 200;

export type ChoiceLabel = "A" | "B" | "C" | "D";

export const CHOICE_LABELS: ChoiceLabel[] = ["A", "B", "C", "D"];

export interface ParsedChoice {
  label: ChoiceLabel;
  content: string;
}

export interface ParsedQuestion {
  index: number; // Số thứ tự 1-based hiển thị cho giáo viên
  sourceLabel?: string; // Ví dụ "Câu 3" hoặc "Slide 4" hoặc "Dòng 5"
  content: string;
  choices: ParsedChoice[];
  correctOption: ChoiceLabel | null;
  explanation: string;
  errors: string[];
}

export interface ParseResult {
  success: boolean;
  fileType: "docx" | "pdf" | "pptx" | "xlsx" | "csv";
  questions: ParsedQuestion[];
  fatalError?: string;
  warnings: string[];
}

export function validateParsedQuestion(q: Omit<ParsedQuestion, "errors">): ParsedQuestion {
  const errors: string[] = [];
  const prefix = q.sourceLabel ? `${q.sourceLabel}: ` : `Câu ${q.index}: `;

  if (!q.content.trim()) {
    errors.push(`${prefix}Thiếu nội dung câu hỏi.`);
  }

  const validChoices = q.choices.filter((c) => c.content.trim().length > 0);
  if (validChoices.length < 2) {
    errors.push(
      `${prefix}Cần ít nhất 2 lựa chọn hợp lệ (hiện chỉ đọc được ${validChoices.length} lựa chọn).`
    );
  }

  const labelSet = new Set<string>();
  for (const choice of q.choices) {
    if (labelSet.has(choice.label)) {
      errors.push(`${prefix}Lựa chọn ${choice.label} bị trùng lặp.`);
    }
    labelSet.add(choice.label);
    if (!choice.content.trim()) {
      errors.push(`${prefix}Nội dung lựa chọn ${choice.label} đang bị trống.`);
    }
  }

  if (!q.correctOption) {
    errors.push(`${prefix}Thiếu dòng "Đáp án đúng: A/B/C/D".`);
  } else if (!validChoices.some((c) => c.label === q.correctOption)) {
    errors.push(
      `${prefix}Đáp án đúng là ${q.correctOption} nhưng không tìm thấy lựa chọn ${q.correctOption}.`
    );
  }

  return {
    ...q,
    errors,
  };
}
