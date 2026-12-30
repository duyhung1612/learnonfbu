import { prisma } from "@/lib/db/prisma";
import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { getAppSettings } from "@/lib/app-settings";
import { buildBuyerNameEmailLookup } from "@/lib/batch-queries";
import { extractEmailFromContact } from "@/lib/email-utils";
import { normalizeUsername } from "@/lib/auth/password";
import { parseBuyerContact } from "@/lib/class-materials";
import {
  buildLiveBellSummaryFromWorkCounts,
  queryAdminWorkCounts,
} from "@/lib/layout-request-cache";
import { BellSummarySync } from "@/components/BellSummarySync";
import type { FeedbackItemRow } from "@/components/FeedbackManageClient";
import {
  AdminMaterialOrderRow,
  AdminSupportHubClient,
  AdminSupportTicketRow,
} from "@/components/AdminSupportHubClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Góp ý, CSKH & Đơn mua lớp",
  description: "Tiếp nhận đơn mua lớp, tin nhắn CSKH và góp ý báo lỗi câu hỏi.",
  canonicalPath: "/admin/feedback",
  noIndex: true,
});

export default async function AdminFeedbackManagePage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    status?: string;
    q?: string;
    orderCode?: string;
    ticketCode?: string;
    reportId?: string;
  }>;
}) {
  const [, resolvedParams] = await Promise.all([
    requireRole(["ADMIN"]),
    searchParams,
  ]);

  const [
    rows,
    recentOrderRows,
    pendingOrderRows,
    ticketRows,
    classes,
    settings,
    workCounts,
  ] = await Promise.all([
    prisma.feedbackReport.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        user: { select: { id: true, fullName: true, username: true, role: true } },
        replier: { select: { fullName: true, username: true, role: true } },
        exam: { select: { id: true, title: true, shareCode: true } },
        question: { select: { id: true, orderIndex: true } },
      },
    }),
    prisma.classMaterialOrder.findMany({
      where: { toeicOrder: { is: null } },
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        class: { select: { id: true, code: true, name: true } },
        extraClass: { select: { id: true, code: true, name: true } },
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            status: true,
            role: true,
          },
        },
      },
    }),
    prisma.classMaterialOrder.findMany({
      where: {
        toeicOrder: { is: null },
        approvalStatus: "PENDING",
        status: { in: ["PENDING", "CONFIRMED"] },
      },
      orderBy: { createdAt: "desc" },
      include: {
        class: { select: { id: true, code: true, name: true } },
        extraClass: { select: { id: true, code: true, name: true } },
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            status: true,
            role: true,
          },
        },
      },
    }),
    prisma.supportMessage.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        class: { select: { id: true, code: true, name: true } },
        replier: { select: { fullName: true, username: true, role: true } },
      },
    }),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    getAppSettings(),
    queryAdminWorkCounts().catch(() => null),
  ]);

  const orderRowsMap = new Map<string, (typeof recentOrderRows)[number]>();
  for (const row of recentOrderRows) orderRowsMap.set(row.id, row);
  for (const row of pendingOrderRows) {
    if (!orderRowsMap.has(row.id)) orderRowsMap.set(row.id, row);
  }
  const orderRows = Array.from(orderRowsMap.values()).sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );

  const studentCodes = Array.from(
    new Set(
      orderRows
        .map((o) => (o.studentCode ? normalizeUsername(o.studentCode) : ""))
        .filter(Boolean)
    )
  );
  const contactEmails = Array.from(
    new Set(
      orderRows
        .map((o) => parseBuyerContact(o.buyerContact).email)
        .filter((e): e is string => Boolean(e))
    )
  );
  const contactPhones = Array.from(
    new Set(
      orderRows
        .map((o) => parseBuyerContact(o.buyerContact).phone)
        .filter((p): p is string => Boolean(p))
    )
  );
  const studentOrFilters = [
    ...(studentCodes.length > 0 ? [{ username: { in: studentCodes } }] : []),
    ...contactEmails.map((em) => ({
      email: { equals: em, mode: "insensitive" as const },
    })),
    ...(contactPhones.length > 0 ? [{ phone: { in: contactPhones } }] : []),
  ];
  const matchedUsers =
    studentOrFilters.length > 0
      ? await prisma.user.findMany({
          where: {
            role: "STUDENT",
            isTestAccount: false,
            deletedAt: null,
            OR: studentOrFilters,
          },
          select: {
            id: true,
            username: true,
            fullName: true,
            status: true,
            email: true,
            phone: true,
            enrollments: {
              where: { approvalStatus: "APPROVED" },
              select: { classId: true },
            },
          },
        })
      : [];
  const matchedByUsername = new Map(
    matchedUsers.map((u) => [u.username.toUpperCase(), u])
  );
  const matchedByEmail = new Map<string, (typeof matchedUsers)[number]>();
  const matchedByPhone = new Map<string, (typeof matchedUsers)[number]>();
  for (const u of matchedUsers) {
    if (u.email) {
      const em = u.email.trim().toLowerCase();
      if (!matchedByEmail.has(em)) matchedByEmail.set(em, u);
    }
    if (u.phone) {
      const ph = u.phone.trim();
      if (!matchedByPhone.has(ph)) matchedByPhone.set(ph, u);
    }
  }

  // Cũng kiểm tra enrollment APPROVED cho order có userId trực tiếp
  const directUserIds = Array.from(
    new Set(orderRows.map((o) => o.userId).filter((id): id is string => Boolean(id)))
  );
  const directEnrollments =
    directUserIds.length > 0
      ? await prisma.classEnrollment.findMany({
          where: {
            studentId: { in: directUserIds },
            approvalStatus: "APPROVED",
            student: { isTestAccount: false, deletedAt: null },
          },
          select: { studentId: true, classId: true },
        })
      : [];
  const enrollmentPairSet = new Set(
    directEnrollments.map((e) => `${e.studentId}:${e.classId}`)
  );

  const buyerNameLookup = await buildBuyerNameEmailLookup(prisma, orderRows);

  const initialOrders: AdminMaterialOrderRow[] = orderRows.map((o) => {
    const resolvedEmail = extractEmailFromContact(o.buyerContact)?.toLowerCase();
    const attachedStudent = o.user?.role === "STUDENT" ? o.user : null;
    const attachedStaffAccount =
      o.user && o.user.role !== "STUDENT"
        ? { username: o.user.username, fullName: o.user.fullName, role: o.user.role }
        : null;
    const resolvedBuyerName =
      attachedStudent?.fullName ||
      (o.buyerName && o.buyerName !== "Khách chờ thanh toán"
        ? o.buyerName
        : resolvedEmail
        ? buyerNameLookup.get(resolvedEmail) || o.buyerName
        : o.buyerName);
    const parsedContact = parseBuyerContact(o.buyerContact);
    const matchedByCode = o.studentCode
      ? matchedByUsername.get(normalizeUsername(o.studentCode))
      : undefined;
    const matchedByContact =
      (parsedContact.email
        ? matchedByEmail.get(parsedContact.email.toLowerCase())
        : undefined) ??
      (parsedContact.phone ? matchedByPhone.get(parsedContact.phone) : undefined);
    const fallbackMatchedStudent = matchedByCode ?? matchedByContact;
    const isStudentApprovedInClass = (
      classId: string,
      stu: typeof attachedStudent,
      fallback: typeof matchedByCode
    ) =>
      Boolean(stu && enrollmentPairSet.has(`${stu.id}:${classId}`)) ||
      Boolean(fallback?.enrollments.some((e) => e.classId === classId));

    const alreadyInOrderClasses = (
      stu: typeof attachedStudent,
      fallback: typeof matchedByCode
    ) =>
      isStudentApprovedInClass(o.classId, stu, fallback) &&
      (!o.extraClassId ||
        isStudentApprovedInClass(o.extraClassId, stu, fallback));

    const student = attachedStudent
      ? {
          id: attachedStudent.id,
          username: attachedStudent.username,
          fullName: attachedStudent.fullName,
          status: attachedStudent.status,
          alreadyInClass: alreadyInOrderClasses(
            attachedStudent,
            matchedByCode
          ),
        }
      : fallbackMatchedStudent
      ? {
          id: fallbackMatchedStudent.id,
          username: fallbackMatchedStudent.username,
          fullName: fallbackMatchedStudent.fullName,
          status: fallbackMatchedStudent.status,
          // Đồng bộ 100% với getActionablePendingOrderCondSql & /teacher/classes:
          // chỉ coi là đã vào lớp theo mã sinh viên/tài khoản gắn trực tiếp để số đếm đơn chờ duyệt khớp tuyệt đối
          alreadyInClass: alreadyInOrderClasses(null, matchedByCode),
        }
      : null;

    return {
      id: o.id,
      orderCode: o.orderCode,
      orderType: o.orderType,
      classId: o.classId,
      classCode: o.class.code,
      className: o.class.name,
      extraClassId: o.extraClassId,
      extraClassCode: o.extraClass?.code ?? null,
      extraClassName: o.extraClass?.name ?? null,
      buyerName: resolvedBuyerName,
      buyerContact: o.buyerContact,
      studentCode: o.studentCode,
      note: o.note,
      amountVnd: o.amountVnd,
      paymentConfirmed: o.paymentConfirmed,
      hasBill: Boolean(o.billFileKey),
      billUrl: o.billFileKey
        ? `/api/public/material-orders/bill?orderCode=${encodeURIComponent(
            o.orderCode
          )}`
        : null,
      enrolledAt: o.enrolledAt?.toISOString() ?? null,
      status: o.status,
      approvalStatus: o.approvalStatus,
      rejectionReason: o.rejectionReason ?? null,
      createdAt: o.createdAt.toISOString(),
      matchedStudent: student,
      attachedStaffAccount,
    };
  });

  const initialTickets: AdminSupportTicketRow[] = ticketRows.map((t) => ({
    id: t.id,
    ticketCode: t.ticketCode,
    topic: t.topic,
    senderName: t.senderName,
    senderContact: t.senderContact,
    studentCode: t.studentCode,
    message: t.message,
    channel: t.channel,
    status: t.status,
    adminReply: t.adminReply,
    repliedAt: t.repliedAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
    classInfo: t.class,
    replierName: t.replier?.fullName ?? null,
  }));

  const initialReports: FeedbackItemRow[] = rows.map((r) => ({
    id: r.id,
    category: r.category,
    status: r.status,
    pageUrl: r.pageUrl,
    title: r.title,
    description: r.description,
    questionId: r.questionId,
    questionOrder: r.question?.orderIndex ?? null,
    canEditExam: true,
    questionSnapshot: r.questionSnapshot as FeedbackItemRow["questionSnapshot"],
    teacherReply: r.teacherReply,
    repliedAt: r.repliedAt?.toISOString() ?? null,
    bonusAwarded: r.bonusAwarded,
    createdAt: r.createdAt.toISOString(),
    user: r.user,
    replier: r.replier,
    exam: r.exam,
  }));

  const bellSyncSummary = workCounts
    ? buildLiveBellSummaryFromWorkCounts("ADMIN", workCounts)
    : null;

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <BellSummarySync summary={bellSyncSummary} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">
            Trung tâm Góp ý, CSKH &amp; Đơn mua lớp
          </h1>
          <Link
            href="/admin/toeic-orders"
            className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold text-blue-800 shadow-2xs transition hover:bg-blue-100"
          >
            <span>Đơn lớp TOEIC (30.000đ) riêng</span>
            {(workCounts?.toeicIssues ?? 0) > 0 && (
              <span
                data-testid="admin-toeic-issues-badge"
                className="fbu-count-badge rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums"
              >
                {workCounts?.toeicIssues}
              </span>
            )}
            <span>→</span>
          </Link>
        </div>

        <AdminSupportHubClient
          initialOrders={initialOrders}
          initialTickets={initialTickets}
          initialReports={initialReports}
          exactCounts={
            workCounts
              ? {
                  pendingOrders: workCounts.pendingOrders,
                  newTickets: workCounts.newSupport,
                  newReports: workCounts.newFeedback,
                }
              : undefined
          }
          classes={classes}
          zaloPhone={settings.supportZaloPhone}
          initialTab={
            resolvedParams.tab === "feedback" ||
            resolvedParams.tab === "tickets" ||
            resolvedParams.tab === "orders"
              ? resolvedParams.tab
              : resolvedParams.reportId
              ? "feedback"
              : resolvedParams.ticketCode
              ? "tickets"
              : resolvedParams.orderCode
              ? "orders"
              : undefined
          }
          initialFeedbackStatus={resolvedParams.status || ""}
          initialSearch={resolvedParams.q || ""}
          highlightOrderCode={resolvedParams.orderCode || ""}
          highlightTicketCode={resolvedParams.ticketCode || ""}
          highlightReportId={resolvedParams.reportId || null}
        />
      </main>
    </div>
  );
}
