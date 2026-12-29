import type {
  AnnouncementDisplayMode,
  AnnouncementFrequency,
  AnnouncementPriority,
  AnnouncementTargetType,
  Role,
} from "@prisma/client";
import { isSafeDisplayPageUrl } from "@/lib/url-safety";

export const ANNOUNCEMENT_PRIORITY_OPTIONS: Array<{
  value: AnnouncementPriority;
  label: string;
  badgeCls: string;
}> = [
  {
    value: "NORMAL",
    label: "Thông thường",
    badgeCls: "border-slate-200 bg-slate-100 text-slate-700",
  },
  {
    value: "IMPORTANT",
    label: "Quan trọng",
    badgeCls: "border-amber-300 bg-amber-50 text-amber-800",
  },
  {
    value: "URGENT",
    label: "Khẩn cấp",
    badgeCls: "border-rose-300 bg-rose-50 text-rose-800",
  },
];

export const ANNOUNCEMENT_TARGET_OPTIONS: Array<{
  value: AnnouncementTargetType;
  label: string;
}> = [
  { value: "ALL", label: "Toàn bộ tài khoản" },
  { value: "STUDENTS", label: "Chỉ sinh viên" },
  { value: "TEACHERS", label: "Chỉ giảng viên" },
  { value: "CLASS", label: "Một lớp cụ thể" },
  { value: "SUBJECT", label: "Một học phần cụ thể" },
];

export const ANNOUNCEMENT_DISPLAY_OPTIONS: Array<{
  value: AnnouncementDisplayMode;
  label: string;
  hint: string;
}> = [
  {
    value: "BANNER",
    label: "Banner trên đầu trang",
    hint: "Hiện thanh thông báo gọn dưới thanh menu.",
  },
  {
    value: "MODAL",
    label: "Nổi bật khi đăng nhập",
    hint: "Hiện hộp nổi bật (không chặn lúc đang làm bài kiểm tra).",
  },
  {
    value: "BELL_ONLY",
    label: "Chỉ trong chuông thông báo",
    hint: "Người dùng thấy chấm đỏ và mở xem ở biểu tượng chuông.",
  },
];

export const ANNOUNCEMENT_FREQUENCY_OPTIONS: Array<{
  value: AnnouncementFrequency;
  label: string;
  hint: string;
}> = [
  {
    value: "ONCE",
    label: "Hiện một lần rồi thôi",
    hint: "Đọc/xác nhận xong sẽ không tự hiện lại khi đăng nhập sau.",
  },
  {
    value: "EVERY_LOGIN_UNTIL_ACK",
    label: "Mỗi lần đăng nhập đến khi bấm “Đã hiểu”",
    hint: "Mỗi lần đăng nhập mới sẽ nhắc lại cho tới khi xác nhận.",
  },
  {
    value: "UNTIL_END",
    label: "Hiện đến ngày kết thúc",
    hint: "Duy trì hiển thị cho đến hết thời gian kết thúc đã đặt.",
  },
];

export const LOGIN_EPOCH_COOKIE = "fbu_login_epoch";

export interface UserAnnouncementItem {
  id: string;
  title: string;
  content: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  priority: AnnouncementPriority;
  targetType: AnnouncementTargetType;
  targetClassId: string | null;
  targetClassLabel: string | null;
  targetSubject: string | null;
  displayMode: AnnouncementDisplayMode;
  frequency: AnnouncementFrequency;
  requireAck: boolean;
  isPinned: boolean;
  showImmediately: boolean;
  startsAt: string | null;
  endsAt: string | null;
  contentVersion: number;
  createdAt: string;
  updatedAt: string;
  readAt: string | null;
  ackedAt: string | null;
  isUnread: boolean;
}

export interface AdminAnnouncementRow {
  id: string;
  title: string;
  content: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  priority: AnnouncementPriority;
  targetType: AnnouncementTargetType;
  targetClassId: string | null;
  targetClassLabel: string | null;
  targetSubject: string | null;
  displayMode: AnnouncementDisplayMode;
  frequency: AnnouncementFrequency;
  requireAck: boolean;
  isPinned: boolean;
  isActive: boolean;
  showImmediately: boolean;
  startsAt: string | null;
  endsAt: string | null;
  contentVersion: number;
  createdAt: string;
  updatedAt: string;
  isExpired: boolean;
  isScheduled: boolean;
  stats: {
    targetCount: number;
    readCount: number;
    ackedCount: number;
    unreadCount: number;
  };
}

export interface AnnouncementAudienceContext {
  role: Role;
  activeClassIds: string[];
  activeSubjects: string[];
}

export function normalizeAnnouncementMatchText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function sanitizeAnnouncementCtaUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return isSafeDisplayPageUrl(trimmed) ? trimmed : null;
}

export function isAnnouncementActiveAt(
  item: {
    isActive: boolean;
    startsAt: Date | string | null;
    endsAt: Date | string | null;
  },
  nowMs: number = Date.now()
): boolean {
  if (!item.isActive) return false;
  if (item.startsAt) {
    const startMs =
      item.startsAt instanceof Date ? item.startsAt.getTime() : Date.parse(item.startsAt);
    if (Number.isFinite(startMs) && startMs > nowMs) return false;
  }
  if (item.endsAt) {
    const endMs =
      item.endsAt instanceof Date ? item.endsAt.getTime() : Date.parse(item.endsAt);
    if (Number.isFinite(endMs) && endMs <= nowMs) return false;
  }
  return true;
}

export function matchesAnnouncementAudience(
  item: {
    targetType: AnnouncementTargetType;
    targetClassId: string | null;
    targetSubject: string | null;
  },
  ctx: AnnouncementAudienceContext
): boolean {
  switch (item.targetType) {
    case "ALL":
      return true;
    case "STUDENTS":
      return ctx.role === "STUDENT";
    case "TEACHERS":
      return ctx.role === "TEACHER";
    case "CLASS":
      if (!item.targetClassId) return false;
      if (ctx.role === "ADMIN") return false;
      return ctx.activeClassIds.includes(item.targetClassId);
    case "SUBJECT": {
      if (!item.targetSubject) return false;
      if (ctx.role === "ADMIN") return false;
      const needle = normalizeAnnouncementMatchText(item.targetSubject);
      if (!needle) return false;
      return ctx.activeSubjects.some((subj) => {
        const hay = normalizeAnnouncementMatchText(subj);
        return hay === needle || hay.includes(needle) || needle.includes(hay);
      });
    }
    default:
      return false;
  }
}

export function isAnnouncementUnreadForUser(item: {
  requireAck: boolean;
  readAt: string | null;
  ackedAt: string | null;
}): boolean {
  if (item.requireAck) return !item.ackedAt;
  return !item.readAt;
}

export function shouldAutoDisplayAnnouncement(
  item: {
    displayMode: AnnouncementDisplayMode;
    frequency: AnnouncementFrequency;
    requireAck: boolean;
    readAt: string | null;
    ackedAt: string | null;
  },
  dismissedSessionIds: Set<string>,
  id: string
): boolean {
  if (item.displayMode === "BELL_ONLY") return false;

  // Bắt buộc bấm "Đã hiểu" mới tắt: luôn hiện nếu chưa xác nhận
  if (item.requireAck) {
    return !item.ackedAt;
  }

  if (item.frequency === "ONCE") {
    return !item.readAt && !item.ackedAt;
  }

  if (item.frequency === "EVERY_LOGIN_UNTIL_ACK") {
    if (item.ackedAt) return false;
    return !dismissedSessionIds.has(id);
  }

  // UNTIL_END: giữ banner đến ngày kết thúc (nếu user tạm đóng trong phiên hiện tại thì tạm ẩn banner/modal)
  return !dismissedSessionIds.has(id);
}

export function getAnnouncementTargetBadgeLabel(item: {
  targetType: AnnouncementTargetType;
  targetClassLabel?: string | null;
  targetSubject?: string | null;
}): string {
  switch (item.targetType) {
    case "ALL":
      return "Toàn bộ tài khoản";
    case "STUDENTS":
      return "Chỉ sinh viên";
    case "TEACHERS":
      return "Chỉ giảng viên";
    case "CLASS":
      return item.targetClassLabel ? `Lớp ${item.targetClassLabel}` : "Theo lớp";
    case "SUBJECT":
      return item.targetSubject ? `Học phần: ${item.targetSubject}` : "Theo học phần";
  }
}

export function getAnnouncementPriorityLabel(priority: AnnouncementPriority): string {
  return (
    ANNOUNCEMENT_PRIORITY_OPTIONS.find((opt) => opt.value === priority)?.label ??
    "Thông thường"
  );
}

export function getAnnouncementDisplayLabel(mode: AnnouncementDisplayMode): string {
  return (
    ANNOUNCEMENT_DISPLAY_OPTIONS.find((opt) => opt.value === mode)?.label ??
    "Banner trên đầu trang"
  );
}

export function getAnnouncementFrequencyLabel(freq: AnnouncementFrequency): string {
  return (
    ANNOUNCEMENT_FREQUENCY_OPTIONS.find((opt) => opt.value === freq)?.label ??
    "Hiện một lần rồi thôi"
  );
}
