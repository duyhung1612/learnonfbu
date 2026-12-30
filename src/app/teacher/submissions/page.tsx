import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { PageFadeIn } from "@/components/MotionPrimitives";
import { AnimatedSelect } from "@/components/AnimatedSelect";
import { finalizeExpiredAttemptsForExam } from "@/lib/attempt-service";
import { getHardAttemptExpiry } from "@/lib/grading";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";
import {
  getTestAccountStatsSummaryForTeacher,
  getTestAccountStatsSummaryRealtime,
} from "@/lib/test-account-stats";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import {
  TeacherSubmissionsClient,
  type TeacherSubmissionRow,
} from "@/components/TeacherSubmissionsClient";
import { summarizeTabSwitchLogs } from "@/lib/tab-switch-log";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Lượt nộp bài kiểm tra",
  description: "Theo dõi danh sách lượt nộp bài mới nhất và bài chờ chấm tự luận.",
  canonicalPath: "/teacher/submissions",
  noIndex: true,
});

function formatDuration(
  startedAt: Date,
  submittedAt: Date | null,
  status?: string,
  expiresAt?: Date | null
): string {
  const hardExpiry = getHardAttemptExpiry(startedAt, expiresAt);
  const endDate =
    submittedAt ??
    (status === "IN_PROGRESS"
      ? hardExpiry.getTime() < Date.now()
        ? hardExpiry
        : new Date()
      : null);
  if (!endDate) return "—";
  const sec = Math.max(
    0,
    Math.round((endDate.getTime() - startedAt.getTime()) / 1000)
  );
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}p ${String(s).padStart(2, "0")}s${
    status === "IN_PROGRESS" ? " (đang làm)" : ""
  }`;
}

export default async function TeacherSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; examId?: string; days?: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";
  const sp = await searchParams;
  const q = sp.q?.trim() || "";
  const examId = sp.examId?.trim() || "";
  const daysParam = sp.days?.trim() || "all";

  const examWhere = isAdmin
    ? undefined
    : {
        OR: [
          { creatorId: user.id },
          { collaborators: { some: { teacherId: user.id } } },
        ],
      };

  const [exams, testSummary] = await Promise.all([
    prisma.exam.findMany({
      where: examWhere,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        shareCode: true,
        creatorId: true,
        collaborators: isAdmin
          ? false
          : {
              where: { teacherId: user.id },
              select: { canEdit: true },
            },
      },
    }),
    isAdmin
      ? getTestAccountStatsSummaryRealtime()
      : getTestAccountStatsSummaryForTeacher(user.id),
  ]);

  const canEditByExamId = new Map<string, boolean>();
  for (const ex of exams) {
    const canEdit =
      isAdmin ||
      ex.creatorId === user.id ||
      (Array.isArray(ex.collaborators) && ex.collaborators.some((c) => c.canEdit));
    canEditByExamId.set(ex.id, canEdit);
  }

  const allowedExamIds = exams.map((e) => e.id);
  const targetExamIdForSweep =
    examId && allowedExamIds.includes(examId) ? examId : undefined;
  await finalizeExpiredAttemptsForExam(targetExamIdForSweep, 100);
  const todayKey = getTodayVietnamDateKey();
  const validDays = daysParam === "7" || daysParam === "14" || daysParam === "30" ? Number(daysParam) : null;
  const gteDate = validDays
    ? new Date(`${shiftVietnamDateKey(todayKey, -(validDays - 1))}T00:00:00.000+07:00`)
    : undefined;

  const baseFilterWhere = {
    student: { isTestAccount: false, deletedAt: null },
    examId:
      examId && allowedExamIds.includes(examId)
        ? examId
        : { in: allowedExamIds },
    ...(q
      ? {
          OR: [
            {
              student: {
                OR: [
                  { username: { contains: q, mode: "insensitive" as const } },
                  { fullName: { contains: q, mode: "insensitive" as const } },
                  { nickname: { contains: q, mode: "insensitive" as const } },
                ],
              },
            },
            {
              exam: {
                title: { contains: q, mode: "insensitive" as const },
              },
            },
          ],
        }
      : {}),
  };

  const attemptSelect = {
    id: true,
    attemptNumber: true,
    status: true,
    score: true,
    essayGradingStatus: true,
    correctCount: true,
    totalQuestions: true,
    startedAt: true,
    submittedAt: true,
    tabSwitchCount: true,
    tabSwitchLogs: true,
    deletedAt: true,
    deletedById: true,
    student: {
      select: {
        id: true,
        username: true,
        fullName: true,
        nickname: true,
      },
    },
    exam: {
      select: {
        id: true,
        title: true,
        shareCode: true,
        revealMode: true,
      },
    },
  } as const;

  const [attempts, trashedAttemptsRaw] =
    allowedExamIds.length === 0
      ? [[], []]
      : await Promise.all([
          prisma.attempt.findMany({
            where: {
              ...baseFilterWhere,
              deletedAt: null,
              status: { not: "IN_PROGRESS" },
              ...(gteDate ? { submittedAt: { gte: gteDate } } : {}),
            },
            orderBy: { submittedAt: "desc" },
            take: 250,
            select: attemptSelect,
          }),
          prisma.attempt.findMany({
            where: {
              ...baseFilterWhere,
              deletedAt: { not: null },
            },
            orderBy: { deletedAt: "desc" },
            take: 250,
            select: attemptSelect,
          }),
        ]);

  const deletedByIds = Array.from(
    new Set(
      trashedAttemptsRaw
        .map((a) => a.deletedById)
        .filter((uid): uid is string => Boolean(uid))
    )
  );
  const deletedByUsers =
    deletedByIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: deletedByIds } },
          select: { id: true, fullName: true, username: true },
        })
      : [];
  const deletedByNameMap = new Map(
    deletedByUsers.map((u) => [u.id, `${u.fullName} (${u.username})`])
  );

  const mapRow = (a: (typeof attempts)[number]): TeacherSubmissionRow => {
    const tabSummary = summarizeTabSwitchLogs(a.tabSwitchLogs, a.tabSwitchCount);
    return {
      id: a.id,
      attemptNumber: a.attemptNumber,
      status: a.status,
      score: a.score,
      essayGradingStatus: a.essayGradingStatus,
      correctCount: a.correctCount,
      totalQuestions: a.totalQuestions,
      startedAt: a.startedAt.toISOString(),
      submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
      durationFormatted: formatDuration(a.startedAt, a.submittedAt, a.status, undefined),
      tabSwitchCount: tabSummary.count,
      tabSwitchTotalSeconds: tabSummary.totalDurationSeconds,
      tabSwitchLogs: tabSummary.events,
      deletedAt: a.deletedAt ? a.deletedAt.toISOString() : null,
      deletedByName: a.deletedById ? deletedByNameMap.get(a.deletedById) ?? null : null,
      canManage: canEditByExamId.get(a.exam.id) ?? false,
      student: a.student,
      exam: a.exam,
    };
  };

  const activeRows = attempts.map(mapRow);
  const trashedRows = trashedAttemptsRaw.map(mapRow);

  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24">
        <PageFadeIn className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <Link
                href="/teacher"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Quay lại bảng điều khiển</span>
              </Link>
              <h1 className="mt-2 text-2xl font-bold text-slate-900">
                Lượt nộp bài gần đây
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Theo dõi toàn bộ bài làm đã nộp của sinh viên qua các bài kiểm tra bạn phụ trách.
              </p>
            </div>
            <Link
              href="/teacher/exams"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Danh sách bài kiểm tra
            </Link>
          </div>

          <TestAccountExclusionNotice
            summary={testSummary}
            scopeLabel="danh sách lượt nộp bài"
          />

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <form
              method="GET"
              className="mb-4 flex flex-wrap items-end gap-3 border-b border-slate-100 pb-4"
            >
              <div className="min-w-[220px] flex-1">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tìm theo MSV, họ tên hoặc tên bài
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    name="q"
                    defaultValue={q}
                    placeholder="VD: 23548xxxxx hoặc Review Unit 1..."
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <div className="min-w-[220px]">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Bài kiểm tra
                </label>
                <AnimatedSelect
                  name="examId"
                  ariaLabel="Bài kiểm tra"
                  size="md"
                  defaultValue={examId}
                  options={[
                    { value: "", label: `Tất cả bài (${exams.length})` },
                    ...exams.map((ex) => ({
                      value: ex.id,
                      label: `${ex.title} (${ex.shareCode})`,
                    })),
                  ]}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Khoảng thời gian
                </label>
                <AnimatedSelect
                  name="days"
                  ariaLabel="Khoảng thời gian"
                  size="md"
                  defaultValue={validDays ? String(validDays) : "all"}
                  options={[
                    { value: "all", label: "Tất cả thời gian" },
                    { value: "7", label: "7 ngày qua" },
                    { value: "14", label: "14 ngày qua" },
                    { value: "30", label: "30 ngày qua" },
                  ]}
                />
              </div>

              <button
                type="submit"
                className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Lọc dữ liệu
              </button>
              {(q || examId || validDays) && (
                <Link
                  href="/teacher/submissions"
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Xóa lọc
                </Link>
              )}
            </form>

            <TeacherSubmissionsClient
              attempts={activeRows}
              trashedAttempts={trashedRows}
              validDays={validDays}
            />
          </section>
        </PageFadeIn>
      </main>
    </div>
  );
}
