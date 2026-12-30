import { isFeedbackReplyNotificationType } from "@/lib/feedback-notifications";

export type NotificationCategoryKey =
  | "ALL"
  | "REGISTER_PENDING"
  | "LOCK_LIFECYCLE"
  | "PASSWORD_RESET"
  | "LEARNING_RESOURCE"
  | "FEEDBACK_CSKH"
  | "ORDER_CLASS"
  | "PREMIUM_COINS"
  | "ANNOUNCEMENT"
  | "OTHER";

export const NOTIFICATION_CATEGORY_LABELS: Record<
  NotificationCategoryKey,
  string
> = {
  ALL: "Tất cả loại",
  REGISTER_PENDING: "Đăng ký chờ duyệt",
  LOCK_LIFECYCLE: "Tự khóa / Khóa - Mở TK",
  PASSWORD_RESET: "Cấp lại mật khẩu",
  LEARNING_RESOURCE: "Bài giảng mới",
  FEEDBACK_CSKH: "Góp ý & CSKH",
  ORDER_CLASS: "Đơn hàng & Lớp học",
  PREMIUM_COINS: "Premium & Xu Chăm",
  ANNOUNCEMENT: "Thông báo chung",
  OTHER: "Khác",
};

export function getNotificationCategory(
  type: string
): Exclude<NotificationCategoryKey, "ALL"> {
  if (type === "ANNOUNCEMENT") return "ANNOUNCEMENT";
  if (
    type === "ADMIN_REGISTER_PENDING" ||
    type === "TEACHER_REGISTER_PENDING" ||
    type === "ACCOUNT_APPROVED" ||
    type === "ADMIN_GOOGLE_FORM_REVIEW"
  ) {
    return "REGISTER_PENDING";
  }
  if (
    type === "ADMIN_ANTI_CHEAT_LOCK" ||
    type === "ACCOUNT_LOCKED" ||
    type === "ACCOUNT_UNLOCKED" ||
    type === "ACCOUNT_DELETED_TRASH" ||
    type === "ACCOUNT_RESTORED" ||
    type === "TEACHER_STUDENT_STATUS_NOTICE"
  ) {
    return "LOCK_LIFECYCLE";
  }
  if (
    type === "ADMIN_PASSWORD_RESET_AUTO" ||
    type === "ADMIN_PASSWORD_RESET_MISMATCH"
  ) {
    return "PASSWORD_RESET";
  }
  if (type === "NEW_LEARNING_RESOURCE") {
    return "LEARNING_RESOURCE";
  }
  if (
    isFeedbackReplyNotificationType(type) ||
    type === "ADMIN_NEW_FEEDBACK" ||
    type === "TEACHER_NEW_FEEDBACK" ||
    type === "ADMIN_NEW_SUPPORT"
  ) {
    return "FEEDBACK_CSKH";
  }
  if (
    type === "ADMIN_NEW_ORDER" ||
    type === "TEACHER_NEW_ORDER" ||
    type === "CLASS_ENROLLED" ||
    type === "CLASS_REMOVED" ||
    type === "CLASS_ENROLL_PENDING" ||
    type === "ADMIN_GOOGLE_FORM_ADD_CLASS"
  ) {
    return "ORDER_CLASS";
  }
  if (type === "PREMIUM_GRANTED" || type === "ADMIN_COIN_GIFT") {
    return "PREMIUM_COINS";
  }
  return "OTHER";
}

function isUrlAllowedForRole(
  url: string,
  role: string | null | undefined
): boolean {
  if (!url.startsWith("/") || url.startsWith("//")) return false;
  if (role === "ADMIN") {
    return !url.startsWith("/student/") && url !== "/student";
  }
  if (role === "TEACHER") {
    return (
      !url.startsWith("/admin") &&
      !url.startsWith("/student/") &&
      url !== "/student"
    );
  }
  if (role === "STUDENT") {
    return !url.startsWith("/admin") && !url.startsWith("/teacher");
  }
  return false;
}

export function extractIdentifierFromNotification(notif: {
  title: string;
  message: string;
  refId?: string | null;
}): {
  orderCode: string | null;
  ticketCode: string | null;
  username: string | null;
  classCode: string | null;
  fallbackQuery: string | null;
} {
  const combined = `${notif.title} ${notif.message}`;

  const orderMatch = combined.match(/\b((?:TL|TOEIC)-[A-Z0-9-]{3,})\b/i);
  const orderCode = orderMatch ? orderMatch[1].toUpperCase() : null;

  const ticketMatch = combined.match(/\b(CSKH-[A-Z0-9]{4,})\b/i);
  const ticketCode = ticketMatch ? ticketMatch[1].toUpperCase() : null;

  // Tìm MSV/mã tài khoản trong dấu ngoặc đơn kiểu "Nguyễn Văn A (2354800101)" hoặc "GV001"
  let username: string | null = null;
  const parenMatches = combined.matchAll(/\(([A-Za-z0-9._-]{3,30})\)/g);
  for (const m of parenMatches) {
    const candidate = m[1];
    if (
      !/^(?:giờ|VN|ngày|lần|slide|sheet|30|7)$/i.test(candidate) &&
      (/[0-9]/.test(candidate) || /^[A-Z0-9._-]{3,20}$/.test(candidate))
    ) {
      username = candidate.toUpperCase();
      break;
    }
  }
  if (!username) {
    const msvMatch = combined.match(/\b(\d{8,12})\b/);
    if (msvMatch) username = msvMatch[1];
  }
  if (!username && notif.refId) {
    const m = notif.refId.match(/^pwd_reset_mismatch:([^:]+):/i);
    if (m?.[1]) username = m[1].toUpperCase();
  }

  let classCode: string | null = null;
  const classMatch = combined.match(
    /(?:lớp(?:\s+học\s+phần)?\s*[:：]?\s*)([A-Za-z0-9_-]{2,24})/i
  );
  if (classMatch?.[1]) {
    const cand = classMatch[1].toUpperCase();
    if (cand !== "CỦA" && cand !== "MỚI" && cand !== "KHÁC") {
      classCode = cand;
    }
  }

  let fallbackQuery: string | null =
    orderCode || ticketCode || username || classCode || null;
  if (!fallbackQuery) {
    const afterColon = notif.title.includes(":")
      ? notif.title.split(":").slice(1).join(":").trim()
      : notif.title.trim();
    if (afterColon.length >= 2) {
      fallbackQuery = afterColon.slice(0, 60);
    }
  }

  return { orderCode, ticketCode, username, classCode, fallbackQuery };
}

function enrichPermittedUrl(
  rawUrl: string,
  notif: { type: string; title: string; message: string; refId?: string | null },
  role: string | null | undefined
): string {
  try {
    const u = new URL(rawUrl, "http://fbu.local");
    const ids = extractIdentifierFromNotification(notif);

    if (u.pathname === "/admin/users") {
      const qVal = u.searchParams.get("q") || ids.username;
      if (qVal && !u.searchParams.get("q")) {
        u.searchParams.set("q", qVal);
      }
      if (qVal && !u.searchParams.get("highlightUser")) {
        u.searchParams.set("highlightUser", qVal);
      }
      return `${u.pathname}${u.search}${u.hash}`;
    }

    if (u.pathname === "/teacher/students") {
      const qVal = u.searchParams.get("q") || ids.username;
      if (qVal && !u.searchParams.get("q")) {
        u.searchParams.set("q", qVal);
      }
      if (qVal && !u.searchParams.get("highlightUser")) {
        u.searchParams.set("highlightUser", qVal);
      }
      return `${u.pathname}${u.search}${u.hash}`;
    }

    if (u.pathname === "/admin/feedback") {
      if (ids.orderCode && !u.searchParams.get("orderCode") && u.searchParams.get("tab") === "orders") {
        u.searchParams.set("orderCode", ids.orderCode);
      }
      if (ids.ticketCode && !u.searchParams.get("ticketCode") && u.searchParams.get("tab") === "tickets") {
        u.searchParams.set("ticketCode", ids.ticketCode);
      }
      return `${u.pathname}${u.search}${u.hash}`;
    }

    if (u.pathname === "/student/profile" && role === "STUDENT") {
      if (notif.type === "PREMIUM_GRANTED" && !u.searchParams.get("highlight")) {
        u.searchParams.set("highlight", "premium");
      } else if (notif.type === "ADMIN_COIN_GIFT" && !u.searchParams.get("highlight")) {
        u.searchParams.set("highlight", "coins");
      }
      return `${u.pathname}${u.search}${u.hash}`;
    }

    if (u.pathname === "/student/classes" && role === "STUDENT") {
      if (ids.classCode && !u.searchParams.get("classId") && !u.searchParams.get("q")) {
        u.searchParams.set("q", ids.classCode);
      }
      return `${u.pathname}${u.search}${u.hash}`;
    }

    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return rawUrl;
  }
}

/**
 * Chuẩn hóa đường dẫn "Xem chi tiết" cho mọi thông báo (kể cả thông báo cũ chưa gắn actionUrl/refId),
 * luôn kiểm tra đúng vai trò được phép mở và điền sẵn mã/tên tìm kiếm để cuộn tới & làm nổi bật.
 */
export function resolveNotificationTargetUrl(
  notif: {
    type: string;
    title: string;
    message: string;
    actionUrl?: string | null;
    refId?: string | null;
  },
  role: string | null | undefined
): string | null {
  const explicit = notif.actionUrl?.trim() || "";
  if (explicit && isUrlAllowedForRole(explicit, role)) {
    return enrichPermittedUrl(explicit, notif, role);
  }

  const ids = extractIdentifierFromNotification(notif);

  // Phản hồi góp ý (mọi vai trò đều mở trang Góp ý của mình)
  if (isFeedbackReplyNotificationType(notif.type)) {
    return notif.refId
      ? `/feedback?reportId=${encodeURIComponent(notif.refId)}`
      : "/feedback";
  }

  // Bài giảng mới
  if (notif.type === "NEW_LEARNING_RESOURCE") {
    if (role === "STUDENT") {
      if (notif.refId) return `/student/resources/${encodeURIComponent(notif.refId)}`;
      return ids.fallbackQuery
        ? `/student/resources?q=${encodeURIComponent(ids.fallbackQuery)}`
        : "/student/resources";
    }
    if (role === "TEACHER" || role === "ADMIN") {
      return notif.refId
        ? `/teacher/resources/${encodeURIComponent(notif.refId)}`
        : "/teacher/resources";
    }
  }

  // Premium / Xu Chăm
  if (notif.type === "PREMIUM_GRANTED") {
    if (role === "STUDENT") return "/student/profile?highlight=premium";
    if (role === "TEACHER") {
      return ids.username
        ? `/teacher/students?q=${encodeURIComponent(ids.username)}&highlightUser=${encodeURIComponent(ids.username)}`
        : "/teacher/students";
    }
    if (role === "ADMIN") {
      return ids.username
        ? `/admin/users?q=${encodeURIComponent(ids.username)}&highlightUser=${encodeURIComponent(ids.username)}`
        : "/admin/users";
    }
  }

  if (notif.type === "ADMIN_COIN_GIFT") {
    return role === "STUDENT"
      ? "/student/profile?highlight=coins"
      : "/profile";
  }

  // Đơn hàng / CSKH / Góp ý mới
  if (notif.type === "ADMIN_NEW_ORDER") {
    if (role !== "ADMIN") return null;
    if (ids.orderCode?.startsWith("TOEIC-")) {
      return `/admin/toeic-orders?q=${encodeURIComponent(ids.orderCode)}&orderCode=${encodeURIComponent(ids.orderCode)}`;
    }
    const q = ids.orderCode || ids.username || ids.fallbackQuery;
    return q
      ? `/admin/feedback?tab=orders&orderCode=${encodeURIComponent(ids.orderCode || q)}&q=${encodeURIComponent(q)}`
      : "/admin/feedback?tab=orders";
  }

  if (notif.type === "TEACHER_NEW_ORDER") {
    if (role !== "TEACHER" && role !== "ADMIN") return null;
    return ids.orderCode
      ? `/teacher/classes?orderCode=${encodeURIComponent(ids.orderCode)}`
      : "/teacher/classes";
  }

  if (notif.type === "ADMIN_NEW_SUPPORT") {
    if (role !== "ADMIN") return null;
    const q = ids.ticketCode || ids.username || ids.fallbackQuery;
    return q
      ? `/admin/feedback?tab=tickets&ticketCode=${encodeURIComponent(ids.ticketCode || q)}&q=${encodeURIComponent(q)}`
      : "/admin/feedback?tab=tickets";
  }

  if (notif.type === "ADMIN_NEW_FEEDBACK") {
    if (role !== "ADMIN") return null;
    const sp = new URLSearchParams({ tab: "feedback" });
    if (notif.refId) sp.set("reportId", notif.refId);
    if (ids.fallbackQuery) sp.set("q", ids.fallbackQuery);
    return `/admin/feedback?${sp.toString()}`;
  }

  if (notif.type === "TEACHER_NEW_FEEDBACK") {
    if (role !== "TEACHER" && role !== "ADMIN") return null;
    const sp = new URLSearchParams();
    if (notif.refId) sp.set("reportId", notif.refId);
    if (ids.fallbackQuery) sp.set("q", ids.fallbackQuery);
    const qs = sp.toString();
    return qs ? `/teacher/feedback?${qs}` : "/teacher/feedback";
  }

  // Lớp học
  if (
    notif.type === "CLASS_ENROLLED" ||
    notif.type === "CLASS_REMOVED" ||
    notif.type === "CLASS_ENROLL_PENDING"
  ) {
    if (role === "STUDENT") {
      return ids.classCode
        ? `/student/classes?q=${encodeURIComponent(ids.classCode)}`
        : "/student/classes";
    }
    if (role === "TEACHER") {
      return ids.username
        ? `/teacher/students?q=${encodeURIComponent(ids.username)}&highlightUser=${encodeURIComponent(ids.username)}`
        : "/teacher/classes";
    }
    if (role === "ADMIN") {
      return ids.username
        ? `/admin/users?q=${encodeURIComponent(ids.username)}&highlightUser=${encodeURIComponent(ids.username)}`
        : "/admin/classes";
    }
  }

  // Đăng ký chờ duyệt / Tự khóa / Khóa - Mở / Cấp lại mật khẩu / Form
  const isAccountEvent =
    notif.type === "ADMIN_REGISTER_PENDING" ||
    notif.type === "TEACHER_REGISTER_PENDING" ||
    notif.type === "ADMIN_ANTI_CHEAT_LOCK" ||
    notif.type === "ADMIN_PASSWORD_RESET_AUTO" ||
    notif.type === "ADMIN_PASSWORD_RESET_MISMATCH" ||
    notif.type === "ADMIN_GOOGLE_FORM_ADD_CLASS" ||
    notif.type === "ADMIN_GOOGLE_FORM_REVIEW" ||
    notif.type === "ACCOUNT_LOCKED" ||
    notif.type === "ACCOUNT_UNLOCKED" ||
    notif.type === "ACCOUNT_DELETED_TRASH" ||
    notif.type === "ACCOUNT_RESTORED" ||
    notif.type === "ACCOUNT_APPROVED" ||
    notif.type === "TEACHER_STUDENT_STATUS_NOTICE";

  if (isAccountEvent) {
    const q = ids.username || ids.fallbackQuery;
    if (role === "ADMIN") {
      const sp = new URLSearchParams();
      if (notif.type === "ACCOUNT_DELETED_TRASH") sp.set("status", "TRASH");
      if (q) {
        sp.set("q", q);
        if (ids.username) sp.set("highlightUser", ids.username);
      }
      const qs = sp.toString();
      return qs ? `/admin/users?${qs}` : "/admin/users";
    }
    if (role === "TEACHER") {
      const sp = new URLSearchParams();
      if (q) {
        sp.set("q", q);
        if (ids.username) sp.set("highlightUser", ids.username);
      }
      const qs = sp.toString();
      return qs ? `/teacher/students?${qs}` : "/teacher/students";
    }
    if (role === "STUDENT") {
      return notif.type === "ACCOUNT_APPROVED"
        ? "/student/classes"
        : "/student/profile";
    }
  }

  // Fallback an toàn theo vai trò
  if (role === "ADMIN") {
    return ids.fallbackQuery
      ? `/admin/users?q=${encodeURIComponent(ids.fallbackQuery)}`
      : "/admin";
  }
  if (role === "TEACHER") {
    return ids.fallbackQuery
      ? `/teacher/students?q=${encodeURIComponent(ids.fallbackQuery)}`
      : "/teacher";
  }
  if (role === "STUDENT") {
    return "/student";
  }
  return null;
}
