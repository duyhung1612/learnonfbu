import Link from "next/link";
import {
  BookOpenCheck,
  Clock,
  Crown,
  Flame,
  KeyRound,
  PlayCircle,
  CheckCircle2,
  Lock,
  RotateCcw,
  Sprout,
} from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings";
import { getTodayVietnamDateKey } from "@/lib/dashboard-analytics";
import {
  buildVisibleReviewCardWhere,
  getEffectiveStreak,
} from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn, StaggerCard } from "@/components/MotionPrimitives";

export const dynamic = "force-dynamic";

export default async function StudentHomePage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const [user, resolvedSearch] = await Promise.all([
    requireRole(["STUDENT"]),
    searchParams,
  ]);
  const selectedLang = resolvedSearch.lang?.trim() || "";
  const todayKey = getTodayVietnamDateKey();

  const [enrollments, todayPtsAgg, dueReviewCount, streakUser] = await Promise.all([
    prisma.classEnrollment.findMany({
      where: { studentId: user.id },
      select: { classId: true, class: { select: { code: true, name: true } } },
    }),
    prisma.diligenceLog.aggregate({
      where: { userId: user.id, dateKey: todayKey },
      _sum: { points: true },
    }),
    prisma.reviewCard.count({
      where: {
        ...buildVisibleReviewCardWhere(user.id),
        nextReviewAt: { lte: new Date() },
      },
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { currentStreak: true, lastStudyDate: true },
    }),
  ]);
  const classIds = enrollments.map((e) => e.classId);
  const todayDiligencePoints = todayPtsAgg._sum.points ?? 0;
  const effectiveStreak = getEffectiveStreak(
    streakUser?.currentStreak ?? user.currentStreak,
    streakUser?.lastStudyDate ?? null,
    todayKey
  );

  const exams = await prisma.exam.findMany({
    where: {
      deletedAt: null,
      status: { in: ["PUBLISHED", "CLOSED"] },
      ...(selectedLang ? { language: selectedLang } : {}),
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

  const miniTestItems = normalized.filter(
    (item) =>
      item.group === "OPEN" &&
      (item.isMiniTest ||
        item.durationMinutes <= 15 ||
        item.revealMode === "PRACTICE_IMMEDIATE")
  );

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
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/student/progress"
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-800 hover:bg-orange-100"
            >
              <Flame className="h-3.5 w-3.5 text-orange-600" />
              <span>Chuỗi {effectiveStreak} ngày · {todayDiligencePoints}/100đ Chăm</span>
            </Link>
            <Link
              href="/student/history"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Xem lịch sử làm bài
            </Link>
          </div>
        </div>

        {/* Lối tắt tính năng học tập + Lọc theo ngôn ngữ */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/student/progress"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <Sprout className="h-3.5 w-3.5" />
              Cây Tri Thức
            </Link>
            <Link
              href="/student/review"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Ôn tập hôm nay ({dueReviewCount})
            </Link>
            <Link
              href="/leaderboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
            >
              <Crown className="h-3.5 w-3.5" />
              Bảng Phong Thần
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-500 mr-1">Ngôn ngữ:</span>
            <Link
              href="/student"
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                !selectedLang
                  ? "bg-blue-700 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Tất cả
            </Link>
            {SUPPORTED_LANGUAGES.map((lang) => (
              <Link
                key={lang}
                href={`/student?lang=${encodeURIComponent(lang)}`}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  selectedLang === lang
                    ? "bg-blue-700 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {lang}
              </Link>
            ))}
          </div>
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
                Bạn đang dùng mật khẩu tạm / cấp lần đầu. Hãy đổi mật khẩu cá nhân
                (tối thiểu 8 ký tự gồm chữ &amp; số) để bảo mật tài khoản.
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

        {/* Quy tắc Chuỗi (Streak) + Mini Test nhanh */}
        <div className="rounded-2xl border border-orange-200 bg-gradient-to-r from-amber-50 via-orange-50/70 to-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase text-orange-800">
                <Flame className="h-4 w-4 text-orange-600" />
                <span>
                  Quy tắc tích Chuỗi hằng ngày (hiện tại: {effectiveStreak} ngày)
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-700">
                Chuỗi chỉ được tính khi bạn <strong>hoàn thành nộp 1 bài kiểm tra / Mini Test</strong>,{" "}
                <strong>ôn thẻ chống quên</strong> hoặc <strong>hoàn thành câu hỏi Nhạc &amp; Phim</strong> trong ngày.{" "}
                <span className="text-slate-500">
                  Chỉ đăng nhập hoặc vào xem bài mà chưa nộp sẽ không tăng chuỗi.
                </span>
              </p>
            </div>
            <Link
              href="/student/review"
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>Ôn thẻ giữ chuỗi ngay ({dueReviewCount})</span>
            </Link>
          </div>

          {miniTestItems.length > 0 && (
            <div className="border-t border-orange-200/80 pt-3">
              <div className="mb-2 text-xs font-bold text-slate-800">
                ⚡ Mini Test &amp; Bài ôn nhanh tích chuỗi ({miniTestItems.length}):
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {miniTestItems.slice(0, 6).map((mt) => (
                  <Link
                    key={`mini-${mt.id}`}
                    href={`/student/exams/${mt.id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs shadow-2xs transition hover:border-amber-400 hover:bg-amber-50/50"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-900">
                        {mt.isMiniTest ? "⚡ " : ""}
                        {mt.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {mt._count.questions} câu · {mt.durationMinutes} phút
                      </div>
                    </div>
                    <span className="shrink-0 whitespace-nowrap rounded-lg bg-blue-700 px-2.5 py-1 text-[11px] font-bold text-white">
                      {mt.activeAttemptId ? "Làm tiếp" : "Làm ngay"}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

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
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="whitespace-nowrap rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                              {exam.language}
                            </span>
                            {exam.subject !== exam.language && (
                              <span className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                                {exam.subject}
                              </span>
                            )}
                          </div>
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
