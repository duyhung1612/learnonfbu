import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { AdminExamsClient } from "@/components/AdminExamsClient";

export const dynamic = "force-dynamic";

export default async function AdminExamsPage() {
  const user = await requireRole(["ADMIN"]);

  const [exams, teachers] = await Promise.all([
    prisma.exam.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        creator: { select: { id: true, fullName: true, username: true } },
        allowedClasses: { include: { class: { select: { code: true } } } },
        collaborators: {
          include: {
            teacher: { select: { id: true, fullName: true, username: true } },
          },
        },
        _count: { select: { questions: true, attempts: true } },
      },
    }),
    prisma.user.findMany({
      where: { role: "TEACHER", status: "ACTIVE" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Toàn bộ bài kiểm tra trong hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Admin xem toàn bộ bài kiểm tra, kết quả và cấp quyền cho giáo viên
            khác cùng xem/sửa khi cần.
          </p>
        </div>

        <AdminExamsClient initialExams={exams} teachers={teachers} />
      </main>
    </div>
  );
}
