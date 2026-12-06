import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { AdminClassesClient } from "@/components/AdminClassesClient";

export const dynamic = "force-dynamic";

export default async function AdminClassesPage() {
  const user = await requireRole(["ADMIN"]);

  const [classes, teachers] = await Promise.all([
    prisma.class.findMany({
      orderBy: { code: "asc" },
      include: {
        teacher: { select: { id: true, fullName: true, username: true } },
        _count: { select: { enrollments: true, examAssignments: true } },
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
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Quản lý lớp học</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tạo lớp, gán giáo viên phụ trách và theo dõi sĩ số học sinh.
          </p>
        </div>
        <AdminClassesClient initialClasses={classes} teachers={teachers} />
      </main>
    </div>
  );
}
