import Link from "next/link";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import {
  StudentClassesClient,
  type StudentClassLearningResourceItem,
} from "@/components/StudentClassesClient";
import { PremiumBadge } from "@/components/PremiumBadge";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Lớp học của tôi",
  description: "Xem lớp học phần đã tham gia, bài giảng PowerPoint, bài thực hành Excel và bộ đề trên Learn on FBU.",
  canonicalPath: "/student/classes",
  noIndex: true,
});

export default async function StudentClassesPage({
  searchParams,
}: {
  searchParams?: Promise<{ classId?: string }>;
}) {
  const [user, sp] = await Promise.all([
    requireRole(["STUDENT"]),
    searchParams ?? Promise.resolve({} as { classId?: string }),
  ]);
  const [{ classes, exams, enrollmentRequests }, rawResources] = await Promise.all([
    loadStudentClassesAndExams({
      studentId: user.id,
      isPremium: user.isPremium,
    }),
    prisma.learningResource.findMany({
      where: {
        deletedAt: null,
        class: {
          enrollments: {
            some: {
              studentId: user.id,
              approvalStatus: "APPROVED",
            },
          },
        },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        classId: true,
        kind: true,
        title: true,
        chapter: true,
        description: true,
        sortOrder: true,
        isOpen: true,
        maxViews: true,
        maxViewDurationMinutes: true,
        renderedItemCount: true,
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
    }),
  ]);

  const activeClassIdSet = new Set(
    classes.filter((c) => !c.isExpired).map((c) => c.classId)
  );
  const learningResources: StudentClassLearningResourceItem[] = rawResources
    .filter((r) => activeClassIdSet.has(r.classId))
    .map((r) => {
    const v = r.views[0];
    return {
      id: r.id,
      classId: r.classId,
      kind: r.kind,
      title: r.title,
      chapter: r.chapter,
      description: r.description,
      sortOrder: r.sortOrder,
      isOpen: r.isOpen,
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
      <StudentClassesClient
        classes={classes}
        exams={exams}
        learningResources={learningResources}
        enrollmentRequests={enrollmentRequests}
        initialClassId={typeof sp.classId === "string" ? sp.classId : undefined}
        isPremium={Boolean(user.isPremium)}
        headerSection={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">
                Lớp học của tôi
              </h1>
              {user.isPremium && <PremiumBadge size="sm" />}
            </div>
            <Link
              href="/student"
              className={`inline-flex min-h-[38px] w-full items-center justify-center rounded-xl border px-4 py-2 text-center text-xs font-semibold sm:min-h-0 sm:w-auto ${
                user.isPremium
                  ? "fbu-premium-btn-soft font-bold"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              Xem tất cả bài kiểm tra →
            </Link>
          </div>
        }
      />
    </div>
  );
}
