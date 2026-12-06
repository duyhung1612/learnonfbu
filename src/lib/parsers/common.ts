import {
  ChoiceLabel,
  EssaySubtypeKind,
  MAX_QUESTIONS_PER_FILE,
  MatchingPairItem,
  ParsedChoice,
  ParsedQuestion,
  QuestionKind,
  validateParsedQuestion,
} from "./types";

export const QUESTION_HEADER_RE =
  /^(?:câu(?:\s+hỏi)?|question|q)\s*(\d+)\s*[:.)\-–]?\s*(.*)$/i;

export const ANSWER_LINE_RE =
  /^(?:đáp\s*án(?:\s*(?:đúng|mẫu))?|dap\s*an(?:\s*(?:dung|mau))?|correct\s*answer|sample\s*answer|answer|key)\s*[:.\-–]?\s*(.*)$/i;

export const ACCEPTABLE_ANSWERS_LINE_RE =
  /^(?:(?:các\s+)?đáp\s*án\s*chấp\s*nhận(?:\s*được)?|chấp\s*nhận(?:\s*thêm)?|acceptable(?:\s*answers?)?|alternatives?)\s*[:.\-–]?\s*(.*)$/i;

export const HINT_LINE_RE =
  /^(?:câu\s*gốc|gợi\s*ý|goi\s*y|prompt|hint|source)\s*[:.\-–]?\s*(.*)$/i;

export const EXPLANATION_LINE_RE =
  /^(?:giải\s*thích|giai\s*thich|explanation|explain|lời\s*giải)\s*[:.\-–]?\s*(.*)$/i;

const CHOICE_START_RE = /^([A-D])\s*[.)]\s+(.*)$/i;

const MATCH_PAIR_PREFIX_RE =
  /^(?:\d+|[A-Ha-h])\s*[.)]\s*(.+?)\s*(?:<->|<=>|=>|->|→|↔|\||::|\t|–|—|\s-\s|\s{2,})\s*(.+)$/;
const MATCH_PAIR_PLAIN_RE =
  /^(.+?)\s*(?:<->|<=>|=>|->|→|↔|\||::|\t|\s-\s|\s{2,})\s*(.+)$/;

function detectSectionDirective(line: string): {
  questionType?: QuestionKind;
  essaySubtype?: EssaySubtypeKind;
} | null {
  const clean = line.trim();
  const isSectionBanner =
    /^\[?(?:phần|phan|part|mục|muc|section)\b/i.test(clean) ||
    /^\[(?:trắc\s*nghiệm|tự\s*luận|nghe|listening|matching|nối\s*cặp|english|vietnamese).*\]$/i.test(
      clean
    );

  if (isSectionBanner) {
    if (/(?:nghe|listening)/i.test(clean)) {
      return { questionType: "LISTENING" };
    }
    if (/(?:matching|nối\s*cặp|noi\s*cap|ghép\s*nối)/i.test(clean)) {
      return { questionType: "MATCHING" };
    }
    if (/(?:tự\s*luận|tu\s*luan|essay|writing|dịch|viết\s*lại)/i.test(clean)) {
      if (/(?:english|anh)\s*(?:->|→|-|sang)\s*(?:vietnamese|việt|viet)/i.test(clean)) {
        return { questionType: "ESSAY", essaySubtype: "EN_TO_VI" };
      }
      if (/(?:vietnamese|việt|viet)\s*(?:->|→|-|sang)\s*(?:english|anh)/i.test(clean)) {
        return { questionType: "ESSAY", essaySubtype: "VI_TO_EN" };
      }
      if (/(?:viết\s*lại\s*câu|sentence\s*rewrite)/i.test(clean)) {
        return { questionType: "ESSAY", essaySubtype: "SENTENCE_REWRITE" };
      }
      return { questionType: "ESSAY" };
    }
    if (/(?:trắc\s*nghiệm|trac\s*nghiem|multiple\s*choice)/i.test(clean)) {
      return { questionType: "MULTIPLE_CHOICE" };
    }
  }

  // Sub-heading ngay bên trong Phần Tự luận: "a. English -> Vietnamese..." hoặc "b. Vietnamese -> English..."
  if (/^(?:[ab12]\s*[.)]\s*)?(?:english|tiếng\s*anh)\s*(?:->|→|-|sang)\s*(?:vietnamese|tiếng\s*việt)/i.test(clean)) {
    return { questionType: "ESSAY", essaySubtype: "EN_TO_VI" };
  }
  if (/^(?:[ab12]\s*[.)]\s*)?(?:vietnamese|tiếng\s*việt)\s*(?:->|→|-|sang)\s*(?:english|tiếng\s*anh)/i.test(clean)) {
    return { questionType: "ESSAY", essaySubtype: "VI_TO_EN" };
  }
  if (/^(?:[abc123]\s*[.)]\s*)?(?:dạng\s*)?viết\s*lại\s*câu/i.test(clean)) {
    return { questionType: "ESSAY", essaySubtype: "SENTENCE_REWRITE" };
  }

  return null;
}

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

  const markerRe = /(?:^|\s)([A-D])\s*[.)]\s+/gi;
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

/**
 * Parse mảng dòng văn bản hỗ trợ 4 phần: Trắc nghiệm, Tự luận (EN→VI / VI→EN / Viết lại câu),
 * Nghe (Listening) và Matching (Nối cặp). Hoàn toàn tương thích ngược với đề Trắc nghiệm truyền thống.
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
    questionType: QuestionKind;
    essaySubtype?: EssaySubtypeKind;
    bodyLines: string[];
  };

  const blocks: RawBlock[] = [];
  let current: RawBlock | null = null;
  let activeType: QuestionKind = "MULTIPLE_CHOICE";
  let activeEssaySubtype: EssaySubtypeKind | undefined;
  const orphanLinesBeforeFirstQuestion: string[] = [];

  for (const line of lines) {
    const dir = detectSectionDirective(line);
    if (dir && !QUESTION_HEADER_RE.test(line)) {
      if (dir.questionType) activeType = dir.questionType;
      if (dir.essaySubtype) activeEssaySubtype = dir.essaySubtype;
      continue;
    }

    const qMatch = line.match(QUESTION_HEADER_RE);
    if (qMatch) {
      if (current) {
        blocks.push(current);
      }
      const num = qMatch[1];
      const { cleaned, tagType, tagSubtype } = stripInlineQuestionTags(
        qMatch[2] || ""
      );
      const qType = tagType || activeType;
      const eSubtype =
        tagSubtype || (qType === "ESSAY" ? activeEssaySubtype || "EN_TO_VI" : undefined);

      current = {
        sourceLabel: options?.sourceLabelOverride || `Câu ${num}`,
        initialContent: cleaned,
        questionType: qType,
        essaySubtype: eSubtype,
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

  if (blocks.length === 0 && options?.allowImplicitSingleQuestion) {
    blocks.push({
      sourceLabel: options.sourceLabelOverride || "Câu 1",
      initialContent: lines[0],
      questionType: activeType,
      essaySubtype: activeEssaySubtype,
      bodyLines: lines.slice(1),
    });
  }

  if (blocks.length === 0) {
    return {
      questions: [],
      warnings: [],
      fatalError:
        'Không tìm thấy câu hỏi nào đúng mẫu. Mỗi câu cần bắt đầu bằng "Câu 1:", "Câu 2:" hoặc "Question 1:", theo sau là A., B., C., D., "Đáp án đúng: X" (hoặc cấu trúc Tự luận / Matching tương ứng).',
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
    const hintLines: string[] = [];
    const sampleAnswerLines: string[] = [];
    const acceptableAnswers: string[] = [];
    const matchingPairs: MatchingPairItem[] = [];
    const extraErrors: string[] = [];

    let cursorMode:
      | "STEM"
      | "CHOICE"
      | "ANSWER"
      | "EXPLANATION"
      | "HINT"
      | "ACCEPTABLE"
      | "MATCHING" = "STEM";

    for (const line of block.bodyLines) {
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
          cursorMode = "ANSWER";
          if (ansMatch[1]?.trim()) {
            sampleAnswerLines.push(ansMatch[1].trim());
          }
          continue;
        }

        if (cursorMode === "STEM") stemLines.push(line);
        else if (cursorMode === "HINT") hintLines.push(line);
        else if (cursorMode === "ANSWER") sampleAnswerLines.push(line);
        else if (cursorMode === "ACCEPTABLE") {
          line
            .split(/\s*[|;]\s*/)
            .map((x) => x.replace(/^[-•*]\s*/, "").trim())
            .filter(Boolean)
            .forEach((x) => acceptableAnswers.push(x));
        } else if (cursorMode === "EXPLANATION") explanationLines.push(line);
        continue;
      }

      if (block.questionType === "MATCHING") {
        const pair = tryParseMatchingLine(line, matchingPairs.length);
        if (pair) {
          cursorMode = "MATCHING";
          matchingPairs.push(pair);
          continue;
        }
        if (cursorMode === "EXPLANATION") {
          explanationLines.push(line);
        } else if (cursorMode === "STEM") {
          stemLines.push(line);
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
        explanationLines.push(line);
      } else if (cursorMode === "ANSWER" && !correctOption) {
        const parsedAns = normalizeCorrectOption(line);
        if (parsedAns.label) {
          correctOption = parsedAns.label;
        }
      }
    }

    const validated = validateParsedQuestion({
      index: idx + 1,
      sourceLabel: block.sourceLabel,
      questionType: block.questionType,
      essaySubtype: block.essaySubtype || null,
      essayPromptHint: hintLines.join("\n").trim() || undefined,
      essaySampleAnswer: sampleAnswerLines.join(" ").trim() || undefined,
      essayAcceptableAnswers:
        acceptableAnswers.length > 0 ? acceptableAnswers : undefined,
      matchingPairs:
        matchingPairs.length > 0 ? matchingPairs : undefined,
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
