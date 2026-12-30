import Link from "next/link";
import { Prisma } from "@prisma/client";
import {
  Award,
  BookOpenCheck,
  FileUp,
  Film,
  MessageSquareWarning,
  SlidersHorizontal,
  Trophy,
} from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { getActionablePendingOrderCondSql } from "@/lib/pending-orders-sql";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { PageFadeIn } from "@/components/MotionPrimitives";
import { DashboardStatCard } from "@/components/DashboardStatCard";
import { DeferredTeacherDashboardCharts } from "@/components/DeferredTeacherDashboardCharts";
import { BellSummarySync } from "@/components/BellSummarySync";
import {
  buildLiveBellSummaryFromWorkCounts,
  queryAdminWorkCounts,
  queryTeacherWorkCounts,
} from "@/lib/layout-request-cache";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";
import { type TeacherDashboardAnalyticsData } from "@/lib/teacher-dashboard-analytics";
import { loadTeacherDashboardRangeData } from "@/lib/teacher-dashboard-server";
import { buildBuyerNameEmailLookup } from "@/lib/batch-queries";
import { extractEmailFromContact } from "@/lib/email-utils";
import {
  getTestAccountStatsSummaryForTeacher,
  getTestAccountStatsSummaryRealtime,
} from "@/lib/test-account-stats";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import {
  TeacherDashboardOrdersBanner,
  type TeacherDashboardOrderItem,
} from "@/components/TeacherDashboardOrdersBanner";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Bảng điều khiển Giảng viên",
  description: "Tổng quan bài kiểm tra, lượt nộp, góp ý và hoạt động lớp học.",
  canonicalPath: "/teacher",
  noIndex: true,
});

const VN_ORDER_TIME_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatOrderTimeVn(date: Date): string {
  const parts = VN_ORDER_TIME_FORMATTER.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

export default async function TeacherDashboardPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";
  const todayKey = getTodayVietnamDateKey();
  const default7dFrom = shiftVietnamDateKey(todayKey, -6);
  const default7dStartUtc = new Date(`${default7dFrom}T00:00:00.000+07:00`);

  const examWhere: {
    deletedAt: null;
    OR?: Array<{
      creatorId?: string;
      collaborators?: { some: { teacherId: string } };
    }>;
  } = isAdmin
    ? { deletedAt: null }
    : {
        deletedAt: null,
        OR: [
          { creatorId: user.id },
          { collaborators: { some: { teacherId: user.id } } },
        ],
      };

  const teacherOrderScope = isAdmin
    ? {}
    : {
        OR: [
          { class: { teacherId: user.id } },
          { extraClass: { teacherId: user.id } },
        ],
      };

  const now = new Date();
  const in72h = new Date(now.getTime() + 1000 * 60 * 60 * 72);

  const teacherOrderScopeSql = isAdmin
    ? Prisma.empty
    : Prisma.sql`AND (c1."teacherId" = ${user.id} OR c2."teacherId" = ${user.id})`;

  const [
    totalExamsCount,
    closingSoonCount,
    defaultRange,
    studentCounts,
    pendingOrdersActionableRows,
    recentConfirmedOrders,
    workCounts,
    testSummary,
  ] = await Promise.all([
    prisma.exam.count({ where: examWhere }),
    prisma.exam.count({
      where: {
        ...examWhere,
        status: "PUBLISHED",
        closeAt: { gt: now, lte: in72h },
      },
    }),
    loadTeacherDashboardRangeData({
      userId: user.id,
      isAdmin,
      fromKey: default7dFrom,
      toKey: todayKey,
    }),
    prisma.user
      .groupBy({
        by: ["status"],
        where: {
          role: "STUDENT",
          isTestAccount: false,
          deletedAt: null,
          ...(isAdmin
            ? {}
            : {
                enrollments: {
                  some: {
                    approvalStatus: "APPROVED",
                    class: { teacherId: user.id },
                  },
                },
              }),
        },
        _count: { _all: true },
      })
      .then((rows) => {
        let activeCount = 0;
        let pendingCount = 0;
        let lockedCount = 0;
        for (const row of rows) {
          if (row.status === "ACTIVE") activeCount = row._count._all;
          else if (row.status === "PENDING") pendingCount = row._count._all;
          else if (row.status === "LOCKED") lockedCount = row._count._all;
        }
        return { activeCount, pendingCount, lockedCount };
      }),
    prisma
      .$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT o."id"
        FROM "ClassMaterialOrder" o
        LEFT JOIN "Class" c1 ON c1."id" = o."classId"
        LEFT JOIN "Class" c2 ON c2."id" = o."extraClassId"
        WHERE ${getActionablePendingOrderCondSql()}
          ${teacherOrderScopeSql}
        ORDER BY o."paymentConfirmed" DESC, o."createdAt" DESC
      `)
      .catch(() => []),
    prisma.classMaterialOrder
      .findMany({
        where: {
          status: "CONFIRMED",
          approvalStatus: "APPROVED",
          createdAt: { gte: default7dStartUtc },
          toeicOrder: { is: null },
          ...teacherOrderScope,
        },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: {
          id: true,
          orderCode: true,
          classId: true,
          extraClassId: true,
          buyerName: true,
          buyerContact: true,
          studentCode: true,
          amountVnd: true,
          billFileKey: true,
          createdAt: true,
          class: { select: { code: true, name: true, teacherId: true } },
          extraClass: { select: { code: true, teacherId: true } },
        },
      })
      .catch(() => []),
    (isAdmin ? queryAdminWorkCounts() : queryTeacherWorkCounts(user.id)).catch(
      () => ({
        pendingOrders: 0,
        pendingEnrollments: 0,
        newFeedback: 0,
        newSupport: 0,
        pendingUsers: 0,
        pendingPasswordResets: 0,
        toeicIssues: 0,
        studentPendingEnrollments: 0,
        dueReviewCount: 0,
      })
    ),
    isAdmin
      ? getTestAccountStatsSummaryRealtime()
      : getTestAccountStatsSummaryForTeacher(user.id),
  ]);

  const pendingOrdersCount = workCounts.pendingOrders;
  const newFeedbackCount = workCounts.newFeedback;
  const bellSyncSummary = buildLiveBellSummaryFromWorkCounts(
    user.role,
    workCounts
  );
  const topPendingOrderIds = pendingOrdersActionableRows
    .slice(0, 10)
    .map((r) => r.id);
  const pendingOrders =
    topPendingOrderIds.length > 0
      ? await prisma.classMaterialOrder
          .findMany({
            where: { id: { in: topPendingOrderIds } },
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
              billFileKey: true,
              createdAt: true,
              class: { select: { code: true, name: true, teacherId: true } },
              extraClass: { select: { code: true, teacherId: true } },
            },
          })
          .catch(() => [])
      : [];
  const fullPendingApprovalCounts = [
    workCounts.pendingUsers,
    workCounts.pendingEnrollments,
    pendingOrdersCount,
  ] as const;

  const studentCount = studentCounts.activeCount;
  const submitted7dCount = defaultRange.submissions.total;

  const buyerNameLookup = await buildBuyerNameEmailLookup(prisma, [
    ...pendingOrders,
    ...recentConfirmedOrders,
  ]);
  const resolveOrderBuyerDisplay = (ord: {
    buyerName: string;
    buyerContact: string;
  }) => {
    if (ord.buyerName && ord.buyerName !== "Khách chờ thanh toán") {
      return ord.buyerName;
    }
    const email = extractEmailFromContact(ord.buyerContact)?.toLowerCase();
    return (email ? buyerNameLookup.get(email) : null) || ord.buyerName;
  };

  const pendingOrderItems: TeacherDashboardOrderItem[] = pendingOrders.map(
    (ord) => ({
      id: ord.id,
      orderCode: ord.orderCode,
      targetClassId:
        isAdmin || ord.class.teacherId === user.id
          ? ord.classId
          : ord.extraClassId || ord.classId,
      classCode: ord.class.code,
      extraClassCode: ord.extraClass?.code ?? null,
      buyerDisplayName: resolveOrderBuyerDisplay(ord),
      buyerContact: ord.buyerContact,
      studentCode: ord.studentCode,
      amountVnd: ord.amountVnd,
      paymentConfirmed: ord.paymentConfirmed,
      hasBill: Boolean(ord.billFileKey),
      createdAtLabel: formatOrderTimeVn(ord.createdAt),
    })
  );

  const recentConfirmedOrderItems: TeacherDashboardOrderItem[] =
    recentConfirmedOrders.map((ord) => ({
      id: ord.id,
      orderCode: ord.orderCode,
      targetClassId:
        isAdmin || ord.class.teacherId === user.id
          ? ord.classId
          : ord.extraClassId || ord.classId,
      classCode: ord.class.code,
      extraClassCode: ord.extraClass?.code ?? null,
      buyerDisplayName: resolveOrderBuyerDisplay(ord),
      buyerContact: ord.buyerContact,
      studentCode: ord.studentCode,
      amountVnd: ord.amountVnd,
      paymentConfirmed: true,
      hasBill: Boolean(ord.billFileKey),
      createdAtLabel: formatOrderTimeVn(ord.createdAt),
    }));

  const analyticsData: TeacherDashboardAnalyticsData = {
    todayKey,
    defaultRange,
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <BellSummarySync summary={bellSyncSummary} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-24 sm:px-6">
        <PageFadeIn className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-2xl font-bold text-slate-900">
              Xin chào, {user.fullName}
            </h1>
            <Link
              href="/teacher/upload"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] sm:w-auto"
            >
              <FileUp className="h-4 w-4" />
              <span>Upload tài liệu tạo bài mới</span>
            </Link>
          </div>

          {fullPendingApprovalCounts[0] +
            fullPendingApprovalCounts[1] +
            fullPendingApprovalCounts[2] >
            0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <div>
                Có <strong>{fullPendingApprovalCounts[0]} tài khoản</strong>
                {fullPendingApprovalCounts[1] > 0 && (
                  <>
                    {" "}
                    ·{" "}
                    <strong>
                      {fullPendingApprovalCounts[1]} yêu cầu vào lớp
                    </strong>
                  </>
                )}
                {fullPendingApprovalCounts[2] > 0 && (
                  <>
                    {" "}
                    ·{" "}
                    <strong>{fullPendingApprovalCounts[2]} đơn chờ duyệt</strong>
                  </>
                )}{" "}
                thuộc phạm vi bạn phụ trách.
              </div>
              <div className="flex flex-wrap gap-2">
                {fullPendingApprovalCounts[0] > 0 && (
                  <Link
                    href={
                      isAdmin
                        ? "/admin/users?status=PENDING"
                        : "/teacher/students?status=PENDING"
                    }
                    className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    Duyệt tài khoản →
                  </Link>
                )}
                {fullPendingApprovalCounts[1] + fullPendingApprovalCounts[2] >
                  0 && (
                  <Link
                    href="/teacher/classes"
                    className="rounded-xl border border-amber-400 bg-white px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Mở Lớp học →
                  </Link>
                )}
              </div>
            </div>
          )}

          <TeacherDashboardOrdersBanner
            pendingOrdersCount={pendingOrdersCount}
            pendingOrders={pendingOrderItems}
            recentConfirmedOrders={recentConfirmedOrderItems}
          />

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <DashboardStatCard
              index={0}
              href="/teacher/exams"
              title="Bài đã tạo"
              value={totalExamsCount}
              sublabel="Quản lý danh sách bài"
              tone="blue"
              icon="book"
            />
            <DashboardStatCard
              index={1}
              href="/teacher/students"
              title="Sinh viên"
              value={studentCount}
              sublabel={
                !isAdmin
                  ? "Trong các lớp bạn phụ trách"
                  : testSummary.testAccountCount > 0
                  ? `SV thật (đã tách ${testSummary.testAccountCount} TK Test)`
                  : "Tài khoản đang hoạt động"
              }
              tone="emerald"
              icon="users"
            />
            <DashboardStatCard
              index={2}
              href="/teacher/submissions?days=7"
              title="Lượt nộp gần đây"
              value={submitted7dCount}
              sublabel={
                testSummary.totalTestAttempts > 0
                  ? "7 ngày qua (đã tách TK Test)"
                  : "Trong 7 ngày qua"
              }
              tone="purple"
              icon="check"
            />
            <DashboardStatCard
              index={3}
              href="/teacher/exams?filter=closing72h"
              title="Bài sắp đóng (72h)"
              value={closingSoonCount}
              sublabel="trong 72 giờ tới"
              tone="amber"
              icon="clock"
            />
          </div>

          <TestAccountExclusionNotice
            summary={testSummary}
            scopeLabel="bảng điều khiển giảng viên"
          />

          <DeferredTeacherDashboardCharts
            data={analyticsData}
            currentNewFeedbackCount={newFeedbackCount}
          />

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3.5 text-xs font-bold uppercase tracking-wide text-slate-500">
              Công cụ giảng dạy &amp; thi đua lớp học
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  href: "/teacher/classes/summary",
                  title: "Tổng hợp Điểm Chăm theo lớp",
                  desc: "Xem xếp hạng, TB mọi lượt và xuất file Excel từng lớp",
                  icon: Award,
                  tone: "border-amber-200/80 bg-amber-50/50 hover:border-amber-300",
                  iconBox: "bg-amber-100 text-amber-700",
                },
                {
                  href: "/leaderboard",
                  title: "Bảng Phong Thần & Bằng khen",
                  desc: "Theo dõi thi đua và chốt thưởng Top 3 hàng tháng",
                  icon: Trophy,
                  tone: "border-blue-200/80 bg-blue-50/50 hover:border-blue-300",
                  iconBox: "bg-blue-100 text-blue-700",
                },
                {
                  href: "/teacher/feedback",
                  title: "Duyệt Góp ý & Báo lỗi câu hỏi",
                  desc: "Phản hồi góp ý và cộng điểm thưởng báo lỗi đúng",
                  icon: MessageSquareWarning,
                  tone: "border-purple-200/80 bg-purple-50/50 hover:border-purple-300",
                  iconBox: "bg-purple-100 text-purple-700",
                  badgeCount: newFeedbackCount,
                },
                {
                  href: "/media",
                  title: "Kho link giải trí & File nghe",
                  desc: "Quản lý link nhạc/phim gợi ý và xem danh sách file nghe đã tải",
                  icon: Film,
                  tone: "border-indigo-200/80 bg-indigo-50/50 hover:border-indigo-300",
                  iconBox: "bg-indigo-100 text-indigo-700",
                },
                {
                  href: "/study-method",
                  title: "Cách học & Lời cô gửi các em",
                  desc: "Cập nhật phương pháp ôn tập và lời nhắn động viên",
                  icon: BookOpenCheck,
                  tone: "border-rose-200/80 bg-rose-50/50 hover:border-rose-300",
                  iconBox: "bg-rose-100 text-rose-700",
                },
                {
                  href: "/teacher/settings",
                  title: isAdmin
                    ? "Cấu hình Top 3 & Premium"
                    : "Điểm cộng Top 3 & Lời cô",
                  desc: isAdmin
                    ? "Điều chỉnh điểm thưởng, giao diện và chế độ nâng cao"
                    : "Điều chỉnh điểm cộng Top 1/2/3 Bảng Phong Thần và lời cô gửi các em",
                  icon: SlidersHorizontal,
                  tone: "border-slate-200 bg-slate-50/70 hover:border-slate-300",
                  iconBox: "bg-slate-200 text-slate-700",
                },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <Link
                    key={tool.href}
                    href={tool.href}
                    className={`group flex h-full items-start gap-3 rounded-2xl border p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm ${tool.tone}`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105 ${tool.iconBox}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <div className="truncate text-sm font-bold text-slate-900">
                          {tool.title}
                        </div>
                        {"badgeCount" in tool &&
                          typeof tool.badgeCount === "number" &&
                          tool.badgeCount > 0 && (
                            <span
                              data-testid="teacher-dashboard-feedback-badge"
                              data-badge-count={tool.badgeCount}
                              className="fbu-count-badge inline-flex shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-none tabular-nums"
                            >
                              {tool.badgeCount > 99 ? "99+" : tool.badgeCount}
                            </span>
                          )}
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">
                        {tool.desc}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        </PageFadeIn>
      </main>
    </div>
  );
}
