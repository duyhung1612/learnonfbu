import type { Role, UserStatus } from "@prisma/client";
import { isValidVietnamPhone, normalizeVietnamPhoneInput } from "@/lib/class-materials";

export const ADMIN_USERS_NO_MAJOR_FILTER = "__NONE__";

export const FBU_MAJOR_OPTIONS = [
  "Công nghệ thông tin",
  "Tài chính - Ngân hàng",
  "Kế toán",
  "Kiểm toán",
  "Quản trị kinh doanh",
  "Kinh tế",
  "Luật kinh tế",
  "Ngôn ngữ Anh",
  "Ngôn ngữ Trung Quốc",
  "Logistics và Quản lý chuỗi cung ứng",
  "Khác",
] as const;

export const CONFLICT_ROLE_LABELS: Record<Role, string> = {
  STUDENT: "Sinh viên",
  TEACHER: "Giảng viên",
  ADMIN: "Quản trị viên",
};

export const CONFLICT_STATUS_LABELS: Record<UserStatus, string> = {
  ACTIVE: "Đang hoạt động",
  PENDING: "Chờ duyệt",
  LOCKED: "Đã khóa",
  REJECTED: "Đã từ chối",
};

export type AdminCreateConflictField = "username" | "email" | "phone";

export interface AdminCreateConflictItem {
  field: AdminCreateConflictField;
  fieldLabel: string;
  value: string;
  conflictUser: {
    id: string;
    username: string;
    fullName: string;
    role: Role;
    status: UserStatus;
    email: string | null;
    phone: string | null;
  };
  message: string;
}

export function normalizeAdminMajorInput(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return null;
  if (/^tài\s*chính\s*[-–—]?\s*ngân\s*hàng$/i.test(cleaned)) {
    return "Tài chính - Ngân hàng";
  }
  return cleaned.slice(0, 100);
}

/**
 * Chuẩn hóa SĐT Việt Nam (hỗ trợ +84/84, khoảng trắng, dấu chấm/gạch ngang) về dạng 0xxxxxxxxx.
 */
export function canonicalizeVietnamPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const stripped = normalizeVietnamPhoneInput(raw).replace(/[()]/g, "");
  if (!stripped) return null;
  const digits = stripped.replace(/\D/g, "");
  if (/^84[1-9]\d{8}$/.test(digits)) {
    return `0${digits.slice(2)}`;
  }
  return stripped;
}

export function validateOptionalVietnamPhone(raw: string | null | undefined): {
  ok: boolean;
  value: string | null;
  error?: string;
} {
  const rawTrimmed = (raw || "").trim();
  if (!rawTrimmed) {
    return { ok: true, value: null };
  }
  const canonical = canonicalizeVietnamPhone(rawTrimmed);
  if (!canonical || !isValidVietnamPhone(canonical)) {
    return {
      ok: false,
      value: null,
      error:
        "Số điện thoại Việt Nam phải gồm 10 chữ số bắt đầu bằng 0 (hoặc +84), ví dụ: 0912345678.",
    };
  }
  return { ok: true, value: canonical };
}

/**
 * Kiểm tra SĐT Zalo không bắt buộc trên trang cá nhân:
 * - Bỏ trống: hợp lệ (lưu null).
 * - Nếu nhập: bắt buộc đúng 10 chữ số, bắt đầu bằng 0, chỉ chứa chữ số 0-9 (không chữ, không +84, không ký tự đặc biệt).
 *   Lưu dạng text để luôn giữ nguyên số 0 đầu.
 */
export function validateOptionalZaloPhone(raw: string | null | undefined): {
  ok: boolean;
  value: string | null;
  error?: string;
} {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      value: null,
      error:
        "SĐT Zalo chỉ được nhập chữ số (không nhập chữ, khoảng trắng hay ký tự đặc biệt), đúng 10 số bắt đầu bằng 0.",
    };
  }
  if (!trimmed.startsWith("0")) {
    return {
      ok: false,
      value: null,
      error:
        "SĐT Zalo phải bắt đầu bằng số 0 và gồm đúng 10 chữ số (VD: 0356458178).",
    };
  }
  if (trimmed.length !== 10) {
    return {
      ok: false,
      value: null,
      error:
        "SĐT Zalo phải gồm đúng 10 chữ số (VD: 0356458178).",
    };
  }
  if (!/^0[1-9]\d{8}$/.test(trimmed)) {
    return {
      ok: false,
      value: null,
      error:
        "SĐT Zalo không hợp lệ. Vui lòng nhập đúng 10 số bắt đầu bằng 0 (VD: 0356458178).",
    };
  }
  return { ok: true, value: trimmed };
}

export function normalizePhoneDigitsForMatch(raw: string | null | undefined): string | null {
  const canonical = canonicalizeVietnamPhone(raw);
  if (!canonical) return null;
  const digits = canonical.replace(/\D/g, "");
  return digits || null;
}

export function formatConflictMessage(params: {
  field: AdminCreateConflictField;
  value: string;
  conflictUser: {
    username: string;
    fullName: string;
    role: Role;
    status: UserStatus;
  };
}): string {
  const fieldLabel =
    params.field === "username"
      ? "Mã sinh viên / Tên đăng nhập"
      : params.field === "email"
      ? "Gmail"
      : "Số điện thoại";
  const roleLabel = CONFLICT_ROLE_LABELS[params.conflictUser.role] || params.conflictUser.role;
  const statusLabel =
    CONFLICT_STATUS_LABELS[params.conflictUser.status] || params.conflictUser.status;

  return `${fieldLabel} "${params.value}" đã trùng với tài khoản ${params.conflictUser.fullName} (${params.conflictUser.username} — ${roleLabel}, ${statusLabel}).`;
}
