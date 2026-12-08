import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import { isEnrollmentExpired } from "@/lib/batch-access";
import { PAPER_HANDWRITING_DISCLAIMER } from "@/lib/paper-grader";
import { Navbar } from "@/components/Navbar";
import { PaperGradeClient } from "@/components/PaperGradeClient";

export const dynamic = "force-dynamic";

export default async function PaperGradePage() {
  const user = await requireUser();
  const isStaff = user.role === "TEACHER" || user.role === "ADMIN";
  const now = new Date();

  let examsRaw;
  let students: Array<{ id: string; fullName: string; username: string }> = [];

  if (isStaff) {
    [examsRaw, students] = await Promise.all([
      prisma.exam.findMany({
        where:
          user.role === "ADMIN"
            ? { deletedAt: null }
            : {
                deletedAt: null,
                OR: [
                  { creatorId: user.id },
                  { collaborators: { some: { teacherId: user.id } } },
                ],
              },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          subject: true,
          _count: { select: { questions: true } },
        },
      }),
      prisma.user.findMany({
        where: { role: "STUDENT", status: "ACTIVE" },
        orderBy: { username: "asc" },
        select: { id: true, fullName: true, username: true },
      }),
    ]);
  } else {
    const enrollments = await prisma.classEnrollment.findMany({
      where: { studentId: user.id },
      select: {
        classId: true,
        expiresAt: true,
        batch: { select: { endsAt: true, isActive: true } },
      },
    });
    const activeClassIds = enrollments
      .filter((e) => !isEnrollmentExpired(e, now))
      .map((e) => e.classId);

    examsRaw = await prisma.exam.findMany({
      where: {
        deletedAt: null,
        status: "PUBLISHED",
        OR: [
          ...(activeClassIds.length > 0
            ? [{ allowedClasses: { some: { classId: { in: activeClassIds } } } }]
            : []),
          { allowedStudents: { some: { studentId: user.id } } },
        ],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        subject: true,
        _count: { select: { questions: true } },
      },
    });
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Chấm bài thi giấy tự động (AI OCR &amp; Chấm điểm)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tải ảnh chụp hoặc file scan bài thi giấy để hệ thống chấm tự động phần Trắc nghiệm và gợi ý điểm phần Tự luận viết tay.
          </p>
        </div>

        <PaperGradeClient
          role={user.role}
          exams={examsRaw.map((ex) => ({
            id: ex.id,
            title: ex.title,
            subject: ex.subject,
            questionCount: ex._count.questions,
          }))}
          students={students}
          disclaimer={PAPER_HANDWRITING_DISCLAIMER}
        />
      </main>
    </div>
  );
}
