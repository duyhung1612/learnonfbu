import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { buildTeacherFeedbackScopeWhere } from "@/lib/feedback-notifications";
import {
  buildLiveBellSummaryFromWorkCounts,
  queryAdminWorkCounts,
  queryTeacherWorkCounts,
} from "@/lib/layout-request-cache";
import { BellSummarySync } from "@/components/BellSummarySync";
import {
  FeedbackItemRow,
  FeedbackManageClient,
} from "@/components/FeedbackManageClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Duyệt Góp ý & Báo lỗi",
  description: "Tiếp nhận, xử lý và phản hồi góp ý từ sinh viên trên Learn on FBU.",
  canonicalPath: "/teacher/feedback",
  noIndex: true,
});

export default async function TeacherFeedbackManagePage({
  searchParams,
}: {
  searchParams?: Promise<{ status?: string; reportId?: string; q?: string }>;
}) {
  const [user, resolvedParams] = await Promise.all([
    requireRole(["TEACHER", "ADMIN"]),
    searchParams ?? Promise.resolve({} as { status?: string; reportId?: string; q?: string }),
  ]);

  const scopeWhere =
    user.role === "ADMIN" ? {} : buildTeacherFeedbackScopeWhere(user.id);

  const feedbackInclude = {
    user: { select: { id: true, fullName: true, username: true, role: true } },
    replier: { select: { fullName: true, username: true, role: true } },
    exam: {
      select: {
        id: true,
        title: true,
        shareCode: true,
        creatorId: true,
        collaborators: {
          where: { teacherId: user.id },
          select: { canEdit: true },
        },
      },
    },
    question: { select: { id: true, orderIndex: true } },
  } as const;

  const [recentRows, allNewRows, workCounts] = await Promise.all([
    prisma.feedbackReport.findMany({
      where: scopeWhere,
      orderBy: { createdAt: "desc" },
      take: 150,
      include: feedbackInclude,
    }),
    prisma.feedbackReport.findMany({
      where: { AND: [scopeWhere, { status: "NEW" }] },
      orderBy: { createdAt: "desc" },
      include: feedbackInclude,
    }),
    user.role === "ADMIN"
      ? queryAdminWorkCounts().catch(() => null)
      : queryTeacherWorkCounts(user.id).catch(() => null),
  ]);

  const rowMap = new Map<string, (typeof recentRows)[number]>();
  for (const row of recentRows) rowMap.set(row.id, row);
  for (const row of allNewRows) {
    if (!rowMap.has(row.id)) rowMap.set(row.id, row);
  }
  const rows = Array.from(rowMap.values()).sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );

  const initialReports: FeedbackItemRow[] = rows.map((r) => ({
    id: r.id,
    category: r.category,
    status: r.status,
    pageUrl: r.pageUrl,
    title: r.title,
    description: r.description,
    questionId: r.questionId,
    questionOrder: r.question?.orderIndex ?? null,
    canEditExam:
      user.role === "ADMIN" ||
      Boolean(
        r.exam &&
          (r.exam.creatorId === user.id ||
            r.exam.collaborators.some((c) => c.canEdit))
      ),
    questionSnapshot: r.questionSnapshot as FeedbackItemRow["questionSnapshot"],
    teacherReply: r.teacherReply,
    repliedAt: r.repliedAt?.toISOString() ?? null,
    bonusAwarded: r.bonusAwarded,
    createdAt: r.createdAt.toISOString(),
    user: r.user,
    replier: r.replier,
    exam: r.exam
      ? {
          id: r.exam.id,
          title: r.exam.title,
          shareCode: r.exam.shareCode,
        }
      : null,
  }));

  const bellSyncSummary = workCounts
    ? buildLiveBellSummaryFromWorkCounts(user.role, workCounts)
    : null;
  const exactNewCount = workCounts?.newFeedback ?? allNewRows.length;

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <BellSummarySync summary={bellSyncSummary} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">
                Tiếp nhận Góp ý &amp; Báo lỗi câu hỏi
              </h1>
              {exactNewCount > 0 && (
                <span
                  data-testid="teacher-feedback-new-count-pill"
                  className="fbu-count-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums"
                >
                  {exactNewCount} mới chưa xử lý
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Phản hồi góp ý chung và xác nhận báo lỗi câu hỏi để cộng +10 Điểm Chăm cho sinh viên phát hiện đúng (tối đa 5 lần/tháng).
            </p>
          </div>
        </div>

        <FeedbackManageClient
          initialReports={initialReports}
          canModerate={true}
          defaultMasked={true}
          highlightReportId={resolvedParams.reportId || null}
          initialStatusFilter={resolvedParams.reportId ? "" : resolvedParams.status || ""}
          initialSearch={resolvedParams.q || ""}
        />
      </main>
    </div>
  );
}
