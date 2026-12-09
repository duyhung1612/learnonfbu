import type {
  ExamSectionType,
  MaterialKind,
  MaterialOrderStatus,
} from "@prisma/client";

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
  revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
  isMiniTest: boolean;
  durationMinutes: number;
  sourceFileType: string | null;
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
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) {
    return "Liên hệ báo giá";
  }
  return `${Math.round(price).toLocaleString("vi-VN")}đ`;
}

/**
 * Kiểm tra thông tin liên hệ hợp lệ của người mua (SĐT 9-15 chữ số hoặc Email).
 */
export function isValidBuyerContact(contact: string | null | undefined): boolean {
  const trimmed = (contact || "").trim();
  if (!trimmed || trimmed === "Bổ sung sau thanh toán") {
    return false;
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(trimmed)) {
    return true;
  }
  const digits = trimmed.replace(/[^\d]/g, "");
  if (/^[+\d\s().-]+$/.test(trimmed) && digits.length >= 9 && digits.length <= 15) {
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
