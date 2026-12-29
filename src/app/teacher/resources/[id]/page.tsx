import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { canTeacherManageLearningResource } from "@/lib/learning-resources/access";
import { TeacherResourceStatsClient } from "@/components/TeacherResourceStatsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Thống kê bài giảng / bài thực hành",
  description: "Xem danh sách sinh viên đã xem, chưa xem, số lần xem và thời lượng xem.",
  canonicalPath: "/teacher/resources",
  noIndex: true,
});

export default async function TeacherResourceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const { id } = await params;

  const access = await canTeacherManageLearningResource({
    userId: user.id,
    role: user.role,
    resourceId: id,
  });
  if (!access.allowed || !access.resource) {
    redirect("/forbidden");
  }

  const [resource, enrollments, views, driveRec, managedClasses] =
    await Promise.all([
      prisma.learningResource.findUnique({
        where: { id },
        select: {
          id: true,
          classId: true,
          kind: true,
          title: true,
          chapter: true,
          description: true,
          sortOrder: true,
          status: true,
          isOpen: true,
          publishedAt: true,
          maxViews: true,
          maxViewDurationMinutes: true,
          sourceFileName: true,
          renderedItemCount: true,
          class: { select: { code: true, name: true } },
        },
      }),
      prisma.classEnrollment.findMany({
        where: {
          classId: access.resource.classId,
          approvalStatus: "APPROVED",
          student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
        },
        orderBy: { student: { username: "asc" } },
        select: {
          studentOrder: true,
          student: { select: { id: true, username: true, fullName: true } },
        },
      }),
      prisma.learningResourceView.findMany({
        where: {
          resourceId: id,
          student: { isTestAccount: false, status: "ACTIVE" },
        },
        select: {
          studentId: true,
          viewCount: true,
          totalDurationSeconds: true,
          lastItemIndex: true,
          lastItemLabel: true,
          maxItemReached: true,
          lastViewedAt: true,
        },
      }),
      prisma.driveFileRecord.findFirst({
        where: { storageKey: access.resource.sourceFileKey },
        select: { driveFolderPath: true },
      }),
      prisma.class.findMany({
        where: user.role === "ADMIN" ? {} : { teacherId: user.id },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true },
      }),
    ]);

  if (!resource) notFound();

  const viewMap = new Map(views.map((v) => [v.studentId, v]));
  const students = enrollments.map((enr) => {
    const v = viewMap.get(enr.student.id);
    const viewed = Boolean(v && v.viewCount > 0);
    return {
      studentId: enr.student.id,
      studentOrder: enr.studentOrder,
      username: enr.student.username,
      fullName: enr.student.fullName,
      viewed,
      viewCount: v?.viewCount ?? 0,
      totalDurationSeconds: v?.totalDurationSeconds ?? 0,
      lastItemIndex: v?.lastItemIndex ?? 0,
      lastItemLabel: v?.lastItemLabel ?? null,
      maxItemReached: v?.maxItemReached ?? 0,
      lastViewedAt: v?.lastViewedAt ? v.lastViewedAt.toISOString() : null,
    };
  });

  return (
    <div className="flex-1 bg-slate-50">
      <main className="mx-auto w-full max-w-6xl px-4 pt-8 pb-24 sm:px-6">
        <TeacherResourceStatsClient
          initialResource={{
            id: resource.id,
            classId: resource.classId,
            classCode: resource.class.code,
            className: resource.class.name,
            kind: resource.kind,
            title: resource.title,
            chapter: resource.chapter,
            description: resource.description,
            sortOrder: resource.sortOrder,
            status: resource.status,
            isOpen: resource.isOpen,
            publishedAt: resource.publishedAt
              ? resource.publishedAt.toISOString()
              : null,
            driveFolderPath: driveRec?.driveFolderPath ?? null,
            maxViews: resource.maxViews,
            maxViewDurationMinutes: resource.maxViewDurationMinutes,
            sourceFileName: resource.sourceFileName,
            renderedItemCount: resource.renderedItemCount,
          }}
          classes={managedClasses}
          students={students}
        />
      </main>
    </div>
  );
}
