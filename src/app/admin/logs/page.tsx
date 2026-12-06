import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  const user = await requireRole(["ADMIN"]);

  const logs = await prisma.accessLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 150,
    include: {
      user: { select: { fullName: true, role: true } },
      exam: { select: { title: true } },
    },
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Nhật ký truy cập hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi lịch sử đăng nhập, bắt đầu và nộp bài kiểm tra (150 bản ghi gần nhất).
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Thời gian</th>
                <th className="py-2.5 pr-4">Tài khoản</th>
                <th className="py-2.5 pr-4">Họ tên</th>
                <th className="py-2.5 pr-4">Hành động</th>
                <th className="py-2.5 pr-4">Bài thi</th>
                <th className="py-2.5">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-slate-500">
                    {new Date(l.createdAt).toLocaleString("vi-VN")}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs font-semibold">
                    {l.username}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-700">
                    {l.user?.fullName || "—"}
                  </td>
                  <td className="py-2.5 pr-4 text-xs font-semibold text-blue-700">
                    {l.action}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-600">
                    {l.exam?.title || "—"}
                  </td>
                  <td className="py-2.5 text-xs text-slate-600">
                    {l.detail || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
