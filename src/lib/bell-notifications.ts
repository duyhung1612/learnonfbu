import { isFeedbackReplyNotificationType } from "@/lib/feedback-notifications";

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
    | "STUDENT_PENDING_ENROLLMENTS";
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
}

export function buildBellActionItems(
  role: "ADMIN" | "TEACHER" | "STUDENT",
  counts: Partial<BellWorkCounts>
): BellActionItem[] {
  const items: BellActionItem[] = [];
  const n = (val?: number) => (Number.isFinite(val) && (val as number) > 0 ? Math.floor(val as number) : 0);

  if (role === "ADMIN") {
    const pendingOrders = n(counts.pendingOrders);
    if (pendingOrders > 0) {
      items.push({
        id: "admin-pending-orders",
        kind: "PENDING_ORDERS",
        title: `Có ${pendingOrders} đơn mua/đăng ký lớp chờ duyệt`,
        description: "Bấm để mở danh sách đơn và xác nhận cho học sinh.",
        count: pendingOrders,
        href: "/admin/feedback?tab=orders",
        tone: "amber",
      });
    }

    const pendingEnrollments = n(counts.pendingEnrollments);
    if (pendingEnrollments > 0) {
      items.push({
        id: "admin-pending-enrollments",
        kind: "PENDING_ENROLLMENTS",
        title: `Có ${pendingEnrollments} yêu cầu vào lớp chờ duyệt`,
        description: "Bấm để mở quản lý lớp và duyệt sinh viên vào lớp.",
        count: pendingEnrollments,
        href: "/teacher/classes",
        tone: "indigo",
      });
    }

    const newFeedback = n(counts.newFeedback);
    if (newFeedback > 0) {
      items.push({
        id: "admin-new-feedback",
        kind: "NEW_FEEDBACK",
        title: `Có ${newFeedback} góp ý & báo lỗi chưa xử lý`,
        description: "Bấm để xem và phản hồi góp ý từ sinh viên.",
        count: newFeedback,
        href: "/admin/feedback?tab=feedback&status=NEW",
        tone: "rose",
      });
    }

    const newSupport = n(counts.newSupport);
    if (newSupport > 0) {
      items.push({
        id: "admin-new-support",
        kind: "NEW_SUPPORT",
        title: `Có ${newSupport} tin nhắn CSKH mới`,
        description: "Bấm để trả lời và đánh dấu xử lý hỗ trợ.",
        count: newSupport,
        href: "/admin/feedback?tab=tickets",
        tone: "blue",
      });
    }

    const pendingUsers = n(counts.pendingUsers);
    if (pendingUsers > 0) {
      items.push({
        id: "admin-pending-users",
        kind: "PENDING_USERS",
        title: `Có ${pendingUsers} tài khoản đăng ký chờ duyệt`,
        description: "Bấm để duyệt hoặc từ chối tài khoản sinh viên mới.",
        count: pendingUsers,
        href: "/admin/users?status=PENDING",
        tone: "amber",
      });
    }

    const pendingPasswordResets = n(counts.pendingPasswordResets);
    if (pendingPasswordResets > 0) {
      items.push({
        id: "admin-pending-password-resets",
        kind: "PENDING_PASSWORD_RESETS",
        title: `Có ${pendingPasswordResets} yêu cầu quên mật khẩu cần kiểm tra`,
        description: "Bấm để xem yêu cầu chưa khớp Gmail hoặc hủy yêu cầu.",
        count: pendingPasswordResets,
        href: "/admin/users",
        tone: "rose",
      });
    }

    const toeicIssues = n(counts.toeicIssues);
    if (toeicIssues > 0) {
      items.push({
        id: "admin-toeic-issues",
        kind: "TOEIC_ISSUES",
        title: `Có ${toeicIssues} đơn TOEIC cần hỗ trợ`,
        description: "Bấm để kiểm tra đơn sai số tiền, lỗi email hoặc cần hỗ trợ.",
        count: toeicIssues,
        href: "/admin/toeic-orders",
        tone: "rose",
      });
    }

    return items;
  }

  if (role === "TEACHER") {
    const pendingOrders = n(counts.pendingOrders);
    if (pendingOrders > 0) {
      items.push({
        id: "teacher-pending-orders",
        kind: "PENDING_ORDERS",
        title: `Có ${pendingOrders} đơn mua/đăng ký lớp chờ xác nhận`,
        description: "Bấm để mở Lớp học và xác nhận đơn thuộc lớp bạn phụ trách.",
        count: pendingOrders,
        href: "/teacher/classes",
        tone: "amber",
      });
    }

    const pendingEnrollments = n(counts.pendingEnrollments);
    if (pendingEnrollments > 0) {
      items.push({
        id: "teacher-pending-enrollments",
        kind: "PENDING_ENROLLMENTS",
        title: `Có ${pendingEnrollments} yêu cầu vào lớp chờ duyệt`,
        description: "Bấm để mở Lớp học và duyệt sinh viên vào lớp.",
        count: pendingEnrollments,
        href: "/teacher/classes",
        tone: "indigo",
      });
    }

    const pendingUsers = n(counts.pendingUsers);
    if (pendingUsers > 0) {
      items.push({
        id: "teacher-pending-users",
        kind: "PENDING_USERS",
        title: `Có ${pendingUsers} tài khoản sinh viên chờ duyệt`,
        description: "Bấm để duyệt tài khoản sinh viên đăng ký lớp của bạn.",
        count: pendingUsers,
        href: "/teacher/students?status=PENDING",
        tone: "amber",
      });
    }

    const newFeedback = n(counts.newFeedback);
    if (newFeedback > 0) {
      items.push({
        id: "teacher-new-feedback",
        kind: "NEW_FEEDBACK",
        title: `Có ${newFeedback} góp ý & báo lỗi mới`,
        description: "Bấm để xem và phản hồi báo lỗi câu hỏi trong bài của bạn.",
        count: newFeedback,
        href: "/teacher/feedback?status=NEW",
        tone: "rose",
      });
    }

    return items;
  }

  // STUDENT
  const studentPendingEnrollments = n(counts.studentPendingEnrollments);
  if (studentPendingEnrollments > 0) {
    items.push({
      id: "student-pending-enrollments",
      kind: "STUDENT_PENDING_ENROLLMENTS",
      title: `Bạn có ${studentPendingEnrollments} yêu cầu vào lớp đang chờ duyệt`,
      description: "Bấm để xem trạng thái yêu cầu vào lớp học phần của bạn.",
      count: studentPendingEnrollments,
      href: "/student/classes",
      tone: "blue",
    });
  }

  return items;
}

export function filterBellUserNotifications<T extends { type: string }>(
  items: T[]
): T[] {
  return items.filter((item) => !isFeedbackReplyNotificationType(item.type));
}
