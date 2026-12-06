import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";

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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Danh sách học sinh theo lớp
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi họ tên, MSSV và trạng thái hoạt động của sinh viên theo từng lớp.
          </p>
        </div>

        {classes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Chưa có lớp học nào.
          </div>
        ) : (
          classes.map((cls) => {
            const students = cls.enrollments
              .map((e) => e.student)
              .filter((s) => s.role === "STUDENT")
              .sort((a, b) => a.username.localeCompare(b.username));

            return (
              <section
                key={cls.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {cls.code} — {cls.name}
                    </h2>
                    <div className="text-xs text-slate-500">
                      Phụ trách:{" "}
                      {cls.teacher
                        ? `${cls.teacher.fullName} (${cls.teacher.username})`
                        : "Chưa gán"}
                    </div>
                  </div>
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                    {students.length} học sinh
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-4">MSSV</th>
                        <th className="py-2 pr-4">Họ và tên</th>
                        <th className="py-2 pr-4">Lớp</th>
                        <th className="py-2">Trạng thái tài khoản</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {students.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-4 text-center text-xs text-slate-500"
                          >
                            Lớp chưa có học sinh.
                          </td>
                        </tr>
                      ) : (
                        students.map((st) => (
                          <tr key={st.id}>
                            <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-900">
                              {st.username}
                            </td>
                            <td className="py-2.5 pr-4 text-sm text-slate-800">
                              {st.fullName}
                            </td>
                            <td className="py-2.5 pr-4 text-xs text-slate-600">
                              {cls.code}
                            </td>
                            <td className="py-2.5 text-xs font-semibold">
                              {st.status === "ACTIVE" ? (
                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                                  Hoạt động
                                </span>
                              ) : (
                                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-red-800">
                                  Đã khóa
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })
        )}
      </main>
    </div>
  );
}
