import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import { StudentClassesClient } from "@/components/StudentClassesClient";
import { PremiumBadge } from "@/components/PremiumBadge";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Lớp học của tôi",
  description: "Xem lớp học phần đã tham gia, tài liệu và khóa học mở trên Learn on FBU.",
  canonicalPath: "/student/classes",
  noIndex: true,
});

export default async function StudentClassesPage({
  searchParams,
}: {
  searchParams?: Promise<{ classId?: string }>;
}) {
  const [user, sp] = await Promise.all([
    requireRole(["STUDENT"]),
    searchParams ?? Promise.resolve({} as { classId?: string }),
  ]);
  const { classes, exams, enrollmentRequests } = await loadStudentClassesAndExams({
    studentId: user.id,
    isPremium: user.isPremium,
  });

  return (
    <div
      className={`flex-1 flex flex-col ${
        user.isPremium ? "fbu-premium-page-bg" : "bg-slate-50"
      }`}
    >
      <StudentClassesClient
        classes={classes}
        exams={exams}
        enrollmentRequests={enrollmentRequests}
        initialClassId={typeof sp.classId === "string" ? sp.classId : undefined}
        isPremium={Boolean(user.isPremium)}
        headerSection={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">
                Lớp học của tôi
              </h1>
              {user.isPremium && <PremiumBadge size="sm" />}
            </div>
            <Link
              href="/student"
              className={`inline-flex min-h-[38px] w-full items-center justify-center rounded-xl border px-4 py-2 text-center text-xs font-semibold sm:min-h-0 sm:w-auto ${
                user.isPremium
                  ? "fbu-premium-btn-soft font-bold"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              Xem tất cả bài kiểm tra →
            </Link>
          </div>
        }
      />
    </div>
  );
}
