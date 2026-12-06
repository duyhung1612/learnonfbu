import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import {
  FeedbackItemRow,
  FeedbackManageClient,
} from "@/components/FeedbackManageClient";

export const dynamic = "force-dynamic";

export default async function AdminFeedbackManagePage() {
  const user = await requireRole(["ADMIN"]);

  const rows = await prisma.feedbackReport.findMany({
    orderBy: { createdAt: "desc" },
    take: 150,
    include: {
      user: { select: { id: true, fullName: true, username: true, role: true } },
      replier: { select: { fullName: true, username: true } },
      exam: { select: { id: true, title: true, shareCode: true } },
    },
  });

  const initialReports: FeedbackItemRow[] = rows.map((r) => ({
    id: r.id,
    category: r.category,
    status: r.status,
    pageUrl: r.pageUrl,
    title: r.title,
    description: r.description,
    questionSnapshot: r.questionSnapshot as FeedbackItemRow["questionSnapshot"],
    teacherReply: r.teacherReply,
    repliedAt: r.repliedAt?.toISOString() ?? null,
    bonusAwarded: r.bonusAwarded,
    createdAt: r.createdAt.toISOString(),
    user: r.user,
    replier: r.replier,
    exam: r.exam,
  }));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý Góp ý &amp; Báo lỗi toàn hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tiếp nhận góp ý người dùng, phản hồi báo lỗi câu hỏi và xác nhận cộng +10 Điểm Chăm cho sinh viên phát hiện đúng (tối đa 5 lần/tháng).
          </p>
        </div>

        <FeedbackManageClient
          initialReports={initialReports}
          canModerate={true}
        />
      </main>
    </div>
  );
}
