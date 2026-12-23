import { parseBuyerContact } from "./class-materials";

export function maskEmail(email: string | null | undefined): string {
  const val = (email || "").trim();
  if (!val) return "";
  const atIdx = val.indexOf("@");
  if (atIdx <= 0) return maskUsername(val);
  const local = val.slice(0, atIdx);
  const domain = val.slice(atIdx);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***${domain}`;
}

export function maskPhone(phone: string | null | undefined): string {
  const raw = (phone || "").trim();
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
  }
  if (digits.length > 1) {
    return `${digits.slice(0, 1)}***`;
  }
  return "***";
}

export function maskIp(ip: string | null | undefined): string {
  const val = (ip || "").trim();
  if (!val) return "";
  if (val.includes(",")) {
    return val
      .split(",")
      .map((part) => maskIp(part))
      .filter(Boolean)
      .join(", ");
  }
  if (val.includes(".")) {
    const parts = val.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.***.***`;
    }
  }
  if (val.includes(":")) {
    const parts = val.split(":").filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]}:${parts[1]}:***`;
    }
  }
  if (val.length <= 4) return "***";
  return `${val.slice(0, 2)}***${val.slice(-2)}`;
}

export function maskStudentCode(code: string | null | undefined): string {
  const val = (code || "").trim();
  if (!val) return "";
  // Không che tài khoản hệ thống / Admin
  if (/^(ADMIN|GV|TEACHER|GOOGLE_FORM|VERCEL_CRON)/i.test(val)) {
    return val;
  }
  if (STANDALONE_EMAIL_RE.test(val)) {
    return maskEmail(val);
  }
  if (STANDALONE_PHONE_RE.test(val)) {
    return maskPhone(val);
  }
  return maskUsername(val);
}

const STANDALONE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
const EMBEDDED_EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const STANDALONE_PHONE_RE = /^[\s+().-]*(?:\+?84|0)[\d\s().-]{7,13}\d[\s().-]*$/;

/**
 * Che ẩn danh an toàn cho vai khách (Bảng Phong Thần / Trang chủ):
 * tuyệt đối không lộ Gmail, ký tự @, tên miền, SĐT hay dãy MSV dài.
 */
export function sanitizeGuestDisplayName(raw: string | null | undefined): string {
  const val = (raw || "").trim();
  if (!val) return "Sinh viên Learn on FBU";
  if (STANDALONE_EMAIL_RE.test(val) || STANDALONE_PHONE_RE.test(val)) {
    return "Sinh viên Learn on FBU";
  }
  const safe = val
    .replace(EMBEDDED_EMAIL_RE, "Sinh viên")
    .replace(/(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)/g, "***")
    .replace(/(?<!\d)\d{7,12}(?!\d)/g, "***")
    .replace(/\s+/g, " ")
    .trim();
  if (!safe || safe.includes("@")) {
    return "Sinh viên Learn on FBU";
  }
  return safe;
}

/**
 * Che thật họ tên hiển thị khi bật chế độ che thông tin cá nhân:
 * - Giữ nguyên nhãn hệ thống ("Khách chờ thanh toán")
 * - Email / SĐT đơn lẻ được che theo đúng định dạng riêng
 * - Họ tên thật chỉ giữ tối đa ký tự đầu (VD: "Nguyễn Văn Hùng" -> "N*** ***", "Hùng" -> "H***")
 */
export function maskDisplayName(raw: string | null | undefined): string {
  const val = (raw || "").trim();
  if (!val) return "";
  if (val === "Khách chờ thanh toán") {
    return val;
  }
  if (STANDALONE_EMAIL_RE.test(val)) {
    return maskEmail(val);
  }
  if (STANDALONE_PHONE_RE.test(val)) {
    return maskPhone(val);
  }
  const words = val.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const firstChar = Array.from(words[0])[0] || "*";
  if (words.length === 1) {
    return `${firstChar}***`;
  }
  return `${firstChar}*** ***`;
}

/**
 * Che bớt Email, SĐT và địa chỉ IP nằm bên trong chuỗi chi tiết nhật ký.
 */
export function maskPiiInText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, (m) => maskEmail(m))
    .replace(/(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)/g, (m) => maskPhone(m))
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (m) => maskIp(m))
    .replace(/(?<!\d)\d{7,12}(?!\d)/g, (m) => maskStudentCode(m));
}

/**
 * Che bớt thông tin liên hệ (Email / SĐT / chuỗi kết hợp SĐT · Email) khi trả qua API công khai.
 */
export function maskContact(raw: string | null | undefined): string {
  const val = (raw || "").trim();
  if (!val || val === "Bổ sung sau thanh toán") return val;

  const parsed = parseBuyerContact(val);
  if (parsed.phone && parsed.email) {
    return `${maskPhone(parsed.phone)} · ${maskEmail(parsed.email)}`;
  }
  if (parsed.email) {
    return maskEmail(parsed.email);
  }
  if (parsed.phone) {
    return maskPhone(parsed.phone);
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
  if (val.length <= 7) {
    return `${val.slice(0, 1)}***${val.slice(-1)}`;
  }
  return `${val.slice(0, 2)}***${val.slice(-2)}`;
}
