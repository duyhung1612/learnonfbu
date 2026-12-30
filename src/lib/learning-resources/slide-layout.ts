import type {
  RenderedSlideBlock,
  SlideParagraph,
  SlideTextRun,
} from "./types";

const LIST_PREFIX_RE = /^(?:[-•–—*]|\d+[.)]|[A-Za-z][.)])$/;

function getParagraphPlainText(p: SlideParagraph): string {
  return p.runs.map((r) => r.text).join("").trim();
}

function collapseVerticalLetterNewlines(text: string): string {
  if (!text.includes("\n")) return text;
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const nonEmpty = lines.filter(Boolean);
  if (nonEmpty.length >= 4) {
    const shortCount = nonEmpty.filter((l) => Array.from(l).length <= 2).length;
    const avgLen =
      nonEmpty.reduce((sum, l) => sum + Array.from(l).length, 0) /
      nonEmpty.length;
    if (shortCount / nonEmpty.length >= 0.75 && avgLen <= 2.4) {
      return nonEmpty.join("");
    }
  }
  return text;
}

function normalizeParagraphRuns(runs: SlideTextRun[]): SlideTextRun[] {
  const cleaned: SlideTextRun[] = [];
  for (const run of runs) {
    const nextText = collapseVerticalLetterNewlines(run.text || "");
    if (!nextText) continue;
    const prev = cleaned[cleaned.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(run.bold) &&
      Boolean(prev.italic) === Boolean(run.italic)
    ) {
      prev.text += nextText;
    } else {
      cleaned.push({
        text: nextText,
        ...(run.bold ? { bold: true } : {}),
        ...(run.italic ? { italic: true } : {}),
      });
    }
  }
  return cleaned;
}

function isVerticalCharFragment(p: SlideParagraph): boolean {
  if (typeof p.bulletLevel === "number") return false;
  const plain = getParagraphPlainText(p);
  if (!plain) return false;
  if (LIST_PREFIX_RE.test(plain)) return false;
  return Array.from(plain).length <= 2;
}

/**
 * Chuẩn hóa đoạn văn bản slide:
 * - Gộp các đoạn bị PowerPoint bẻ dọc từng ký tự (VD text box quá hẹp hoặc chữ xoay dọc)
 *   thành câu ngang dễ đọc trên web & điện thoại.
 * - Giữ nguyên toàn bộ danh sách bullet, tiêu đề và đoạn văn bình thường.
 */
export function normalizeSlideParagraphs(
  paragraphs: SlideParagraph[]
): SlideParagraph[] {
  const preCleaned = paragraphs
    .map((p) => ({
      ...p,
      runs: normalizeParagraphRuns(p.runs),
    }))
    .filter((p) => getParagraphPlainText(p).length > 0);

  if (preCleaned.length < 4) return preCleaned;

  const out: SlideParagraph[] = [];
  let idx = 0;

  while (idx < preCleaned.length) {
    if (!isVerticalCharFragment(preCleaned[idx])) {
      out.push(preCleaned[idx]);
      idx += 1;
      continue;
    }

    let end = idx;
    while (end < preCleaned.length && isVerticalCharFragment(preCleaned[end])) {
      end += 1;
    }

    const slice = preCleaned.slice(idx, end);
    const totalChars = slice.reduce(
      (sum, p) => sum + Array.from(getParagraphPlainText(p)).length,
      0
    );
    const avgLen = totalChars / slice.length;

    if (slice.length >= 4 && avgLen <= 2.2) {
      const mergedRuns: SlideTextRun[] = [];
      for (const p of slice) {
        for (const r of p.runs) {
          const piece = r.text.replace(/\s+/g, " ");
          if (!piece.trim()) continue;
          const prev = mergedRuns[mergedRuns.length - 1];
          if (
            prev &&
            Boolean(prev.bold) === Boolean(r.bold) &&
            Boolean(prev.italic) === Boolean(r.italic)
          ) {
            prev.text += piece;
          } else {
            mergedRuns.push({
              text: piece,
              ...(r.bold ? { bold: true } : {}),
              ...(r.italic ? { italic: true } : {}),
            });
          }
        }
      }
      if (mergedRuns.length > 0) {
        out.push({
          ...slice[0],
          runs: mergedRuns,
        });
      }
    } else {
      out.push(...slice);
    }

    idx = end;
  }

  return out;
}

/**
 * Chuẩn hóa bảng trong slide: bỏ dòng/cột hoàn toàn trống và tính độ rộng tối thiểu
 * hợp lý cho từng cột để chữ trong ô KHÔNG BAO GIỜ bị ép dọc từng ký tự.
 */
export function normalizeSlideTableRows(rows: string[][]): {
  rows: string[][];
  colMinWidthsPx: number[];
} {
  const nonEmptyRows = rows
    .map((r) => r.map((cell) => collapseVerticalLetterNewlines(String(cell ?? "")).trim()))
    .filter((r) => r.some((cell) => cell.length > 0));

  if (nonEmptyRows.length === 0) {
    return { rows: [], colMinWidthsPx: [] };
  }

  const maxCols = Math.max(...nonEmptyRows.map((r) => r.length));
  const keepColIndices: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    if (nonEmptyRows.some((r) => (r[c] ?? "").length > 0)) {
      keepColIndices.push(c);
    }
  }

  const cleanedRows = nonEmptyRows.map((r) =>
    keepColIndices.map((c) => r[c] ?? "")
  );

  const colMinWidthsPx = keepColIndices.map((_, cIdx) => {
    let maxLen = 0;
    for (const r of cleanedRows) {
      const len = Array.from(r[cIdx] ?? "").length;
      if (len > maxLen) maxLen = len;
    }
    if (maxLen <= 5) return 72;
    if (maxLen <= 14) return 118;
    if (maxLen <= 28) return 156;
    return 192;
  });

  return { rows: cleanedRows, colMinWidthsPx };
}

export function normalizeSlideBlocksForDisplay(
  blocks: RenderedSlideBlock[]
): RenderedSlideBlock[] {
  const result: RenderedSlideBlock[] = [];
  for (const blk of blocks) {
    if (blk.type === "text") {
      const paragraphs = normalizeSlideParagraphs(blk.paragraphs);
      if (paragraphs.length > 0) {
        result.push({ ...blk, paragraphs });
      }
      continue;
    }
    if (blk.type === "table") {
      const { rows } = normalizeSlideTableRows(blk.rows);
      if (rows.length > 0) {
        result.push({ type: "table", rows });
      }
      continue;
    }
    result.push(blk);
  }
  return result;
}
