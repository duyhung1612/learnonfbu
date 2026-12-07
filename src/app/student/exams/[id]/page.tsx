import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpenCheck, Clock, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { canStudentAccessExam } from "@/lib/exam-access";
import { finalizeAttempt } from "@/lib/attempt-service";
import { formatDuration } from "@/lib/grading";
import {
  buildDefaultSectionsForTypes,
  rebalanceSectionsTo10,
} from "@/lib/exam-sections";
import { Navbar } from "@/components/Navbar";
import { StudentExamStartButton } from "@/components/StudentExamStartButton";

export const dynamic = "force-dynamic";

export default async function StudentExamDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireRole(["STUDENT"]);
  const { id } = await params;

  const access = await canStudentAccessExam({
    studentId: user.id,
    examId: id,
  });

  if (!access.allowed || !access.exam) {
    redirect("/forbidden");
  }

  const exam = access.exam;
  const [questionCount, examSections, questionTypesRaw, rawAttempts] =
    await Promise.all([
      prisma.question.count({ where: { examId: exam.id } }),
      prisma.examSection.findMany({
        where: { examId: exam.id },
        orderBy: { orderIndex: "asc" },
        select: { id: true, type: true, title: true, points: true },
      }),
      prisma.question.findMany({
        where: { examId: exam.id },
        select: { questionType: true },
        distinct: ["questionType"],
      }),
      prisma.attempt.findMany({
        where: { studentId: user.id, examId: exam.id },
        orderBy: { attemptNumber: "desc" },
      }),
    ]);

  const resolvedSections =
    examSections.length > 0
      ? examSections
      : rebalanceSectionsTo10(
          buildDefaultSectionsForTypes(
            questionTypesRaw.map((q) => q.questionType)
          )
        ).map((s, idx) => ({
          id: `fallback-${s.type}-${idx}`,
          type: s.type,
          title: s.title,
          points: s.points,
        }));

  const now = new Date();
  const attempts = await Promise.all(
    rawAttempts.map(async (att) => {
      if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
        const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
        return fin ?? att;
      }
      return att;
    })
  );

  const activeAttempt = attempts.find((a) => a.status === "IN_PROGRESS");
  const submittedAttempts = attempts.filter((a) => a.status !== "IN_PROGRESS");

  const isUpcoming = Boolean(exam.openAt && now < exam.openAt);
  const isClosed =
    exam.status === "CLOSED" || Boolean(exam.closeAt && now >= exam.closeAt);
  const exhausted =
    submittedAttempts.length >= exam.maxAttempts && !activeAttempt;

  const canStart = !isUpcoming && !isClosed && !exhausted && questionCount > 0;
  let disabledReason = "";
  if (isUpcoming && exam.openAt) {
    disabledReason = `Bài kiểm tra sẽ mở vào ${new Date(
      exam.openAt
    ).toLocaleString("vi-VN")}.`;
  } else if (isClosed) {
    disabledReason = "Bài kiểm tra này đã đóng.";
  } else if (exhausted) {
    disabledReason = `Bạn đã dùng hết ${exam.maxAttempts} lượt làm bài cho phép.`;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="whitespace-nowrap rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              {exam.subject}
            </span>
            <Link
              href="/student"
              className="whitespace-nowrap text-xs font-semibold text-slate-600 hover:underline"
            >
              ← Quay lại danh sách bài
            </Link>
          </div>

          <h1 className="mt-4 text-2xl font-bold text-slate-900">
            {exam.title}
          </h1>
          {exam.description && (
            <p className="mt-2 text-sm text-slate-600">{exam.description}</p>
          )}

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <BookOpenCheck className="h-4 w-4 text-blue-600" />
                <span>Số lượng câu</span>
              </div>
              <div className="mt-1 text-lg font-bold text-slate-900">
                {questionCount} câu hỏi
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Clock className="h-4 w-4 text-amber-600" />
                <span>Thời gian làm bài</span>
              </div>
              <div className="mt-1 text-lg font-bold text-slate-900">
                {exam.durationMinutes} phút
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>Số lượt làm</span>
              </div>
              <div className="mt-1 text-lg font-bold text-slate-900">
                {submittedAttempts.length} / {exam.maxAttempts} lượt
              </div>
            </div>
          </div>

          {resolvedSections.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600">
                Cấu trúc bài:
              </span>
              {resolvedSections.map((sec) => (
                <span
                  key={sec.id}
                  className="whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700"
                >
                  {sec.title}: <strong>{sec.points}đ</strong>
                </span>
              ))}
            </div>
          )}

          <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-blue-950">
            <strong>Chế độ bài:</strong>{" "}
            {exam.revealMode === "PRACTICE_IMMEDIATE"
              ? "Ôn tập — Chọn xong 1 câu sẽ hiện ngay Đúng/Sai và giải thích (và khóa đáp án câu đó)."
              : exam.revealMode === "EXAM_AFTER_CLOSE"
              ? "Kiểm tra chặt — Nộp xong biết điểm; đáp án và giải thích mở sau khi hết hạn đóng bài."
              : "Kiểm tra — Đồng hồ đếm ngược, nộp xong mới hiển thị đáp án đúng và giải thích."}
          </div>

          <div className="mt-6">
            <StudentExamStartButton
              examId={exam.id}
              hasActiveAttempt={Boolean(activeAttempt)}
              canStart={canStart}
              disabledReason={disabledReason}
            />
          </div>
        </div>

        {submittedAttempts.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-3">
              Các lượt làm trước của bạn
            </h2>
            <div className="divide-y divide-slate-100">
              {submittedAttempts.map((att) => (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      Lần {att.attemptNumber} ·{" "}
                      {att.essayGradingStatus &&
                      att.essayGradingStatus !== "TEACHER_FINALIZED" ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          Chờ giáo viên chấm &amp; chốt Tự luận
                        </span>
                      ) : (
                        <>
                          <span className="text-blue-700">
                            {att.score ?? 0}/10 điểm
                          </span>{" "}
                          ({att.correctCount ?? 0}/{att.totalQuestions} câu đúng)
                        </>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Thời gian làm: {formatDuration(att.durationSeconds)} · Nộp lúc:{" "}
                      {att.submittedAt
                        ? new Date(att.submittedAt).toLocaleString("vi-VN")
                        : "—"}
                    </div>
                  </div>
                  <Link
                    href={`/student/attempts/${att.id}/result`}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Xem chi tiết & giải thích
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
