const EXCEL_FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Chống tấn công Excel Formula Injection (CSV/XLSX Injection):
 * thêm dấu nháy đơn (') vào đầu các chuỗi bắt đầu bằng =, +, -, @, tab hoặc xuống dòng
 * để Excel không bao giờ thực thi công thức từ dữ liệu người dùng nhập.
 */
export function sanitizeExcelCell<T>(value: T): T {
  if (typeof value !== "string") return value;
  if (EXCEL_FORMULA_PREFIX.test(value)) {
    return `'${value}` as unknown as T;
  }
  return value;
}

export function sanitizeExcelRow<T extends unknown[]>(row: T): T {
  return row.map((cell) => sanitizeExcelCell(cell)) as T;
}

export function sanitizeExcelRecord<T extends Record<string, unknown>>(
  record: T
): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = sanitizeExcelCell(v);
  }
  return out as T;
}
