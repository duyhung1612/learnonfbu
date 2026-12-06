import Link from "next/link";
import { BookOpen, Clock, FileUp, Users, CheckCircle2 } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { formatDuration } from "@/lib/grading";

export const dynamic = "force-dynamic";

export default async function TeacherDashboardPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";

  const examWhere = isAdmin
    ? undefined
    : {
        OR: [
          { creatorId: user.id },
          { collaborators: { some: { teacherId: user.id } } },
        ],
      };

  const [exams, recentAttempts, studentCount] = await Promise.all([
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
      orderBy: { submittedAt: "desc" },
      take: 10,
      include: {
        student: { select: { fullName: true, username: true } },
        exam: { select: { id: true, title: true } },
      },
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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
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
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
          >
            <FileUp className="h-4 w-4" />
            <span>Upload tài liệu tạo bài mới</span>
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase">Bài đã tạo</span>
              <BookOpen className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {exams.length}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase">Học sinh</span>
              <Users className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {studentCount}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase">Lượt nộp gần đây</span>
              <CheckCircle2 className="h-4 w-4 text-purple-600" />
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {recentAttempts.length}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase">Bài sắp đóng (72h)</span>
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {closingSoon.length}
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">
                Lượt làm bài gần đây
              </h2>
              <Link
                href="/teacher/exams"
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Tất cả bài kiểm tra →
              </Link>
            </div>
            {recentAttempts.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                Chưa có học sinh nào nộp bài.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentAttempts.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between py-3 text-sm"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">
                        {a.student.fullName}{" "}
                        <span className="font-mono text-xs text-slate-500">
                          ({a.student.username})
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {a.exam.title} · Thời gian làm:{" "}
                        {formatDuration(a.durationSeconds)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-blue-700">
                        {a.score ?? 0}/10
                      </div>
                      <Link
                        href={`/teacher/attempts/${a.id}`}
                        className="text-xs text-slate-500 hover:underline"
                      >
                        Chi tiết
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-4">
              Bài kiểm tra mới nhất
            </h2>
            {exams.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                Chưa có bài kiểm tra nào. Hãy bấm &quot;Upload tài liệu tạo bài mới&quot;.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {exams.slice(0, 6).map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between py-3 text-sm"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">
                        {e.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {e._count.questions} câu · {e.durationMinutes} phút ·{" "}
                        {e._count.attempts} lượt làm
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        href={`/teacher/exams/${e.id}/results`}
                        className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Kết quả
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
