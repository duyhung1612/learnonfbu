import bcrypt from "bcryptjs";
import crypto from "crypto";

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
 * Lấy 2 chữ cái viết tắt từ họ và tên (chữ đầu từ đầu tiên + chữ đầu từ cuối cùng).
 * Ví dụ: "Test QA" -> "TQ", "Nguyễn Duy Hưng" -> "NH".
 */
export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const STRONG_PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,100}$/;
export const STRONG_PASSWORD_MESSAGE =
  "Mật khẩu phải có ít nhất 8 ký tự, bao gồm cả chữ cái và chữ số.";

export function isStrongPassword(password: string): boolean {
  return STRONG_PASSWORD_REGEX.test(password);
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
 * Chuẩn hóa họ tên tiếng Việt thành mật khẩu mặc định:
 * viết liền, không dấu, không khoảng trắng, chuyển đ/Đ -> d/D.
 * Ví dụ: "Nguyễn Văn A" -> "NguyenVanA"
 */
export function generateDefaultPassword(fullName: string): string {
  const normalized = fullName
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "");

  return normalized || "FbuUser123";
}

/**
 * Chuẩn hóa tên đăng nhập (MSSV / mã GV): xóa khoảng trắng đầu cuối và khoảng trắng thừa.
 */
export function normalizeUsername(username: string): string {
  return username.trim().replace(/\s+/g, "").toUpperCase();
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
