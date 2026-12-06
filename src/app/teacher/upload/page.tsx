import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { TeacherUploadWizard } from "@/components/TeacherUploadWizard";

export const dynamic = "force-dynamic";

export default async function TeacherUploadPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);

  const classes = await prisma.class.findMany({
    orderBy: { code: "asc" },
    include: {
      enrollments: {
        include: {
          student: { select: { id: true, fullName: true, username: true, role: true } },
        },
      },
    },
  });

  const formattedClasses = classes.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    students: c.enrollments
      .map((e) => e.student)
      .filter((s) => s.role === "STUDENT"),
  }));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Upload tài liệu thành bài kiểm tra
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tải lên file có sẵn câu hỏi → Xem trước & sửa lỗi (nếu có) → Cài đặt → Xuất bản ngay.
          </p>
        </div>

        <TeacherUploadWizard classes={formattedClasses} />
      </main>
    </div>
  );
}
