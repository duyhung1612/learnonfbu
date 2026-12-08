import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { AdminClassesClient } from "@/components/AdminClassesClient";

export const dynamic = "force-dynamic";

export default async function AdminClassesPage() {
  const user = await requireRole(["ADMIN"]);

  const [classes, teachers, allStudents] = await Promise.all([
    prisma.class.findMany({
      orderBy: { code: "asc" },
      include: {
        teacher: { select: { id: true, fullName: true, username: true } },
        enrollments: {
          where: { student: { isTestAccount: false } },
          include: {
            student: { select: { id: true, fullName: true, username: true } },
          },
        },
        _count: {
          select: {
            enrollments: { where: { student: { isTestAccount: false } } },
            examAssignments: true,
          },
        },
      },
    }),
    prisma.user.findMany({
      where: { role: "TEACHER", status: "ACTIVE" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
    prisma.user.findMany({
      where: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
      orderBy: { username: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
  ]);

  const formattedClasses = classes.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    maxCapacity: c.maxCapacity,
    isOpen: c.isOpen,
    materialPurchaseEnabled: c.materialPurchaseEnabled,
    materialPrice: c.materialPrice,
    materialPaymentNote: c.materialPaymentNote,
    teacher: c.teacher,
    students: c.enrollments.map((e) => e.student),
    _count: c._count,
  }));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Quản lý lớp học</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tạo lớp, gán giáo viên phụ trách và thêm/bớt học sinh trong từng lớp.
          </p>
        </div>
        <AdminClassesClient
          initialClasses={formattedClasses}
          teachers={teachers}
          allStudents={allStudents}
        />
      </main>
    </div>
  );
}
