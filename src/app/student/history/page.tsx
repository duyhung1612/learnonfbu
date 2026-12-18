import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { finalizeAttempt } from "@/lib/attempt-service";
import {
  computeEffectiveAttemptDurationSeconds,
  formatDuration,
} from "@/lib/grading";
import { Navbar } from "@/components/Navbar";
import { StudentHistoryTable } from "@/components/StudentHistoryTable";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Lịch sử làm bài",
  description: "Theo dõi toàn bộ lượt làm bài và điểm số của sinh viên.",
  canonicalPath: "/student/history",
  noIndex: true,
});

export default async function StudentHistoryPage() {
  const user = await requireRole(["STUDENT"]);

  const rawAttempts = await prisma.attempt.findMany({
    where: { studentId: user.id, deletedAt: null },
    orderBy: { startedAt: "desc" },
    include: {
      exam: { select: { id: true, title: true, subject: true } },
    },
  });

  const now = new Date();
  const attempts = await Promise.all(
    rawAttempts.map(async (att) => {
      if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
        const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
        return fin ? { ...att, ...fin } : att;
      }
      return att;
    })
  );

  const formatted = attempts.map((a) => {
    const waitingEssay =
      Boolean(a.essayGradingStatus) &&
      a.essayGradingStatus !== "TEACHER_FINALIZED";
    const effDur = computeEffectiveAttemptDurationSeconds({
      status: a.status,
      durationSeconds: a.durationSeconds,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      expiresAt: a.expiresAt,
      now,
    });
    return {
      id: a.id,
      examTitle: a.exam.title,
      examSubject: a.exam.subject,
      attemptNumber: a.attemptNumber,
      startedAt: a.startedAt.toISOString(),
      durationFormatted:
        effDur !== null
          ? a.status === "IN_PROGRESS"
            ? `${formatDuration(effDur)} (đang làm)`
            : formatDuration(effDur)
          : "Đang làm",
      correctCount: waitingEssay ? null : a.correctCount,
      totalQuestions: a.totalQuestions,
      score: waitingEssay ? null : a.score,
      waitingEssayReview: waitingEssay,
      status: a.status,
    };
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Lịch sử bài đã làm của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi tất cả các lượt ôn tập và kiểm tra bạn đã thực hiện.
          </p>
        </div>

        <StudentHistoryTable attempts={formatted} />
      </main>
    </div>
  );
}
