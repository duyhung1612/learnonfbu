import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import {
  TeacherUploadHub,
  type UploadContentType,
} from "@/components/TeacherUploadHub";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tải lên Nội dung",
  description:
    "Tải lên bộ câu hỏi Word/PDF, bài giảng PowerPoint (.pptx) hoặc bài thực hành Excel (.xlsx).",
  canonicalPath: "/teacher/upload",
  noIndex: true,
});

export default async function TeacherUploadPage({
  searchParams,
}: {
  searchParams?: Promise<{ type?: string; classId?: string }>;
}) {
  const [user, sp] = await Promise.all([
    requireRole(["TEACHER", "ADMIN"]),
    searchParams ?? Promise.resolve({} as { type?: string; classId?: string }),
  ]);

  const [managedClasses, existingExams, drafts] = await Promise.all([
    prisma.class.findMany({
      where: user.role === "ADMIN" ? {} : { teacherId: user.id },
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        maxCapacity: true,
        isOpen: true,
        _count: {
          select: {
            enrollments: {
              where: {
                approvalStatus: "APPROVED",
                student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
              },
            },
          },
        },
      },
    }),
    prisma.exam.findMany({
      where:
        user.role === "ADMIN"
          ? { deletedAt: null }
          : { creatorId: user.id, deletedAt: null },
      select: { title: true },
    }),
    prisma.examUploadDraft.findMany({
      where: { teacherId: user.id, publishedExamId: null },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: {
        id: true,
        title: true,
        currentStep: true,
        sourceFileName: true,
        sourceFileType: true,
        questionCount: true,
        updatedAt: true,
      },
    }),
  ]);

  const formattedClasses = managedClasses.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    studentCount: c._count.enrollments,
    maxCapacity: c.maxCapacity,
    isOpen: c.isOpen,
  }));

  const initialMode: UploadContentType =
    sp.type === "pptx"
      ? "PPTX_LECTURE"
      : sp.type === "xlsx"
      ? "XLSX_PRACTICE"
      : "EXAM_WORD_PDF";

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8 pb-24 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Tải lên nội dung học tập &amp; bộ câu hỏi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Chọn rõ loại nội dung trước khi tải lên: <strong>Bộ câu hỏi Word/PDF</strong> (tạo đề làm bài), <strong>Bài giảng PowerPoint (.pptx)</strong> (học sinh xem slide) hoặc <strong>Bài thực hành Excel (.xlsx)</strong> (học sinh xem bảng tính).
          </p>
        </div>

        <TeacherUploadHub
          classes={formattedClasses}
          resourceClasses={formattedClasses}
          existingExamTitles={existingExams.map((e) => e.title)}
          initialDrafts={drafts.map((d) => ({
            id: d.id,
            title: d.title,
            currentStep: d.currentStep,
            sourceFileName: d.sourceFileName,
            sourceFileType: d.sourceFileType,
            questionCount: d.questionCount,
            updatedAt: d.updatedAt.toISOString(),
          }))}
          currentUserId={user.id}
          initialMode={initialMode}
          initialClassId={typeof sp.classId === "string" ? sp.classId : undefined}
        />
      </main>
    </div>
  );
}
