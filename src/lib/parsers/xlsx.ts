import ExcelJS from "exceljs";
import { validateZipBufferSafety } from "./zip-safety";
import {
  detectSectionDirective,
  normalizeCorrectOption,
  parseQuestionTextLines,
} from "./common";
import {
  ChoiceLabel,
  EssaySubtypeKind,
  MAX_QUESTIONS_PER_FILE,
  MatchingPairItem,
  ParsedChoice,
  ParsedQuestion,
  ParseResult,
  QuestionKind,
  validateParsedQuestion,
} from "./types";

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getCellString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText
        .map((part) => part.text || "")
        .join("")
        .trim();
    }
    if ("result" in value && value.result !== undefined && value.result !== null) {
      return String(value.result).trim();
    }
  }
  return String(value).trim();
}

/**
 * Bộ tách CSV chuẩn RFC-4180 hỗ trợ UTF-8 BOM và tự nhận diện dấu phân cách ',' hoặc ';'
 */
export function parseCsvRows(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const firstLineEnd = cleaned.search(/\r?\n/);
  const headerSample =
    firstLineEnd === -1 ? cleaned : cleaned.slice(0, firstLineEnd);
  const commaCount = (headerSample.match(/,/g) || []).length;
  const semiCount = (headerSample.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r") {
      if (cleaned[i + 1] === "\n") i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

type ColumnMap = {
  section?: number;
  subtype?: number;
  passage?: number;
  question?: number;
  hint?: number;
  A?: number;
  B?: number;
  C?: number;
  D?: number;
  left?: number;
  right?: number;
  correct?: number;
  sampleAnswer?: number;
  acceptable?: number;
  explanation?: number;
};

function mapHeaderColumns(headers: string[]): ColumnMap {
  const colMap: ColumnMap = {};

  headers.forEach((raw, idx) => {
    const norm = normalizeHeader(raw);
    if (!norm) return;

    if (
      colMap.section === undefined &&
      (norm === "phan" ||
        norm === "loai" ||
        norm === "loaicauhoi" ||
        norm === "section" ||
        norm === "part" ||
        norm === "type" ||
        norm === "questiontype")
    ) {
      colMap.section = idx;
    } else if (
      colMap.subtype === undefined &&
      (norm === "dang" || norm === "dangbai" || norm === "subtype" || norm === "essaysubtype")
    ) {
      colMap.subtype = idx;
    } else if (
      colMap.question === undefined &&
      (norm === "cauhoi" ||
        norm === "noidungcauhoi" ||
        norm === "debai" ||
        norm === "question" ||
        norm === "prompt")
    ) {
      colMap.question = idx;
    } else if (
      colMap.passage === undefined &&
      (norm === "doanvan" ||
        norm === "baidoc" ||
        norm === "passage" ||
        norm === "readingpassage" ||
        norm === "vanban" ||
        norm === "ngucanh")
    ) {
      colMap.passage = idx;
    } else if (
      colMap.hint === undefined &&
      (norm === "caugoc" || norm === "goiy" || norm === "hint" || norm === "source")
    ) {
      colMap.hint = idx;
    } else if (
      colMap.left === undefined &&
      (norm === "tu" || norm === "tuvung" || norm === "vetrai" || norm === "term" || norm === "left")
    ) {
      colMap.left = idx;
    } else if (
      colMap.right === undefined &&
      (norm === "dinhnghia" ||
        norm === "ynghia" ||
        norm === "vephai" ||
        norm === "definition" ||
        norm === "right")
    ) {
      colMap.right = idx;
    } else if (
      colMap.A === undefined &&
      (norm === "a" || norm === "luachona" || norm === "optiona" || norm === "dapana")
    ) {
      colMap.A = idx;
    } else if (
      colMap.B === undefined &&
      (norm === "b" || norm === "luachonb" || norm === "optionb" || norm === "dapanb")
    ) {
      colMap.B = idx;
    } else if (
      colMap.C === undefined &&
      (norm === "c" || norm === "luachonc" || norm === "optionc" || norm === "dapanc")
    ) {
      colMap.C = idx;
    } else if (
      colMap.D === undefined &&
      (norm === "d" || norm === "luachond" || norm === "optiond" || norm === "dapand")
    ) {
      colMap.D = idx;
    } else if (
      colMap.sampleAnswer === undefined &&
      (norm === "dapanmau" || norm === "sampleanswer")
    ) {
      colMap.sampleAnswer = idx;
    } else if (
      colMap.acceptable === undefined &&
      (norm === "chapnhanthem" ||
        norm === "dapanchapnhan" ||
        norm === "acceptable" ||
        norm === "acceptableanswers")
    ) {
      colMap.acceptable = idx;
    } else if (
      colMap.correct === undefined &&
      (norm === "dapandung" ||
        norm === "dapan" ||
        norm === "correct" ||
        norm === "correctanswer" ||
        norm === "answer" ||
        norm === "key")
    ) {
      colMap.correct = idx;
    } else if (
      colMap.explanation === undefined &&
      (norm === "giaithich" || norm === "explanation" || norm === "explain")
    ) {
      colMap.explanation = idx;
    }
  });

  return colMap;
}

function detectSheetDefaultType(name: string): QuestionKind | null {
  const n = normalizeHeader(name);
  if (/(matching|noitu|noicap|ghepnoi)/.test(n)) return "MATCHING";
  if (/(listening|nghe)/.test(n)) return "LISTENING";
  if (/(reading|baidoc|dochieu)/.test(n)) return "READING";
  if (/(essay|tuluan|writing)/.test(n)) return "ESSAY";
  if (/(multiplechoice|tracnghiem|mcq)/.test(n)) return "MULTIPLE_CHOICE";
  return null;
}

function resolveSectionKind(
  rawValue: string,
  fallback: QuestionKind
): { kind: QuestionKind; essaySubtype?: EssaySubtypeKind } {
  const clean = rawValue.trim();
  if (!clean) return { kind: fallback };
  if (/nghe|listening/i.test(clean)) return { kind: "LISTENING" };
  if (/bài\s*đọc|bai\s*doc|đọc\s*hiểu|doc\s*hieu|\bđọc\b|reading/i.test(clean)) {
    return { kind: "READING" };
  }
  if (/matching|nối|noi|ghép|ghep/i.test(clean)) return { kind: "MATCHING" };
  if (/en[_\s->→]*vi|anh\s*(?:->|→|-|sang)\s*việt/i.test(clean)) {
    return { kind: "ESSAY", essaySubtype: "EN_TO_VI" };
  }
  if (/vi[_\s->→]*en|việt\s*(?:->|→|-|sang)\s*anh/i.test(clean)) {
    return { kind: "ESSAY", essaySubtype: "VI_TO_EN" };
  }
  if (/rewrite|viết\s*lại|viet\s*lai/i.test(clean)) {
    return { kind: "ESSAY", essaySubtype: "SENTENCE_REWRITE" };
  }
  if (/tự\s*luận|tu\s*luan|essay|writing/i.test(clean)) {
    return { kind: "ESSAY" };
  }
  if (/trắc\s*nghiệm|trac\s*nghiem|multiple|mcq/i.test(clean)) {
    return { kind: "MULTIPLE_CHOICE" };
  }
  return { kind: fallback };
}

function resolveEssaySubtype(raw: string): EssaySubtypeKind | undefined {
  const clean = raw.trim();
  if (!clean) return undefined;
  if (/vi[_\s->→]*en|việt\s*(?:->|→|-|sang)\s*anh/i.test(clean)) {
    return "VI_TO_EN";
  }
  if (/en[_\s->→]*vi|anh\s*(?:->|→|-|sang)\s*việt/i.test(clean)) {
    return "EN_TO_VI";
  }
  if (/rewrite|viết\s*lại|viet\s*lai/i.test(clean)) {
    return "SENTENCE_REWRITE";
  }
  return undefined;
}

function rowsLookLikeTextExam(rows: string[][]): boolean {
  const lines = rows.map((r) => r.filter(Boolean).join("   "));
  return lines.some(
    (l) =>
      Boolean(detectSectionDirective(l)) ||
      /^(?:câu(?:\s+hỏi)?|question|q)\s*\d+\s*[:.)\-–]/i.test(l)
  );
}

function parseTableRows(
  rows: string[][],
  fileType: "xlsx" | "csv",
  options?: { sheetName?: string; startIndex?: number }
): ParseResult {
  const sheetHint = options?.sheetName
    ? detectSheetDefaultType(options.sheetName)
    : null;

  if (rows.length === 0) {
    return { success: true, fileType, questions: [], warnings: [] };
  }

  const headerRow = rows[0];
  const colMap = mapHeaderColumns(headerRow);
  const hasMatchingCols =
    colMap.left !== undefined && colMap.right !== undefined;
  const hasEssayCols =
    colMap.question !== undefined &&
    (colMap.sampleAnswer !== undefined || sheetHint === "ESSAY") &&
    colMap.A === undefined &&
    colMap.B === undefined;
  const hasMixedOrMcqCols =
    colMap.question !== undefined &&
    colMap.A !== undefined &&
    colMap.B !== undefined &&
    (colMap.correct !== undefined || colMap.sampleAnswer !== undefined);

  // Fallback: file Excel / CSV viết dạng dòng văn bản (PART 1..., Câu 1..., PART 4. MATCHING...)
  if (!hasMatchingCols && !hasEssayCols && !hasMixedOrMcqCols && rowsLookLikeTextExam(rows)) {
    const textLines = rows
      .map((r) => r.filter(Boolean).join("   ").trim())
      .filter(Boolean);
    const parsedText = parseQuestionTextLines(textLines, {
      defaultQuestionType: sheetHint || "MULTIPLE_CHOICE",
      sourceLabelOverride: options?.sheetName ? `${options.sheetName}` : undefined,
    });
    return {
      success: !parsedText.fatalError,
      fileType,
      questions: parsedText.questions.map((q, i) => ({
        ...q,
        index: (options?.startIndex ?? 0) + i + 1,
      })),
      warnings: parsedText.warnings,
      fatalError: parsedText.fatalError,
    };
  }

  if (rows.length < 2) {
    return {
      success: false,
      fileType,
      questions: [],
      warnings: [],
      fatalError:
        "File bảng tính không có dữ liệu câu hỏi (cần ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu).",
    };
  }

  // Trường hợp Sheet / Bảng chuyên Matching (cột Từ | Định nghĩa)
  if (hasMatchingCols && colMap.A === undefined) {
    const dataRows = rows.slice(1);
    const pairs: MatchingPairItem[] = [];
    let promptText = "";
    const explanations: string[] = [];

    dataRows.forEach((cells, idx) => {
      const l = (cells[colMap.left!] || "").trim();
      const r = (cells[colMap.right!] || "").trim();
      const qPrompt =
        colMap.question !== undefined ? (cells[colMap.question] || "").trim() : "";
      const exp =
        colMap.explanation !== undefined
          ? (cells[colMap.explanation] || "").trim()
          : "";
      if (qPrompt && !promptText) promptText = qPrompt;
      if (exp) explanations.push(exp);
      if (l || r) {
        pairs.push({ id: `p${idx + 1}`, left: l, right: r });
      }
    });

    if (pairs.length > MAX_QUESTIONS_PER_FILE) {
      return {
        success: false,
        fileType,
        questions: [],
        warnings: [],
        fatalError: `Phần Matching có ${pairs.length} cặp, vượt quá giới hạn tối đa ${MAX_QUESTIONS_PER_FILE}.`,
      };
    }

    const q = validateParsedQuestion({
      index: (options?.startIndex ?? 0) + 1,
      sourceLabel: options?.sheetName || "Phần Matching",
      questionType: "MATCHING",
      content: promptText || "Match each term with the correct definition.",
      choices: [],
      correctOption: null,
      matchingPairs: pairs,
      explanation: explanations.join("\n").trim(),
    });
    return { success: true, fileType, questions: [q], warnings: [] };
  }

  // Trường hợp Sheet chuyên Tự luận
  if (hasEssayCols) {
    const dataRows = rows.slice(1);
    if (dataRows.length > MAX_QUESTIONS_PER_FILE) {
      return {
        success: false,
        fileType,
        questions: [],
        warnings: [],
        fatalError: `File chứa ${dataRows.length} câu hỏi, vượt quá giới hạn tối đa ${MAX_QUESTIONS_PER_FILE} câu mỗi đề.`,
      };
    }
    const questions = dataRows.map((cells, idx) => {
      const rowNum = idx + 2;
      const prefix = options?.sheetName ? `${options.sheetName} - ` : "";
      const sourceLabel = `${prefix}Dòng ${rowNum}`;
      const qText = cells[colMap.question!] || "";
      const subtype =
        (colMap.subtype !== undefined
          ? resolveEssaySubtype(cells[colMap.subtype] || "")
          : undefined) || "EN_TO_VI";
      const hint = colMap.hint !== undefined ? cells[colMap.hint] || "" : "";
      const sampleAns =
        (colMap.sampleAnswer !== undefined
          ? cells[colMap.sampleAnswer]
          : undefined) ||
        (colMap.correct !== undefined ? cells[colMap.correct] : "") ||
        "";
      const acceptableRaw =
        colMap.acceptable !== undefined ? cells[colMap.acceptable] || "" : "";
      const acceptable = acceptableRaw
        .split(/\s*[|;]\s*/)
        .map((x) => x.trim())
        .filter(Boolean);
      const explanation =
        colMap.explanation !== undefined ? cells[colMap.explanation] || "" : "";

      return validateParsedQuestion({
        index: (options?.startIndex ?? 0) + idx + 1,
        sourceLabel,
        questionType: "ESSAY",
        essaySubtype: subtype,
        essayPromptHint: hint.trim() || undefined,
        essaySampleAnswer: sampleAns.trim() || undefined,
        essayAcceptableAnswers: acceptable.length > 0 ? acceptable : undefined,
        content: qText,
        choices: [],
        correctOption: null,
        explanation,
      });
    });

    return { success: true, fileType, questions, warnings: [] };
  }

  // Trường hợp bảng tổng hợp (có thể chứa Trắc nghiệm, Nghe, Tự luận, Matching nhờ cột Phần/Loại)
  if (!hasMixedOrMcqCols) {
    const missingCols: string[] = [];
    if (colMap.question === undefined) missingCols.push("Câu hỏi");
    if (colMap.A === undefined) missingCols.push("A");
    if (colMap.B === undefined) missingCols.push("B");
    if (colMap.correct === undefined) missingCols.push("Đáp án đúng");

    return {
      success: false,
      fileType,
      questions: [],
      warnings: [],
      fatalError: `Thiếu cột bắt buộc trong file: ${missingCols.join(", ")}. Vui lòng tải file Excel mẫu để đúng tên cột (Câu hỏi, A, B, C, D, Đáp án đúng, Giải thích).`,
    };
  }

  const dataRows = rows.slice(1);
  if (dataRows.length > MAX_QUESTIONS_PER_FILE) {
    return {
      success: false,
      fileType,
      questions: [],
      warnings: [],
      fatalError: `File có ${dataRows.length} dòng câu hỏi, vượt quá giới hạn tối đa ${MAX_QUESTIONS_PER_FILE} câu mỗi lần upload.`,
    };
  }

  const questions: ParsedQuestion[] = [];
  let lastReadingPassage = "";
  let pendingMatchPairs: MatchingPairItem[] = [];
  let pendingMatchStem = "";
  let pendingMatchExp: string[] = [];
  let pendingMatchLabel = "";

  const flushMatching = () => {
    if (pendingMatchPairs.length === 0) return;
    questions.push(
      validateParsedQuestion({
        index: (options?.startIndex ?? 0) + questions.length + 1,
        sourceLabel: pendingMatchLabel || "Phần Matching",
        questionType: "MATCHING",
        content:
          pendingMatchStem || "Match each term with the correct definition.",
        choices: [],
        correctOption: null,
        matchingPairs: pendingMatchPairs,
        explanation: pendingMatchExp.join("\n").trim(),
      })
    );
    pendingMatchPairs = [];
    pendingMatchStem = "";
    pendingMatchExp = [];
    pendingMatchLabel = "";
  };

  dataRows.forEach((cells, idx) => {
    const excelRowNum = idx + 2;
    const prefix = options?.sheetName ? `${options.sheetName} - ` : "";
    const sourceLabel = `${prefix}Dòng ${excelRowNum} (Câu ${idx + 1})`;
    const sectionRes =
      colMap.section !== undefined
        ? resolveSectionKind(
            cells[colMap.section] || "",
            sheetHint || "MULTIPLE_CHOICE"
          )
        : { kind: sheetHint || ("MULTIPLE_CHOICE" as QuestionKind) };

    const qText = cells[colMap.question!] || "";
    const optA = cells[colMap.A!] || "";
    const optB = cells[colMap.B!] || "";
    const optC = colMap.C !== undefined ? cells[colMap.C] || "" : "";
    const optD = colMap.D !== undefined ? cells[colMap.D] || "" : "";
    const rawAns =
      (colMap.correct !== undefined ? cells[colMap.correct] : "") ||
      (colMap.sampleAnswer !== undefined ? cells[colMap.sampleAnswer] : "") ||
      "";
    const explanation =
      colMap.explanation !== undefined ? cells[colMap.explanation] || "" : "";

    if (sectionRes.kind === "MATCHING") {
      const leftVal =
        (colMap.left !== undefined ? cells[colMap.left] : "") || optA || qText;
      const rightVal =
        (colMap.right !== undefined ? cells[colMap.right] : "") || optB || rawAns;
      if (!pendingMatchLabel) pendingMatchLabel = sourceLabel;
      if (!pendingMatchStem && qText && colMap.left !== undefined) {
        pendingMatchStem = qText;
      } else if (!pendingMatchStem && qText && optA && optB) {
        pendingMatchStem = qText;
      }
      if (explanation) pendingMatchExp.push(explanation);
      if (leftVal.trim() || rightVal.trim()) {
        pendingMatchPairs.push({
          id: `p${pendingMatchPairs.length + 1}`,
          left: leftVal.trim(),
          right: rightVal.trim(),
        });
      }
      return;
    }

    flushMatching();

    if (sectionRes.kind === "ESSAY") {
      const subtype =
        (colMap.subtype !== undefined
          ? resolveEssaySubtype(cells[colMap.subtype] || "")
          : undefined) ||
        sectionRes.essaySubtype ||
        "EN_TO_VI";
      const hint = colMap.hint !== undefined ? cells[colMap.hint] || "" : "";
      const acceptableRaw =
        colMap.acceptable !== undefined ? cells[colMap.acceptable] || "" : "";
      const acceptable = acceptableRaw
        .split(/\s*[|;]\s*/)
        .map((x) => x.trim())
        .filter(Boolean);

      questions.push(
        validateParsedQuestion({
          index: (options?.startIndex ?? 0) + questions.length + 1,
          sourceLabel,
          questionType: "ESSAY",
          essaySubtype: subtype,
          essayPromptHint: hint.trim() || undefined,
          essaySampleAnswer: rawAns.trim() || undefined,
          essayAcceptableAnswers:
            acceptable.length > 0 ? acceptable : undefined,
          content: qText,
          choices: [],
          correctOption: null,
          explanation,
        })
      );
      return;
    }

    const choices: ParsedChoice[] = [];
    const pushIfPresent = (label: ChoiceLabel, value: string, required: boolean) => {
      if (value.trim() || required) {
        choices.push({ label, content: value.trim() });
      }
    };
    pushIfPresent("A", optA, true);
    pushIfPresent("B", optB, true);
    pushIfPresent("C", optC, false);
    pushIfPresent("D", optD, false);

    const parsedAns = normalizeCorrectOption(rawAns);
    let readingPassage: string | undefined;
    if (sectionRes.kind === "READING") {
      const cellPassage =
        (colMap.passage !== undefined ? cells[colMap.passage] : "") ||
        (colMap.hint !== undefined ? cells[colMap.hint] : "") ||
        "";
      if (cellPassage.trim()) {
        lastReadingPassage = cellPassage.trim();
      }
      if (lastReadingPassage) {
        readingPassage = lastReadingPassage;
      }
    }

    const validated = validateParsedQuestion({
      index: (options?.startIndex ?? 0) + questions.length + 1,
      sourceLabel,
      questionType: sectionRes.kind,
      readingPassage,
      content: qText,
      choices,
      correctOption: parsedAns.label,
      explanation,
    });

    if (parsedAns.error) {
      validated.errors = [`${sourceLabel}: ${parsedAns.error}`, ...validated.errors];
    }

    questions.push(validated);
  });

  flushMatching();

  return {
    success: true,
    fileType,
    questions,
    warnings: [],
  };
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  ext: "xlsx" | "csv"
): Promise<ParseResult> {
  try {
    if (ext === "csv") {
      if (buffer.length === 0 || buffer.includes(0x00)) {
        return {
          success: false,
          fileType: "csv",
          questions: [],
          warnings: [],
          fatalError: "Nội dung tệp không phải văn bản CSV hợp lệ.",
        };
      }
      const text = buffer.toString("utf8");
      const rows = parseCsvRows(text);
      return parseTableRows(rows, "csv");
    }

    if (
      buffer.length < 4 ||
      buffer[0] !== 0x50 ||
      buffer[1] !== 0x4b ||
      buffer[2] !== 0x03 ||
      buffer[3] !== 0x04
    ) {
      return {
        success: false,
        fileType: "xlsx",
        questions: [],
        warnings: [],
        fatalError:
          "File không đúng chuẩn Excel (.xlsx). Vui lòng kiểm tra lại định dạng trước khi tải lên.",
      };
    }

    const zipCheck = await validateZipBufferSafety(buffer);
    if (!zipCheck.ok) {
      return {
        success: false,
        fileType: ext,
        questions: [],
        warnings: [],
        fatalError: zipCheck.error,
      };
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    if (!workbook.worksheets || workbook.worksheets.length === 0) {
      return {
        success: false,
        fileType: "xlsx",
        questions: [],
        warnings: [],
        fatalError: "File Excel không có trang tính (sheet) nào.",
      };
    }

    const allQuestions: ParsedQuestion[] = [];
    const allWarnings: string[] = [];
    const MAX_XLSX_SCAN_ROWS = 5000;
    let totalScannedRows = 0;

    for (const sheet of workbook.worksheets) {
      if (
        totalScannedRows >= MAX_XLSX_SCAN_ROWS ||
        allQuestions.length > MAX_QUESTIONS_PER_FILE
      ) {
        break;
      }
      const rows: string[][] = [];
      sheet.eachRow({ includeEmpty: false }, (row) => {
        if (totalScannedRows >= MAX_XLSX_SCAN_ROWS) return;
        const maxCol = Math.min(Math.max(row.cellCount, 14), 30);
        const rowValues: string[] = [];
        for (let col = 1; col <= maxCol; col++) {
          rowValues.push(getCellString(row.getCell(col).value));
        }
        if (rowValues.some((v) => v.length > 0)) {
          totalScannedRows++;
          rows.push(rowValues);
        }
      });

      if (rows.length === 0) continue;

      const sheetRes = parseTableRows(rows, "xlsx", {
        sheetName: workbook.worksheets.length > 1 ? sheet.name : undefined,
        startIndex: allQuestions.length,
      });

      if (!sheetRes.success && workbook.worksheets.length === 1) {
        return sheetRes;
      }
      if (!sheetRes.success && sheetRes.fatalError) {
        allWarnings.push(`Sheet "${sheet.name}": ${sheetRes.fatalError}`);
        continue;
      }

      allQuestions.push(...sheetRes.questions);
      allWarnings.push(...sheetRes.warnings);
    }

    if (totalScannedRows >= MAX_XLSX_SCAN_ROWS && allQuestions.length === 0) {
      return {
        success: false,
        fileType: "xlsx",
        questions: [],
        warnings: allWarnings,
        fatalError: `File Excel vượt quá giới hạn tối đa ${MAX_XLSX_SCAN_ROWS} dòng dữ liệu.`,
      };
    }

    if (allQuestions.length === 0) {
      return {
        success: false,
        fileType: "xlsx",
        questions: [],
        warnings: allWarnings,
        fatalError:
          allWarnings[0] ||
          "Không đọc được câu hỏi nào từ các trang tính trong file Excel.",
      };
    }

    if (allQuestions.length > MAX_QUESTIONS_PER_FILE) {
      return {
        success: false,
        fileType: "xlsx",
        questions: [],
        warnings: allWarnings,
        fatalError: `Tổng số câu hỏi trong workbook (${allQuestions.length}) vượt quá giới hạn tối đa ${MAX_QUESTIONS_PER_FILE} câu.`,
      };
    }

    return {
      success: true,
      fileType: "xlsx",
      questions: allQuestions.map((q, i) => ({ ...q, index: i + 1 })),
      warnings: allWarnings,
    };
  } catch (err) {
    return {
      success: false,
      fileType: ext,
      questions: [],
      warnings: [],
      fatalError:
        err instanceof Error
          ? `Không thể đọc file ${ext.toUpperCase()}: ${err.message}`
          : `Không thể đọc file ${ext.toUpperCase()}. Vui lòng kiểm tra lại định dạng file.`,
    };
  }
}
