import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { TeacherStudentsClient } from "@/components/TeacherStudentsClient";

export const dynamic = "force-dynamic";

export default async function TeacherStudentsPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);

  const classes = await prisma.class.findMany({
    orderBy: { code: "asc" },
    include: {
      teacher: { select: { fullName: true, username: true } },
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
    },
  });

  const formattedClasses = classes.map((cls) => ({
    id: cls.id,
    code: cls.code,
    name: cls.name,
    teacherId: cls.teacherId,
    teacher: cls.teacher,
    students: cls.enrollments
      .map((e) => e.student)
      .filter((s) => s.role === "STUDENT")
      .map(({ id, fullName, username, status }) => ({
        id,
        fullName,
        username,
        status,
      }))
      .sort((a, b) => a.username.localeCompare(b.username)),
  }));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Danh sách học sinh theo lớp
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi họ tên, MSSV và khóa hoặc mở khóa trạng thái tài khoản sinh viên theo từng lớp.
          </p>
        </div>

        <TeacherStudentsClient
          initialClasses={formattedClasses}
          currentUserId={user.id}
          isAdmin={user.role === "ADMIN"}
        />
      </main>
    </div>
  );
}
