import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export default async function AdminExamsPage() {
  const user = await requireRole(["ADMIN"]);

  const exams = await prisma.exam.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      creator: { select: { fullName: true, username: true } },
      allowedClasses: { include: { class: { select: { code: true } } } },
      _count: { select: { questions: true, attempts: true } },
    },
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Toàn bộ bài kiểm tra trong hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Admin có thể theo dõi mọi bài kiểm tra và kết quả của tất cả giáo viên.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Tên bài</th>
                <th className="py-2.5 pr-4">Giáo viên tạo</th>
                <th className="py-2.5 pr-4">Lớp áp dụng</th>
                <th className="py-2.5 pr-4">Số câu</th>
                <th className="py-2.5 pr-4">Lượt làm</th>
                <th className="py-2.5 pr-4">Trạng thái</th>
                <th className="py-2.5 text-right">Kết quả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exams.map((e) => (
                <tr key={e.id}>
                  <td className="py-3 pr-4 font-semibold text-slate-900">
                    {e.title}
                    <div className="text-xs font-normal text-slate-500">
                      {e.subject} · Mã: {e.shareCode}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-700">
                    {e.creator.fullName} ({e.creator.username})
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    {e.allowedClasses.length > 0
                      ? e.allowedClasses.map((c) => c.class.code).join(", ")
                      : "Chưa gán"}
                  </td>
                  <td className="py-3 pr-4 text-xs">{e._count.questions}</td>
                  <td className="py-3 pr-4 text-xs">{e._count.attempts}</td>
                  <td className="py-3 pr-4 text-xs font-semibold">
                    {e.status === "PUBLISHED" ? (
                      <span className="text-emerald-700">Đã xuất bản</span>
                    ) : e.status === "DRAFT" ? (
                      <span className="text-amber-700">Nháp</span>
                    ) : (
                      <span className="text-slate-600">Đã đóng</span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <Link
                      href={`/teacher/exams/${e.id}/results`}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Xem kết quả
                    </Link>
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
