import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { FeedbackItemRow } from "@/components/FeedbackManageClient";
import {
  type FeedbackHubTab,
  MyFeedbackHubClient,
} from "@/components/MyFeedbackHubClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Góp ý & phản hồi",
  description:
    "Gửi góp ý, báo lỗi câu hỏi và theo dõi phản hồi trên Learn on FBU.",
  canonicalPath: "/feedback",
  noIndex: true,
});

export default async function MyFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ reportId?: string; tab?: string }>;
}) {
  const [user, resolved] = await Promise.all([requireUser(), searchParams]);
  const highlightReportId = (resolved.reportId || "").trim() || null;
  const requestedTab = (resolved.tab || "").trim().toLowerCase();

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
    const isUnreadReply = Boolean(
      r.teacherReply?.trim() &&
        r.repliedById !== user.id &&
        (r.replier?.role === "ADMIN" || r.replier?.role === "TEACHER") &&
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
      isUnreadReply,
      bonusAwarded: r.bonusAwarded,
      createdAt: r.createdAt.toISOString(),
      user: r.user,
      replier: r.replier,
      exam: r.exam,
    };
  });

  const unreadCount = initialReports.filter((r) => r.isUnreadReply).length;
  const initialTab: FeedbackHubTab =
    requestedTab === "compose"
      ? "compose"
      : requestedTab === "mine" ||
        highlightReportId ||
        unreadCount > 0 ||
        initialReports.length > 0
      ? "mine"
      : "compose";

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8 space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Góp ý &amp; phản hồi
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Gửi góp ý mới hoặc theo dõi trạng thái xử lý và phản hồi từ quản trị viên, giảng viên. Báo lỗi câu hỏi được xác nhận nhận ngay +10 Điểm Chăm (tối đa 5 lần/tháng).
          </p>
        </div>

        <MyFeedbackHubClient
          initialReports={initialReports}
          highlightReportId={highlightReportId}
          initialUnreadCount={unreadCount}
          initialTab={initialTab}
        />
      </main>
    </div>
  );
}
