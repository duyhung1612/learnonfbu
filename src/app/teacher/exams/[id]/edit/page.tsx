import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { canTeacherManageExam } from "@/lib/exam-access";
import { Navbar } from "@/components/Navbar";
import { TeacherExamEditClient } from "@/components/TeacherExamEditClient";

export const dynamic = "force-dynamic";

export default async function TeacherExamEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const { id } = await params;

  const access = await canTeacherManageExam({
    userId: user.id,
    role: user.role,
    examId: id,
  });
  if (!access.allowed) {
    redirect("/forbidden");
  }

  const [exam, classes] = await Promise.all([
    prisma.exam.findUnique({
      where: { id },
      include: {
        allowedClasses: true,
        questions: {
          orderBy: { orderIndex: "asc" },
          include: { choices: { orderBy: { orderIndex: "asc" } } },
        },
        _count: { select: { attempts: true } },
      },
    }),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  if (!exam) notFound();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Cài đặt & xem câu hỏi: {exam.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Mã bài: <code className="font-mono font-bold">{exam.shareCode}</code> ·{" "}
            {exam.questions.length} câu hỏi · {exam._count.attempts} lượt đã làm
          </p>
        </div>

        <TeacherExamEditClient
          exam={{
            id: exam.id,
            title: exam.title,
            subject: exam.subject,
            description: exam.description || "",
            durationMinutes: exam.durationMinutes,
            maxAttempts: exam.maxAttempts,
            displayMode: exam.displayMode,
            revealMode: exam.revealMode,
            shuffleQuestions: exam.shuffleQuestions,
            shuffleChoices: exam.shuffleChoices,
            status: exam.status,
            allowedClassIds: exam.allowedClasses.map((c) => c.classId),
            attemptCount: exam._count.attempts,
          }}
          classes={classes}
          canEdit={access.canEdit}
        />

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 mb-4">
            Danh sách câu hỏi hiện có ({exam.questions.length} câu)
          </h2>
          <div className="space-y-4">
            {exam.questions.map((q) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
              >
                <div className="font-semibold text-slate-900">
                  Câu {q.orderIndex}: {q.content}
                </div>
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2 text-xs">
                  {q.choices.map((c) => (
                    <div
                      key={c.id}
                      className={`rounded-lg px-2.5 py-1.5 border ${
                        c.isCorrect
                          ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      {c.label}. {c.content}
                      {c.isCorrect && " (Đáp án đúng)"}
                    </div>
                  ))}
                </div>
                {q.explanation && (
                  <div className="mt-2 text-xs text-slate-600">
                    <strong>Giải thích:</strong> {q.explanation}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
