import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { TeacherClassesClient } from "@/components/TeacherClassesClient";

export const dynamic = "force-dynamic";

export default async function TeacherClassesPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);

  const [classes, allStudents] = await Promise.all([
    prisma.class.findMany({
      orderBy: { code: "asc" },
      include: {
        teacher: { select: { id: true, fullName: true, username: true } },
        enrollments: {
          include: {
            student: {
              select: {
                id: true,
                fullName: true,
                username: true,
                status: true,
                role: true,
              },
            },
          },
        },
        _count: { select: { enrollments: true, examAssignments: true } },
      },
    }),
    prisma.user.findMany({
      where: { role: "STUDENT", status: { in: ["ACTIVE", "PENDING"] } },
      orderBy: { username: "asc" },
      select: { id: true, fullName: true, username: true, status: true },
    }),
  ]);

  const formattedClasses = classes.map((cls) => {
    const students = cls.enrollments
      .map((e) => e.student)
      .filter((s) => s.role === "STUDENT")
      .map(({ id, fullName, username, status }) => ({
        id,
        fullName,
        username,
        status,
      }))
      .sort((a, b) => a.username.localeCompare(b.username));

    return {
      id: cls.id,
      code: cls.code,
      name: cls.name,
      teacherId: cls.teacherId,
      maxCapacity: cls.maxCapacity,
      isOpen: cls.isOpen,
      teacher: cls.teacher,
      examCount: cls._count.examAssignments,
      students,
    };
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý lớp học phần
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tạo lớp học phần, giới hạn sĩ số tối đa, đóng/mở lớp và thêm, xóa hoặc chuyển học sinh giữa các lớp.
          </p>
        </div>

        <TeacherClassesClient
          initialClasses={formattedClasses}
          allStudents={allStudents}
          currentUserId={user.id}
          isAdmin={user.role === "ADMIN"}
        />
      </main>
    </div>
  );
}
