import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import {
  FeedbackItemRow,
  FeedbackManageClient,
} from "@/components/FeedbackManageClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Góp ý & Báo lỗi",
  description: "Gửi góp ý, báo lỗi câu hỏi và theo dõi phản hồi trên Learn on FBU.",
  canonicalPath: "/feedback",
  noIndex: true,
});

export default async function MyFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ reportId?: string }>;
}) {
  const [user, resolved] = await Promise.all([requireUser(), searchParams]);
  const highlightReportId = (resolved.reportId || "").trim() || null;

  const rows = await prisma.feedbackReport.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { id: true, fullName: true, username: true, role: true } },
      replier: { select: { fullName: true, username: true, role: true } },
      exam: { select: { id: true, title: true, shareCode: true } },
    },
  });

  const initialReports: FeedbackItemRow[] = rows.map((r) => {
    let safeSnapshot =
      r.questionSnapshot as FeedbackItemRow["questionSnapshot"];
    if (
      user.role === "STUDENT" &&
      safeSnapshot &&
      typeof safeSnapshot === "object" &&
      r.status !== "RESOLVED" &&
      r.status !== "EXPLAINED"
    ) {
      const cloned = { ...safeSnapshot } as Record<string, unknown>;
      delete cloned.expectedAnswer;
      safeSnapshot = cloned as FeedbackItemRow["questionSnapshot"];
    }
    const isUnreadAdminReply = Boolean(
      user.role === "STUDENT" &&
        r.teacherReply?.trim() &&
        r.replier?.role === "ADMIN" &&
        !r.studentSeenReplyAt
    );
    return {
      id: r.id,
      category: r.category,
      status: r.status,
      pageUrl: r.pageUrl,
      title: r.title,
      description: r.description,
      questionSnapshot: safeSnapshot,
      teacherReply: r.teacherReply,
      repliedAt: r.repliedAt?.toISOString() ?? null,
      studentSeenReplyAt: r.studentSeenReplyAt?.toISOString() ?? null,
      isUnreadAdminReply,
      bonusAwarded: r.bonusAwarded,
      createdAt: r.createdAt.toISOString(),
      user: r.user,
      replier: r.replier,
      exam: r.exam,
    };
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Góp ý &amp; Báo lỗi của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi trạng thái xử lý (Mới → Đang xử lý → Đã sửa / Đã giải thích) và phản hồi từ giảng viên. Báo lỗi câu hỏi được xác nhận nhận ngay +10 Điểm Chăm (tối đa 5 lần/tháng).
          </p>
        </div>

        <FeedbackManageClient
          initialReports={initialReports}
          canModerate={false}
          highlightReportId={highlightReportId}
        />
      </main>
    </div>
  );
}
