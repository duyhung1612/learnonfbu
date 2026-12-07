import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn } from "@/components/MotionPrimitives";
import { StudentClassesClient } from "@/components/StudentClassesClient";

export const dynamic = "force-dynamic";

export default async function StudentClassesPage() {
  const user = await requireRole(["STUDENT"]);
  const { classes, exams } = await loadStudentClassesAndExams({
    studentId: user.id,
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <PageFadeIn className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Lớp học của tôi
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Theo dõi toàn bộ bài kiểm tra, bài ôn tập theo lớp, bài phải làm
                ngay, bài sắp mở và bảng điểm từng bạn trong lớp.
              </p>
            </div>
            <Link
              href="/student"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Xem tất cả bài kiểm tra →
            </Link>
          </div>

          <StudentClassesClient classes={classes} exams={exams} />
        </PageFadeIn>
      </main>
    </div>
  );
}
