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
  searchParams?: Promise<{ classId?: string; q?: string }>;
}) {
  const [user, sp] = await Promise.all([
    requireRole(["STUDENT"]),
    searchParams ?? Promise.resolve({} as { classId?: string; q?: string }),
  ]);
  const [{ classes, exams, enrollmentRequests }, rawResources] = await Promise.all([
    loadStudentClassesAndExams({
      studentId: user.id,
      isPremium: user.isPremium,
    }),
    prisma.learningResource.findMany({
      where: {
        deletedAt: null,
        status: "PUBLISHED",
        isOpen: true,
        class: {
          enrollments: {
            some: {
              studentId: user.id,
              approvalStatus: "APPROVED",
            },
          },
        },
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
        isOpen: true,
        publishedAt: true,
        createdAt: true,
        maxViews: true,
        maxViewDurationMinutes: true,
        renderedItemCount: true,
        class: { select: { teacher: { select: { fullName: true } } } },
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
        publishedAt: (r.publishedAt ?? r.createdAt).toISOString(),
        teacherName: r.class.teacher?.fullName || r.creator.fullName,
        maxViews: r.maxViews,
        maxViewDurationMinutes: r.maxViewDurationMinutes,
        renderedItemCount: r.renderedItemCount,
        myViewCount: v?.viewCount ?? 0,
        myTotalDurationSeconds: v?.totalDurationSeconds ?? 0,
        myLastItemLabel: v?.lastItemLabel ?? null,
        myLastViewedAt: v?.lastViewedAt ? v.lastViewedAt.toISOString() : null,
      };
    });

  const matchedQueryClassId =
    !sp.classId && typeof sp.q === "string" && sp.q.trim()
      ? classes.find(
          (c) =>
            c.code.toLowerCase() === sp.q!.trim().toLowerCase() ||
            c.name.toLowerCase().includes(sp.q!.trim().toLowerCase())
        )?.classId
      : undefined;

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
        initialClassId={
          typeof sp.classId === "string"
            ? sp.classId
            : matchedQueryClassId
        }
        isPremium={Boolean(user.isPremium)}
        headerSection={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">
                Lớp học của tôi
              </h1>
              {user.isPremium && <PremiumBadge size="sm" />}
            </div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <Link
                href="/student/resources"
                className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-center text-xs font-bold text-amber-900 hover:bg-amber-100 sm:min-h-0 sm:flex-none"
              >
                Tất cả bài giảng ({learningResources.length})
              </Link>
              <Link
                href="/student"
                className={`inline-flex min-h-[38px] flex-1 items-center justify-center rounded-xl border px-3.5 py-2 text-center text-xs font-semibold sm:min-h-0 sm:flex-none ${
                  user.isPremium
                    ? "fbu-premium-btn-soft font-bold"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                Tất cả bài kiểm tra →
              </Link>
            </div>
          </div>
        }
      />
    </div>
  );
}
