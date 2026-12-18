import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { buildTeacherClassSummary } from "@/lib/class-summary";
import { Navbar } from "@/components/Navbar";
import { TeacherClassSummaryClient } from "@/components/TeacherClassSummaryClient";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import { getTestAccountStatsSummary } from "@/lib/test-account-stats";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tổng hợp Lớp học & Điểm Chăm",
  description: "Báo cáo chuyên cần, Điểm Chăm và kết quả học tập theo lớp.",
  canonicalPath: "/teacher/classes/summary",
  noIndex: true,
});

export default async function TeacherClassSummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ classId?: string; period?: string; page?: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const sp = await searchParams;
  const classId = sp.classId?.trim() || "";
  const period =
    sp.period === "week" ? "week" : sp.period === "all" ? "all" : "month";
  const rawPage = Number(sp.page);
  const initialPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const [summary, testSummary] = await Promise.all([
    buildTeacherClassSummary({
      classId: classId || undefined,
      teacherId: user.role === "TEACHER" ? user.id : undefined,
      period,
    }),
    getTestAccountStatsSummary(),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-[1560px] flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Tổng hợp lớp · Tiến độ &amp; Điểm Chăm
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Theo dõi số bài hoàn thành, Điểm Chăm từng loại của từng sinh viên theo lớp học phần và xuất báo cáo Excel.
            </p>
          </div>
          <Link
            href="/teacher/classes"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            ← Quản lý lớp học
          </Link>
        </div>

        <TestAccountExclusionNotice
          summary={testSummary}
          scopeLabel="thống kê lớp & Điểm Chăm"
        />

        <TeacherClassSummaryClient
          classes={summary.classes}
          selectedClassId={classId}
          selectedPeriod={period}
          initialPage={initialPage}
          totalAssignedExams={summary.totalAssignedExams}
          totalClassPoints={summary.totalClassPoints}
          avgPoints={summary.avgPoints}
          activeWithPoints={summary.activeWithPoints}
          totalStudents={summary.totalStudents}
          hardestWorking7d={summary.hardestWorking7d}
          students={summary.students}
        />
      </main>
    </div>
  );
}
