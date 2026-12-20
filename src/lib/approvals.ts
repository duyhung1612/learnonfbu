import { prisma } from "@/lib/db/prisma";
import { Role } from "@prisma/client";
import {
  formatAccessLogActionLabel,
  formatAccessLogDetail,
} from "@/lib/access-log-labels";

export const REGISTRATION_SOURCE_LABELS: Record<string, string> = {
  WEB_DIRECT: "Đăng ký trực tiếp qua web",
  GOOGLE_FORM: "Google Form",
  ADMIN_CREATED: "Admin / Giáo viên tạo",
  PAYMENT_ORDER: "Đơn thanh toán",
  LEGACY: "Dữ liệu cũ",
};

export function getRegistrationSourceLabel(src: string | null | undefined): string {
  if (!src) return "Chưa rõ nguồn";
  return REGISTRATION_SOURCE_LABELS[src] || src;
}

export interface ApprovalAccountItem {
  id: string;
  fullName: string;
  username: string;
  email: string | null;
  phone: string | null;
  major: string | null;
  registrationSource: string | null;
  sourceLabel: string;
  status: string;
  createdAt: string;
  requestedClasses: Array<{
    enrollmentId: string;
    classId: string;
    code: string;
    name: string;
    approvalStatus: string;
    canManage: boolean;
  }>;
}

export interface ApprovalEnrollmentItem {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  studentId: string;
  fullName: string;
  username: string;
  email: string | null;
  phone: string | null;
  major: string | null;
  studentStatus: string;
  requestSource: string | null;
  sourceLabel: string;
  requestNote: string | null;
  requestedAt: string;
  sourceOrderId: string | null;
  orderCode: string | null;
  amountVnd: number | null;
  paymentConfirmed: boolean;
  orderStatus: string | null;
  orderApprovalStatus: string | null;
}

export interface ApprovalOrderItem {
  id: string;
  orderCode: string;
  orderType: string;
  classId: string;
  classCode: string;
  className: string;
  extraClassCode: string | null;
  buyerName: string;
  buyerContact: string;
  studentCode: string | null;
  userId: string | null;
  amountVnd: number | null;
  paymentProvider: string;
  paymentConfirmed: boolean;
  status: string;
  approvalStatus: string;
  rejectionReason: string | null;
  billUrl: string | null;
  createdAt: string;
}

export interface SourceReviewUserItem {
  id: string;
  fullName: string;
  username: string;
  email: string | null;
  phone: string | null;
  major: string | null;
  status: string;
  registrationSource: string | null;
  sourceLabel: string;
  reason: string;
  attemptsCount: number;
  createdAt: string;
  classes: string[];
}

export interface SourceReviewEnrollmentItem {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  studentId: string;
  fullName: string;
  username: string;
  requestSource: string | null;
  sourceLabel: string;
  reason: string;
  requestedAt: string;
  sourceOrderId: string | null;
  classAttemptsCount: number;
}

export interface ApprovalAuditLogItem {
  id: string;
  createdAt: string;
  actorUsername: string;
  action: string;
  actionLabel: string;
  detail: string;
}

export interface ArchiveRecordItem {
  id: string;
  entityType: string;
  entityId: string;
  label: string;
  category: string;
  reason: string;
  deletedByUsername: string | null;
  deletedAt: string;
  restoredAt: string | null;
}

export interface ApprovalsDashboardData {
  viewerRole: Role;
  pendingAccounts: ApprovalAccountItem[];
  pendingEnrollments: ApprovalEnrollmentItem[];
  pendingOrders: ApprovalOrderItem[];
  sourceReviewUsers: SourceReviewUserItem[];
  sourceReviewEnrollments: SourceReviewEnrollmentItem[];
  auditLogs: ApprovalAuditLogItem[];
  archivedRecords: ArchiveRecordItem[];
  counts: {
    pendingAccounts: number;
    pendingEnrollments: number;
    pendingOrders: number;
    sourceReviewUsers: number;
    sourceReviewEnrollments: number;
    archivedUnrestored: number;
  };
}

const APPROVAL_LOG_ACTIONS = [
  "ADMIN_APPROVE_USER",
  "ADMIN_REJECT_USER",
  "ADMIN_APPROVE_ENROLLMENT",
  "ADMIN_REJECT_ENROLLMENT",
  "ADMIN_APPROVE_ORDER",
  "ADMIN_REJECT_ORDER",
  "ADMIN_ARCHIVE_USER",
  "ADMIN_ARCHIVE_ENROLLMENT",
  "ADMIN_RESTORE_ARCHIVE",
  "ADMIN_SOURCE_REVIEW_KEEP",
  "TEACHER_APPROVE_STUDENT",
  "TEACHER_REJECT_STUDENT",
  "TEACHER_APPROVE_ENROLLMENT",
  "TEACHER_REJECT_ENROLLMENT",
  "TEACHER_APPROVE_ORDER",
  "TEACHER_REJECT_ORDER",
  "TEACHER_APPROVE_ORDER_ENROLL",
];

export async function loadApprovalsDashboardData(viewer: {
  id: string;
  role: Role;
}): Promise<ApprovalsDashboardData> {
  const isAdmin = viewer.role === "ADMIN";

  const [
    pendingUsersRaw,
    pendingEnrollmentsRaw,
    pendingOrdersRaw,
    sourceUsersRaw,
    sourceEnrollmentsRaw,
    logsRaw,
    archiveRaw,
  ] = await Promise.all([
    prisma.user.findMany({
      where: {
        role: "STUDENT",
        status: "PENDING",
        ...(isAdmin
          ? {}
          : {
              enrollments: {
                some: {
                  class: { teacherId: viewer.id },
                },
              },
            }),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        fullName: true,
        username: true,
        email: true,
        phone: true,
        major: true,
        registrationSource: true,
        status: true,
        createdAt: true,
        enrollments: {
          select: {
            id: true,
            classId: true,
            approvalStatus: true,
            class: { select: { code: true, name: true, teacherId: true } },
          },
        },
      },
      take: 200,
    }),
    prisma.classEnrollment.findMany({
      where: {
        approvalStatus: "PENDING",
        ...(isAdmin ? {} : { class: { teacherId: viewer.id } }),
      },
      orderBy: { requestedAt: "desc" },
      select: {
        id: true,
        classId: true,
        studentId: true,
        requestSource: true,
        requestName: true,
        requestEmail: true,
        requestPhone: true,
        requestMajor: true,
        requestNote: true,
        requestedAt: true,
        sourceOrderId: true,
        class: { select: { code: true, name: true, teacherId: true } },
        student: {
          select: {
            fullName: true,
            username: true,
            email: true,
            phone: true,
            major: true,
            status: true,
          },
        },
      },
      take: 200,
    }),
    prisma.classMaterialOrder.findMany({
      where: {
        approvalStatus: "PENDING",
        status: { not: "CANCELLED" },
        ...(isAdmin
          ? {}
          : {
              OR: [
                { class: { teacherId: viewer.id } },
                { extraClass: { teacherId: viewer.id } },
              ],
            }),
      },
      orderBy: [{ paymentConfirmed: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        orderCode: true,
        orderType: true,
        classId: true,
        buyerName: true,
        buyerContact: true,
        studentCode: true,
        userId: true,
        amountVnd: true,
        paymentProvider: true,
        paymentConfirmed: true,
        status: true,
        approvalStatus: true,
        rejectionReason: true,
        billFileKey: true,
        createdAt: true,
        class: { select: { code: true, name: true } },
        extraClass: { select: { code: true } },
      },
      take: 150,
    }),
    isAdmin
      ? prisma.user.findMany({
          where: { role: "STUDENT", needsSourceReview: true },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            fullName: true,
            username: true,
            email: true,
            phone: true,
            major: true,
            status: true,
            registrationSource: true,
            sourceReviewReason: true,
            createdAt: true,
            enrollments: { select: { class: { select: { code: true } } } },
            _count: { select: { attempts: { where: { deletedAt: null } } } },
          },
          take: 300,
        })
      : Promise.resolve([]),
    isAdmin
      ? prisma.classEnrollment.findMany({
          where: { needsSourceReview: true },
          orderBy: { requestedAt: "desc" },
          select: {
            id: true,
            classId: true,
            studentId: true,
            requestSource: true,
            sourceReviewReason: true,
            requestedAt: true,
            sourceOrderId: true,
            class: { select: { code: true, name: true } },
            student: { select: { fullName: true, username: true } },
          },
          take: 300,
        })
      : Promise.resolve([]),
    prisma.accessLog.findMany({
      where: {
        action: { in: APPROVAL_LOG_ACTIONS },
        ...(isAdmin ? {} : { userId: viewer.id }),
      },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true,
        createdAt: true,
        username: true,
        action: true,
        detail: true,
      },
    }),
    isAdmin
      ? prisma.deletedRecordArchive.findMany({
          orderBy: { deletedAt: "desc" },
          take: 100,
          select: {
            id: true,
            entityType: true,
            entityId: true,
            label: true,
            category: true,
            reason: true,
            deletedByUsername: true,
            deletedAt: true,
            restoredAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const linkedOrderIds = Array.from(
    new Set(
      pendingEnrollmentsRaw
        .map((e) => e.sourceOrderId)
        .filter((id): id is string => Boolean(id))
    )
  );
  const linkedOrdersMap = new Map<
    string,
    {
      orderCode: string;
      amountVnd: number | null;
      paymentConfirmed: boolean;
      status: string;
      approvalStatus: string;
    }
  >();
  if (linkedOrderIds.length > 0) {
    const orders = await prisma.classMaterialOrder.findMany({
      where: { id: { in: linkedOrderIds } },
      select: {
        id: true,
        orderCode: true,
        amountVnd: true,
        paymentConfirmed: true,
        status: true,
        approvalStatus: true,
      },
    });
    for (const o of orders) {
      linkedOrdersMap.set(o.id, o);
    }
  }

  const classAttemptCounts = new Map<string, number>();
  if (sourceEnrollmentsRaw.length > 0) {
    const pairs = sourceEnrollmentsRaw.map((e) => ({
      studentId: e.studentId,
      classId: e.classId,
    }));
    const studentIds = Array.from(new Set(pairs.map((p) => p.studentId)));
    const attempts = await prisma.attempt.findMany({
      where: { studentId: { in: studentIds }, deletedAt: null },
      select: {
        studentId: true,
        exam: { select: { allowedClasses: { select: { classId: true } } } },
      },
    });
    for (const att of attempts) {
      for (const ec of att.exam.allowedClasses) {
        const key = `${att.studentId}:${ec.classId}`;
        classAttemptCounts.set(key, (classAttemptCounts.get(key) ?? 0) + 1);
      }
    }
  }

  const pendingAccounts: ApprovalAccountItem[] = pendingUsersRaw.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    username: u.username,
    email: u.email,
    phone: u.phone,
    major: u.major,
    registrationSource: u.registrationSource,
    sourceLabel: getRegistrationSourceLabel(u.registrationSource),
    status: u.status,
    createdAt: u.createdAt.toISOString(),
    requestedClasses: u.enrollments.map((e) => ({
      enrollmentId: e.id,
      classId: e.classId,
      code: e.class.code,
      name: e.class.name,
      approvalStatus: e.approvalStatus,
      canManage: isAdmin || e.class.teacherId === viewer.id,
    })),
  }));

  const pendingEnrollments: ApprovalEnrollmentItem[] = pendingEnrollmentsRaw.map(
    (e) => {
      const ord = e.sourceOrderId ? linkedOrdersMap.get(e.sourceOrderId) : undefined;
      return {
        id: e.id,
        classId: e.classId,
        classCode: e.class.code,
        className: e.class.name,
        studentId: e.studentId,
        fullName: e.requestName || e.student.fullName,
        username: e.student.username,
        email: e.requestEmail || e.student.email,
        phone: e.requestPhone || e.student.phone,
        major: e.requestMajor || e.student.major,
        studentStatus: e.student.status,
        requestSource: e.requestSource,
        sourceLabel: getRegistrationSourceLabel(e.requestSource),
        requestNote: e.requestNote,
        requestedAt: e.requestedAt.toISOString(),
        sourceOrderId: e.sourceOrderId,
        orderCode: ord?.orderCode ?? null,
        amountVnd: ord?.amountVnd ?? null,
        paymentConfirmed: Boolean(ord?.paymentConfirmed),
        orderStatus: ord?.status ?? null,
        orderApprovalStatus: ord?.approvalStatus ?? null,
      };
    }
  );

  // Tách các đơn đang chờ duyệt chưa hiển thị ở pendingEnrollments (vd khách chưa gắn TK hoặc đơn đã thanh toán chờ duyệt)
  const linkedOrderIdSet = new Set(linkedOrderIds);
  const pendingOrders: ApprovalOrderItem[] = pendingOrdersRaw
    .filter((o) => !linkedOrderIdSet.has(o.id) || (o.paymentConfirmed && (o.amountVnd ?? 0) > 0))
    .map((o) => ({
      id: o.id,
      orderCode: o.orderCode,
      orderType: o.orderType,
      classId: o.classId,
      classCode: o.class.code,
      className: o.class.name,
      extraClassCode: o.extraClass?.code ?? null,
      buyerName: o.buyerName,
      buyerContact: o.buyerContact,
      studentCode: o.studentCode,
      userId: o.userId,
      amountVnd: o.amountVnd,
      paymentProvider: o.paymentProvider,
      paymentConfirmed: o.paymentConfirmed,
      status: o.status,
      approvalStatus: o.approvalStatus,
      rejectionReason: o.rejectionReason,
      billUrl: o.billFileKey
        ? `/api/public/material-orders/bill?orderCode=${encodeURIComponent(o.orderCode)}`
        : null,
      createdAt: o.createdAt.toISOString(),
    }));

  const sourceReviewUsers: SourceReviewUserItem[] = sourceUsersRaw.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    username: u.username,
    email: u.email,
    phone: u.phone,
    major: u.major,
    status: u.status,
    registrationSource: u.registrationSource,
    sourceLabel: getRegistrationSourceLabel(u.registrationSource),
    reason: u.sourceReviewReason || "Chưa xác định rõ nguồn đăng ký",
    attemptsCount: u._count.attempts,
    createdAt: u.createdAt.toISOString(),
    classes: u.enrollments.map((e) => e.class.code),
  }));

  const sourceReviewEnrollments: SourceReviewEnrollmentItem[] =
    sourceEnrollmentsRaw.map((e) => ({
      id: e.id,
      classId: e.classId,
      classCode: e.class.code,
      className: e.class.name,
      studentId: e.studentId,
      fullName: e.student.fullName,
      username: e.student.username,
      requestSource: e.requestSource,
      sourceLabel: getRegistrationSourceLabel(e.requestSource),
      reason: e.sourceReviewReason || "Chưa xác định rõ nguồn cấp lớp",
      requestedAt: e.requestedAt.toISOString(),
      sourceOrderId: e.sourceOrderId,
      classAttemptsCount: classAttemptCounts.get(`${e.studentId}:${e.classId}`) ?? 0,
    }));

  const auditLogs: ApprovalAuditLogItem[] = logsRaw.map((l) => ({
    id: l.id,
    createdAt: l.createdAt.toISOString(),
    actorUsername: l.username,
    action: l.action,
    actionLabel: formatAccessLogActionLabel(l.action),
    detail: formatAccessLogDetail(l.detail),
  }));

  const archivedRecords: ArchiveRecordItem[] = archiveRaw.map((a) => ({
    id: a.id,
    entityType: a.entityType,
    entityId: a.entityId,
    label: a.label,
    category: a.category,
    reason: a.reason,
    deletedByUsername: a.deletedByUsername,
    deletedAt: a.deletedAt.toISOString(),
    restoredAt: a.restoredAt ? a.restoredAt.toISOString() : null,
  }));

  return {
    viewerRole: viewer.role,
    pendingAccounts,
    pendingEnrollments,
    pendingOrders,
    sourceReviewUsers,
    sourceReviewEnrollments,
    auditLogs,
    archivedRecords,
    counts: {
      pendingAccounts: pendingAccounts.length,
      pendingEnrollments: pendingEnrollments.length,
      pendingOrders: pendingOrders.length,
      sourceReviewUsers: sourceReviewUsers.length,
      sourceReviewEnrollments: sourceReviewEnrollments.length,
      archivedUnrestored: archivedRecords.filter((a) => !a.restoredAt).length,
    },
  };
}
