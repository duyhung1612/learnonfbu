import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Lock, XCircle } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import { canRevealFullResult, formatDuration } from "@/lib/grading";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export default async function StudentResultPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireRole(["STUDENT"]);
  const { attemptId } = await params;

  const base = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: { id: true, studentId: true, status: true, expiresAt: true },
  });

  if (!base) notFound();
  if (base.studentId !== user.id) {
    redirect("/forbidden");
  }

  if (base.status === "IN_PROGRESS") {
    if (new Date() >= base.expiresAt) {
      await finalizeAttempt(base.id, "AUTO_SUBMITTED");
    } else {
      redirect(`/student/attempts/${base.id}`);
    }
  }

  const full = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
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

  const canReveal = canRevealFullResult({
    revealMode: full.exam.revealMode,
    attemptStatus: full.status,
    examCloseAt: full.exam.closeAt,
  });

  const qById = new Map(full.exam.questions.map((q) => [q.id, q]));
  const storedOrder = Array.isArray(full.questionOrder)
    ? (full.questionOrder as string[])
    : full.exam.questions.map((q) => q.id);
  const orderedQuestions = storedOrder
    .map((qId) => qById.get(qId))
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const choiceOrderMap =
    full.choiceOrders && typeof full.choiceOrders === "object"
      ? (full.choiceOrders as Record<string, string[]>)
      : {};
  const answerMap = new Map(full.answers.map((a) => [a.questionId, a]));
  const displayLabels = ["A", "B", "C", "D"];

  const percent =
    full.totalQuestions > 0 && full.correctCount !== null
      ? Math.round((full.correctCount / full.totalQuestions) * 100)
      : 0;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                {full.exam.subject}
              </span>
              <h1 className="mt-3 text-2xl font-bold text-slate-900">
                Kết quả: {full.exam.title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Lần làm thứ {full.attemptNumber} ·{" "}
                {full.status === "AUTO_SUBMITTED"
                  ? "Tự động nộp khi hết thời gian"
                  : "Đã nộp bài"}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href={`/student/exams/${full.exam.id}`}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Trang thông tin bài
              </Link>
              <Link
                href="/student"
                className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Danh sách bài
              </Link>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
              <div className="text-xs font-semibold text-blue-800 uppercase">
                Tổng điểm
              </div>
              <div className="mt-1 text-3xl font-bold text-blue-700">
                {full.score ?? 0} / 10
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Số câu đúng
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {full.correctCount ?? 0} / {full.totalQuestions}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Tỉ lệ đúng
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {percent}%
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Thời gian làm
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {formatDuration(full.durationSeconds)}
              </div>
            </div>
          </div>
        </div>

        {!canReveal ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-950">
            <Lock className="mx-auto h-7 w-7 text-amber-700 mb-2" />
            <div className="font-bold">
              Đáp án chi tiết và giải thích đang được ẩn
            </div>
            <p className="mt-1 text-xs">
              Giáo viên cài đặt chỉ hiển thị đáp án đúng và giải thích sau thời
              điểm đóng bài (
              {full.exam.closeAt
                ? new Date(full.exam.closeAt).toLocaleString("vi-VN")
                : ""}
              ).
            </p>
          </div>
        ) : (
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              Xem lại từng câu hỏi và giải thích
            </h2>

            {orderedQuestions.map((q, idx) => {
              const cOrder = choiceOrderMap[q.id];
              const cById = new Map(q.choices.map((c) => [c.id, c]));
              const orderedChoices = Array.isArray(cOrder)
                ? cOrder
                    .map((cId) => cById.get(cId))
                    .filter((c): c is NonNullable<typeof c> => Boolean(c))
                : q.choices;

              const ans = answerMap.get(q.id);
              const isCorrect = Boolean(ans?.isCorrect);
              const correctIdx = orderedChoices.findIndex((c) => c.isCorrect);
              const correctLabel =
                correctIdx >= 0
                  ? displayLabels[correctIdx]
                  : q.correctOptionLabel;

              return (
                <div
                  key={q.id}
                  className={`rounded-2xl border bg-white p-5 shadow-sm ${
                    isCorrect ? "border-emerald-300" : "border-red-300"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-sm font-bold text-slate-900">
                      Câu {idx + 1}: {q.content}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                        isCorrect
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {isCorrect ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Đúng</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Sai</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 text-xs">
                    {orderedChoices.map((c, cIdx) => {
                      const label = displayLabels[cIdx] || c.label;
                      const isPicked = ans?.selectedChoiceId === c.id;
                      const isWrongPicked = isPicked && !c.isCorrect;

                      return (
                        <div
                          key={c.id}
                          className={`rounded-xl border p-3 ${
                            c.isCorrect
                              ? "border-emerald-400 bg-emerald-50 text-emerald-950 font-semibold"
                              : isWrongPicked
                              ? "border-red-400 bg-red-50 text-red-950 font-semibold"
                              : "border-slate-200 bg-slate-50 text-slate-700"
                          }`}
                        >
                          <span>
                            {label}. {c.content}
                          </span>
                          {isPicked && (
                            <span className="ml-2 text-[11px] underline">
                              (Bạn chọn)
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

                  {!ans?.selectedChoiceId && (
                    <div className="mt-2 text-xs font-semibold text-red-700">
                      Bạn chưa chọn đáp án cho câu này. Đáp án đúng là{" "}
                      {correctLabel}.
                    </div>
                  )}

                  {q.explanation && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                      <strong>Giải thích:</strong> {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
