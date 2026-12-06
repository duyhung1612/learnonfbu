import {
  ChoiceLabel,
  MAX_QUESTIONS_PER_FILE,
  ParsedChoice,
  ParsedQuestion,
  validateParsedQuestion,
} from "./types";

export const QUESTION_HEADER_RE =
  /^(?:câu(?:\s+hỏi)?|question|q)\s*(\d+)\s*[:.)\-–]?\s*(.*)$/i;

export const ANSWER_LINE_RE =
  /^(?:đáp\s*án(?:\s*đúng)?|dap\s*an(?:\s*dung)?|correct\s*answer|answer|key)\s*[:.\-–]?\s*(.*)$/i;

export const EXPLANATION_LINE_RE =
  /^(?:giải\s*thích|giai\s*thich|explanation|explain|lời\s*giải)\s*[:.\-–]?\s*(.*)$/i;

const CHOICE_START_RE = /^([A-D])\s*[.)]\s+(.*)$/i;

/**
 * Tách các lựa chọn nằm trên cùng 1 dòng, ví dụ:
 * "A. go   B. goes   C. going   D. gone"
 */
export function extractInlineChoices(line: string): ParsedChoice[] | null {
  const trimmed = line.trim();
  if (!CHOICE_START_RE.test(trimmed)) {
    return null;
  }

  // Tìm tất cả vị trí bắt đầu dạng "A. " / "B) " sau đầu dòng hoặc sau khoảng trắng
  const markerRe = /(?:^|\s)([A-D])\s*[.)]\s+/gi;
  const matches: Array<{ label: ChoiceLabel; start: number; contentStart: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = markerRe.exec(trimmed)) !== null) {
    const label = match[1].toUpperCase() as ChoiceLabel;
    const matchFullStart = match.index;
    const contentStart = match.index + match[0].length;
    matches.push({ label, start: matchFullStart, contentStart });
  }

  if (matches.length === 0) return null;

  // Chỉ xem là dòng chứa lựa chọn hợp lệ nếu marker đầu tiên nằm ngay đầu dòng
  if (matches[0].start !== 0) return null;

  const choices: ParsedChoice[] = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : trimmed.length;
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

/**
 * Parse mảng các dòng văn bản theo định dạng khối Word/PDF chuẩn Mục 5.2:
 * Câu 1: ...
 * A. ...
 * B. ...
 * Đáp án đúng: B
 * Giải thích: ...
 */
export function parseQuestionTextLines(
  rawLines: string[],
  options?: { allowImplicitSingleQuestion?: boolean; sourceLabelOverride?: string }
): { questions: ParsedQuestion[]; warnings: string[]; fatalError?: string } {
  const lines = rawLines
    .map((l) => l.replace(/\u00a0/g, " ").trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return {
      questions: [],
      warnings: [],
      fatalError: "Tài liệu không có nội dung văn bản để đọc.",
    };
  }

  type RawBlock = {
    sourceLabel: string;
    initialContent: string;
    bodyLines: string[];
  };

  const blocks: RawBlock[] = [];
  let current: RawBlock | null = null;
  const orphanLinesBeforeFirstQuestion: string[] = [];

  for (const line of lines) {
    const qMatch = line.match(QUESTION_HEADER_RE);
    if (qMatch) {
      if (current) {
        blocks.push(current);
      }
      const num = qMatch[1];
      const rest = (qMatch[2] || "").trim();
      current = {
        sourceLabel: options?.sourceLabelOverride || `Câu ${num}`,
        initialContent: rest,
        bodyLines: [],
      };
    } else if (current) {
      current.bodyLines.push(line);
    } else {
      orphanLinesBeforeFirstQuestion.push(line);
    }
  }

  if (current) {
    blocks.push(current);
  }

  // Hỗ trợ 1 slide PowerPoint không ghi tiền tố "Câu N:" (dòng đầu là câu hỏi)
  if (blocks.length === 0 && options?.allowImplicitSingleQuestion) {
    blocks.push({
      sourceLabel: options.sourceLabelOverride || "Câu 1",
      initialContent: lines[0],
      bodyLines: lines.slice(1),
    });
  }

  if (blocks.length === 0) {
    return {
      questions: [],
      warnings: [],
      fatalError:
        'Không tìm thấy câu hỏi nào đúng mẫu. Mỗi câu cần bắt đầu bằng "Câu 1:", "Câu 2:" hoặc "Question 1:", theo sau là A., B., C., D., "Đáp án đúng: X" và "Giải thích: ...".',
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

  if (blocks.length > MAX_QUESTIONS_PER_FILE) {
    return {
      questions: [],
      warnings,
      fatalError: `File chứa ${blocks.length} câu hỏi, vượt quá giới hạn tối đa ${MAX_QUESTIONS_PER_FILE} câu mỗi lần upload. Vui lòng chia nhỏ file.`,
    };
  }

  const questions: ParsedQuestion[] = blocks.map((block, idx) => {
    const stemLines: string[] = [];
    if (block.initialContent) {
      stemLines.push(block.initialContent);
    }
    const choices: ParsedChoice[] = [];
    let correctOption: ChoiceLabel | null = null;
    const explanationLines: string[] = [];
    const extraErrors: string[] = [];

    let section: "STEM" | "CHOICE" | "ANSWER" | "EXPLANATION" = "STEM";

    for (const line of block.bodyLines) {
      const expMatch = line.match(EXPLANATION_LINE_RE);
      if (expMatch) {
        section = "EXPLANATION";
        if (expMatch[1]?.trim()) {
          explanationLines.push(expMatch[1].trim());
        }
        continue;
      }

      const ansMatch = line.match(ANSWER_LINE_RE);
      if (ansMatch) {
        section = "ANSWER";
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
        section = "CHOICE";
        choices.push(...inlineChoices);
        continue;
      }

      // Dòng tiếp nối của phần hiện tại
      if (section === "STEM") {
        stemLines.push(line);
      } else if (section === "CHOICE" && choices.length > 0) {
        choices[choices.length - 1].content = `${choices[choices.length - 1].content} ${line}`.trim();
      } else if (section === "EXPLANATION") {
        explanationLines.push(line);
      } else if (section === "ANSWER" && !correctOption) {
        const parsedAns = normalizeCorrectOption(line);
        if (parsedAns.label) {
          correctOption = parsedAns.label;
        }
      }
    }

    const validated = validateParsedQuestion({
      index: idx + 1,
      sourceLabel: block.sourceLabel,
      content: stemLines.join("\n").trim(),
      choices,
      correctOption,
      explanation: explanationLines.join("\n").trim(),
    });

    if (extraErrors.length > 0) {
      validated.errors = [...extraErrors, ...validated.errors];
    }

    return validated;
  });

  return { questions, warnings };
}
