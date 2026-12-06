import ExcelJS from "exceljs";
import { normalizeCorrectOption } from "./common";
import {
  ChoiceLabel,
  MAX_QUESTIONS_PER_FILE,
  ParsedChoice,
  ParseResult,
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
  question?: number;
  A?: number;
  B?: number;
  C?: number;
  D?: number;
  correct?: number;
  explanation?: number;
};

function mapHeaderColumns(headers: string[]): ColumnMap {
  const colMap: ColumnMap = {};

  headers.forEach((raw, idx) => {
    const norm = normalizeHeader(raw);
    if (!norm) return;

    if (
      colMap.question === undefined &&
      (norm === "cauhoi" || norm === "noidungcauhoi" || norm === "question")
    ) {
      colMap.question = idx;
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

function parseTableRows(
  rows: string[][],
  fileType: "xlsx" | "csv"
): ParseResult {
  if (rows.length < 2) {
    return {
      success: false,
      fileType,
      questions: [],
      warnings: [],
      fatalError:
        "File bảng tính không có dữ liệu câu hỏi (cần ít nhất 1 dòng tiêu đề và 1 dòng câu hỏi).",
    };
  }

  const headerRow = rows[0];
  const colMap = mapHeaderColumns(headerRow);
  const missingCols: string[] = [];
  if (colMap.question === undefined) missingCols.push("Câu hỏi");
  if (colMap.A === undefined) missingCols.push("A");
  if (colMap.B === undefined) missingCols.push("B");
  if (colMap.correct === undefined) missingCols.push("Đáp án đúng");

  if (missingCols.length > 0) {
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

  const questions = dataRows.map((cells, idx) => {
    const excelRowNum = idx + 2;
    const sourceLabel = `Dòng ${excelRowNum} (Câu ${idx + 1})`;
    const qText = cells[colMap.question!] || "";
    const optA = cells[colMap.A!] || "";
    const optB = cells[colMap.B!] || "";
    const optC = colMap.C !== undefined ? cells[colMap.C] || "" : "";
    const optD = colMap.D !== undefined ? cells[colMap.D] || "" : "";
    const rawAns = cells[colMap.correct!] || "";
    const explanation =
      colMap.explanation !== undefined ? cells[colMap.explanation] || "" : "";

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
    const validated = validateParsedQuestion({
      index: idx + 1,
      sourceLabel,
      content: qText,
      choices,
      correctOption: parsedAns.label,
      explanation,
    });

    if (parsedAns.error) {
      validated.errors = [`${sourceLabel}: ${parsedAns.error}`, ...validated.errors];
    }

    return validated;
  });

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
      const text = buffer.toString("utf8");
      const rows = parseCsvRows(text);
      return parseTableRows(rows, "csv");
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      return {
        success: false,
        fileType: "xlsx",
        questions: [],
        warnings: [],
        fatalError: "File Excel không có trang tính (sheet) nào.",
      };
    }

    const rows: string[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const maxCol = Math.max(row.cellCount, 7);
      const rowValues: string[] = [];
      for (let col = 1; col <= maxCol; col++) {
        rowValues.push(getCellString(row.getCell(col).value));
      }
      if (rowValues.some((v) => v.length > 0)) {
        rows.push(rowValues);
      }
    });

    return parseTableRows(rows, "xlsx");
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
