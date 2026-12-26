import crypto from "crypto";
import { FBU_MAJOR_OPTIONS } from "@/lib/admin-user-shared";
import { normalizeImportKey } from "@/lib/admin-user-import";
import { normalizeVietnameseFullName } from "@/lib/auth/password";
import {
  isValidVietnamPhone,
  normalizeVietnamPhoneInput,
} from "@/lib/class-materials";
import { isValidEmailFormat, normalizeOptionalEmail } from "@/lib/email-utils";
import {
  COMMON_EMAIL_DOMAIN_TYPOS,
  detectEmailDomainTypo,
  formatGoogleFormErrorVi,
} from "./google-form-helpers";
export { COMMON_EMAIL_DOMAIN_TYPOS, detectEmailDomainTypo, formatGoogleFormErrorVi };

export const GOOGLE_FORM_MSSV_RE = /^\d{8,12}$/;

export const GOOGLE_FORM_ALLOWED_CLASS_CODES = new Set([
  "TA1",
  "TA2",
  "TA3",
  "CN01",
  "CN02",
  "CN-CNTT1",
  "TIN1",
  "TIN2",
]);

export const GOOGLE_FORM_ALLOWED_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "st.fbu.edu.vn",
  "fbu.edu.vn",
]);

const MAJOR_ALLOWLIST_ENTRIES: ReadonlyArray<{
  canonical: string;
  aliases: string[];
}> = [
  {
    canonical: "Công nghệ thông tin",
    aliases: ["cong nghe thong tin", "cntt", "it", "information technology"],
  },
  {
    canonical: "Tài chính - Ngân hàng",
    aliases: ["tai chinh ngan hang", "tai chinh - ngan hang", "tai chinh", "ngan hang", "tcnh"],
  },
  {
    canonical: "Kế toán",
    aliases: ["ke toan", "kt"],
  },
  {
    canonical: "Kiểm toán",
    aliases: ["kiem toan"],
  },
  {
    canonical: "Quản trị kinh doanh",
    aliases: ["quan tri kinh doanh", "qtkd"],
  },
  {
    canonical: "Kinh tế",
    aliases: ["kinh te"],
  },
  {
    canonical: "Luật kinh tế",
    aliases: ["luat kinh te"],
  },
  {
    canonical: "Ngôn ngữ Anh",
    aliases: ["ngon ngu anh", "nna"],
  },
  {
    canonical: "Ngôn ngữ Trung Quốc",
    aliases: ["ngon ngu trung quoc", "ngon ngu trung", "nntq"],
  },
  {
    canonical: "Logistics và Quản lý chuỗi cung ứng",
    aliases: [
      "logistics va quan ly chuoi cung ung",
      "logistics",
      "quan ly chuoi cung ung",
    ],
  },
  {
    canonical: "Khác",
    aliases: ["khac"],
  },
];

const MAJOR_ALIAS_MAP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const majorName of FBU_MAJOR_OPTIONS) {
    map.set(normalizeImportKey(majorName), majorName);
  }
  for (const entry of MAJOR_ALLOWLIST_ENTRIES) {
    map.set(normalizeImportKey(entry.canonical), entry.canonical);
    for (const alias of entry.aliases) {
      map.set(normalizeImportKey(alias), entry.canonical);
    }
  }
  return map;
})();

const SUSPICIOUS_LINK_OR_CODE_RE =
  /(https?:\/\/|www\.|javascript:|data:|vbscript:|<\/?\s*[a-z]|onerror\s*=|onload\s*=|onclick\s*=|alert\s*\(|eval\s*\(|document\.|window\.|select\s+.+\s+from|union\s+select|drop\s+table|\b(t\.me|zalo\.me|fb\.com|bit\.ly|tinyurl\.com)\b|\.[a-z]{2,10}(?:\/|$))/i;

const FORMULA_INJECTION_PREFIX_RE = /^[=+\-@]/;
const VALID_NAME_CHARS_RE = /^[\p{L}\s]+$/u;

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

export function validateSafeStudentFullName(raw: string): {
  ok: boolean;
  value: string;
  error?: string;
} {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return {
      ok: false,
      value: "",
      error: "Thiếu Họ tên sinh viên.",
    };
  }
  if (trimmed.length > 80) {
    return {
      ok: false,
      value: "",
      error: "Họ tên quá dài (tối đa 80 ký tự).",
    };
  }
  if (
    FORMULA_INJECTION_PREFIX_RE.test(trimmed) ||
    SUSPICIOUS_LINK_OR_CODE_RE.test(trimmed) ||
    /[<>{}[\]`\\/|;$^*_=~]/.test(trimmed)
  ) {
    return {
      ok: false,
      value: "",
      error: "Họ tên chứa link, ký tự đặc biệt hoặc mã không hợp lệ.",
    };
  }
  if (!VALID_NAME_CHARS_RE.test(trimmed)) {
    return {
      ok: false,
      value: "",
      error: "Họ tên chỉ được chứa chữ cái tiếng Việt/Latin và khoảng trắng.",
    };
  }
  const normalized = normalizeVietnameseFullName(trimmed);
  const words = normalized.split(" ").filter(Boolean);
  if (normalized.length < 3 || words.length < 2) {
    return {
      ok: false,
      value: "",
      error: "Họ tên phải gồm ít nhất 2 từ hợp lệ.",
    };
  }
  return { ok: true, value: normalized };
}

export function validateAllowedGoogleFormMajor(raw: string): {
  ok: boolean;
  value: string | null;
  error?: string;
} {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return {
      ok: false,
      value: null,
      error: "Thiếu Ngành học theo danh sách cho phép.",
    };
  }
  if (
    FORMULA_INJECTION_PREFIX_RE.test(trimmed) ||
    SUSPICIOUS_LINK_OR_CODE_RE.test(trimmed)
  ) {
    return {
      ok: false,
      value: null,
      error: "Ngành học chứa link hoặc ký tự không hợp lệ.",
    };
  }
  const mapped = MAJOR_ALIAS_MAP.get(normalizeImportKey(trimmed));
  if (!mapped) {
    return {
      ok: false,
      value: null,
      error: `Ngành học "${trimmed.slice(0, 60)}" không nằm trong danh sách cho phép của FBU.`,
    };
  }
  return { ok: true, value: mapped };
}

export function validateAllowedGoogleFormEmail(raw: string): {
  ok: boolean;
  value: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      value: "",
      error: "Thiếu Gmail để gửi mật khẩu tạm.",
    };
  }
  if (
    FORMULA_INJECTION_PREFIX_RE.test(trimmed) ||
    /\s/.test(trimmed) ||
    !isValidEmailFormat(trimmed)
  ) {
    return {
      ok: false,
      value: "",
      error: `Gmail "${trimmed}" không đúng định dạng.`,
    };
  }
  const normalized = normalizeOptionalEmail(trimmed);
  if (!normalized) {
    return {
      ok: false,
      value: "",
      error: `Gmail "${trimmed}" không hợp lệ.`,
    };
  }
  const atIdx = normalized.lastIndexOf("@");
  const domain = atIdx >= 0 ? normalized.slice(atIdx + 1).toLowerCase() : "";
  if (!GOOGLE_FORM_ALLOWED_EMAIL_DOMAINS.has(domain)) {
    const suggested = COMMON_EMAIL_DOMAIN_TYPOS[domain];
    return {
      ok: false,
      value: "",
      error: suggested
        ? `Gmail "${normalized}" có vẻ sai chính tả tên miền "@${domain}" (ý bạn là "@${suggested}"?).`
        : `Chỉ chấp nhận Gmail hợp lệ (@gmail.com hoặc @st.fbu.edu.vn), không hỗ trợ tên miền "${domain}".`,
    };
  }
  return { ok: true, value: normalized };
}

export function validateOptionalGoogleFormPhone(raw: unknown): {
  ok: boolean;
  value: string | null;
  error?: string;
} {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw === "number") {
    return {
      ok: false,
      value: null,
      error:
        'Số điện thoại Zalo phải gửi dạng chữ gồm đúng 10 chữ số bắt đầu bằng 0 để không mất số 0 đầu (ví dụ: "0356458178").',
    };
  }
  if (typeof raw !== "string") {
    return {
      ok: false,
      value: null,
      error: "Số điện thoại Zalo không đúng định dạng chữ.",
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (
    FORMULA_INJECTION_PREFIX_RE.test(trimmed) ||
    SUSPICIOUS_LINK_OR_CODE_RE.test(trimmed)
  ) {
    return {
      ok: false,
      value: null,
      error: "Số điện thoại Zalo chứa link hoặc ký tự không hợp lệ.",
    };
  }
  const normalized = normalizeVietnamPhoneInput(trimmed);
  if (!isValidVietnamPhone(normalized)) {
    return {
      ok: false,
      value: null,
      error: `Số điện thoại Zalo "${trimmed.slice(0, 30)}" không hợp lệ (nếu nhập phải gồm đúng 10 chữ số bắt đầu bằng 0, ví dụ: 0356458178).`,
    };
  }
  return { ok: true, value: normalized };
}

export function buildGoogleFormIdempotencyKey(params: {
  spreadsheetId?: string | null;
  sheetName?: string | null;
  sheetRow?: number | null;
  submittedAt?: string | null;
  username?: string | null;
  email?: string | null;
  phone?: string | null;
  rawClassesText?: string | null;
}): string {
  const cleanSheetId = (params.spreadsheetId || "default").trim().slice(0, 80);
  const cleanSheetName = (params.sheetName || "default").trim().slice(0, 80);
  const cleanSubmitted = (params.submittedAt || "").trim().slice(0, 64);
  const cleanPhone = (params.phone || "").trim().slice(0, 20);

  const source =
    typeof params.sheetRow === "number" &&
    Number.isInteger(params.sheetRow) &&
    params.sheetRow > 0
      ? `row:${cleanSheetId}:${cleanSheetName}:${params.sheetRow}:${cleanSubmitted}`
      : `payload:${cleanSubmitted}:${(params.username || "").trim().toUpperCase()}:${(
          params.email || ""
        )
          .trim()
          .toLowerCase()}:${(params.rawClassesText || "").trim()}${
          cleanPhone ? `:${cleanPhone}` : ""
        }`;

  return crypto.createHash("sha256").update(source).digest("hex");
}

export interface ParsedGoogleFormRegisterPayload {
  fullName: string;
  username: string;
  email: string;
  phone: string | null;
  major: string;
  rawClassesText: string;
  sheetRow: number | null;
  spreadsheetId: string | null;
  sheetName: string | null;
  submittedAt: string | null;
  idempotencyKey: string;
}

export type ParseGoogleFormRegisterResult =
  | { ok: true; data: ParsedGoogleFormRegisterPayload }
  | { ok: false; errors: string[]; snapshot: {
      fullName: string;
      username: string;
      email: string;
      phone: string;
      major: string;
      rawClassesText: string;
      sheetRow: number | null;
      submittedAt: string | null;
      idempotencyKey: string;
    } };

function pickOptionalPhoneValue(obj: Record<string, unknown>): unknown {
  const keys = ["phone", "sdtZalo", "sdt", "soDienThoai", "zaloPhone", "zalo"];
  let fallback: unknown = undefined;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const val = obj[key];
    if (val === undefined || val === null) continue;
    if (typeof val === "string" && !val.trim()) {
      if (fallback === undefined) fallback = val;
      continue;
    }
    return val;
  }
  return fallback;
}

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
    "lopHoc",
    "lopTinHoc",
    "monHoc",
    "classCodes",
    "lop",
  ];
  for (const key of keys) {
    const val = obj[key];
    if (Array.isArray(val)) {
      const items = val
        .map((item) =>
          typeof item === "string" || typeof item === "number"
            ? String(item).trim()
            : ""
        )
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
  const emptySnapshot = {
    fullName: "",
    username: "",
    email: "",
    phone: "",
    major: "",
    rawClassesText: "",
    sheetRow: null as number | null,
    submittedAt: null as string | null,
    idempotencyKey: buildGoogleFormIdempotencyKey({}),
  };

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      errors: ["Dữ liệu gửi lên không đúng định dạng JSON đối tượng."],
      snapshot: emptySnapshot,
    };
  }

  const obj = raw as Record<string, unknown>;
  const errors: string[] = [];

  const rawSheetRow = obj.sheetRow;
  const sheetRow =
    typeof rawSheetRow === "number" &&
    Number.isInteger(rawSheetRow) &&
    rawSheetRow > 0
      ? rawSheetRow
      : null;

  const spreadsheetIdRaw =
    typeof obj.spreadsheetId === "string" ? obj.spreadsheetId.trim() : "";
  const spreadsheetId = spreadsheetIdRaw ? spreadsheetIdRaw.slice(0, 80) : null;

  const sheetNameRaw =
    typeof obj.sheetName === "string" ? obj.sheetName.trim() : "";
  const sheetName = sheetNameRaw ? sheetNameRaw.slice(0, 80) : null;

  const submittedAtRaw =
    typeof obj.submittedAt === "string" ? obj.submittedAt.trim() : "";
  const submittedAt = submittedAtRaw ? submittedAtRaw.slice(0, 64) : null;

  const rawFullName = pickFirstString(obj, ["fullName", "hoTen", "full_name"]).slice(0, 120);
  const nameCheck = validateSafeStudentFullName(rawFullName);
  if (!nameCheck.ok && nameCheck.error) {
    errors.push(nameCheck.error);
  }

  const rawMssv = pickFirstString(obj, [
    "mssv",
    "studentCode",
    "username",
    "maSinhVien",
  ])
    .trim()
    .replace(/\s+/g, "");

  let username = "";
  if (!rawMssv) {
    errors.push(
      nameCheck.value
        ? `Thiếu MSV cho "${nameCheck.value}".`
        : "Thiếu MSV sinh viên."
    );
  } else {
    username = rawMssv;
    if (
      FORMULA_INJECTION_PREFIX_RE.test(username) ||
      SUSPICIOUS_LINK_OR_CODE_RE.test(username) ||
      !GOOGLE_FORM_MSSV_RE.test(username)
    ) {
      errors.push(
        `MSV "${username.slice(0, 30)}" không đúng định dạng sinh viên FBU (phải gồm 8–12 chữ số).`
      );
    }
  }

  const rawEmail = pickFirstString(obj, ["email", "gmail"]).trim();
  const emailCheck = validateAllowedGoogleFormEmail(rawEmail);
  if (!emailCheck.ok && emailCheck.error) {
    errors.push(emailCheck.error);
  }

  const rawPhoneVal = pickOptionalPhoneValue(obj);
  const phoneCheck = validateOptionalGoogleFormPhone(rawPhoneVal);
  if (!phoneCheck.ok && phoneCheck.error) {
    errors.push(phoneCheck.error);
  }
  const rawPhoneDisplay =
    typeof rawPhoneVal === "string"
      ? rawPhoneVal.trim().slice(0, 30)
      : typeof rawPhoneVal === "number"
      ? String(rawPhoneVal).slice(0, 30)
      : "";

  const rawMajor = pickFirstString(obj, ["major", "nganhHoc", "nganh"]).slice(
    0,
    120
  );
  const majorCheck = validateAllowedGoogleFormMajor(rawMajor);
  if (!majorCheck.ok && majorCheck.error) {
    errors.push(majorCheck.error);
  }

  const rawClassesText = pickClassesText(obj).slice(0, 300);
  if (!rawClassesText) {
    errors.push("Thiếu lớp học muốn chọn.");
  } else if (
    FORMULA_INJECTION_PREFIX_RE.test(rawClassesText) ||
    SUSPICIOUS_LINK_OR_CODE_RE.test(rawClassesText)
  ) {
    errors.push("Tên lớp chứa link hoặc ký tự không hợp lệ.");
  }

  const idempotencyKey = buildGoogleFormIdempotencyKey({
    spreadsheetId,
    sheetName,
    sheetRow,
    submittedAt,
    username: username || rawMssv,
    email: emailCheck.value || rawEmail,
    phone: phoneCheck.value || rawPhoneDisplay || null,
    rawClassesText,
  });

  const snapshot = {
    fullName: (nameCheck.value || rawFullName).slice(0, 120),
    username: (username || rawMssv).slice(0, 40),
    email: (emailCheck.value || rawEmail).slice(0, 120),
    phone: (phoneCheck.value || rawPhoneDisplay).slice(0, 30),
    major: (majorCheck.value || rawMajor).slice(0, 100),
    rawClassesText: rawClassesText.slice(0, 200),
    sheetRow,
    submittedAt,
    idempotencyKey,
  };

  if (errors.length > 0 || !majorCheck.value) {
    return { ok: false, errors, snapshot };
  }

  return {
    ok: true,
    data: {
      fullName: nameCheck.value,
      username,
      email: emailCheck.value,
      phone: phoneCheck.value,
      major: majorCheck.value,
      rawClassesText,
      sheetRow,
      spreadsheetId,
      sheetName,
      submittedAt,
      idempotencyKey,
    },
  };
}
