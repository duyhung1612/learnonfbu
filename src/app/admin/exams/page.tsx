import { ExamStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import { AdminExamsClient } from "@/components/AdminExamsClient";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import { getTestAccountStatsSummary } from "@/lib/test-account-stats";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Quản lý Bài kiểm tra",
  description: "Danh sách toàn bộ bài kiểm tra trong hệ thống Learn on FBU.",
  canonicalPath: "/admin/exams",
  noIndex: true,
});

const PAGE_SIZE = 10;

export default async function AdminExamsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string; status?: string }>;
}) {
  const [user, resolvedParams] = await Promise.all([
    requireRole(["ADMIN"]),
    searchParams,
  ]);

  const rawPage = Number(resolvedParams.page);
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const searchQuery = (resolvedParams.q || "").trim();
  const rawStatus = (resolvedParams.status || "").trim().toUpperCase();
  const statusFilter: ExamStatus | "" =
    rawStatus === "PUBLISHED" || rawStatus === "DRAFT" || rawStatus === "CLOSED"
      ? rawStatus
      : "";

  const examWhere: Prisma.ExamWhereInput = {
    deletedAt: null,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(searchQuery
      ? {
          OR: [
            { title: { contains: searchQuery, mode: "insensitive" } },
            { subject: { contains: searchQuery, mode: "insensitive" } },
            { shareCode: { contains: searchQuery, mode: "insensitive" } },
            { creator: { fullName: { contains: searchQuery, mode: "insensitive" } } },
            { creator: { username: { contains: searchQuery, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [overallCount, totalCount, totalSubmittedAttempts, teachers, testSummary] =
    await Promise.all([
      prisma.exam.count({ where: { deletedAt: null } }),
      prisma.exam.count({ where: examWhere }),
    prisma.attempt.count({
      where: {
        deletedAt: null,
        status: { not: "IN_PROGRESS" },
        student: { isTestAccount: false },
      },
    }),
    prisma.user.findMany({
      where: { role: "TEACHER", status: "ACTIVE" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
    getTestAccountStatsSummary(),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(requestedPage, totalPages);

  const exams = await prisma.exam.findMany({
    where: examWhere,
    orderBy: { createdAt: "desc" },
    skip: (safePage - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    include: {
      creator: { select: { id: true, fullName: true, username: true } },
      allowedClasses: { include: { class: { select: { code: true } } } },
      collaborators: {
        include: {
          teacher: { select: { id: true, fullName: true, username: true } },
        },
      },
      _count: {
        select: {
          questions: true,
          allowedStudents: true,
          attempts: {
            where: { deletedAt: null, student: { isTestAccount: false } },
          },
        },
      },
    },
  });

  const formattedExams = exams.map((e) => ({
    ...e,
    testAttemptCount: testSummary.testAttemptsByExamId[e.id] ?? 0,
    hasAudience: e.allowedClasses.length > 0 || e._count.allowedStudents > 0,
  }));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Toàn bộ bài kiểm tra trong hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Admin xem toàn bộ bài kiểm tra, kết quả và cấp quyền cho giáo viên
            khác cùng xem/sửa khi cần ·{" "}
            <strong className="text-slate-900">{overallCount} bài kiểm tra</strong>{" "}
            · {totalSubmittedAttempts} lượt thật đã nộp
            {testSummary.totalTestAttempts > 0
              ? ` (+${testSummary.totalTestAttempts} test đã tách)`
              : ""}
            .
          </p>
        </div>

        <div className="mb-4">
          <TestAccountExclusionNotice
            summary={testSummary}
            scopeLabel="danh sách bài kiểm tra hệ thống"
          />
        </div>

        <AdminExamsClient
          key={`${safePage}|${statusFilter}|${searchQuery}`}
          initialExams={formattedExams}
          teachers={teachers}
          page={safePage}
          totalPages={totalPages}
          totalCount={totalCount}
          overallCount={overallCount}
          pageSize={PAGE_SIZE}
          initialSearch={searchQuery}
          initialStatus={statusFilter}
        />
      </main>
    </div>
  );
}
