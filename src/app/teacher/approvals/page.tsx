import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { loadApprovalsDashboardData } from "@/lib/approvals";
import { ApprovalsCenterClient } from "@/components/ApprovalsCenterClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Duyệt đăng ký vào lớp",
  description: "Giáo viên duyệt hoặc từ chối yêu cầu vào lớp mình phụ trách.",
  canonicalPath: "/teacher/approvals",
  noIndex: true,
});

export default async function TeacherApprovalsPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const data = await loadApprovalsDashboardData({
    id: user.id,
    role: user.role,
  });

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-28 sm:px-6 space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Duyệt đăng ký vào lớp phụ trách
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {user.role === "ADMIN"
              ? "Bạn đang xem toàn bộ các lớp với quyền Quản trị viên."
              : "Bạn chỉ xem và duyệt các yêu cầu thuộc những lớp do mình phụ trách."}
          </p>
        </div>

        <ApprovalsCenterClient initialData={data} />
      </main>
    </div>
  );
}
