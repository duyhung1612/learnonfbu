export type LearningResourceKindValue = "PPTX_LECTURE" | "XLSX_PRACTICE";
export type LearningResourceStatusValue = "DRAFT" | "PUBLISHED" | "CLOSED";

export function getLearningResourceStatusLabel(
  status: LearningResourceStatusValue
): string {
  if (status === "DRAFT") return "Bản nháp";
  if (status === "CLOSED") return "Đang đóng";
  return "Đang xuất bản";
}

export interface SlideTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

export interface SlideParagraph {
  runs: SlideTextRun[];
  bulletLevel?: number;
  isHeading?: boolean;
  align?: "l" | "c" | "r";
}

export type RenderedSlideBlock =
  | {
      type: "text";
      role: "title" | "subtitle" | "body";
      paragraphs: SlideParagraph[];
    }
  | {
      type: "table";
      rows: string[][];
    }
  | {
      type: "image";
      /** ID bản ghi ảnh nội bộ (lưu file ảnh thật trên Google Drive, không nhúng base64 lớn vào DB) */
      assetId?: string;
      /** Chỉ dùng cho ảnh rất nhỏ (<= 4 KB) hoặc bản cũ trước khi chuyển sang Drive */
      dataUrl?: string;
      alt: string;
    }
  | {
      type: "notice";
      message: string;
    };

export interface RenderedSlide {
  index: number;
  number: number;
  title: string;
  backgroundHex: string | null;
  blocks: RenderedSlideBlock[];
  notes: string | null;
}

export interface RenderedSlideDeck {
  version: 1;
  kind: "PPTX_LECTURE";
  aspectRatio: "16:9" | "4:3";
  slideCount: number;
  slides: RenderedSlide[];
  warnings: string[];
}

export interface RenderedSpreadsheetCell {
  v: string;
  b?: boolean;
  i?: boolean;
  a?: "l" | "c" | "r";
  num?: boolean;
  bg?: string;
  fg?: string;
}

export interface RenderedSpreadsheetMerge {
  r1: number; // 0-indexed row
  c1: number; // 0-indexed col
  r2: number;
  c2: number;
}

export interface RenderedSpreadsheetSheet {
  index: number;
  name: string;
  rowCount: number;
  colCount: number;
  totalRowsInFile: number;
  totalColsInFile: number;
  truncated: boolean;
  colWidths: number[];
  merges: RenderedSpreadsheetMerge[];
  rows: Array<Array<RenderedSpreadsheetCell | null>>;
}

export interface RenderedSpreadsheetWorkbook {
  version: 1;
  kind: "XLSX_PRACTICE";
  sheetCount: number;
  sheets: RenderedSpreadsheetSheet[];
  warnings: string[];
}

export type RenderedLearningResourceContent =
  | RenderedSlideDeck
  | RenderedSpreadsheetWorkbook;

export const MAX_LEARNING_RESOURCE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_PPTX_SLIDES = 150;
export const MAX_XLSX_SHEETS = 30;
export const MAX_XLSX_ROWS_PER_SHEET = 500;
export const MAX_XLSX_COLS_PER_SHEET = 40;
export const MAX_INLINE_IMAGE_BYTES = 4 * 1024; // Chỉ giữ inline cho icon siêu nhỏ <= 4 KB
export const MAX_TOTAL_INLINE_IMAGES_BYTES = 32 * 1024; // Trần tổng inline <= 32 KB/bài để không phình Database
export const MAX_EXTERNAL_SLIDE_IMAGE_BYTES = 2 * 1024 * 1024; // Ảnh slide lưu trên Google Drive tối đa 2 MB/ảnh
export const MAX_EXTERNAL_SLIDE_IMAGES_PER_DECK = 30; // Tối đa 30 ảnh duy nhất sau khử trùng SHA-256
export const MAX_TOTAL_EXTERNAL_SLIDE_IMAGES_BYTES = 15 * 1024 * 1024; // Tổng dung lượng ảnh slide tối đa 15 MB/bài

export function getLearningResourceKindLabel(kind: LearningResourceKindValue): string {
  return kind === "PPTX_LECTURE" ? "Bài giảng PowerPoint" : "Bài thực hành Excel";
}

export function getLearningResourceShortLabel(kind: LearningResourceKindValue): string {
  return kind === "PPTX_LECTURE" ? "PowerPoint" : "Excel";
}

export function getLearningResourceUnitLabel(kind: LearningResourceKindValue): string {
  return kind === "PPTX_LECTURE" ? "slide" : "sheet";
}

export function formatWatchDuration(seconds: number | null | undefined): string {
  const safe =
    typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
      ? Math.round(seconds)
      : 0;
  if (safe === 0) return "0 giây";
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}g ${mins}p ${secs}s`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins}p ${secs}s` : `${mins} phút`;
  }
  return `${secs} giây`;
}

export function validateLearningResourceFilename(
  filename: string,
  expectedKind: LearningResourceKindValue
): { ok: true; ext: string } | { ok: false; error: string } {
  const lower = filename.trim().toLowerCase();
  const dot = lower.lastIndexOf(".");
  const ext = dot === -1 ? "" : lower.slice(dot + 1);

  if (expectedKind === "PPTX_LECTURE") {
    if (ext === "pptx") return { ok: true, ext };
    if (ext === "ppt") {
      return {
        ok: false,
        error:
          'Định dạng .ppt cũ chưa được hỗ trợ. Vui lòng mở bằng PowerPoint và chọn "Save As" sang .pptx.',
      };
    }
    if (ext === "docx" || ext === "doc" || ext === "pdf") {
      return {
        ok: false,
        error: `Mục "Bài giảng PowerPoint" chỉ nhận file .pptx. File .${ext} dùng cho mục "Bộ câu hỏi Word/PDF".`,
      };
    }
    if (ext === "xlsx" || ext === "xls" || ext === "csv") {
      return {
        ok: false,
        error: `Mục "Bài giảng PowerPoint" chỉ nhận file .pptx. File .${ext} dùng cho mục "Bài thực hành Excel".`,
      };
    }
    return {
      ok: false,
      error: `Mục "Bài giảng PowerPoint" chỉ nhận định dạng .pptx (bạn đang chọn file .${ext || "không rõ"}).`,
    };
  }

  // XLSX_PRACTICE
  if (ext === "xlsx") return { ok: true, ext };
  if (ext === "xls" || ext === "csv") {
    return {
      ok: false,
      error: `Mục "Bài thực hành Excel" chỉ nhận file Excel .xlsx (vui lòng mở file .${ext} bằng Excel và lưu thành .xlsx).`,
    };
  }
  if (ext === "docx" || ext === "doc" || ext === "pdf") {
    return {
      ok: false,
      error: `Mục "Bài thực hành Excel" chỉ nhận file .xlsx. File .${ext} dùng cho mục "Bộ câu hỏi Word/PDF".`,
    };
  }
  if (ext === "pptx" || ext === "ppt") {
    return {
      ok: false,
      error: `Mục "Bài thực hành Excel" chỉ nhận file .xlsx. File .${ext} dùng cho mục "Bài giảng PowerPoint".`,
    };
  }
  return {
    ok: false,
    error: `Mục "Bài thực hành Excel" chỉ nhận định dạng .xlsx (bạn đang chọn file .${ext || "không rõ"}).`,
  };
}
