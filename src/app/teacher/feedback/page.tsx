import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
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
  searchParams?: Promise<{ status?: string }>;
}) {
  const [user, resolvedParams] = await Promise.all([
    requireRole(["TEACHER", "ADMIN"]),
    searchParams ?? Promise.resolve({} as { status?: string }),
  ]);

  const rows = await prisma.feedbackReport.findMany({
    orderBy: { createdAt: "desc" },
    take: 150,
    include: {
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
    },
  });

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

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Tiếp nhận Góp ý &amp; Báo lỗi câu hỏi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Phản hồi góp ý chung và xác nhận báo lỗi câu hỏi để cộng +10 Điểm Chăm cho sinh viên phát hiện đúng (tối đa 5 lần/tháng).
          </p>
        </div>

        <FeedbackManageClient
          initialReports={initialReports}
          canModerate={true}
          defaultMasked={true}
          initialStatusFilter={resolvedParams.status || ""}
        />
      </main>
    </div>
  );
}
