import { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  ADMIN_ACTIONABLE_PENDING_USER_WHERE,
  AUTO_PASSWORD_RESET_DETAIL_PREFIX,
  getActionablePendingOrderCondSql,
  getPendingPasswordResetSince,
  getStandalonePendingEnrollmentCondSql,
  getStudentActivePendingEnrollmentCondSql,
} from "@/lib/pending-orders-sql";
import {
  buildTeacherFeedbackScopeWhere,
  buildUnreadFeedbackReplyWhere,
} from "@/lib/feedback-notifications";
import {
  buildBuyerNameEmailLookup,
  PLACEHOLDER_BUYER_NAME,
} from "@/lib/batch-queries";
import { extractEmailFromContact } from "@/lib/email-utils";
import { normalizeRoleTerminologyForDisplay } from "@/lib/role-terminology";
import type { BellWorkCounts } from "@/lib/bell-notifications";

export type PendingWorkItemKind =
  | "PENDING_ORDERS"
  | "PENDING_ENROLLMENTS"
  | "PENDING_USERS"
  | "NEW_FEEDBACK"
  | "NEW_SUPPORT"
  | "PENDING_PASSWORD_RESETS"
  | "TOEIC_ISSUES"
  | "STUDENT_PENDING_ENROLLMENTS"
  | "DUE_REVIEW"
  | "FEEDBACK_REPLY"
  | "PROFILE_CHECK";

export interface PendingWorkDetailItem {
  id: string;
  kind: PendingWorkItemKind;
  title: string;
  description: string;
  meta: string | null;
  targetUrl: string;
  ctaLabel: string;
  createdAt: string;
  /** Số mục đóng góp vào bộ đếm thống nhất (thường = 1; riêng DUE_REVIEW = dueReviewCount). */
  weight: number;
  /** ID góp ý nếu là phản hồi góp ý (cho phép đánh dấu đã đọc trực tiếp). */
  feedbackReportId?: string;
}

export interface PendingWorkLoadResult {
  items: PendingWorkDetailItem[];
  /** Các khóa tham chiếu đang còn chờ xử lý để tránh gắn nhãn "Chưa đọc" trùng ở Lịch sử thông báo. */
  activeOrderIds: string[];
  activeFeedbackIds: string[];
  activeSupportTicketCodes: string[];
  activePendingUsernames: string[];
  activePasswordResetUsernames: string[];
  activeEnrollmentClassCodes: string[];
  unreadFeedbackReportIds: string[];
}

const MAX_ITEMS_PER_CATEGORY = 200;

function formatVnd(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return "0đ";
  }
  return `${Math.round(amount).toLocaleString("vi-VN")}đ`;
}

export async function loadPendingWorkDetailsForUser(params: {
  userId: string;
  role: Role;
  workCounts: Partial<BellWorkCounts> | undefined;
  unreadFeedbackReplyCount: number;
  needsProfileCheck: boolean;
}): Promise<PendingWorkLoadResult> {
  const { userId, role, workCounts, unreadFeedbackReplyCount, needsProfileCheck } =
    params;

  const items: PendingWorkDetailItem[] = [];
  const activeOrderIds: string[] = [];
  const activeFeedbackIds: string[] = [];
  const activeSupportTicketCodes: string[] = [];
  const activePendingUsernames: string[] = [];
  const activePasswordResetUsernames: string[] = [];
  const activeEnrollmentClassCodes: string[] = [];
  const unreadFeedbackReportIds: string[] = [];

  const nowIso = new Date().toISOString();

  // 1. Nhắc kiểm tra hồ sơ cá nhân (áp dụng mọi vai trò khi bật)
  if (needsProfileCheck) {
    items.push({
      id: "work:profile-check",
      kind: "PROFILE_CHECK",
      title: "Kiểm tra & xác nhận thông tin cá nhân",
      description:
        "Vui lòng mở trang cá nhân để xác nhận họ tên, Gmail, ngành học và SĐT Zalo.",
      meta: "Cần xác nhận 1 lần",
      targetUrl:
        role === "STUDENT"
          ? "/student/profile?review=1#personal-info-section"
          : "/profile?review=1#personal-info-section",
      ctaLabel: "Xác nhận ngay",
      createdAt: nowIso,
      weight: 1,
    });
  }

  // 2. Phản hồi góp ý chưa đọc của chính tài khoản (mọi vai trò)
  const unreadRepliesPromise =
    unreadFeedbackReplyCount > 0
      ? prisma.feedbackReport
          .findMany({
            where: buildUnreadFeedbackReplyWhere(userId),
            orderBy: [{ repliedAt: "desc" }, { createdAt: "desc" }],
            take: MAX_ITEMS_PER_CATEGORY,
            select: {
              id: true,
              title: true,
              teacherReply: true,
              repliedAt: true,
              createdAt: true,
              replier: { select: { fullName: true, role: true } },
            },
          })
          .catch(() => [])
      : Promise.resolve([]);

  if (role === "ADMIN") {
    const sinceReset = getPendingPasswordResetSince();
    const [
      unreadReplies,
      pendingOrderIdRows,
      pendingEnrollmentIdRows,
      pendingUsers,
      newFeedbackRows,
      newSupportRows,
      pendingResetLogs,
      toeicIssueRows,
    ] = await Promise.all([
      unreadRepliesPromise,
      (workCounts?.pendingOrders ?? 0) > 0
        ? prisma
            .$queryRaw<Array<{ id: string }>>(Prisma.sql`
              SELECT o."id"
              FROM "ClassMaterialOrder" o
              WHERE ${getActionablePendingOrderCondSql()}
              ORDER BY o."paymentConfirmed" DESC, o."createdAt" DESC
              LIMIT ${MAX_ITEMS_PER_CATEGORY}
            `)
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.pendingEnrollments ?? 0) > 0
        ? prisma
            .$queryRaw<Array<{ id: string }>>(Prisma.sql`
              SELECT ce."id"
              FROM "ClassEnrollment" ce
              INNER JOIN "User" u ON u."id" = ce."studentId"
              WHERE ${getStandalonePendingEnrollmentCondSql()}
              ORDER BY ce."createdAt" DESC
              LIMIT ${MAX_ITEMS_PER_CATEGORY}
            `)
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.pendingUsers ?? 0) > 0
        ? prisma.user
            .findMany({
              where: ADMIN_ACTIONABLE_PENDING_USER_WHERE,
              orderBy: { createdAt: "desc" },
              take: MAX_ITEMS_PER_CATEGORY,
              select: {
                id: true,
                username: true,
                fullName: true,
                createdAt: true,
                enrollments: {
                  select: { class: { select: { code: true } } },
                },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.newFeedback ?? 0) > 0
        ? prisma.feedbackReport
            .findMany({
              where: { status: "NEW" },
              orderBy: { createdAt: "desc" },
              take: MAX_ITEMS_PER_CATEGORY,
              select: {
                id: true,
                category: true,
                title: true,
                description: true,
                createdAt: true,
                user: { select: { fullName: true, username: true } },
                exam: { select: { title: true, shareCode: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.newSupport ?? 0) > 0
        ? prisma.supportMessage
            .findMany({
              where: { status: "NEW" },
              orderBy: { createdAt: "desc" },
              take: MAX_ITEMS_PER_CATEGORY,
              select: {
                id: true,
                ticketCode: true,
                topic: true,
                senderName: true,
                studentCode: true,
                message: true,
                createdAt: true,
                class: { select: { code: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.pendingPasswordResets ?? 0) > 0
        ? prisma.accessLog
            .findMany({
              where: {
                action: "PASSWORD_RESET_REQUEST",
                createdAt: { gte: sinceReset },
                NOT: {
                  detail: { startsWith: AUTO_PASSWORD_RESET_DETAIL_PREFIX },
                },
              },
              orderBy: { createdAt: "desc" },
              take: MAX_ITEMS_PER_CATEGORY,
              select: {
                id: true,
                username: true,
                detail: true,
                createdAt: true,
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.toeicIssues ?? 0) > 0
        ? prisma.toeicOrder
            .findMany({
              where: {
                toeicStatus: {
                  in: ["NEEDS_SUPPORT", "WRONG_AMOUNT", "EMAIL_FAILED"],
                },
              },
              orderBy: { createdAt: "desc" },
              take: MAX_ITEMS_PER_CATEGORY,
              select: {
                id: true,
                toeicStatus: true,
                fullName: true,
                studentCode: true,
                createdAt: true,
                order: { select: { orderCode: true, amountVnd: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const orderIds = pendingOrderIdRows.map((r) => r.id);
    const enrollmentIds = pendingEnrollmentIdRows.map((r) => r.id);

    const [pendingOrders, pendingEnrollments] = await Promise.all([
      orderIds.length > 0
        ? prisma.classMaterialOrder
            .findMany({
              where: { id: { in: orderIds } },
              orderBy: [{ paymentConfirmed: "desc" }, { createdAt: "desc" }],
              select: {
                id: true,
                orderCode: true,
                buyerName: true,
                buyerContact: true,
                studentCode: true,
                amountVnd: true,
                paymentConfirmed: true,
                createdAt: true,
                class: { select: { id: true, code: true, name: true } },
                extraClass: { select: { id: true, code: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      enrollmentIds.length > 0
        ? prisma.classEnrollment
            .findMany({
              where: { id: { in: enrollmentIds } },
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                classId: true,
                createdAt: true,
                class: { select: { code: true, name: true } },
                student: {
                  select: { username: true, fullName: true, status: true },
                },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const buyerLookup = await buildBuyerNameEmailLookup(prisma, pendingOrders);

    for (const o of pendingOrders) {
      activeOrderIds.push(o.id);
      const email = extractEmailFromContact(o.buyerContact)?.toLowerCase();
      const buyerDisplay =
        o.buyerName && o.buyerName !== PLACEHOLDER_BUYER_NAME
          ? o.buyerName
          : (email ? buyerLookup.get(email) : null) || o.buyerName || "Sinh viên";
      const classLabel = o.extraClass
        ? `${o.class.code} + ${o.extraClass.code}`
        : o.class.code;
      const studentTag = o.studentCode ? ` (${o.studentCode})` : "";
      items.push({
        id: `work:order:${o.id}`,
        kind: "PENDING_ORDERS",
        title: `Đơn chờ duyệt lớp ${classLabel} — ${o.orderCode}`,
        description: `${buyerDisplay}${studentTag} gửi yêu cầu vào lớp ${classLabel} (${formatVnd(o.amountVnd)})${
          o.paymentConfirmed ? " · Đã xác nhận CK" : ""
        }.`,
        meta: `Mã đơn: ${o.orderCode} · Lớp ${classLabel}`,
        targetUrl: `/admin/feedback?tab=orders&orderCode=${encodeURIComponent(
          o.orderCode
        )}&q=${encodeURIComponent(o.orderCode)}`,
        ctaLabel: "Xem đơn",
        createdAt: o.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const enr of pendingEnrollments) {
      activePendingUsernames.push(enr.student.username.toUpperCase());
      const sp = new URLSearchParams();
      if (enr.student.status === "PENDING") sp.set("status", "PENDING");
      sp.set("q", enr.student.username);
      sp.set("highlightUser", enr.student.username);
      items.push({
        id: `work:enroll:${enr.id}`,
        kind: "PENDING_ENROLLMENTS",
        title: `Yêu cầu vào lớp ${enr.class.code}: ${enr.student.fullName} (${enr.student.username})`,
        description: `Sinh viên ${enr.student.fullName} (${enr.student.username}) đang chờ duyệt vào lớp ${enr.class.code} (${enr.class.name}).`,
        meta: `Lớp ${enr.class.code} · MSV ${enr.student.username}`,
        targetUrl: `/admin/users?${sp.toString()}`,
        ctaLabel: "Xem chi tiết",
        createdAt: enr.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const pu of pendingUsers) {
      activePendingUsernames.push(pu.username.toUpperCase());
      const classCodes = Array.from(
        new Set(pu.enrollments.map((e) => e.class.code))
      ).join(", ");
      items.push({
        id: `work:user:${pu.id}`,
        kind: "PENDING_USERS",
        title: `Tài khoản chờ duyệt: ${pu.fullName} (${pu.username})`,
        description: classCodes
          ? `Sinh viên ${pu.fullName} (${pu.username}) đăng ký tài khoản gắn lớp ${classCodes}.`
          : `Sinh viên ${pu.fullName} (${pu.username}) đang chờ duyệt kích hoạt tài khoản.`,
        meta: classCodes ? `MSV ${pu.username} · Lớp ${classCodes}` : `MSV ${pu.username}`,
        targetUrl: `/admin/users?status=PENDING&q=${encodeURIComponent(
          pu.username
        )}&highlightUser=${encodeURIComponent(pu.username)}`,
        ctaLabel: "Xem tài khoản",
        createdAt: pu.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const fb of newFeedbackRows) {
      activeFeedbackIds.push(fb.id);
      const isBug = fb.category === "QUESTION_BUG";
      const examPart = fb.exam ? ` · Bài "${fb.exam.title}"` : "";
      items.push({
        id: `work:feedback:${fb.id}`,
        kind: "NEW_FEEDBACK",
        title: normalizeRoleTerminologyForDisplay(
          `${isBug ? "Báo lỗi câu hỏi" : "Góp ý mới"}: ${fb.title}`
        ),
        description: normalizeRoleTerminologyForDisplay(
          `${fb.user.fullName} (${fb.user.username})${examPart} — ${fb.description.slice(0, 180)}`
        ),
        meta: fb.exam ? `Bài: ${fb.exam.title}` : `Từ: ${fb.user.username}`,
        targetUrl: `/admin/feedback?tab=feedback&reportId=${encodeURIComponent(
          fb.id
        )}`,
        ctaLabel: "Xem góp ý",
        createdAt: fb.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const tk of newSupportRows) {
      activeSupportTicketCodes.push(tk.ticketCode.toUpperCase());
      items.push({
        id: `work:support:${tk.id}`,
        kind: "NEW_SUPPORT",
        title: `Tin nhắn CSKH mới (${tk.ticketCode}): ${tk.senderName}`,
        description: tk.message.slice(0, 180),
        meta: [
          tk.ticketCode,
          tk.studentCode ? `MSV ${tk.studentCode}` : null,
          tk.class?.code ? `Lớp ${tk.class.code}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        targetUrl: `/admin/feedback?tab=tickets&ticketCode=${encodeURIComponent(
          tk.ticketCode
        )}&q=${encodeURIComponent(tk.ticketCode)}`,
        ctaLabel: "Xem CSKH",
        createdAt: tk.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const log of pendingResetLogs) {
      const uname = (log.username || "").trim();
      if (uname) activePasswordResetUsernames.push(uname.toUpperCase());
      items.push({
        id: `work:pwdreset:${log.id}`,
        kind: "PENDING_PASSWORD_RESETS",
        title: uname
          ? `Quên mật khẩu cần kiểm tra: ${uname}`
          : "Yêu cầu quên mật khẩu cần kiểm tra",
        description: log.detail || "Yêu cầu cấp lại mật khẩu chưa khớp Gmail hồ sơ.",
        meta: uname ? `Tài khoản: ${uname}` : "Chưa có mã tài khoản",
        targetUrl: uname
          ? `/admin/users?q=${encodeURIComponent(
              uname
            )}&highlightUser=${encodeURIComponent(uname)}`
          : "/admin/users",
        ctaLabel: "Kiểm tra",
        createdAt: log.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const td of toeicIssueRows) {
      const code = td.order?.orderCode || td.studentCode || "";
      items.push({
        id: `work:toeic:${td.id}`,
        kind: "TOEIC_ISSUES",
        title: `Đơn TOEIC cần hỗ trợ${code ? ` (${code})` : ""}: ${td.fullName}`,
        description: `Trạng thái: ${td.toeicStatus} · Sinh viên ${td.fullName} (${td.studentCode}).`,
        meta: code ? `Mã đơn: ${code}` : `MSV ${td.studentCode}`,
        targetUrl: code
          ? `/admin/toeic-orders?q=${encodeURIComponent(
              code
            )}&orderCode=${encodeURIComponent(code)}`
          : "/admin/toeic-orders",
        ctaLabel: "Xem đơn TOEIC",
        createdAt: td.createdAt.toISOString(),
        weight: 1,
      });
    }

    appendUnreadReplies(items, unreadReplies, unreadFeedbackReportIds);
  } else if (role === "TEACHER") {
    const [
      unreadReplies,
      pendingOrderIdRows,
      pendingEnrollmentIdRows,
      pendingUsers,
      newFeedbackRows,
    ] = await Promise.all([
      unreadRepliesPromise,
      (workCounts?.pendingOrders ?? 0) > 0
        ? prisma
            .$queryRaw<Array<{ id: string }>>(Prisma.sql`
              SELECT o."id"
              FROM "ClassMaterialOrder" o
              LEFT JOIN "Class" c1 ON c1."id" = o."classId"
              LEFT JOIN "Class" c2 ON c2."id" = o."extraClassId"
              WHERE ${getActionablePendingOrderCondSql()}
                AND (c1."teacherId" = ${userId} OR c2."teacherId" = ${userId})
              ORDER BY o."paymentConfirmed" DESC, o."createdAt" DESC
              LIMIT ${MAX_ITEMS_PER_CATEGORY}
            `)
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.pendingEnrollments ?? 0) > 0
        ? prisma
            .$queryRaw<Array<{ id: string }>>(Prisma.sql`
              SELECT ce."id"
              FROM "ClassEnrollment" ce
              INNER JOIN "Class" c ON c."id" = ce."classId"
              INNER JOIN "User" u ON u."id" = ce."studentId"
              WHERE ${getStandalonePendingEnrollmentCondSql()}
                AND c."teacherId" = ${userId}
              ORDER BY ce."createdAt" DESC
              LIMIT ${MAX_ITEMS_PER_CATEGORY}
            `)
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.pendingUsers ?? 0) > 0
        ? prisma.user
            .findMany({
              where: {
                ...ADMIN_ACTIONABLE_PENDING_USER_WHERE,
                enrollments: {
                  some: { class: { teacherId: userId } },
                },
              },
              orderBy: { createdAt: "desc" },
              take: MAX_ITEMS_PER_CATEGORY,
              select: {
                id: true,
                username: true,
                fullName: true,
                createdAt: true,
                enrollments: {
                  where: { class: { teacherId: userId } },
                  select: { class: { select: { id: true, code: true } } },
                },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      (workCounts?.newFeedback ?? 0) > 0
        ? prisma.feedbackReport
            .findMany({
              where: {
                AND: [buildTeacherFeedbackScopeWhere(userId), { status: "NEW" }],
              },
              orderBy: { createdAt: "desc" },
              take: MAX_ITEMS_PER_CATEGORY,
              select: {
                id: true,
                category: true,
                title: true,
                description: true,
                createdAt: true,
                user: { select: { fullName: true, username: true } },
                exam: { select: { title: true, shareCode: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const orderIds = pendingOrderIdRows.map((r) => r.id);
    const enrollmentIds = pendingEnrollmentIdRows.map((r) => r.id);

    const [pendingOrders, pendingEnrollments] = await Promise.all([
      orderIds.length > 0
        ? prisma.classMaterialOrder
            .findMany({
              where: { id: { in: orderIds } },
              orderBy: [{ paymentConfirmed: "desc" }, { createdAt: "desc" }],
              select: {
                id: true,
                orderCode: true,
                classId: true,
                extraClassId: true,
                buyerName: true,
                buyerContact: true,
                studentCode: true,
                amountVnd: true,
                paymentConfirmed: true,
                createdAt: true,
                class: { select: { id: true, code: true, name: true, teacherId: true } },
                extraClass: { select: { id: true, code: true, teacherId: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      enrollmentIds.length > 0
        ? prisma.classEnrollment
            .findMany({
              where: { id: { in: enrollmentIds } },
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                classId: true,
                createdAt: true,
                class: { select: { code: true, name: true } },
                student: {
                  select: { username: true, fullName: true, status: true },
                },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const buyerLookup = await buildBuyerNameEmailLookup(prisma, pendingOrders);

    for (const o of pendingOrders) {
      activeOrderIds.push(o.id);
      const email = extractEmailFromContact(o.buyerContact)?.toLowerCase();
      const buyerDisplay =
        o.buyerName && o.buyerName !== PLACEHOLDER_BUYER_NAME
          ? o.buyerName
          : (email ? buyerLookup.get(email) : null) || o.buyerName || "Sinh viên";
      const targetClassId =
        o.class.teacherId === userId
          ? o.classId
          : o.extraClassId || o.classId;
      const classLabel = o.extraClass
        ? `${o.class.code} + ${o.extraClass.code}`
        : o.class.code;
      const studentTag = o.studentCode ? ` (${o.studentCode})` : "";
      items.push({
        id: `work:order:${o.id}`,
        kind: "PENDING_ORDERS",
        title: `Đơn xin vào lớp ${classLabel} — ${o.orderCode}`,
        description: `${buyerDisplay}${studentTag} gửi yêu cầu vào lớp ${classLabel} (${formatVnd(o.amountVnd)})${
          o.paymentConfirmed ? " · Đã xác nhận CK" : ""
        }.`,
        meta: `Mã đơn: ${o.orderCode} · Lớp ${classLabel}`,
        targetUrl: `/teacher/classes?classId=${encodeURIComponent(
          targetClassId
        )}&tab=materials&orderCode=${encodeURIComponent(o.orderCode)}`,
        ctaLabel: "Xem đơn",
        createdAt: o.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const enr of pendingEnrollments) {
      activePendingUsernames.push(enr.student.username.toUpperCase());
      const sp = new URLSearchParams();
      sp.set("classId", enr.classId);
      if (enr.student.status === "PENDING") sp.set("status", "PENDING");
      sp.set("q", enr.student.username);
      sp.set("highlightUser", enr.student.username);
      items.push({
        id: `work:enroll:${enr.id}`,
        kind: "PENDING_ENROLLMENTS",
        title: `Yêu cầu vào lớp ${enr.class.code}: ${enr.student.fullName} (${enr.student.username})`,
        description: `Sinh viên ${enr.student.fullName} (${enr.student.username}) đang chờ duyệt vào lớp ${enr.class.code} (${enr.class.name}).`,
        meta: `Lớp ${enr.class.code} · MSV ${enr.student.username}`,
        targetUrl: `/teacher/students?${sp.toString()}`,
        ctaLabel: "Xem chi tiết",
        createdAt: enr.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const pu of pendingUsers) {
      activePendingUsernames.push(pu.username.toUpperCase());
      const classCodes = Array.from(
        new Set(pu.enrollments.map((e) => e.class.code))
      ).join(", ");
      const primaryClassId = pu.enrollments[0]?.class.id;
      const sp = new URLSearchParams({
        status: "PENDING",
        q: pu.username,
        highlightUser: pu.username,
      });
      if (primaryClassId) sp.set("classId", primaryClassId);
      items.push({
        id: `work:user:${pu.id}`,
        kind: "PENDING_USERS",
        title: `Tài khoản SV chờ duyệt: ${pu.fullName} (${pu.username})`,
        description: classCodes
          ? `Sinh viên ${pu.fullName} (${pu.username}) đăng ký thuộc lớp bạn phụ trách (${classCodes}).`
          : `Sinh viên ${pu.fullName} (${pu.username}) đang chờ duyệt tài khoản.`,
        meta: classCodes ? `MSV ${pu.username} · Lớp ${classCodes}` : `MSV ${pu.username}`,
        targetUrl: `/teacher/students?${sp.toString()}`,
        ctaLabel: "Xem sinh viên",
        createdAt: pu.createdAt.toISOString(),
        weight: 1,
      });
    }

    for (const fb of newFeedbackRows) {
      activeFeedbackIds.push(fb.id);
      const isBug = fb.category === "QUESTION_BUG";
      const examPart = fb.exam ? ` · Bài "${fb.exam.title}"` : "";
      items.push({
        id: `work:feedback:${fb.id}`,
        kind: "NEW_FEEDBACK",
        title: normalizeRoleTerminologyForDisplay(
          `${isBug ? "Báo lỗi câu hỏi" : "Góp ý mới"}: ${fb.title}`
        ),
        description: normalizeRoleTerminologyForDisplay(
          `${fb.user.fullName} (${fb.user.username})${examPart} — ${fb.description.slice(0, 180)}`
        ),
        meta: fb.exam ? `Bài: ${fb.exam.title}` : `Từ: ${fb.user.username}`,
        targetUrl: `/teacher/feedback?reportId=${encodeURIComponent(fb.id)}`,
        ctaLabel: "Xem góp ý",
        createdAt: fb.createdAt.toISOString(),
        weight: 1,
      });
    }

    appendUnreadReplies(items, unreadReplies, unreadFeedbackReportIds);
  } else {
    // STUDENT — chỉ các việc của chính sinh viên này
    const [unreadReplies, studentPendingEnrIdRows] = await Promise.all([
      unreadRepliesPromise,
      (workCounts?.studentPendingEnrollments ?? 0) > 0
        ? prisma
            .$queryRaw<Array<{ id: string }>>(Prisma.sql`
              SELECT ce."id"
              FROM "ClassEnrollment" ce
              WHERE ce."studentId" = ${userId}
                AND ${getStudentActivePendingEnrollmentCondSql()}
              ORDER BY ce."createdAt" DESC
              LIMIT ${MAX_ITEMS_PER_CATEGORY}
            `)
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const pendingEnrIds = studentPendingEnrIdRows.map((r) => r.id);
    const pendingEnrollments =
      pendingEnrIds.length > 0
        ? await prisma.classEnrollment
            .findMany({
              where: { id: { in: pendingEnrIds }, studentId: userId },
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                createdAt: true,
                class: { select: { id: true, code: true, name: true } },
              },
            })
            .catch(() => [])
        : [];

    for (const enr of pendingEnrollments) {
      activeEnrollmentClassCodes.push(enr.class.code.toUpperCase());
      items.push({
        id: `work:student-enroll:${enr.id}`,
        kind: "STUDENT_PENDING_ENROLLMENTS",
        title: `Yêu cầu vào lớp ${enr.class.code} đang chờ duyệt`,
        description: `Yêu cầu tham gia lớp ${enr.class.code} (${enr.class.name}) đang chờ Giảng viên hoặc Quản trị viên xác nhận.`,
        meta: `Lớp ${enr.class.code}`,
        targetUrl: `/student/classes?q=${encodeURIComponent(enr.class.code)}`,
        ctaLabel: "Xem lớp",
        createdAt: enr.createdAt.toISOString(),
        weight: 1,
      });
    }

    appendUnreadReplies(items, unreadReplies, unreadFeedbackReportIds);

    const dueReviewCount = workCounts?.dueReviewCount ?? 0;
    if (dueReviewCount > 0) {
      items.push({
        id: "work:due-review",
        kind: "DUE_REVIEW",
        title: `Có ${dueReviewCount} câu cần ôn tập (sai / chưa chắc / đến hạn)`,
        description:
          "Mở mục Ôn tập để luyện lại các câu đã làm sai, đánh dấu chưa chắc hoặc đến hạn nhắc ôn.",
        meta: `${dueReviewCount} câu đến hạn`,
        targetUrl: "/student/review",
        ctaLabel: "Ôn tập ngay",
        createdAt: nowIso,
        weight: dueReviewCount,
      });
    }
  }

  items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return {
    items,
    activeOrderIds,
    activeFeedbackIds,
    activeSupportTicketCodes,
    activePendingUsernames,
    activePasswordResetUsernames,
    activeEnrollmentClassCodes,
    unreadFeedbackReportIds,
  };
}

function appendUnreadReplies(
  items: PendingWorkDetailItem[],
  unreadReplies: Array<{
    id: string;
    title: string;
    teacherReply: string | null;
    repliedAt: Date | null;
    createdAt: Date;
    replier: { fullName: string; role: Role } | null;
  }>,
  unreadFeedbackReportIds: string[]
) {
  for (const r of unreadReplies) {
    unreadFeedbackReportIds.push(r.id);
    const replierLabel =
      r.replier?.role === "ADMIN"
        ? `Quản trị viên${r.replier.fullName ? ` (${r.replier.fullName})` : ""}`
        : `Giảng viên${r.replier?.fullName ? ` (${r.replier.fullName})` : ""}`;
    items.push({
      id: `work:reply:${r.id}`,
      kind: "FEEDBACK_REPLY",
      title: normalizeRoleTerminologyForDisplay(
        `Phản hồi mới cho góp ý: ${r.title}`
      ),
      description: normalizeRoleTerminologyForDisplay(
        `${replierLabel}: ${(r.teacherReply || "").slice(0, 220)}`
      ),
      meta: replierLabel,
      targetUrl: `/feedback?reportId=${encodeURIComponent(r.id)}`,
      ctaLabel: "Xem phản hồi",
      createdAt: (r.repliedAt ?? r.createdAt).toISOString(),
      weight: 1,
      feedbackReportId: r.id,
    });
  }
}
