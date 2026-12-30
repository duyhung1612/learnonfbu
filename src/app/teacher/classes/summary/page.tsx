import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { buildTeacherClassSummary } from "@/lib/class-summary";
import { TeacherClassSummaryClient } from "@/components/TeacherClassSummaryClient";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import {
  getTestAccountStatsSummaryForTeacher,
  getTestAccountStatsSummaryRealtime,
} from "@/lib/test-account-stats";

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
    user.role === "ADMIN"
      ? getTestAccountStatsSummaryRealtime()
      : getTestAccountStatsSummaryForTeacher(user.id),
  ]);

  if (classId && summary.scope.kind === "invalid_class") {
    redirect("/forbidden");
  }

  return (
    <div className="flex-1 flex flex-col bg-slate-50 overflow-x-hidden">
      <main className="mx-auto w-full min-w-0 max-w-[1560px] flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Tổng hợp lớp · Tiến độ &amp; Điểm Chăm
          </h1>
        </div>

        <TestAccountExclusionNotice
          summary={testSummary}
          scopeLabel="thống kê lớp & Điểm Chăm"
        />

        <TeacherClassSummaryClient
          classes={summary.classes}
          scope={summary.scope}
          isAdmin={user.role === "ADMIN"}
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
