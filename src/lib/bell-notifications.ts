import {
  FEEDBACK_REPLY_NOTIFICATION_TYPES,
  isFeedbackReplyNotificationType,
} from "@/lib/feedback-notifications";

export interface BellActionItem {
  id: string;
  kind:
    | "PENDING_ORDERS"
    | "PENDING_ENROLLMENTS"
    | "NEW_FEEDBACK"
    | "NEW_SUPPORT"
    | "PENDING_USERS"
    | "PENDING_PASSWORD_RESETS"
    | "TOEIC_ISSUES"
    | "STUDENT_PENDING_ENROLLMENTS"
    | "DUE_REVIEW";
  title: string;
  description: string;
  count: number;
  href: string;
  tone: "amber" | "rose" | "blue" | "indigo";
}

export interface BellUserNotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  amountCoins: number | null;
  note: string | null;
  actionUrl?: string | null;
  refId?: string | null;
  createdAt: string;
}

export interface BellWorkCounts {
  pendingOrders: number;
  pendingEnrollments: number;
  newFeedback: number;
  newSupport: number;
  pendingUsers: number;
  pendingPasswordResets: number;
  toeicIssues: number;
  studentPendingEnrollments: number;
  dueReviewCount: number;
}

export const EMPTY_BELL_WORK_COUNTS: BellWorkCounts = {
  pendingOrders: 0,
  pendingEnrollments: 0,
  newFeedback: 0,
  newSupport: 0,
  pendingUsers: 0,
  pendingPasswordResets: 0,
  toeicIssues: 0,
  studentPendingEnrollments: 0,
  dueReviewCount: 0,
};

function safeCount(val?: number | null): number {
  return typeof val === "number" && Number.isFinite(val) && val > 0
    ? Math.floor(val)
    : 0;
}

export function normalizeBellWorkCounts(
  raw?: Partial<BellWorkCounts> | null
): BellWorkCounts {
  if (!raw) return { ...EMPTY_BELL_WORK_COUNTS };
  return {
    pendingOrders: safeCount(raw.pendingOrders),
    pendingEnrollments: safeCount(raw.pendingEnrollments),
    newFeedback: safeCount(raw.newFeedback),
    newSupport: safeCount(raw.newSupport),
    pendingUsers: safeCount(raw.pendingUsers),
    pendingPasswordResets: safeCount(raw.pendingPasswordResets),
    toeicIssues: safeCount(raw.toeicIssues),
    studentPendingEnrollments: safeCount(raw.studentPendingEnrollments),
    dueReviewCount: safeCount(raw.dueReviewCount),
  };
}

/**
 * Loại trừ các UserNotification đã có bộ đếm chuyên biệt trong bellActionItems hoặc unreadFeedbackReplyCount
 * để Chuông, Badge menu, Thẻ góc phải và Trang Tất cả thông báo không bao giờ cộng trùng cùng 1 sự kiện 2 lần.
 */
export const REDUNDANT_BELL_USER_NOTIFICATION_TYPE_LIST = [
  "ADMIN_PASSWORD_RESET_MISMATCH",
  "CLASS_ENROLL_PENDING",
  "ADMIN_REGISTER_PENDING",
  "TEACHER_REGISTER_PENDING",
  "ADMIN_NEW_ORDER",
  "TEACHER_NEW_ORDER",
  "ADMIN_NEW_SUPPORT",
  "ADMIN_NEW_FEEDBACK",
  "TEACHER_NEW_FEEDBACK",
] as const;

export const REDUNDANT_BELL_USER_NOTIFICATION_TYPES = new Set<string>(
  REDUNDANT_BELL_USER_NOTIFICATION_TYPE_LIST
);

export const BELL_EXCLUDED_USER_NOTIFICATION_TYPE_LIST = [
  ...REDUNDANT_BELL_USER_NOTIFICATION_TYPE_LIST,
  ...FEEDBACK_REPLY_NOTIFICATION_TYPES,
] as const;

export function isRedundantBellUserNotificationType(type: string): boolean {
  return REDUNDANT_BELL_USER_NOTIFICATION_TYPES.has(type);
}

export function isBellExcludedUserNotificationType(type: string): boolean {
  return (
    isFeedbackReplyNotificationType(type) ||
    REDUNDANT_BELL_USER_NOTIFICATION_TYPES.has(type)
  );
}

export function filterBellUserNotifications<T extends { type: string }>(
  items: T[]
): T[] {
  return items.filter((item) => !isBellExcludedUserNotificationType(item.type));
}

/**
 * Lọc thẻ thông báo nổi góc phải: giữ các thông báo cá nhân chưa đọc và phản hồi góp ý,
 * loại trừ các bản ghi bóng trùng với mục Việc cần xử lý để bấm đóng thẻ luôn đồng bộ với Chuông.
 */
export function filterCornerUserNotifications<T extends { type: string }>(
  items: T[]
): T[] {
  return items.filter(
    (item) => !REDUNDANT_BELL_USER_NOTIFICATION_TYPES.has(item.type)
  );
}

export function buildBellActionItems(
  role: "ADMIN" | "TEACHER" | "STUDENT",
  counts: Partial<BellWorkCounts>
): BellActionItem[] {
  const items: BellActionItem[] = [];
  const c = normalizeBellWorkCounts(counts);

  if (role === "ADMIN") {
    if (c.pendingOrders > 0) {
      items.push({
        id: "admin-pending-orders",
        kind: "PENDING_ORDERS",
        title: `Có ${c.pendingOrders} đơn mua/đăng ký lớp chờ duyệt`,
        description: "Bấm để mở danh sách đơn và xác nhận cho sinh viên.",
        count: c.pendingOrders,
        href: "/admin/feedback?tab=orders",
        tone: "amber",
      });
    }

    if (c.pendingEnrollments > 0) {
      items.push({
        id: "admin-pending-enrollments",
        kind: "PENDING_ENROLLMENTS",
        title: `Có ${c.pendingEnrollments} yêu cầu vào lớp chờ duyệt`,
        description: "Bấm để mở quản lý lớp và duyệt sinh viên vào lớp.",
        count: c.pendingEnrollments,
        href: "/teacher/classes",
        tone: "indigo",
      });
    }

    if (c.newFeedback > 0) {
      items.push({
        id: "admin-new-feedback",
        kind: "NEW_FEEDBACK",
        title: `Có ${c.newFeedback} góp ý & báo lỗi chưa xử lý`,
        description: "Bấm để xem và phản hồi góp ý từ sinh viên.",
        count: c.newFeedback,
        href: "/admin/feedback?tab=feedback&status=NEW",
        tone: "rose",
      });
    }

    if (c.newSupport > 0) {
      items.push({
        id: "admin-new-support",
        kind: "NEW_SUPPORT",
        title: `Có ${c.newSupport} tin nhắn CSKH mới`,
        description: "Bấm để trả lời và đánh dấu xử lý hỗ trợ.",
        count: c.newSupport,
        href: "/admin/feedback?tab=tickets",
        tone: "blue",
      });
    }

    if (c.pendingUsers > 0) {
      items.push({
        id: "admin-pending-users",
        kind: "PENDING_USERS",
        title: `Có ${c.pendingUsers} tài khoản đăng ký chờ duyệt`,
        description: "Bấm để duyệt hoặc từ chối tài khoản sinh viên mới.",
        count: c.pendingUsers,
        href: "/admin/users?status=PENDING",
        tone: "amber",
      });
    }

    if (c.pendingPasswordResets > 0) {
      items.push({
        id: "admin-pending-password-resets",
        kind: "PENDING_PASSWORD_RESETS",
        title: `Có ${c.pendingPasswordResets} yêu cầu quên mật khẩu cần kiểm tra`,
        description: "Bấm để xem yêu cầu chưa khớp Gmail hoặc hủy yêu cầu.",
        count: c.pendingPasswordResets,
        href: "/admin/users",
        tone: "rose",
      });
    }

    if (c.toeicIssues > 0) {
      items.push({
        id: "admin-toeic-issues",
        kind: "TOEIC_ISSUES",
        title: `Có ${c.toeicIssues} đơn TOEIC cần hỗ trợ`,
        description: "Bấm để kiểm tra đơn sai số tiền, lỗi email hoặc cần hỗ trợ.",
        count: c.toeicIssues,
        href: "/admin/toeic-orders",
        tone: "rose",
      });
    }

    return items;
  }

  if (role === "TEACHER") {
    if (c.pendingOrders > 0) {
      items.push({
        id: "teacher-pending-orders",
        kind: "PENDING_ORDERS",
        title: `Có ${c.pendingOrders} đơn mua/đăng ký lớp chờ xác nhận`,
        description: "Bấm để mở Lớp học và xác nhận đơn thuộc lớp bạn phụ trách.",
        count: c.pendingOrders,
        href: "/teacher/classes",
        tone: "amber",
      });
    }

    if (c.pendingEnrollments > 0) {
      items.push({
        id: "teacher-pending-enrollments",
        kind: "PENDING_ENROLLMENTS",
        title: `Có ${c.pendingEnrollments} yêu cầu vào lớp chờ duyệt`,
        description: "Bấm để mở Lớp học và duyệt sinh viên vào lớp.",
        count: c.pendingEnrollments,
        href: "/teacher/classes",
        tone: "indigo",
      });
    }

    if (c.pendingUsers > 0) {
      items.push({
        id: "teacher-pending-users",
        kind: "PENDING_USERS",
        title: `Có ${c.pendingUsers} tài khoản sinh viên chờ duyệt`,
        description: "Bấm để duyệt tài khoản sinh viên đăng ký lớp của bạn.",
        count: c.pendingUsers,
        href: "/teacher/students?status=PENDING",
        tone: "amber",
      });
    }

    if (c.newFeedback > 0) {
      items.push({
        id: "teacher-new-feedback",
        kind: "NEW_FEEDBACK",
        title: `Có ${c.newFeedback} góp ý & báo lỗi mới`,
        description: "Bấm để xem và phản hồi báo lỗi câu hỏi trong bài của bạn.",
        count: c.newFeedback,
        href: "/teacher/feedback?status=NEW",
        tone: "rose",
      });
    }

    return items;
  }

  // STUDENT
  if (c.studentPendingEnrollments > 0) {
    items.push({
      id: "student-pending-enrollments",
      kind: "STUDENT_PENDING_ENROLLMENTS",
      title: `Bạn có ${c.studentPendingEnrollments} yêu cầu vào lớp đang chờ duyệt`,
      description: "Bấm để xem trạng thái yêu cầu vào lớp học phần của bạn.",
      count: c.studentPendingEnrollments,
      href: "/student/classes",
      tone: "blue",
    });
  }

  if (c.dueReviewCount > 0) {
    items.push({
      id: "student-due-review",
      kind: "DUE_REVIEW",
      title: `Có ${c.dueReviewCount} câu cần ôn tập (sai / chưa chắc / đến hạn)`,
      description: "Bấm để mở Ôn tập theo từng lớp và từng bài.",
      count: c.dueReviewCount,
      href: "/student/review",
      tone: "indigo",
    });
  }

  return items;
}

export interface UnifiedNavBadgeSummary {
  bellTotal: number;
  actionItemsTotal: number;
  pendingWorkTotal: number;
  unreadAnnouncementCount: number;
  unreadUserNotificationCount: number;
  unreadHistoryTotal: number;
  adminUsersBadge: number;
  adminClassesBadge: number;
  adminInboxBadge: number;
  adminAnnouncementsBadge: number;
  teacherClassesBadge: number;
  teacherStudentsBadge: number;
  teacherFeedbackBadge: number;
  studentClassesBadge: number;
  studentReviewBadge: number;
  myFeedbackBadge: number;
  profileCheckBadge: number;
  personalNoticeBadge: number;
}

/**
 * Nguồn tính toán duy nhất đảm bảo:
 * Tổng số hiển thị trên Chuông === Tổng số trên tất cả các mục chức năng tương ứng theo từng vai trò
 * === Tổng "Việc cần xử lý + Thông báo chưa đọc" trên trang Tất cả thông báo.
 */
export function computeUnifiedNavBadges(params: {
  role: string | null | undefined;
  actionItems: BellActionItem[];
  unreadAnnouncementCount: number;
  userNotificationCount: number;
  unreadFeedbackReplyCount: number;
  needsProfileCheck: boolean;
}): UnifiedNavBadgeSummary {
  const byKind = new Map<BellActionItem["kind"], number>();
  let actionItemsTotal = 0;
  for (const item of params.actionItems) {
    const cnt = safeCount(item.count);
    actionItemsTotal += cnt;
    byKind.set(item.kind, (byKind.get(item.kind) ?? 0) + cnt);
  }

  const unreadAnnouncements = safeCount(params.unreadAnnouncementCount);
  const userNotifs = safeCount(params.userNotificationCount);
  const myFeedbackBadge = safeCount(params.unreadFeedbackReplyCount);
  const profileCheckBadge = params.needsProfileCheck ? 1 : 0;
  const pendingWorkTotal =
    actionItemsTotal + myFeedbackBadge + profileCheckBadge;
  const unreadHistoryTotal = unreadAnnouncements + userNotifs;
  const personalNoticeBadge =
    unreadAnnouncements + userNotifs + profileCheckBadge;

  const bellTotal = pendingWorkTotal + unreadHistoryTotal;

  const pendingOrders = byKind.get("PENDING_ORDERS") ?? 0;
  const pendingEnrollments = byKind.get("PENDING_ENROLLMENTS") ?? 0;
  const newFeedback = byKind.get("NEW_FEEDBACK") ?? 0;
  const newSupport = byKind.get("NEW_SUPPORT") ?? 0;
  const pendingUsers = byKind.get("PENDING_USERS") ?? 0;
  const pendingPasswordResets = byKind.get("PENDING_PASSWORD_RESETS") ?? 0;
  const toeicIssues = byKind.get("TOEIC_ISSUES") ?? 0;
  const studentPendingEnrollments =
    byKind.get("STUDENT_PENDING_ENROLLMENTS") ?? 0;
  const dueReviewCount = byKind.get("DUE_REVIEW") ?? 0;

  return {
    bellTotal,
    actionItemsTotal,
    pendingWorkTotal,
    unreadAnnouncementCount: unreadAnnouncements,
    unreadUserNotificationCount: userNotifs,
    unreadHistoryTotal,
    // ADMIN: bellTotal = adminUsersBadge + adminClassesBadge + adminInboxBadge + adminAnnouncementsBadge + myFeedbackBadge
    adminUsersBadge: pendingUsers + pendingPasswordResets,
    adminClassesBadge: pendingEnrollments,
    adminInboxBadge: pendingOrders + newSupport + newFeedback + toeicIssues,
    adminAnnouncementsBadge: personalNoticeBadge,
    // TEACHER: bellTotal = teacherClassesBadge + teacherStudentsBadge + teacherFeedbackBadge + myFeedbackBadge + personalNoticeBadge
    teacherClassesBadge: pendingOrders + pendingEnrollments,
    teacherStudentsBadge: pendingUsers,
    teacherFeedbackBadge: newFeedback,
    // STUDENT: bellTotal = studentClassesBadge + studentReviewBadge + myFeedbackBadge + personalNoticeBadge
    studentClassesBadge: studentPendingEnrollments,
    studentReviewBadge: dueReviewCount,
    myFeedbackBadge,
    profileCheckBadge,
    personalNoticeBadge,
  };
}
