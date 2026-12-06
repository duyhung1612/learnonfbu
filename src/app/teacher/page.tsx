import Link from "next/link";
import { FileUp } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn } from "@/components/MotionPrimitives";
import {
  DashboardAnalyticsCharts,
  DashboardStatCard,
} from "@/components/DashboardWidgets";
import {
  buildDailySubmissionSeries,
  buildLatestExamChartItems,
  getThirtyDaysAgoDate,
  getTodayVietnamDateKey,
} from "@/lib/dashboard-analytics";

export const dynamic = "force-dynamic";

export default async function TeacherDashboardPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";
  const thirtyDaysAgo = getThirtyDaysAgoDate();

  const examWhere = isAdmin
    ? undefined
    : {
        OR: [
          { creatorId: user.id },
          { collaborators: { some: { teacherId: user.id } } },
        ],
      };

  const [exams, submittedAttempts30d, studentCount] = await Promise.all([
    prisma.exam.findMany({
      where: examWhere,
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { questions: true, attempts: true } },
      },
    }),
    prisma.attempt.findMany({
      where: {
        status: { not: "IN_PROGRESS" },
        submittedAt: { gte: thirtyDaysAgo },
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
    prisma.user.count({ where: { role: "STUDENT", status: "ACTIVE" } }),
  ]);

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
  const latestExamsChart = buildLatestExamChartItems(exams.slice(0, 5));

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
              sublabel="Tài khoản đang hoạt động"
              tone="emerald"
              icon="users"
            />
            <DashboardStatCard
              index={2}
              href="/teacher/submissions?days=7"
              title="Lượt nộp gần đây"
              value={submitted7dCount}
              sublabel="Trong 7 ngày qua"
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

          <DashboardAnalyticsCharts
            series30Days={series30Days}
            latestExams={latestExamsChart}
            viewAllHref="/teacher/submissions"
            enableCustomDateRange
            todayKey={todayKey}
          />

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-2.5 text-xs font-bold uppercase text-slate-500">
              Công cụ giảng dạy &amp; thi đua lớp học
            </div>
            <div className="flex flex-wrap gap-2.5 text-xs font-semibold">
              <Link
                href="/teacher/classes/summary"
                className="rounded-xl bg-amber-50 px-3.5 py-2 text-amber-900 hover:bg-amber-100"
              >
                Tổng hợp Điểm Chăm theo lớp
              </Link>
              <Link
                href="/leaderboard"
                className="rounded-xl bg-blue-50 px-3.5 py-2 text-blue-800 hover:bg-blue-100"
              >
                Bảng Phong Thần &amp; Trao Bằng khen
              </Link>
              <Link
                href="/teacher/feedback"
                className="rounded-xl bg-purple-50 px-3.5 py-2 text-purple-800 hover:bg-purple-100"
              >
                Duyệt Góp ý &amp; Báo lỗi câu hỏi
              </Link>
              <Link
                href="/media"
                className="rounded-xl bg-indigo-50 px-3.5 py-2 text-indigo-800 hover:bg-indigo-100"
              >
                Kho nhạc &amp; phim (duyệt link SV)
              </Link>
              <Link
                href="/study-method"
                className="rounded-xl bg-rose-50 px-3.5 py-2 text-rose-800 hover:bg-rose-100"
              >
                Cách học &amp; Lời cô gửi các em
              </Link>
              <Link
                href="/teacher/settings"
                className="rounded-xl bg-slate-100 px-3.5 py-2 text-slate-700 hover:bg-slate-200"
              >
                Cấu hình Top 3 &amp; Premium
              </Link>
            </div>
          </section>
        </PageFadeIn>
      </main>
    </div>
  );
}
