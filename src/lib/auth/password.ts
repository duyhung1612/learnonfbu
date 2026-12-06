import bcrypt from "bcryptjs";
import crypto from "crypto";

const BCRYPT_ROUNDS = 10;

/**
 * Chuẩn hóa họ tên tiếng Việt: bỏ khoảng trắng thừa và viết hoa chữ cái đầu mỗi từ (Title Case).
 * Ví dụ: "  lê   gia  huy " -> "Lê Gia Huy"
 */
export function normalizeVietnameseFullName(fullName: string): string {
  return fullName
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLocaleLowerCase("vi-VN");
      return lower.charAt(0).toLocaleUpperCase("vi-VN") + lower.slice(1);
    })
    .join(" ");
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
