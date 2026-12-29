import ExcelJS from "exceljs";
import { validateZipBufferSafety } from "@/lib/parsers/zip-safety";
import { isZipMagicBytes } from "@/lib/parsers/file-signatures";
import {
  MAX_XLSX_COLS_PER_SHEET,
  MAX_XLSX_ROWS_PER_SHEET,
  MAX_XLSX_SHEETS,
  type RenderedSpreadsheetCell,
  type RenderedSpreadsheetMerge,
  type RenderedSpreadsheetSheet,
  type RenderedSpreadsheetWorkbook,
} from "./types";

function parseArgbToHex(argb: unknown): string | undefined {
  if (typeof argb !== "string") return undefined;
  const clean = argb.trim().toUpperCase();
  if (/^[0-9A-F]{8}$/.test(clean)) {
    // Bỏ qua nền trắng hoặc trong suốt
    const alpha = clean.slice(0, 2);
    const rgb = clean.slice(2);
    if (alpha === "00" || rgb === "FFFFFF" || rgb === "000000") return undefined;
    return `#${rgb}`;
  }
  if (/^[0-9A-F]{6}$/.test(clean) && clean !== "FFFFFF") {
    return `#${clean}`;
  }
  return undefined;
}

function formatCellValue(cell: ExcelJS.Cell): { text: string; isNum: boolean } {
  const val = cell.value;
  if (val === null || val === undefined) return { text: "", isNum: false };

  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { text: "", isNum: false };
    const numFmt = typeof cell.numFmt === "string" ? cell.numFmt : "";
    if (numFmt.includes("%")) {
      return { text: `${Number((val * 100).toFixed(2))}%`, isNum: true };
    }
    return {
      text: Number.isInteger(val)
        ? val.toLocaleString("vi-VN")
        : val.toLocaleString("vi-VN", { maximumFractionDigits: 4 }),
      isNum: true,
    };
  }

  if (typeof val === "boolean") {
    return { text: val ? "TRUE" : "FALSE", isNum: false };
  }

  if (val instanceof Date) {
    return {
      text: val.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
      isNum: false,
    };
  }

  if (typeof val === "string") {
    return { text: val, isNum: false };
  }

  if (typeof val === "object") {
    if ("richText" in val && Array.isArray(val.richText)) {
      return {
        text: val.richText.map((part) => part.text || "").join(""),
        isNum: false,
      };
    }
    if ("text" in val && typeof val.text === "string") {
      return { text: val.text, isNum: false };
    }
    if ("result" in val) {
      const res = val.result;
      if (res === null || res === undefined) return { text: "", isNum: false };
      if (typeof res === "number" && Number.isFinite(res)) {
        const numFmt = typeof cell.numFmt === "string" ? cell.numFmt : "";
        if (numFmt.includes("%")) {
          return { text: `${Number((res * 100).toFixed(2))}%`, isNum: true };
        }
        return {
          text: Number.isInteger(res)
            ? res.toLocaleString("vi-VN")
            : res.toLocaleString("vi-VN", { maximumFractionDigits: 4 }),
          isNum: true,
        };
      }
      if (res instanceof Date) {
        return {
          text: res.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
          isNum: false,
        };
      }
      if (typeof res === "object" && "error" in res) {
        return { text: String((res as { error: unknown }).error ?? ""), isNum: false };
      }
      return { text: String(res), isNum: false };
    }
  }

  return { text: String(val), isNum: false };
}

function parseExcelRangeToMerge(
  range: string,
  maxRows: number,
  maxCols: number
): RenderedSpreadsheetMerge | null {
  const m = range.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i);
  if (!m) return null;
  const colToIdx = (letters: string) => {
    let idx = 0;
    const upper = letters.toUpperCase();
    for (let i = 0; i < upper.length; i++) {
      idx = idx * 26 + (upper.charCodeAt(i) - 64);
    }
    return idx - 1;
  };
  const c1 = colToIdx(m[1]);
  const r1 = Number(m[2]) - 1;
  const c2 = colToIdx(m[3]);
  const r2 = Number(m[4]) - 1;
  if (r1 >= maxRows || c1 >= maxCols) return null;
  return {
    r1,
    c1,
    r2: Math.min(r2, maxRows - 1),
    c2: Math.min(c2, maxCols - 1),
  };
}

export async function convertXlsxBufferToWorkbook(
  buffer: Buffer
): Promise<
  { ok: true; workbook: RenderedSpreadsheetWorkbook } | { ok: false; error: string }
> {
  if (!isZipMagicBytes(buffer)) {
    return {
      ok: false,
      error: "Nội dung tệp không phải file Excel (.xlsx) hợp lệ.",
    };
  }

  const zipCheck = await validateZipBufferSafety(buffer);
  if (!zipCheck.ok) {
    return { ok: false, error: zipCheck.error };
  }

  if (!zipCheck.zip.file("xl/workbook.xml")) {
    return {
      ok: false,
      error:
        "Tệp .xlsx không chứa cấu trúc Excel chuẩn (thiếu xl/workbook.xml). Vui lòng kiểm tra lại file.",
    };
  }

  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Không thể đọc file Excel (.xlsx): ${err.message}`
          : "Không thể đọc file Excel (.xlsx). Vui lòng kiểm tra lại file.",
    };
  }

  if (!wb.worksheets || wb.worksheets.length === 0) {
    return {
      ok: false,
      error: "File Excel không có trang tính (sheet) nào.",
    };
  }

  const warnings: string[] = [];
  const sheetsToProcess = wb.worksheets.slice(0, MAX_XLSX_SHEETS);
  if (wb.worksheets.length > MAX_XLSX_SHEETS) {
    warnings.push(
      `File Excel có ${wb.worksheets.length} sheet — hệ thống hiển thị ${MAX_XLSX_SHEETS} sheet đầu tiên để đảm bảo tải nhanh.`
    );
  }

  const sheets: RenderedSpreadsheetSheet[] = [];
  for (let sIdx = 0; sIdx < sheetsToProcess.length; sIdx++) {
    const ws = sheetsToProcess[sIdx];
    const totalRowsInFile = ws.rowCount;
    const totalColsInFile = ws.columnCount;
    const rowCount = Math.min(Math.max(totalRowsInFile, 0), MAX_XLSX_ROWS_PER_SHEET);
    const colCount = Math.min(Math.max(totalColsInFile, 0), MAX_XLSX_COLS_PER_SHEET);
    const truncated =
      totalRowsInFile > MAX_XLSX_ROWS_PER_SHEET ||
      totalColsInFile > MAX_XLSX_COLS_PER_SHEET;

    if (truncated) {
      warnings.push(
        `Sheet "${ws.name}" lớn hơn ${MAX_XLSX_ROWS_PER_SHEET} dòng × ${MAX_XLSX_COLS_PER_SHEET} cột nên đã rút gọn hiển thị trên web (giảng viên vẫn tải được file gốc đầy đủ).`
      );
    }

    const colWidths: number[] = [];
    for (let c = 1; c <= colCount; c++) {
      const w = ws.getColumn(c).width;
      colWidths.push(
        typeof w === "number" && Number.isFinite(w)
          ? Math.min(340, Math.max(76, Math.round(w * 7.5)))
          : 120
      );
    }

    const mergesRaw: string[] =
      (ws.model as { merges?: string[] } | undefined)?.merges ?? [];
    const merges: RenderedSpreadsheetMerge[] = [];
    for (const mr of mergesRaw) {
      const parsed = parseExcelRangeToMerge(mr, rowCount, colCount);
      if (parsed && (parsed.r2 > parsed.r1 || parsed.c2 > parsed.c1)) {
        merges.push(parsed);
      }
    }

    const rows: Array<Array<RenderedSpreadsheetCell | null>> = [];
    for (let r = 1; r <= rowCount; r++) {
      const row = ws.getRow(r);
      const outRow: Array<RenderedSpreadsheetCell | null> = [];
      for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        const { text, isNum } = formatCellValue(cell);
        const fill = cell.fill as { type?: string; fgColor?: { argb?: string } } | undefined;
        const bg = fill?.type === "pattern" ? parseArgbToHex(fill.fgColor?.argb) : undefined;
        const fg = parseArgbToHex(cell.font?.color?.argb);
        const alignRaw = cell.alignment?.horizontal;
        const align: "l" | "c" | "r" | undefined =
          alignRaw === "center"
            ? "c"
            : alignRaw === "right"
            ? "r"
            : alignRaw === "left"
            ? "l"
            : undefined;

        if (!text && !bg) {
          outRow.push(null);
          continue;
        }

        outRow.push({
          v: text,
          ...(cell.font?.bold ? { b: true } : {}),
          ...(cell.font?.italic ? { i: true } : {}),
          ...(align ? { a: align } : {}),
          ...(isNum ? { num: true } : {}),
          ...(bg ? { bg } : {}),
          ...(fg ? { fg } : {}),
        });
      }
      rows.push(outRow);
    }

    sheets.push({
      index: sIdx,
      name: ws.name || `Sheet ${sIdx + 1}`,
      rowCount,
      colCount,
      totalRowsInFile,
      totalColsInFile,
      truncated,
      colWidths,
      merges,
      rows,
    });
  }

  return {
    ok: true,
    workbook: {
      version: 1,
      kind: "XLSX_PRACTICE",
      sheetCount: sheets.length,
      sheets,
      warnings,
    },
  };
}
