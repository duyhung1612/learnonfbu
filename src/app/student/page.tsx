import Link from "next/link";
import {
  BookOpenCheck,
  Clock,
  KeyRound,
  PlayCircle,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn, StaggerCard } from "@/components/MotionPrimitives";

export const dynamic = "force-dynamic";

export default async function StudentHomePage() {
  const user = await requireRole(["STUDENT"]);

  const enrollments = await prisma.classEnrollment.findMany({
    where: { studentId: user.id },
    select: { classId: true, class: { select: { code: true, name: true } } },
  });
  const classIds = enrollments.map((e) => e.classId);

  const exams = await prisma.exam.findMany({
    where: {
      status: { in: ["PUBLISHED", "CLOSED"] },
      OR: [
        ...(classIds.length > 0
          ? [{ allowedClasses: { some: { classId: { in: classIds } } } }]
          : []),
        { allowedStudents: { some: { studentId: user.id } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    include: {
      creator: { select: { fullName: true } },
      _count: { select: { questions: true } },
      attempts: {
        where: { studentId: user.id },
        orderBy: { attemptNumber: "desc" },
      },
    },
  });

  const now = new Date();
  const normalized = await Promise.all(
    exams.map(async (exam) => {
      const attempts = await Promise.all(
        exam.attempts.map(async (att) => {
          if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
            const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
            return fin ?? att;
          }
          return att;
        })
      );

      const submitted = attempts.filter((a) => a.status !== "IN_PROGRESS");
      const active = attempts.find((a) => a.status === "IN_PROGRESS");
      const isUpcoming = Boolean(exam.openAt && now < exam.openAt);
      const isClosedByTime = Boolean(exam.closeAt && now >= exam.closeAt);
      const isClosed = exam.status === "CLOSED" || isClosedByTime;
      const exhausted = submitted.length >= exam.maxAttempts && !active;

      let group: "OPEN" | "UPCOMING" | "COMPLETED" | "CLOSED" = "OPEN";
      if (isUpcoming && !isClosed) group = "UPCOMING";
      else if (isClosed) group = submitted.length > 0 ? "COMPLETED" : "CLOSED";
      else if (exhausted) group = "COMPLETED";
      else group = "OPEN";

      const bestScore = submitted
        .filter(
          (a) =>
            !a.essayGradingStatus ||
            a.essayGradingStatus === "TEACHER_FINALIZED"
        )
        .map((a) => a.score)
        .filter((s): s is number => s !== null)
        .reduce<number | null>(
          (max, cur) => (max === null || cur > max ? cur : max),
          null
        );
      const hasPendingEssayReview = submitted.some(
        (a) =>
          Boolean(a.essayGradingStatus) &&
          a.essayGradingStatus !== "TEACHER_FINALIZED"
      );

      return {
        ...exam,
        attempts,
        submittedCount: submitted.length,
        activeAttemptId: active?.id ?? null,
        latestSubmittedId: submitted[0]?.id ?? null,
        bestScore,
        hasPendingEssayReview,
        group,
      };
    })
  );

  const groups: Array<{
    key: "OPEN" | "UPCOMING" | "COMPLETED" | "CLOSED";
    title: string;
    emptyText: string;
  }> = [
    {
      key: "OPEN",
      title: "Bài đang mở",
      emptyText: "Hiện không có bài kiểm tra nào đang mở.",
    },
    {
      key: "UPCOMING",
      title: "Bài sắp mở",
      emptyText: "Không có bài sắp mở.",
    },
    {
      key: "COMPLETED",
      title: "Bài đã hoàn thành / hết lượt",
      emptyText: "Bạn chưa hoàn thành bài nào.",
    },
    {
      key: "CLOSED",
      title: "Bài đã đóng",
      emptyText: "Không có bài đã đóng.",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <PageFadeIn className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Xin chào, {user.fullName}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              MSSV: <strong className="font-mono">{user.username}</strong> · Lớp:{" "}
              <strong>
                {enrollments.length > 0
                  ? enrollments.map((e) => e.class.code).join(", ")
                  : "Chưa xếp lớp"}
              </strong>
            </p>
          </div>
          <Link
            href="/student/history"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Xem lịch sử làm bài
          </Link>
        </div>

        {enrollments.length === 0 && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 shadow-xs">
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs text-amber-950">
                Trạng thái: Chưa xếp lớp
              </span>
              <span>Tài khoản của bạn đã được duyệt nhưng chưa thuộc lớp học phần nào</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-amber-900">
              Hệ thống hiển thị bài kiểm tra theo lớp học phần được giao. Vui lòng liên hệ giảng viên phụ trách hoặc chờ Quản trị viên xếp bạn vào lớp học phần tương ứng để bắt đầu làm bài.
            </p>
          </div>
        )}

        {user.isDefaultPassword && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-700 shrink-0" />
              <span>
                Bạn đang dùng mật khẩu mặc định (họ tên viết liền không dấu).
                Hãy đổi mật khẩu cá nhân để bảo mật tài khoản.
              </span>
            </div>
            <Link
              href="/account/password"
              className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
            >
              Đổi mật khẩu ngay
            </Link>
          </div>
        )}

        {groups.map((grp) => {
          const items = normalized.filter((item) => item.group === grp.key);
          if (grp.key !== "OPEN" && items.length === 0) return null;

          return (
            <section key={grp.key} className="space-y-3">
              <h2 className="text-lg font-bold text-slate-900">
                {grp.title} ({items.length})
              </h2>

              {items.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  {grp.emptyText}
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {items.map((exam, idx) => (
                    <StaggerCard
                      key={exam.id}
                      index={idx}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                            {exam.subject}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              exam.revealMode === "PRACTICE_IMMEDIATE"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {exam.revealMode === "PRACTICE_IMMEDIATE"
                              ? "Chế độ Ôn tập"
                              : "Chế độ Kiểm tra"}
                          </span>
                        </div>

                        <h3 className="mt-3 text-base font-bold text-slate-900">
                          {exam.title}
                        </h3>
                        {exam.description && (
                          <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                            {exam.description}
                          </p>
                        )}

                        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <BookOpenCheck className="h-3.5 w-3.5 text-slate-400" />
                            {exam._count.questions} câu hỏi
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {exam.durationMinutes} phút
                          </span>
                          <span>
                            Đã làm: {exam.submittedCount}/{exam.maxAttempts} lần
                          </span>
                          {exam.bestScore !== null ? (
                            <span className="font-bold text-emerald-700">
                              Điểm cao nhất: {exam.bestScore}/10
                            </span>
                          ) : exam.hasPendingEssayReview ? (
                            <span className="font-semibold text-amber-700">
                              Chờ GV chốt Tự luận
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                        {grp.key === "OPEN" && (
                          <Link
                            href={`/student/exams/${exam.id}`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                          >
                            <PlayCircle className="h-4 w-4" />
                            {exam.activeAttemptId
                              ? "Tiếp tục làm bài"
                              : exam.submittedCount > 0
                              ? "Làm lại bài"
                              : "Vào làm bài"}
                          </Link>
                        )}
                        {grp.key === "UPCOMING" && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            Mở lúc:{" "}
                            {exam.openAt
                              ? new Date(exam.openAt).toLocaleString("vi-VN")
                              : ""}
                          </span>
                        )}
                        {grp.key === "CLOSED" && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                            <Lock className="h-3.5 w-3.5" />
                            Bài kiểm tra đã đóng
                          </span>
                        )}
                        {exam.latestSubmittedId && (
                          <Link
                            href={`/student/attempts/${exam.latestSubmittedId}/result`}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Xem kết quả gần nhất
                          </Link>
                        )}
                      </div>
                    </StaggerCard>
                  ))}
                </div>
              )}
            </section>
          );
        })}
        </PageFadeIn>
      </main>
    </div>
  );
}
