import { ExamStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { AdminExamsClient } from "@/components/AdminExamsClient";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import { getTestAccountStatsSummaryRealtime } from "@/lib/test-account-stats";
import { getCachedClassesLite } from "@/lib/shared-cached-queries";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Quản lý Bài kiểm tra",
  description: "Danh sách toàn bộ bài kiểm tra trong hệ thống Learn on FBU.",
  canonicalPath: "/admin/exams",
  noIndex: true,
});

const PAGE_SIZE = 10;
const UNASSIGNED_CLASS_FILTER = "__unassigned__";

export default async function AdminExamsPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    status?: string;
    classId?: string;
  }>;
}) {
  const [, resolvedParams] = await Promise.all([
    requireRole(["ADMIN"]),
    searchParams,
  ]);

  const rawPage = Number(resolvedParams.page);
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const searchQuery = (resolvedParams.q || "").trim();
  const classFilter = (resolvedParams.classId || "").trim().slice(0, 64);
  const rawStatus = (resolvedParams.status || "").trim().toUpperCase();
  const statusFilter: ExamStatus | "" =
    rawStatus === "PUBLISHED" || rawStatus === "DRAFT" || rawStatus === "CLOSED"
      ? rawStatus
      : "";

  const examWhere: Prisma.ExamWhereInput = {
    deletedAt: null,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(classFilter === UNASSIGNED_CLASS_FILTER
      ? { allowedClasses: { none: {} } }
      : classFilter
      ? { allowedClasses: { some: { classId: classFilter } } }
      : {}),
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

  const [totalCount, teachers, classes, testSummary] = await Promise.all([
    prisma.exam.count({ where: examWhere }),
    prisma.user.findMany({
      where: { role: "TEACHER", status: "ACTIVE", deletedAt: null },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
    getCachedClassesLite(),
    getTestAccountStatsSummaryRealtime(),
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
            where: { deletedAt: null, student: { isTestAccount: false, deletedAt: null } },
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
    <div className="flex-1 flex flex-col bg-slate-50 overflow-x-hidden">
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-slate-900">
            Toàn bộ bài kiểm tra trong hệ thống
          </h1>
        </div>

        {testSummary.testAccountCount > 0 && (
          <div className="mb-4">
            <TestAccountExclusionNotice
              summary={testSummary}
              scopeLabel="danh sách bài kiểm tra hệ thống"
            />
          </div>
        )}

        <AdminExamsClient
          key={`${safePage}|${statusFilter}|${classFilter}|${searchQuery}`}
          initialExams={formattedExams}
          teachers={teachers}
          classes={classes.map((c) => ({ id: c.id, code: c.code, name: c.name }))}
          page={safePage}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={PAGE_SIZE}
          initialSearch={searchQuery}
          initialStatus={statusFilter}
          initialClassId={classFilter}
        />
      </main>
    </div>
  );
}
