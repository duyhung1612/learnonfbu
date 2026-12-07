import Link from "next/link";
import { FileUp } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { TeacherExamsClient } from "@/components/TeacherExamsClient";

export const dynamic = "force-dynamic";

export default async function TeacherExamsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; page?: string }>;
}) {
  const [user, resolvedParams] = await Promise.all([
    requireRole(["TEACHER", "ADMIN"]),
    searchParams,
  ]);
  const isAdmin = user.role === "ADMIN";

  const exams = await prisma.exam.findMany({
    where: isAdmin
      ? undefined
      : {
          OR: [
            { creatorId: user.id },
            { collaborators: { some: { teacherId: user.id } } },
          ],
        },
    orderBy: { createdAt: "desc" },
    include: {
      allowedClasses: { include: { class: { select: { code: true } } } },
      sections: { orderBy: { orderIndex: "asc" }, select: { points: true } },
      _count: { select: { questions: true, attempts: true } },
    },
  });

  const now = new Date();
  const closing72hIds = new Set(
    exams
      .filter(
        (e) =>
          e.status === "PUBLISHED" &&
          e.closeAt &&
          e.closeAt > now &&
          e.closeAt.getTime() - now.getTime() <= 1000 * 60 * 60 * 72
      )
      .map((e) => e.id)
  );

  const closing72hFilter = resolvedParams.filter === "closing72h";
  const rawPage = Number(resolvedParams.page);
  const initialPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const displayedExams = closing72hFilter
    ? exams.filter((e) => closing72hIds.has(e.id))
    : exams;

  const formatted = displayedExams.map((e) => {
    const rawPts = e.sections.reduce((acc, s) => acc + s.points, 0);
    return {
      id: e.id,
      title: e.title,
      subject: e.subject,
      language: e.language,
      shareCode: e.shareCode,
      revealMode: e.revealMode,
      status: e.status,
      durationMinutes: e.durationMinutes,
      closeAt: e.closeAt ? e.closeAt.toISOString() : null,
      sourceFileKey: e.sourceFileKey,
      allowedClassCodes: e.allowedClasses.map((c) => c.class.code),
      questionCount: e._count.questions,
      sectionCount: e.sections.length,
      totalPoints: e.sections.length > 0 ? Math.round(rawPts * 100) / 100 : 10,
      attemptCount: e._count.attempts,
    };
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Danh sách bài kiểm tra của tôi
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Quản lý bài nháp, bài đã xuất bản, tải lại file gốc và xem bảng điểm.
            </p>
          </div>
          <Link
            href="/teacher/upload"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
          >
            <FileUp className="h-4 w-4" />
            <span>Upload đề mới</span>
          </Link>
        </div>

        <TeacherExamsClient
          exams={formatted}
          closing72hFilter={closing72hFilter}
          closing72hCount={closing72hIds.size}
          initialPage={initialPage}
        />
      </main>
    </div>
  );
}
