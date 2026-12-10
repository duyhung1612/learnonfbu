import Link from "next/link";
import { ArrowLeft, CheckCircle2, Clock3, ExternalLink, Search } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn, StaggerRow } from "@/components/MotionPrimitives";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";
import { getTestAccountStatsSummary } from "@/lib/test-account-stats";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";

export const dynamic = "force-dynamic";

function formatDuration(
  startedAt: Date,
  submittedAt: Date | null,
  status?: string,
  expiresAt?: Date | null
): string {
  const endDate =
    submittedAt ??
    (status === "IN_PROGRESS"
      ? expiresAt && expiresAt.getTime() < Date.now()
        ? expiresAt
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
      },
    }),
    getTestAccountStatsSummary(),
  ]);

  const allowedExamIds = exams.map((e) => e.id);
  const todayKey = getTodayVietnamDateKey();
  const validDays = daysParam === "7" || daysParam === "14" || daysParam === "30" ? Number(daysParam) : null;
  const gteDate = validDays
    ? new Date(`${shiftVietnamDateKey(todayKey, -(validDays - 1))}T00:00:00.000+07:00`)
    : undefined;

  const attempts =
    allowedExamIds.length === 0
      ? []
      : await prisma.attempt.findMany({
          where: {
            status: { not: "IN_PROGRESS" },
            student: { isTestAccount: false },
            examId:
              examId && allowedExamIds.includes(examId)
                ? examId
                : { in: allowedExamIds },
            ...(gteDate ? { submittedAt: { gte: gteDate } } : {}),
            ...(q
              ? {
                  OR: [
                    {
                      student: {
                        OR: [
                          { username: { contains: q, mode: "insensitive" } },
                          { fullName: { contains: q, mode: "insensitive" } },
                        ],
                      },
                    },
                    {
                      exam: {
                        title: { contains: q, mode: "insensitive" },
                      },
                    },
                  ],
                }
              : {}),
          },
          orderBy: { submittedAt: "desc" },
          take: 250,
          select: {
            id: true,
            status: true,
            score: true,
            essayGradingStatus: true,
            correctCount: true,
            totalQuestions: true,
            startedAt: true,
            submittedAt: true,
            student: {
              select: {
                id: true,
                username: true,
                fullName: true,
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
          },
        });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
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
                  Tìm theo MSSV, họ tên hoặc tên bài
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    name="q"
                    defaultValue={q}
                    placeholder="Ví dụ: 2454800001 hoặc Review Unit 1..."
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <div className="min-w-[220px]">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Bài kiểm tra
                </label>
                <select
                  name="examId"
                  defaultValue={examId}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600"
                >
                  <option value="">Tất cả bài ({exams.length})</option>
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title} ({ex.shareCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Khoảng thời gian
                </label>
                <select
                  name="days"
                  defaultValue={validDays ? String(validDays) : "all"}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600"
                >
                  <option value="all">Tất cả thời gian</option>
                  <option value="7">7 ngày qua</option>
                  <option value="14">14 ngày qua</option>
                  <option value="30">30 ngày qua</option>
                </select>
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

            <div className="mb-3 text-xs text-slate-500">
              Hiển thị <strong>{attempts.length}</strong> lượt nộp bài
              {validDays ? ` trong ${validDays} ngày gần nhất` : ""}
              {attempts.length === 250 ? " (tối đa 250 lượt mới nhất)" : ""}.
            </div>

            {attempts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-500">
                Không tìm thấy lượt nộp bài nào phù hợp điều kiện lọc.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2.5 pr-3 whitespace-nowrap">STT</th>
                      <th className="py-2.5 pr-3 whitespace-nowrap">MSSV</th>
                      <th className="py-2.5 pr-3 whitespace-nowrap">Sinh viên</th>
                      <th className="py-2.5 pr-3 whitespace-nowrap">Bài kiểm tra</th>
                      <th className="py-2.5 pr-3 whitespace-nowrap">Điểm</th>
                      <th className="py-2.5 pr-3 whitespace-nowrap">Đúng</th>
                      <th className="py-2.5 pr-3 whitespace-nowrap">Thời gian</th>
                      <th className="py-2.5 pr-3 whitespace-nowrap">Nộp lúc</th>
                      <th className="py-2.5 text-right whitespace-nowrap">Bài làm</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attempts.map((a, idx) => (
                      <StaggerRow key={a.id} index={idx} delayStepMs={22} className="hover:bg-slate-50/80">
                        <td className="py-2.5 pr-3 text-xs font-semibold text-slate-500 whitespace-nowrap">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {a.student.username}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-800 whitespace-nowrap">
                          {a.student.fullName}
                        </td>
                        <td className="py-2.5 pr-3 min-w-[200px]">
                          <Link
                            href={`/teacher/exams/${a.exam.id}/results`}
                            className="font-medium text-slate-900 hover:text-blue-700 hover:underline"
                          >
                            {a.exam.title}
                          </Link>
                          <div className="text-[11px] text-slate-500">
                            Mã: {a.exam.shareCode} ·{" "}
                            {a.exam.revealMode === "PRACTICE_IMMEDIATE"
                              ? "Ôn tập"
                              : "Kiểm tra"}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-bold text-blue-700 whitespace-nowrap">
                          {a.essayGradingStatus &&
                          a.essayGradingStatus !== "TEACHER_FINALIZED" ? (
                            <span className="inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              Chờ chốt TL
                            </span>
                          ) : a.score !== null ? (
                            a.score.toFixed(2)
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-700 whitespace-nowrap">
                          {a.correctCount}/{a.totalQuestions}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-600 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            {a.status === "AUTO_SUBMITTED" ? (
                              <Clock3 className="h-3.5 w-3.5 text-amber-600" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            )}
                            {formatDuration(
                              a.startedAt,
                              a.submittedAt,
                              a.status,
                              undefined
                            )}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-600 whitespace-nowrap">
                          {a.submittedAt
                            ? a.submittedAt.toLocaleString("vi-VN", {
                                timeZone: "Asia/Ho_Chi_Minh",
                              })
                            : "—"}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <Link
                            href={`/teacher/attempts/${a.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <span>Chi tiết</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </Link>
                        </td>
                      </StaggerRow>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </PageFadeIn>
      </main>
    </div>
  );
}
