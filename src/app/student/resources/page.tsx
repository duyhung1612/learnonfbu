import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { isEnrollmentExpired } from "@/lib/batch-queries";
import {
  StudentResourcesListClient,
  type StudentResourceCatalogItem,
} from "@/components/StudentResourcesListClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Bài giảng & Bài thực hành",
  description:
    "Xem bài giảng PowerPoint và bài thực hành Excel của các lớp học phần trực tuyến trên Learn on FBU.",
  canonicalPath: "/student/resources",
  noIndex: true,
});

export default async function StudentResourcesPage({
  searchParams,
}: {
  searchParams?: Promise<{ classId?: string; q?: string }>;
}) {
  const [user, sp] = await Promise.all([
    requireRole(["STUDENT"]),
    searchParams ?? Promise.resolve({} as { classId?: string; q?: string }),
  ]);

  const now = new Date();
  const enrollments = await prisma.classEnrollment.findMany({
    where: {
      studentId: user.id,
      approvalStatus: "APPROVED",
    },
    orderBy: { class: { code: "asc" } },
    select: {
      classId: true,
      expiresAt: true,
      batch: { select: { endsAt: true, isActive: true } },
      class: {
        select: {
          id: true,
          code: true,
          name: true,
          teacher: { select: { fullName: true } },
        },
      },
    },
  });

  const activeClasses = enrollments
    .filter((enr) => !isEnrollmentExpired(enr, now))
    .map((enr) => ({
      id: enr.class.id,
      code: enr.class.code,
      name: enr.class.name,
      teacherName: enr.class.teacher?.fullName ?? null,
    }));

  const activeClassIds = activeClasses.map((c) => c.id);

  // Chỉ lấy bài đã XUẤT BẢN và ĐANG MỞ trong các lớp sinh viên đang học (ẩn tuyệt đối Nháp / Đóng / lớp khác)
  const rawResources =
    activeClassIds.length > 0
      ? await prisma.learningResource.findMany({
          where: {
            deletedAt: null,
            status: "PUBLISHED",
            isOpen: true,
            classId: { in: activeClassIds },
          },
          orderBy: [{ sortOrder: "asc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            classId: true,
            kind: true,
            title: true,
            chapter: true,
            description: true,
            sortOrder: true,
            publishedAt: true,
            createdAt: true,
            maxViews: true,
            maxViewDurationMinutes: true,
            renderedItemCount: true,
            class: {
              select: {
                id: true,
                code: true,
                name: true,
                teacher: { select: { fullName: true } },
              },
            },
            creator: { select: { fullName: true } },
            views: {
              where: { studentId: user.id },
              select: {
                viewCount: true,
                totalDurationSeconds: true,
                lastItemLabel: true,
                lastViewedAt: true,
              },
            },
          },
        })
      : [];

  const resources: StudentResourceCatalogItem[] = rawResources.map((r) => {
    const v = r.views[0];
    return {
      id: r.id,
      classId: r.classId,
      classCode: r.class.code,
      className: r.class.name,
      teacherName: r.class.teacher?.fullName || r.creator.fullName,
      kind: r.kind,
      title: r.title,
      chapter: r.chapter,
      description: r.description,
      sortOrder: r.sortOrder,
      publishedAt: (r.publishedAt ?? r.createdAt).toISOString(),
      maxViews: r.maxViews,
      maxViewDurationMinutes: r.maxViewDurationMinutes,
      renderedItemCount: r.renderedItemCount,
      myViewCount: v?.viewCount ?? 0,
      myTotalDurationSeconds: v?.totalDurationSeconds ?? 0,
      myLastItemLabel: v?.lastItemLabel ?? null,
      myLastViewedAt: v?.lastViewedAt ? v.lastViewedAt.toISOString() : null,
    };
  });

  return (
    <div
      className={`flex-1 flex flex-col ${
        user.isPremium ? "fbu-premium-page-bg" : "bg-slate-50"
      }`}
    >
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-7">
        <StudentResourcesListClient
          classes={activeClasses}
          resources={resources}
          initialClassId={
            typeof sp.classId === "string" ? sp.classId : undefined
          }
          initialQuery={typeof sp.q === "string" ? sp.q : ""}
        />
      </main>
    </div>
  );
}
