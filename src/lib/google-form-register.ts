import crypto from "crypto";
import { normalizeAdminMajorInput } from "@/lib/admin-user-shared";
import { IMPORT_USERNAME_RE } from "@/lib/admin-user-import";
import { normalizeUsername, normalizeVietnameseFullName } from "@/lib/auth/password";
import { isValidEmailFormat, normalizeOptionalEmail } from "@/lib/email";

export function safeCompareWebhookSecret(
  provided: string,
  expected: string
): boolean {
  if (!provided || !expected) return false;
  const hashA = crypto.createHash("sha256").update(provided).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function extractWebhookSecretFromHeaders(headers: Headers): string {
  const authHeader = (headers.get("authorization") || "").trim();
  if (authHeader.slice(0, 7).toLowerCase() === "bearer ") {
    return authHeader.slice(7).trim();
  }
  return (headers.get("x-webhook-secret") || "").trim();
}

export interface ParsedGoogleFormRegisterPayload {
  fullName: string;
  username: string;
  email: string;
  major: string | null;
  rawClassesText: string;
  sheetRow: number | null;
  submittedAt: string | null;
}

export type ParseGoogleFormRegisterResult =
  | { ok: true; data: ParsedGoogleFormRegisterPayload }
  | { ok: false; errors: string[] };

function pickFirstString(
  obj: Record<string, unknown>,
  keys: string[]
): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string") {
      return val;
    }
    if (typeof val === "number" || typeof val === "boolean") {
      return String(val);
    }
  }
  return "";
}

function pickClassesText(obj: Record<string, unknown>): string {
  const keys = [
    "classes",
    "englishClasses",
    "lopTiengAnh",
    "classCodes",
    "lop",
  ];
  for (const key of keys) {
    const val = obj[key];
    if (Array.isArray(val)) {
      const items = val
        .map((item) => (typeof item === "string" || typeof item === "number" ? String(item).trim() : ""))
        .filter(Boolean);
      if (items.length > 0) {
        return items.join(", ");
      }
    } else if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }
  return "";
}

export function parseGoogleFormRegisterPayload(
  raw: unknown
): ParseGoogleFormRegisterResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      errors: ["Dữ liệu gửi lên không đúng định dạng JSON đối tượng."],
    };
  }

  const obj = raw as Record<string, unknown>;
  const errors: string[] = [];

  const rawFullName = pickFirstString(obj, ["fullName", "hoTen", "full_name"]).slice(0, 120);
  const fullName = normalizeVietnameseFullName(rawFullName);
  if (!fullName || fullName.length < 2) {
    errors.push("Thiếu Họ tên hoặc Họ tên quá ngắn (tối thiểu 2 ký tự).");
  }

  const rawMssv = pickFirstString(obj, [
    "mssv",
    "studentCode",
    "username",
    "maSinhVien",
  ]).trim();
  let username = "";
  if (!rawMssv) {
    errors.push(
      fullName ? `Thiếu MSSV cho "${fullName}".` : "Thiếu MSSV / Tên đăng nhập."
    );
  } else {
    username = normalizeUsername(rawMssv);
    if (!IMPORT_USERNAME_RE.test(username)) {
      errors.push(
        `MSSV "${username}" không hợp lệ (chỉ gồm A-Z, 0-9, '.', '-' hoặc '_', dài 2–30 ký tự).`
      );
    }
  }

  const rawEmail = pickFirstString(obj, ["email", "gmail"]).trim();
  let email = "";
  if (!rawEmail) {
    errors.push("Thiếu Gmail để gửi mật khẩu tạm.");
  } else if (!isValidEmailFormat(rawEmail)) {
    errors.push(`Gmail "${rawEmail}" không đúng định dạng.`);
  } else {
    const normalizedEmail = normalizeOptionalEmail(rawEmail);
    if (!normalizedEmail) {
      errors.push(`Gmail "${rawEmail}" không hợp lệ.`);
    } else {
      email = normalizedEmail;
    }
  }

  const rawMajor = pickFirstString(obj, ["major", "nganhHoc", "nganh"]);
  const major = normalizeAdminMajorInput(rawMajor);

  const rawClassesText = pickClassesText(obj);
  if (!rawClassesText) {
    errors.push("Thiếu lớp tiếng Anh muốn chọn.");
  }

  const rawSheetRow = obj.sheetRow;
  const sheetRow =
    typeof rawSheetRow === "number" &&
    Number.isInteger(rawSheetRow) &&
    rawSheetRow > 0
      ? rawSheetRow
      : null;

  const submittedAtRaw =
    typeof obj.submittedAt === "string" ? obj.submittedAt.trim() : "";
  const submittedAt = submittedAtRaw ? submittedAtRaw.slice(0, 64) : null;

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      fullName,
      username,
      email,
      major,
      rawClassesText,
      sheetRow,
      submittedAt,
    },
  };
}
