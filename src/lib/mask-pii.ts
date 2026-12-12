import { parseBuyerContact } from "./class-materials";

function maskSingleEmail(email: string): string {
  const atIdx = email.indexOf("@");
  if (atIdx <= 0) return email;
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***${domain}`;
}

function maskSinglePhone(phoneDigits: string): string {
  if (phoneDigits.length >= 7) {
    return `${phoneDigits.slice(0, 3)}***${phoneDigits.slice(-3)}`;
  }
  return `${phoneDigits.slice(0, 1)}***`;
}

/**
 * Che bớt thông tin liên hệ (Email / SĐT / chuỗi kết hợp SĐT · Email) khi trả qua API công khai.
 */
export function maskContact(raw: string | null | undefined): string {
  const val = (raw || "").trim();
  if (!val || val === "Bổ sung sau thanh toán") return val;

  const parsed = parseBuyerContact(val);
  if (parsed.phone && parsed.email) {
    return `${maskSinglePhone(parsed.phone)} · ${maskSingleEmail(parsed.email)}`;
  }
  if (parsed.email) {
    return maskSingleEmail(parsed.email);
  }
  if (parsed.phone) {
    return maskSinglePhone(parsed.phone);
  }

  if (val.length <= 4) {
    return `${val.slice(0, 1)}***`;
  }
  return `${val.slice(0, 2)}***${val.slice(-2)}`;
}

/**
 * Che bớt tên đăng nhập / MSSV trong các phản hồi công khai.
 */
export function maskUsername(raw: string | null | undefined): string {
  const val = (raw || "").trim();
  if (!val) return "";
  if (val.length <= 4) {
    return `${val.slice(0, 1)}***`;
  }
  return `${val.slice(0, 2)}***${val.slice(-2)}`;
}
