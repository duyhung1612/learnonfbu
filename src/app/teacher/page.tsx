import Link from "next/link";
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
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn } from "@/components/MotionPrimitives";
import {
  DashboardAnalyticsCharts,
  DashboardStatCard,
} from "@/components/DashboardWidgets";
import {
  buildDailySubmissionSeries,
  buildMostAttemptedExamItems,
  getThirtyDaysAgoDate,
  getTodayVietnamDateKey,
} from "@/lib/dashboard-analytics";
import { buildBuyerNameEmailLookup } from "@/lib/batch-access";
import { parseBuyerContact } from "@/lib/class-materials";
import { extractEmailFromContact } from "@/lib/email";
import { getTestAccountStatsSummary } from "@/lib/test-account-stats";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Bảng điều khiển Giảng viên",
  description: "Tổng quan bài kiểm tra, lượt nộp, góp ý và hoạt động lớp học.",
  canonicalPath: "/teacher",
  noIndex: true,
});

export default async function TeacherDashboardPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";
  const thirtyDaysAgo = getThirtyDaysAgoDate();

  const examWhere: {
    deletedAt: null;
    OR?: Array<{ creatorId?: string; collaborators?: { some: { teacherId: string } } }>;
  } = isAdmin
    ? { deletedAt: null }
    : {
        deletedAt: null,
        OR: [
          { creatorId: user.id },
          { collaborators: { some: { teacherId: user.id } } },
        ],
      };

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const teacherOrderScope = isAdmin
    ? {}
    : {
        OR: [
          { class: { teacherId: user.id } },
          { extraClass: { teacherId: user.id } },
        ],
      };

  const [
    exams,
    submittedAttempts30d,
    studentCount,
    pendingOrdersCount,
    pendingOrders,
    recentConfirmedOrders,
    testSummary,
  ] = await Promise.all([
    prisma.exam.findMany({
      where: examWhere,
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: {
            questions: true,
            attempts: {
              where: { deletedAt: null, student: { isTestAccount: false } },
            },
          },
        },
      },
    }),
    prisma.attempt.findMany({
      where: {
        deletedAt: null,
        status: { not: "IN_PROGRESS" },
        submittedAt: { gte: thirtyDaysAgo },
        student: { isTestAccount: false },
        ...(isAdmin
          ? {}
          : {
              exam: {
                OR: [
                  { creatorId: user.id },
                  { collaborators: { some: { teacherId: user.id } } },
                ],
              },
            }),
      },
      select: { submittedAt: true },
    }),
    prisma.user.count({
      where: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
    }),
    prisma.classMaterialOrder
      .count({
        where: {
          status: "PENDING",
          ...teacherOrderScope,
        },
      })
      .catch(() => 0),
    prisma.classMaterialOrder
      .findMany({
        where: {
          status: "PENDING",
          ...teacherOrderScope,
        },
        orderBy: [{ paymentConfirmed: "desc" }, { createdAt: "desc" }],
        take: 10,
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
      .catch(() => []),
    prisma.classMaterialOrder
      .findMany({
        where: {
          status: "CONFIRMED",
          createdAt: { gte: sevenDaysAgo },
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
    getTestAccountStatsSummary(),
  ]);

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

  const now = new Date();
  const closingSoon = exams.filter(
    (e) =>
      e.status === "PUBLISHED" &&
      e.closeAt &&
      e.closeAt > now &&
      e.closeAt.getTime() - now.getTime() <= 1000 * 60 * 60 * 72
  );

  const todayKey = getTodayVietnamDateKey();
  const series30Days = buildDailySubmissionSeries(submittedAttempts30d, 30);
  const submitted7dCount = series30Days
    .slice(-7)
    .reduce((sum, pt) => sum + pt.count, 0);
  const mostAttemptedExams = buildMostAttemptedExamItems(
    exams,
    5,
    testSummary.testAttemptsByExamId
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <PageFadeIn className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Xin chào, {user.fullName}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Bảng điều khiển giáo viên · Quản lý đề kiểm tra và kết quả học sinh
              </p>
            </div>
            <Link
              href="/teacher/upload"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
            >
              <FileUp className="h-4 w-4" />
              <span>Upload tài liệu tạo bài mới</span>
            </Link>
          </div>

          {pendingOrdersCount > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  Có{" "}
                  <strong>{pendingOrdersCount} đơn đăng ký mua học phần mới</strong>{" "}
                  đang chờ bạn kiểm tra / duyệt tay 1 chạm — bấm thẳng vào từng học sinh để mở đúng lớp &amp; đơn đó:
                </div>
                <Link
                  href="/teacher/classes"
                  className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  Mở Lớp học &amp; Duyệt đơn →
                </Link>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {pendingOrders.map((ord) => {
                  const targetClsId =
                    isAdmin || ord.class.teacherId === user.id
                      ? ord.classId
                      : ord.extraClassId || ord.classId;
                  return (
                    <Link
                      key={ord.id}
                      href={`/teacher/classes?classId=${encodeURIComponent(
                        targetClsId
                      )}&tab=materials&orderCode=${encodeURIComponent(ord.orderCode)}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs transition hover:border-amber-500 hover:bg-amber-50/40"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-extrabold text-blue-700">
                            {ord.orderCode}
                          </span>
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-800">
                            {ord.class.code}
                            {ord.extraClass ? `+${ord.extraClass.code}` : ""}
                          </span>
                          {ord.amountVnd && (
                            <span className="font-bold text-amber-700">
                              {ord.amountVnd.toLocaleString("vi-VN")}đ
                            </span>
                          )}
                          {ord.billFileKey && (
                            <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 border border-indigo-200">
                              Có ảnh bill
                            </span>
                          )}
                          {ord.paymentConfirmed && (
                            <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                              Đã báo CK
                            </span>
                          )}
                        </div>
                        <div className="truncate font-semibold text-slate-900">
                          {(() => {
                            const parsedContact = parseBuyerContact(ord.buyerContact);
                            const displayName = `${resolveOrderBuyerDisplay(ord)}${
                              ord.studentCode ? ` (${ord.studentCode})` : ""
                            }`;
                            if (parsedContact.phone || parsedContact.email) {
                              return `${displayName} · SĐT: ${
                                parsedContact.phone || "—"
                              } · Gmail: ${parsedContact.email || "—"}`;
                            }
                            return `${displayName} · ${ord.buyerContact}`;
                          })()}
                        </div>
                      </div>
                      <span className="shrink-0 font-bold text-amber-800">
                        Xem &amp; Duyệt →
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {recentConfirmedOrders.length > 0 && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm">
                  Học sinh vừa thanh toán &amp; xác nhận gần đây ({recentConfirmedOrders.length})
                </strong>
                <Link
                  href="/teacher/classes"
                  className="font-bold text-emerald-800 hover:underline"
                >
                  Xem trong Quản lý lớp học phần →
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentConfirmedOrders.map((ord) => {
                  const targetClsId =
                    isAdmin || ord.class.teacherId === user.id
                      ? ord.classId
                      : ord.extraClassId || ord.classId;
                  return (
                    <Link
                      key={ord.id}
                      href={`/teacher/classes?classId=${encodeURIComponent(
                        targetClsId
                      )}&tab=materials&orderCode=${encodeURIComponent(ord.orderCode)}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 font-medium text-slate-800 hover:border-emerald-500"
                    >
                      <span className="font-mono font-bold text-blue-700">
                        {ord.orderCode}
                      </span>
                      <span>·</span>
                      <strong>{resolveOrderBuyerDisplay(ord)}</strong>
                      {ord.studentCode ? <span>({ord.studentCode})</span> : null}
                      <span>·</span>
                      <span className="font-bold text-emerald-700">
                        {ord.class.code}
                        {ord.extraClass ? `+${ord.extraClass.code}` : ""}
                      </span>
                      {ord.billFileKey && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                          Bill
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <DashboardStatCard
              index={0}
              href="/teacher/exams"
              title="Bài đã tạo"
              value={exams.length}
              sublabel="Quản lý danh sách bài"
              tone="blue"
              icon="book"
            />
            <DashboardStatCard
              index={1}
              href="/teacher/students"
              title="Học sinh"
              value={studentCount}
              sublabel={
                testSummary.testAccountCount > 0
                  ? `HS thật (đã tách ${testSummary.testAccountCount} TK Test)`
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
              value={closingSoon.length}
              sublabel="trong 72 giờ tới"
              tone="amber"
              icon="clock"
            />
          </div>

          <TestAccountExclusionNotice
            summary={testSummary}
            scopeLabel="bảng điều khiển giáo viên"
          />

          <DashboardAnalyticsCharts
            series30Days={series30Days}
            latestExams={mostAttemptedExams}
            viewAllHref="/teacher/submissions"
            enableCustomDateRange
            examPanelMode="table"
            todayKey={todayKey}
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
                  desc: "Xem xếp hạng, điểm TB và xuất file Excel từng lớp",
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
                  title: "Cấu hình Top 3 & Premium",
                  desc: "Điều chỉnh điểm thưởng, giao diện và chế độ nâng cao",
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
                      <div className="truncate text-sm font-bold text-slate-900">
                        {tool.title}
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
