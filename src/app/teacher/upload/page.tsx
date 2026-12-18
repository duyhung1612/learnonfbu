import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import { TeacherUploadWizard } from "@/components/TeacherUploadWizard";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tải lên Đề kiểm tra",
  description: "Upload file Word/PDF để AI phân tích và tạo đề kiểm tra tự động.",
  canonicalPath: "/teacher/upload",
  noIndex: true,
});

export default async function TeacherUploadPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);

  const [classes, students, existingExams] = await Promise.all([
    prisma.class.findMany({
      orderBy: { code: "asc" },
      include: {
        _count: {
          select: {
            enrollments: {
              where: {
                student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
              },
            },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
      orderBy: { username: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
    prisma.exam.findMany({
      where:
        user.role === "ADMIN"
          ? { deletedAt: null }
          : { creatorId: user.id, deletedAt: null },
      select: { title: true },
    }),
  ]);

  const formattedClasses = classes.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    studentCount: c._count.enrollments,
    maxCapacity: c.maxCapacity,
    isOpen: c.isOpen,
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
            Hỗ trợ Word (.docx), PDF (.pdf), PowerPoint (.pptx), Excel (.xlsx / .csv) → Duyệt phần &amp; AI chuẩn hóa → Xem trước &amp; Media → Cài đặt → Xuất bản.
          </p>
        </div>

        <TeacherUploadWizard
          classes={formattedClasses}
          allStudents={students}
          existingExamTitles={existingExams.map((e) => e.title)}
        />
      </main>
    </div>
  );
}
