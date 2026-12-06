import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { canTeacherManageExam } from "@/lib/exam-access";
import { finalizeAttempt } from "@/lib/attempt-service";
import { formatDuration } from "@/lib/grading";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export default async function TeacherAttemptDetailPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const { attemptId } = await params;

  const base = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, examId: true, status: true, expiresAt: true },
  });
  if (!base) notFound();

  const access = await canTeacherManageExam({
    userId: user.id,
    role: user.role,
    examId: base.examId,
  });
  if (!access.allowed) redirect("/forbidden");

  if (base.status === "IN_PROGRESS" && new Date() >= base.expiresAt) {
    await finalizeAttempt(base.id, "AUTO_SUBMITTED");
  }

  const full = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      student: {
        select: {
          fullName: true,
          username: true,
          enrollments: { include: { class: { select: { code: true } } } },
        },
      },
      exam: {
        include: {
          questions: {
            orderBy: { orderIndex: "asc" },
            include: { choices: { orderBy: { orderIndex: "asc" } } },
          },
        },
      },
      answers: true,
    },
  });
  if (!full) notFound();

  const answerMap = new Map(full.answers.map((a) => [a.questionId, a]));
  const answeredWithTiming = full.answers.filter(
    (a) => Boolean(a.selectedChoiceId) && a.timeSpentSeconds > 0
  );
  const fastAnswerCount = full.answers.filter(
    (a) => Boolean(a.selectedChoiceId) && a.timeSpentSeconds > 0 && a.timeSpentSeconds <= 5
  ).length;
  const avgQuestionSeconds =
    answeredWithTiming.length > 0
      ? Math.round(
          answeredWithTiming.reduce((sum, a) => sum + a.timeSpentSeconds, 0) /
            answeredWithTiming.length
        )
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Chi tiết bài làm: {full.student.fullName} ({full.student.username})
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Bài: <strong>{full.exam.title}</strong> · Lần thứ {full.attemptNumber} ·
              Lớp:{" "}
              {full.student.enrollments.map((e) => e.class.code).join(", ") || "—"}
            </p>
          </div>
          <Link
            href={`/teacher/exams/${full.exam.id}/results`}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            ← Quay lại bảng điểm
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Điểm số</div>
            <div className="mt-1 text-2xl font-bold text-blue-700">
              {full.score ?? 0}/10
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Số câu đúng</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {full.correctCount ?? 0}/{full.totalQuestions}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Tổng thời gian</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {formatDuration(full.durationSeconds)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">TB mỗi câu</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {avgQuestionSeconds !== null ? `${avgQuestionSeconds}s` : "—"}
            </div>
            {fastAnswerCount > 0 && (
              <div className="mt-0.5 text-[11px] font-semibold text-amber-700">
                ⚡ {fastAnswerCount} câu chọn nhanh (≤ 5s)
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Trạng thái</div>
            <div className="mt-1 text-sm font-bold text-slate-800">
              {full.status === "AUTO_SUBMITTED"
                ? "Tự nộp khi hết giờ"
                : full.status === "SUBMITTED"
                ? "Đã nộp bài"
                : "Đang làm"}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {full.exam.questions.map((q) => {
            const ans = answerMap.get(q.id);
            const isCorrect = Boolean(ans?.isCorrect);
            const spent = ans?.timeSpentSeconds ?? 0;
            const isFastGuess = Boolean(ans?.selectedChoiceId) && spent > 0 && spent <= 5;
            return (
              <div
                key={q.id}
                className={`rounded-2xl border bg-white p-5 shadow-sm ${
                  isCorrect ? "border-emerald-300" : "border-red-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-bold text-slate-900">
                    Câu {q.orderIndex}: {q.content}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {spent > 0 && (
                      <span
                        title="Thời gian sinh viên dành cho câu hỏi này"
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isFastGuess
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {isFastGuess
                          ? `⚡ Chọn nhanh: ${spent}s`
                          : `Thời gian: ${spent >= 60 ? `${Math.floor(spent / 60)}p ${spent % 60}s` : `${spent}s`}`}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                        isCorrect
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {isCorrect ? "Đúng" : "Sai"}
                    </span>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 text-xs mt-3">
                  {q.choices.map((c) => {
                    const isPicked = ans?.selectedChoiceId === c.id;
                    return (
                      <div
                        key={c.id}
                        className={`rounded-xl border p-2.5 ${
                          c.isCorrect
                            ? "border-emerald-400 bg-emerald-50 text-emerald-950 font-semibold"
                            : isPicked
                            ? "border-red-400 bg-red-50 text-red-950 font-semibold"
                            : "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        <span>
                          {c.label}. {c.content}
                        </span>
                        {isPicked && (
                          <span className="ml-2 text-[11px] underline">
                            (Học sinh chọn)
                          </span>
                        )}
                        {c.isCorrect && (
                          <span className="ml-2 text-[11px] font-bold">
                            ✓ Đáp án đúng
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {q.explanation && (
                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 border border-slate-200">
                    <strong>Giải thích:</strong> {q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
