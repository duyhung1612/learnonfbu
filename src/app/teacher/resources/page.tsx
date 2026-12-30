import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { TeacherResourcesListClient } from "@/components/TeacherResourcesListClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Bài giảng PowerPoint & Thực hành Excel",
  description: "Quản lý bài giảng slide, bài thực hành Excel và theo dõi thống kê sinh viên xem.",
  canonicalPath: "/teacher/resources",
  noIndex: true,
});

export default async function TeacherResourcesPage({
  searchParams,
}: {
  searchParams?: Promise<{ classId?: string }>;
}) {
  const [user, resolvedSearchParams] = await Promise.all([
    requireRole(["TEACHER", "ADMIN"]),
    searchParams ?? Promise.resolve({} as { classId?: string }),
  ]);
  const isAdmin = user.role === "ADMIN";
  const reqClassId = (resolvedSearchParams.classId || "").trim();

  const [classes, resources] = await Promise.all([
    prisma.class.findMany({
      where: isAdmin ? {} : { teacherId: user.id },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.learningResource.findMany({
      where: {
        deletedAt: null,
        ...(isAdmin ? {} : { class: { teacherId: user.id } }),
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        classId: true,
        kind: true,
        title: true,
        chapter: true,
        sortOrder: true,
        status: true,
        isOpen: true,
        publishedAt: true,
        maxViews: true,
        maxViewDurationMinutes: true,
        sourceFileName: true,
        renderedItemCount: true,
        createdAt: true,
        class: {
          select: {
            code: true,
            name: true,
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
        },
        _count: {
          select: {
            views: {
              where: {
                viewCount: { gt: 0 },
                student: { isTestAccount: false, status: "ACTIVE" },
              },
            },
          },
        },
      },
    }),
  ]);

  if (!isAdmin && reqClassId && !classes.some((c) => c.id === reqClassId)) {
    redirect("/forbidden");
  }

  return (
    <div className="flex-1 bg-slate-50">
      <main className="mx-auto w-full max-w-6xl px-4 pt-8 pb-24 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Bài giảng PowerPoint &amp; Bài thực hành Excel
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Quản lý trạng thái Nháp / Xuất bản / Đóng, xem thống kê sinh viên đã xem / chưa xem, tải file gốc và xuất Excel.
          </p>
        </div>

        <TeacherResourcesListClient
          classes={classes}
          resources={resources.map((r) => ({
            id: r.id,
            classId: r.classId,
            classCode: r.class.code,
            className: r.class.name,
            totalStudents: r.class._count.enrollments,
            viewedStudents: r._count.views,
            kind: r.kind,
            title: r.title,
            chapter: r.chapter,
            sortOrder: r.sortOrder,
            status: r.status,
            isOpen: r.isOpen,
            publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
            maxViews: r.maxViews,
            maxViewDurationMinutes: r.maxViewDurationMinutes,
            sourceFileName: r.sourceFileName,
            renderedItemCount: r.renderedItemCount,
            createdAt: r.createdAt.toISOString(),
          }))}
        />
      </main>
    </div>
  );
}
