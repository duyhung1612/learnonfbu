import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { loadApprovalsDashboardData } from "@/lib/approvals";
import { ApprovalsCenterClient } from "@/components/ApprovalsCenterClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Duyệt đăng ký & Kiểm tra nguồn",
  description:
    "Duyệt tài khoản mới, duyệt yêu cầu vào lớp, đơn thanh toán chờ duyệt, kiểm tra nguồn dữ liệu cũ và nhật ký duyệt.",
  canonicalPath: "/admin/approvals",
  noIndex: true,
});

export default async function AdminApprovalsPage() {
  const user = await requireRole(["ADMIN"]);
  const data = await loadApprovalsDashboardData({
    id: user.id,
    role: user.role,
  });

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-28 sm:px-6 space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Duyệt đăng ký &amp; Kiểm tra nguồn
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Admin duyệt được mọi tài khoản, mọi lớp và xem danh sách chờ kiểm tra nguồn, kho lưu trữ khôi phục.
          </p>
        </div>

        <ApprovalsCenterClient initialData={data} />
      </main>
    </div>
  );
}
