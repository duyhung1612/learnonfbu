import Link from "next/link";
import { BarChart3, Download, Edit, FileUp } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export default async function TeacherExamsPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";

  const exams = await prisma.exam.findMany({
    where: isAdmin
      ? undefined
      : {
          OR: [
            { creatorId: user.id },
            { collaborators: { some: { teacherId: user.id } } },
          ],
        },
    orderBy: { createdAt: "desc" },
    include: {
      allowedClasses: { include: { class: { select: { code: true } } } },
      _count: { select: { questions: true, attempts: true } },
    },
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Danh sách bài kiểm tra của tôi
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Quản lý bài nháp, bài đã xuất bản, tải lại file gốc và xem bảng điểm.
            </p>
          </div>
          <Link
            href="/teacher/upload"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            <FileUp className="h-4 w-4" />
            <span>Upload đề mới</span>
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Tên bài</th>
                <th className="py-2.5 pr-4">Chế độ</th>
                <th className="py-2.5 pr-4">Lớp giao</th>
                <th className="py-2.5 pr-4">Câu / Phút</th>
                <th className="py-2.5 pr-4">Lượt làm</th>
                <th className="py-2.5 pr-4">Trạng thái</th>
                <th className="py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exams.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Chưa có bài kiểm tra nào.
                  </td>
                </tr>
              ) : (
                exams.map((e) => (
                  <tr key={e.id}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">
                        {e.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {e.subject} · Mã:{" "}
                        <code className="font-mono">{e.shareCode}</code>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      {e.revealMode === "PRACTICE_IMMEDIATE"
                        ? "Ôn tập"
                        : "Kiểm tra"}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {e.allowedClasses.length > 0
                        ? e.allowedClasses.map((c) => c.class.code).join(", ")
                        : "Chưa chọn"}
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      {e._count.questions} câu / {e.durationMinutes}p
                    </td>
                    <td className="py-3 pr-4 text-xs font-semibold">
                      {e._count.attempts}
                    </td>
                    <td className="py-3 pr-4 text-xs font-semibold">
                      {e.status === "PUBLISHED" ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                          Đã xuất bản
                        </span>
                      ) : e.status === "DRAFT" ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                          Nháp
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-slate-700">
                          Đã đóng
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {e.sourceFileKey && (
                          <a
                            href={`/api/files/${e.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            title="Tải lại file tài liệu gốc"
                          >
                            <Download className="h-3.5 w-3.5" />
                            File gốc
                          </a>
                        )}
                        <Link
                          href={`/teacher/exams/${e.id}/edit`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Edit className="h-3.5 w-3.5" />
                          Sửa
                        </Link>
                        <Link
                          href={`/teacher/exams/${e.id}/results`}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <BarChart3 className="h-3.5 w-3.5" />
                          Kết quả
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
