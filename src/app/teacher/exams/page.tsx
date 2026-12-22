import Link from "next/link";
import { FileUp } from "lucide-react";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { getExamPurgeDate } from "@/lib/exam-trash";
import { TeacherExamsClient } from "@/components/TeacherExamsClient";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import { getTestAccountStatsSummary } from "@/lib/test-account-stats";
import { resolveExamCoverUrl } from "@/lib/exam-cover";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Bài kiểm tra của tôi",
  description: "Quản lý danh sách đề thi, mã chia sẻ và thùng rác bài kiểm tra.",
  canonicalPath: "/teacher/exams",
  noIndex: true,
});

const EXAMS_PAGE_SIZE = 20;

export default async function TeacherExamsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    filter?: string;
    lang?: string;
    classId?: string;
    q?: string;
    status?: string;
    mode?: string;
    page?: string;
  }>;
}) {
  const UNASSIGNED_CLASS_FILTER = "__unassigned__";
  const [user, resolvedParams] = await Promise.all([
    requireRole(["TEACHER", "ADMIN"]),
    searchParams,
  ]);
  const isAdmin = user.role === "ADMIN";
  const canUseTrash = !isAdmin;
  const activeTab: "active" | "trash" =
    canUseTrash && resolvedParams.tab === "trash" ? "trash" : "active";
  const closing72hFilter =
    activeTab === "active" && resolvedParams.filter === "closing72h";
  const langFilter =
    activeTab === "active" ? (resolvedParams.lang || "").trim() : "";
  const classFilter =
    activeTab === "active"
      ? (resolvedParams.classId || "").trim().slice(0, 64)
      : "";
  const qFilter = (resolvedParams.q || "").trim().slice(0, 100);
  const rawStatus = (resolvedParams.status || "").trim().toUpperCase();
  const statusFilter: "" | "PUBLISHED" | "DRAFT" | "CLOSED" =
    activeTab === "active" &&
    (rawStatus === "PUBLISHED" || rawStatus === "DRAFT" || rawStatus === "CLOSED")
      ? rawStatus
      : "";
  const rawMode = (resolvedParams.mode || "").trim().toUpperCase();
  const modeFilter: "" | "PRACTICE" | "EXAM" =
    activeTab === "active" && (rawMode === "PRACTICE" || rawMode === "EXAM")
      ? rawMode
      : "";
  const rawPage = Number(resolvedParams.page);
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const baseActiveWhere: Prisma.ExamWhereInput = isAdmin
    ? { deletedAt: null }
    : {
        deletedAt: null,
        OR: [
          { creatorId: user.id },
          { collaborators: { some: { teacherId: user.id } } },
        ],
      };

  const baseTrashWhere: Prisma.ExamWhereInput = {
    creatorId: user.id,
    deletedAt: { not: null },
  };

  const qWhere: Prisma.ExamWhereInput | null = qFilter
    ? {
        OR: [
          { title: { contains: qFilter, mode: "insensitive" } },
          { shareCode: { contains: qFilter, mode: "insensitive" } },
          { subject: { contains: qFilter, mode: "insensitive" } },
          {
            allowedClasses: {
              some: {
                class: { code: { contains: qFilter, mode: "insensitive" } },
              },
            },
          },
        ],
      }
    : null;

  const now = new Date();
  const in72h = new Date(now.getTime() + 1000 * 60 * 60 * 72);
  const closing72hWhere: Prisma.ExamWhereInput = {
    AND: [
      baseActiveWhere,
      {
        status: "PUBLISHED",
        closeAt: { gt: now, lte: in72h },
      },
    ],
  };

  const activeWhereParts: Prisma.ExamWhereInput[] = [baseActiveWhere];
  if (closing72hFilter) {
    activeWhereParts.push({
      status: "PUBLISHED",
      closeAt: { gt: now, lte: in72h },
    });
  }
  if (statusFilter) {
    activeWhereParts.push({ status: statusFilter });
  }
  if (modeFilter === "PRACTICE") {
    activeWhereParts.push({ revealMode: "PRACTICE_IMMEDIATE" });
  } else if (modeFilter === "EXAM") {
    activeWhereParts.push({
      revealMode: { in: ["EXAM_AFTER_SUBMIT", "EXAM_AFTER_CLOSE"] },
    });
  }
  if (langFilter) {
    activeWhereParts.push({
      OR: [{ language: langFilter }, { subject: langFilter }],
    });
  }
  if (classFilter === UNASSIGNED_CLASS_FILTER) {
    activeWhereParts.push({ allowedClasses: { none: {} } });
  } else if (classFilter) {
    activeWhereParts.push({
      allowedClasses: { some: { classId: classFilter } },
    });
  }
  if (qWhere) {
    activeWhereParts.push(qWhere);
  }
  const activeListWhere: Prisma.ExamWhereInput =
    activeWhereParts.length === 1
      ? baseActiveWhere
      : { AND: activeWhereParts };

  const trashListWhere: Prisma.ExamWhereInput = qWhere
    ? { AND: [baseTrashWhere, qWhere] }
    : baseTrashWhere;

  const currentListWhere: Prisma.ExamWhereInput =
    activeTab === "trash" ? trashListWhere : activeListWhere;

  const isUnfilteredActive =
    activeTab === "active" &&
    !closing72hFilter &&
    !langFilter &&
    !classFilter &&
    !statusFilter &&
    !modeFilter &&
    !qFilter;

  const examSelect = {
    id: true,
    title: true,
    subject: true,
    language: true,
    coverImageUrl: true,
    isMiniTest: true,
    updatedAt: true,
    shareCode: true,
    revealMode: true,
    status: true,
    durationMinutes: true,
    closeAt: true,
    deletedAt: true,
    sourceFileKey: true,
    creatorId: true,
    allowedClasses: { select: { class: { select: { code: true } } } },
    collaborators: {
      where: { teacherId: user.id },
      select: { canEdit: true },
    },
    sections: { orderBy: { orderIndex: "asc" as const }, select: { points: true } },
    _count: {
      select: {
        questions: true,
        allowedStudents: true,
        attempts: {
          where: { deletedAt: null, student: { isTestAccount: false } },
        },
      },
    },
  } as const;

  const examOrderBy =
    activeTab === "trash"
      ? ({ deletedAt: "desc" } as const)
      : ({ createdAt: "desc" } as const);

  const [
    rawTotalCount,
    activeTotalCount,
    trashCount,
    closing72hCount,
    testSummary,
    classOptions,
    initialExams,
  ] = await Promise.all([
    isUnfilteredActive
      ? Promise.resolve<number | null>(null)
      : prisma.exam.count({ where: currentListWhere }),
    prisma.exam.count({ where: baseActiveWhere }),
    canUseTrash
      ? prisma.exam.count({ where: baseTrashWhere })
      : Promise.resolve(0),
    prisma.exam.count({ where: closing72hWhere }),
    getTestAccountStatsSummary(),
    activeTab === "active"
      ? prisma.class.findMany({
          where: isAdmin
            ? undefined
            : {
                OR: [
                  { teacherId: user.id },
                  {
                    examAssignments: {
                      some: {
                        exam: {
                          deletedAt: null,
                          OR: [
                            { creatorId: user.id },
                            { collaborators: { some: { teacherId: user.id } } },
                          ],
                        },
                      },
                    },
                  },
                ],
              },
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true },
        })
      : Promise.resolve<Array<{ id: string; code: string; name: string }>>([]),
    prisma.exam.findMany({
      where: currentListWhere,
      orderBy: examOrderBy,
      skip: (requestedPage - 1) * EXAMS_PAGE_SIZE,
      take: EXAMS_PAGE_SIZE,
      select: examSelect,
    }),
  ]);

  const totalCount =
    rawTotalCount !== null ? rawTotalCount : activeTotalCount;
  const totalPages = Math.max(1, Math.ceil(totalCount / EXAMS_PAGE_SIZE));
  const safePage = Math.min(requestedPage, totalPages);

  const exams =
    safePage === requestedPage
      ? initialExams
      : await prisma.exam.findMany({
          where: currentListWhere,
          orderBy: examOrderBy,
          skip: (safePage - 1) * EXAMS_PAGE_SIZE,
          take: EXAMS_PAGE_SIZE,
          select: examSelect,
        });

  const formatted = exams.map((e) => {
    const rawPts = e.sections.reduce((acc, s) => acc + s.points, 0);
    return {
      id: e.id,
      title: e.title,
      subject: e.subject,
      language: e.language,
      coverImageUrl: resolveExamCoverUrl({
        examId: e.id,
        updatedAt: e.updatedAt,
        coverImageUrl: e.coverImageUrl,
        title: e.title,
        subject: e.subject,
        revealMode: e.revealMode,
        isMiniTest: e.isMiniTest,
      }),
      shareCode: e.shareCode,
      revealMode: e.revealMode,
      status: e.status,
      durationMinutes: e.durationMinutes,
      closeAt: e.closeAt ? e.closeAt.toISOString() : null,
      deletedAt: e.deletedAt ? e.deletedAt.toISOString() : null,
      scheduledPurgeAt: e.deletedAt
        ? getExamPurgeDate(e.deletedAt).toISOString()
        : null,
      sourceFileKey: e.sourceFileKey,
      allowedClassCodes: e.allowedClasses.map((c) => c.class.code),
      questionCount: e._count.questions,
      sectionCount: e.sections.length,
      totalPoints: e.sections.length > 0 ? Math.round(rawPts * 100) / 100 : 10,
      attemptCount: e._count.attempts,
      testAttemptCount: testSummary.testAttemptsByExamId[e.id] ?? 0,
      hasAudience:
        e.allowedClasses.length > 0 || e._count.allowedStudents > 0,
      canEdit:
        isAdmin ||
        e.creatorId === user.id ||
        e.collaborators.some((c) => c.canEdit),
      canDelete: canUseTrash && e.creatorId === user.id,
    };
  });

  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 pt-8 pb-24 sm:px-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Danh sách bài kiểm tra của tôi
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Quản lý bài nháp, bài đã xuất bản, tải lại file gốc, xem bảng điểm và thùng rác lưu 30 ngày.
            </p>
          </div>
          <Link
            href="/teacher/upload"
            className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-700 active:scale-[0.98] sm:w-auto"
          >
            <FileUp className="h-4 w-4 shrink-0" />
            <span>Upload đề mới</span>
          </Link>
        </div>

        {testSummary.testAccountCount > 0 && (
          <div className="mb-4">
            <TestAccountExclusionNotice
              summary={testSummary}
              scopeLabel="danh sách Bài của tôi"
            />
          </div>
        )}

        <TeacherExamsClient
          exams={formatted}
          activeTab={activeTab}
          canUseTrash={canUseTrash}
          activeTotalCount={activeTotalCount}
          trashCount={trashCount}
          closing72hFilter={closing72hFilter}
          closing72hCount={closing72hCount}
          classOptions={classOptions}
          initialClassFilter={classFilter}
          initialLangFilter={langFilter}
          initialSearch={qFilter}
          initialStatus={statusFilter}
          initialMode={modeFilter}
          page={safePage}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={EXAMS_PAGE_SIZE}
        />
      </main>
    </div>
  );
}
