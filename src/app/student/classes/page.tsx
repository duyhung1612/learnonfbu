import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import { StudentClassesClient } from "@/components/StudentClassesClient";
import { PremiumBadge } from "@/components/PremiumBadge";
import { PremiumBenefitsCard } from "@/components/PremiumBenefitsCard";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Lớp học của tôi",
  description: "Xem lớp học phần đã tham gia, tài liệu và khóa học mở trên Learn on FBU.",
  canonicalPath: "/student/classes",
  noIndex: true,
});

export default async function StudentClassesPage() {
  const user = await requireRole(["STUDENT"]);
  const { classes, exams } = await loadStudentClassesAndExams({
    studentId: user.id,
    isPremium: user.isPremium,
  });

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <StudentClassesClient
        classes={classes}
        exams={exams}
        headerSection={
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">
                  Lớp học của tôi
                </h1>
                {user.isPremium && <PremiumBadge size="sm" />}
              </div>
              <Link
                href="/student"
                className="inline-flex min-h-[38px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-center text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:min-h-0 sm:w-auto"
              >
                Xem tất cả bài kiểm tra →
              </Link>
            </div>

            <PremiumBenefitsCard
              variant="student-classes"
              isPremium={user.isPremium}
            />
          </div>
        }
      />
    </div>
  );
}
