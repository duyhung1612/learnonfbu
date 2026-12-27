import bcrypt from "bcryptjs";
import crypto from "crypto";

export {
  isStrongPassword,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
} from "./password-policy";

// 10 vòng bcrypt giữ độ an toàn chuẩn OWASP đồng thời giảm 4 lần CPU so với 12 vòng (tương thích 100% hash 12 vòng cũ khi verify)
const BCRYPT_ROUNDS = 10;

/**
 * Chuẩn hóa họ tên tiếng Việt: bỏ khoảng trắng thừa, viết hoa chữ cái đầu mỗi từ,
 * đồng thời giữ nguyên các từ viết hoa toàn bộ chủ đích (ví dụ "QA", "FBU").
 */
export function normalizeVietnameseFullName(fullName: string): string {
  return fullName
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      if (
        word.length >= 2 &&
        word === word.toLocaleUpperCase("vi-VN") &&
        /[A-ZĐÀ-Ỹ]/i.test(word)
      ) {
        return word;
      }
      const lower = word.toLocaleLowerCase("vi-VN");
      return lower.charAt(0).toLocaleUpperCase("vi-VN") + lower.slice(1);
    })
    .join(" ");
}

/**
 * Kiểm tra họ và tên có phải tên người hợp lệ (không nhận SĐT, Gmail/email, link hay chuỗi chỉ chứa số).
 */
export function validateRealVietnameseFullName(
  raw: string | null | undefined
): string | null {
  const clean = (raw || "").trim().replace(/\s+/g, " ");
  if (!clean || clean.length < 2) {
    return "Họ và tên phải có ít nhất 2 ký tự.";
  }
  if (clean.length > 100) {
    return "Họ và tên tối đa 100 ký tự.";
  }
  if (/@/.test(clean) || /^[^\s@]+\.[a-z]{2,}$/i.test(clean) || /(?:https?:\/\/|www\.)/i.test(clean)) {
    return "Họ và tên không được nhập địa chỉ Gmail / email hoặc đường dẫn.";
  }
  const strippedDigits = clean.replace(/[\s.+()-]/g, "");
  if (/^\d{5,}$/.test(strippedDigits)) {
    return "Họ và tên không được chỉ nhập số điện thoại hoặc dãy chữ số.";
  }
  if (!/[A-Za-zÀ-ỹĐđ]/.test(clean)) {
    return "Họ và tên phải chứa chữ cái hợp lệ.";
  }
  return null;
}

/**
 * Tách các từ chỉ gồm chữ cái từ họ và tên.
 * Ưu tiên bỏ phần ghi chú trong ngoặc `()`, `[]`, `{}` nếu bên ngoài vẫn còn chữ;
 * đồng thời loại bỏ dấu ngoặc và ký tự đặc biệt để không xuất hiện trên avatar.
 */
export function extractNameLetterWords(fullName: string): string[] {
  const normalized = fullName.normalize("NFC").trim();
  if (!normalized) return [];
  let withoutBrackets = normalized;
  for (let i = 0; i < 4; i++) {
    const next = withoutBrackets
      .replace(/\([^()]*\)/g, " ")
      .replace(/\[[^[\]]*\]/g, " ")
      .replace(/\{[^{}]*\}/g, " ");
    if (next === withoutBrackets) break;
    withoutBrackets = next;
  }
  const outerWords = withoutBrackets.match(/[\p{L}\p{M}]+/gu);
  if (outerWords && outerWords.length > 0) {
    return outerWords;
  }
  return normalized.match(/[\p{L}\p{M}]+/gu) ?? [];
}

/**
 * Lấy 2 chữ cái viết tắt từ họ và tên (chữ đầu từ đầu tiên + chữ đầu từ cuối cùng).
 * Chỉ lấy chữ cái, bỏ qua dấu ngoặc/ký tự đặc biệt và phần ghi chú trong ngoặc nếu còn tên bên ngoài.
 * Ví dụ: "Test QA" -> "TQ", "Nguyễn Duy Hưng" -> "NH", "ND Hưng (QTV)" -> "NH".
 */
export function getInitials(fullName: string): string {
  const parts = extractNameLetterWords(fullName);
  if (parts.length === 0) return "U";
  if (parts.length === 1) {
    return Array.from(parts[0]).slice(0, 2).join("").toUpperCase();
  }
  const first = Array.from(parts[0])[0] ?? "";
  const last = Array.from(parts[parts.length - 1])[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

/**
 * Sinh mật khẩu tạm ngẫu nhiên an toàn (luôn >= 10 ký tự gồm chữ hoa, chữ thường, số;
 * tránh ký tự dễ nhầm 0/O/1/I/l) mỗi khi tạo mới hoặc admin cấp lại mật khẩu.
 */
export function generateRandomTempPassword(length = 10): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const letterCount = Math.max(4, length - 6);
  const bytes = crypto.randomBytes(letterCount + 3);
  let letterPart = "";
  for (let i = 0; i < letterCount; i++) {
    letterPart += letters[bytes[i] % letters.length];
  }
  let digitPart = "";
  for (let i = 0; i < 3; i++) {
    digitPart += digits[bytes[letterCount + i] % digits.length];
  }
  return `Fbu@${letterPart}${digitPart}`;
}

/**
 * Chuẩn hóa tên đăng nhập (MSSV / mã GV): chuyển chữ số/chữ cái full-width về ASCII,
 * xóa khoảng trắng đầu cuối và khoảng trắng thừa.
 */
export function normalizeUsername(username: string): string {
  return username
    .replace(/[\uFF01-\uFF5E]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    )
    .replace(/\u3000/g, " ")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/**
 * Sinh mã chia sẻ bài kiểm tra ngắn gọn, dễ đọc (tránh ký tự dễ nhầm 0/O/1/I).
 */
export function generateShareCode(length = 8): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}
