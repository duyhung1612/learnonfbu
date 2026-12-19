export const VIETNAM_TIMEZONE = "Asia/Ho_Chi_Minh";

const VN_PARTS_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: VIETNAM_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function getVnParts(input: Date | string): Record<string, string> | null {
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return null;
  const parts: Record<string, string> = {};
  for (const p of VN_PARTS_FORMATTER.formatToParts(dt)) {
    if (p.type !== "literal") {
      parts[p.type] = p.value;
    }
  }
  if (parts.hour === "24") parts.hour = "00";
  return parts;
}

/**
 * Định dạng ngày giờ theo đúng múi giờ Việt Nam (UTC+7): HH:mm:ss DD/MM/YYYY
 */
export function formatVietnamDateTime(input: Date | string): string {
  const p = getVnParts(input);
  if (!p) return "—";
  return `${p.hour}:${p.minute}:${p.second} ${p.day}/${p.month}/${p.year}`;
}

/**
 * Định dạng ngày giờ dễ đọc theo giờ Việt Nam (UTC+7): "15 giờ ngày 29/12/2026"
 */
export function formatVietnamDateTimeReadable(input: Date | string): string {
  const p = getVnParts(input);
  if (!p) return "—";
  const day = Number(p.day);
  const month = Number(p.month);
  if (p.minute === "00") {
    return `${Number(p.hour)} giờ ngày ${day}/${month}/${p.year}`;
  }
  return `${p.hour}:${p.minute} ngày ${day}/${month}/${p.year}`;
}

/**
 * Định dạng chỉ ngày theo múi giờ Việt Nam (UTC+7): DD/MM/YYYY
 */
export function formatVietnamDateOnly(input: Date | string): string {
  const p = getVnParts(input);
  if (!p) return "—";
  return `${p.day}/${p.month}/${p.year}`;
}

/**
 * Chuyển Date/ISO sang chuỗi cho <input type="datetime-local"> theo giờ Việt Nam (YYYY-MM-DDTHH:mm)
 */
export function formatVietnamDatetimeLocalInput(input: Date | string): string {
  const p = getVnParts(input);
  if (!p) return "";
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * Quy đổi giá trị <input type="datetime-local"> (hiểu là giờ Việt Nam UTC+7) sang ISO UTC
 */
export function parseVietnamDatetimeLocalToIso(raw: string): string {
  const clean = raw.trim();
  if (!clean) return new Date().toISOString();
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(clean)) {
    return new Date(clean).toISOString();
  }
  const normalized = clean.length === 16 ? `${clean}:00` : clean;
  return new Date(`${normalized}+07:00`).toISOString();
}

/**
 * Đếm ngược thời gian còn lại tới mốc hết hạn (cập nhật từng giây)
 */
export function formatRemainingCountdownVi(
  endsAtMs: number,
  nowMs: number,
  options?: { hideTimeWhenMoreThanOneDay?: boolean }
): { expired: boolean; text: string; isUrgent?: boolean } {
  const diffMs = endsAtMs - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return { expired: true, text: "Đã hết hạn", isUrgent: false };
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  if (options?.hideTimeWhenMoreThanOneDay) {
    if (days > 1) {
      return { expired: false, text: `Còn ${days} ngày`, isUrgent: false };
    }
    if (days === 1) {
      return {
        expired: false,
        text: `Còn 1 ngày ${hh}:${mm}:${ss}`,
        isUrgent: true,
      };
    }
    return { expired: false, text: `Còn ${hh}:${mm}:${ss}`, isUrgent: true };
  }

  if (days > 0) {
    return {
      expired: false,
      text: `Còn ${days} ngày ${hh}:${mm}:${ss}`,
      isUrgent: days <= 1,
    };
  }
  return { expired: false, text: `Còn ${hh}:${mm}:${ss}`, isUrgent: true };
}
