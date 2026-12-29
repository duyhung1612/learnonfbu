import type {
  ExamSectionType,
  MaterialKind,
  MaterialOrderStatus,
} from "@prisma/client";
import { validateRealVietnameseFullName } from "@/lib/auth/password";
import type { ClassCardThemeConfig } from "@/lib/class-card-theme";

export interface PublicClassMaterialItem {
  id: string;
  title: string;
  description: string | null;
  kind: MaterialKind;
  formatLabel: string | null;
}

export interface PublicClassExamPreviewItem {
  id: string;
  title: string;
  subject: string;
  language: string;
  description: string | null;
  coverImageUrl: string;
  revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
  isMiniTest: boolean;
  durationMinutes: number;
  status: "PUBLISHED" | "CLOSED";
  questionCount: number;
  sections: Array<{ type: ExamSectionType; title: string }>;
}

export interface PublicClassShowcaseItem {
  id: string;
  code: string;
  name: string;
  isOpen: boolean;
  maxCapacity: number;
  studentCount: number;
  teacherName: string | null;
  moduleTag?: string;
  materialPurchaseEnabled: boolean;
  materialPrice: number | null;
  materialPaymentNote: string | null;
  cardTheme?: ClassCardThemeConfig | null;
  materials: PublicClassMaterialItem[];
  examPreviews: PublicClassExamPreviewItem[];
}

export const MATERIAL_KIND_OPTIONS: Array<{
  value: MaterialKind;
  label: string;
  shortLabel: string;
}> = [
  { value: "DOCUMENT", label: "Tài liệu đọc / Giáo trình", shortLabel: "Tài liệu" },
  { value: "SLIDE", label: "Slide bài giảng", shortLabel: "Slide" },
  { value: "AUDIO", label: "Audio luyện nghe", shortLabel: "Audio" },
  { value: "VIDEO", label: "Video bài giảng", shortLabel: "Video" },
  { value: "PRACTICE_PACK", label: "Bộ đề & Bài tập ôn", shortLabel: "Bài tập" },
  { value: "OTHER", label: "Học liệu khác", shortLabel: "Học liệu" },
];

export const MATERIAL_KIND_META: Record<
  MaterialKind,
  { label: string; shortLabel: string; badgeCls: string }
> = {
  DOCUMENT: {
    label: "Tài liệu đọc / Giáo trình",
    shortLabel: "Tài liệu",
    badgeCls: "border-blue-200 bg-blue-50 text-blue-700",
  },
  SLIDE: {
    label: "Slide bài giảng",
    shortLabel: "Slide",
    badgeCls: "border-amber-200 bg-amber-50 text-amber-800",
  },
  AUDIO: {
    label: "Audio luyện nghe",
    shortLabel: "Audio",
    badgeCls: "border-purple-200 bg-purple-50 text-purple-700",
  },
  VIDEO: {
    label: "Video bài giảng",
    shortLabel: "Video",
    badgeCls: "border-rose-200 bg-rose-50 text-rose-700",
  },
  PRACTICE_PACK: {
    label: "Bộ đề & Bài tập ôn",
    shortLabel: "Bài tập",
    badgeCls: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  OTHER: {
    label: "Học liệu khác",
    shortLabel: "Học liệu",
    badgeCls: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

export const MATERIAL_ORDER_STATUS_META: Record<
  MaterialOrderStatus,
  { label: string; badgeCls: string }
> = {
  PENDING: {
    label: "Chờ xác nhận",
    badgeCls: "border-amber-300 bg-amber-50 text-amber-800",
  },
  CONFIRMED: {
    label: "Đã xác nhận / Đã gửi",
    badgeCls: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  CANCELLED: {
    label: "Đã hủy",
    badgeCls: "border-slate-300 bg-slate-100 text-slate-600",
  },
};

export function formatMaterialPriceVnd(price: number | null | undefined): string {
  if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
    return "Liên hệ báo giá";
  }
  if (price === 0) {
    return "Miễn phí";
  }
  return `${Math.round(price).toLocaleString("vi-VN")}đ`;
}

export function resolveClassMaterialPrice(
  materialPrice: number | null | undefined,
  defaultSingleModulePrice: number
): number {
  if (
    typeof materialPrice === "number" &&
    Number.isFinite(materialPrice) &&
    materialPrice >= 0
  ) {
    return Math.round(materialPrice);
  }
  return Math.round(defaultSingleModulePrice);
}

export function isFreeMaterialPrice(
  price: number | null | undefined
): boolean {
  return typeof price === "number" && Number.isFinite(price) && price === 0;
}

export const PLACEHOLDER_BUYER_NAME_TEXT = "Khách chờ thanh toán";
export const LEGACY_PENDING_CONTACT_TEXT = "Bổ sung sau thanh toán";

export function normalizeBuyerNameInput(raw: string | null | undefined): string {
  return (raw || "").trim().replace(/\s+/g, " ");
}

export function normalizeVietnamPhoneInput(raw: string | null | undefined): string {
  return (raw || "").trim().replace(/[\s.-]+/g, "");
}

/**
 * Số điện thoại Việt Nam gồm đúng 10 chữ số, bắt đầu bằng số 0.
 */
export function isValidVietnamPhone(raw: string | null | undefined): boolean {
  const normalized = normalizeVietnamPhoneInput(raw);
  return /^0[1-9]\d{8}$/.test(normalized);
}

export function validateBuyerNameField(raw: string | null | undefined): string | null {
  const clean = normalizeBuyerNameInput(raw);
  if (!clean) {
    return "Vui lòng nhập họ và tên.";
  }
  if (clean === PLACEHOLDER_BUYER_NAME_TEXT) {
    return "Vui lòng nhập họ và tên thật của bạn.";
  }
  return validateRealVietnameseFullName(clean);
}

export function validateBuyerPhoneField(raw: string | null | undefined): string | null {
  const clean = normalizeVietnamPhoneInput(raw);
  if (!clean) {
    return "Vui lòng nhập số điện thoại.";
  }
  if (!isValidVietnamPhone(clean)) {
    return "Số điện thoại Việt Nam phải gồm 10 số, bắt đầu bằng số 0 (VD: 0912345678).";
  }
  return null;
}

export function validateBuyerEmailField(raw: string | null | undefined): string | null {
  const clean = (raw || "").trim().toLowerCase();
  if (!clean) {
    return "Vui lòng nhập Gmail liên hệ.";
  }
  if (clean.length > 120) {
    return "Gmail tối đa 120 ký tự.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(clean)) {
    return "Gmail chưa đúng định dạng email (VD: nguyenvana@gmail.com).";
  }
  return null;
}

export function formatBuyerContact(params: {
  phone?: string | null;
  email?: string | null;
}): string {
  const phone = normalizeVietnamPhoneInput(params.phone);
  const email = (params.email || "").trim().toLowerCase();
  if (phone && email) return `${phone} · ${email}`;
  if (phone) return phone;
  if (email) return email;
  return "";
}

export function extractPhoneFromContact(contact: string | null | undefined): string | null {
  const raw = (contact || "").trim();
  if (!raw || raw === LEGACY_PENDING_CONTACT_TEXT) {
    return null;
  }
  // Bỏ phần email trước khi tách số để không nhận nhầm số trong Gmail (vd hung2005@gmail.com)
  const withoutEmails = raw.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, " ");
  const segments = withoutEmails
    .split(/[·|/;,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const seg of segments) {
    const cleaned = seg.replace(/[\s().-]+/g, "");
    if (/^0[1-9]\d{8}$/.test(cleaned)) {
      return cleaned;
    }
    const vnMatch = cleaned.match(/(?:^|\D)(0[1-9]\d{8})(?:\D|$)/);
    if (vnMatch?.[1]) {
      return vnMatch[1];
    }
  }
  const onlyDigits = withoutEmails.replace(/[^\d]/g, "");
  if (
    /^[+\d\s().·|/;,-]+$/.test(withoutEmails) &&
    onlyDigits.length >= 9 &&
    onlyDigits.length <= 15
  ) {
    return onlyDigits;
  }
  return null;
}

export function parseBuyerContact(contact: string | null | undefined): {
  phone: string | null;
  email: string | null;
  legacyText: string | null;
  isMissingLegacy: boolean;
} {
  const raw = (contact || "").trim();
  if (!raw || raw === LEGACY_PENDING_CONTACT_TEXT) {
    return {
      phone: null,
      email: null,
      legacyText: raw || null,
      isMissingLegacy: true,
    };
  }
  const emailMatch = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const email = emailMatch?.[0] ? emailMatch[0].trim().toLowerCase() : null;
  const phone = extractPhoneFromContact(raw);
  const legacyText = !email && !phone ? raw : null;
  return {
    phone,
    email,
    legacyText,
    isMissingLegacy: false,
  };
}

/**
 * Kiểm tra thông tin liên hệ hợp lệ của người mua (SĐT 9-15 chữ số hoặc Email).
 */
export function isValidBuyerContact(contact: string | null | undefined): boolean {
  const trimmed = (contact || "").trim();
  if (!trimmed || trimmed === LEGACY_PENDING_CONTACT_TEXT) {
    return false;
  }
  const parsed = parseBuyerContact(trimmed);
  if (parsed.email || parsed.phone) {
    return true;
  }
  return false;
}

export function getSectionTypeViLabel(type: ExamSectionType): string {
  switch (type) {
    case "MULTIPLE_CHOICE":
      return "Trắc nghiệm";
    case "READING":
      return "Bài đọc";
    case "ESSAY":
      return "Tự luận";
    case "LISTENING":
      return "Nghe";
    case "MATCHING":
      return "Matching";
  }
}

export function isGeneratedAccountCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return /^FBU[A-Z0-9]{4,}$/i.test(code.trim());
}

export function formatStudentOrAccountCodeLabel(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _code?: string | null | undefined
): "MSV" {
  return "MSV";
}

export function formatClassDisplayName(
  name: string | null | undefined,
  code?: string | null | undefined
): string {
  const raw = (name || "").trim();
  if (!raw) return "";
  if (
    code?.trim().toUpperCase() === "KTC" &&
    /^KTCH\s*\(/i.test(raw)
  ) {
    return raw.replace(/^KTCH\s*\(/i, "KTC H (");
  }
  if (/^KTCH\s*\(\s*ko\s+học\s+lớp\s+này\s*\)$/i.test(raw)) {
    return raw.replace(/^KTCH\s*\(/i, "KTC H (");
  }
  return raw;
}

const PINNED_PUBLIC_CLASS_CODES: ReadonlyMap<string, number> = new Map([
  ["TOEIC", 0],
]);

export function sortPublicClassesWithPinnedFirst<T extends { code: string }>(
  classes: readonly T[]
): T[] {
  return [...classes].sort((a, b) => {
    const rankA =
      PINNED_PUBLIC_CLASS_CODES.get(a.code.trim().toUpperCase()) ??
      Number.MAX_SAFE_INTEGER;
    const rankB =
      PINNED_PUBLIC_CLASS_CODES.get(b.code.trim().toUpperCase()) ??
      Number.MAX_SAFE_INTEGER;
    return rankA - rankB;
  });
}

export type OrderSourceKind =
  | "PAYMENT"
  | "GOOGLE_FORM"
  | "ADMIN"
  | "WEB_PENDING"
  | "WEB_LEGACY";

export function resolveOrderSourceMeta(o: {
  amountVnd: number | null;
  status: string;
  approvalStatus?: string | null;
  user?: {
    role: string;
    status: string;
    registrationSource: string | null;
  } | null;
}): {
  sourceKind: OrderSourceKind | null;
  sourceLabel: string | null;
} {
  // Đơn đã hủy hoặc đã từ chối không gắn nhãn "Thanh toán" gây hiểu nhầm
  if (o.status === "CANCELLED" || o.approvalStatus === "REJECTED") {
    return { sourceKind: null, sourceLabel: null };
  }
  if ((o.amountVnd ?? 0) > 0) {
    return { sourceKind: "PAYMENT", sourceLabel: "Thanh toán" };
  }
  if (o.user?.registrationSource === "GOOGLE_FORM") {
    return { sourceKind: "GOOGLE_FORM", sourceLabel: "Google Form" };
  }
  if (
    o.user?.registrationSource === "ADMIN_CREATED" ||
    o.user?.role === "TEACHER" ||
    o.user?.role === "ADMIN"
  ) {
    return { sourceKind: "ADMIN", sourceLabel: "Admin/giảng viên cấp" };
  }
  if (
    o.status === "PENDING" ||
    o.approvalStatus === "PENDING" ||
    o.user?.status === "PENDING"
  ) {
    return { sourceKind: "WEB_PENDING", sourceLabel: "Web chờ duyệt" };
  }
  return {
    sourceKind: "WEB_LEGACY",
    sourceLabel: "Web (trước mốc rà soát)",
  };
}

export function getSourceFormatLabel(
  sourceFileType: string | null | undefined
): string | null {
  if (!sourceFileType) return null;
  const lower = sourceFileType.trim().toLowerCase();
  if (lower.includes("docx") || lower.includes("doc")) return "Word";
  if (lower.includes("pdf")) return "PDF";
  if (lower.includes("pptx") || lower.includes("ppt")) return "Slide PPTX";
  if (lower.includes("xlsx") || lower.includes("xls") || lower.includes("csv")) {
    return "Excel";
  }
  return lower.toUpperCase();
}
