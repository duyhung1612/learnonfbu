import { after } from "next/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { finalizeExpiredAttemptsForExam } from "@/lib/attempt-service";
import {
  getCachedClassesLite,
  type CachedClassLite,
} from "@/lib/shared-cached-queries";
import { VISIBLE_STUDENT_WHERE } from "@/lib/class-service";
import { getTestAccountStatsSummary, getTestAccountStatsSummaryRealtime } from "@/lib/test-account-stats";
import {
  parseTeacherStudentsParams,
  queryTeacherStudentsPage,
} from "@/lib/teacher-students-query";
import { TeacherStudentsClient } from "@/components/TeacherStudentsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Danh sách Sinh viên",
  description: "Theo dõi hồ sơ sinh viên, lịch sử làm bài và tiến độ theo lớp.",
  canonicalPath: "/teacher/students",
  noIndex: true,
});

export default async function TeacherStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    classId?: string;
    q?: string;
    highlightUser?: string;
    status?: string;
    scoreBand?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const [user, resolvedSearchParams] = await Promise.all([
    requireRole(["TEACHER", "ADMIN"]),
    searchParams,
  ]);
  const isAdmin = user.role === "ADMIN";

  // Không chặn tải trang bằng việc chấm/chốt hàng loạt phiên hết hạn; đẩy sang chạy nền sau khi trả HTML.
  try {
    after(() => {
      void finalizeExpiredAttemptsForExam(undefined, 15).catch(() => null);
    });
  } catch {
    // Bỏ qua nếu ngoài request scope
  }

  const parsed = parseTeacherStudentsParams(resolvedSearchParams);
  const canPrefetchAll = parsed.scopeClassId === "ALL";

  const [
    allClasses,
    studentSummary,
    testSummary,
    unenrolledCount,
    prefetchedAllPage,
  ] = await Promise.all([
    isAdmin
      ? prisma.class
          .findMany({
            orderBy: { code: "asc" },
            select: {
              id: true,
              code: true,
              name: true,
              teacherId: true,
              maxCapacity: true,
              isOpen: true,
              teacher: { select: { fullName: true, username: true } },
              _count: {
                select: {
                  enrollments: {
                    where: {
                      approvalStatus: "APPROVED",
                      student: VISIBLE_STUDENT_WHERE,
                    },
                  },
                },
              },
            },
          })
          .then((rows): CachedClassLite[] =>
            rows.map((cls) => ({
              id: cls.id,
              code: cls.code,
              name: cls.name,
              teacherId: cls.teacherId,
              maxCapacity: cls.maxCapacity,
              isOpen: cls.isOpen,
              teacher: cls.teacher,
              studentCount: cls._count.enrollments,
            }))
          )
      : getCachedClassesLite(),
    prisma.user
      .groupBy({
        by: ["status"],
        where: {
          role: "STUDENT",
          isTestAccount: false,
          deletedAt: null,
          ...(isAdmin
            ? {}
            : {
                enrollments: {
                  some: {
                    approvalStatus: "APPROVED",
                    class: { teacherId: user.id },
                  },
                },
              }),
        },
        _count: { _all: true },
      })
      .then((rows) => {
        let activeCount = 0;
        let pendingCount = 0;
        let lockedCount = 0;
        for (const row of rows) {
          if (row.status === "ACTIVE") activeCount = row._count._all;
          else if (row.status === "PENDING") pendingCount = row._count._all;
          else if (row.status === "LOCKED") lockedCount = row._count._all;
        }
        return { activeCount, pendingCount, lockedCount };
      }),
    isAdmin ? getTestAccountStatsSummaryRealtime() : getTestAccountStatsSummary(),
    isAdmin
      ? prisma.user.count({
          where: {
            role: "STUDENT",
            isTestAccount: false,
            deletedAt: null,
            enrollments: { none: {} },
          },
        })
      : Promise.resolve(0),
    canPrefetchAll
      ? queryTeacherStudentsPage({
          viewerId: user.id,
          isAdmin,
          scopeClassId: "ALL",
          q: parsed.q,
          status: parsed.status,
          scoreBand: parsed.scoreBand,
          sort: parsed.sort,
          page: parsed.page,
          pageSize: parsed.pageSize,
        })
      : Promise.resolve(null),
  ]);

  const scopedClasses = isAdmin
    ? allClasses
    : allClasses.filter((cls) => cls.teacherId === user.id);

  if (
    !isAdmin &&
    parsed.scopeClassId !== "ALL" &&
    !scopedClasses.some((cls) => cls.id === parsed.scopeClassId)
  ) {
    redirect("/forbidden");
  }

  const validClassId =
    parsed.scopeClassId === "ALL" ||
    (isAdmin && parsed.scopeClassId === "__UNENROLLED__") ||
    scopedClasses.some((cls) => cls.id === parsed.scopeClassId)
      ? parsed.scopeClassId
      : "ALL";

  const initialPage =
    prefetchedAllPage ??
    (await queryTeacherStudentsPage({
      viewerId: user.id,
      isAdmin,
      scopeClassId: validClassId,
      q: parsed.q,
      status: parsed.status,
      scoreBand: parsed.scoreBand,
      sort: parsed.sort,
      page: parsed.page,
      pageSize: parsed.pageSize,
    }));

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-24 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Danh sách sinh viên theo lớp
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi tổng hợp kết quả học tập, duyệt đăng ký chờ, chuyển lớp, quản lý STT và khóa/mở tài khoản sinh viên.
          </p>
          {testSummary.testAccounts.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              Lưu ý thống kê: Hiện có{" "}
              <strong>{testSummary.testAccountCount} tài khoản Test</strong> (
              {testSummary.testAccounts
                .map(
                  (t) =>
                    `${t.username} · ${t.fullName}: ${t.attemptCount} lượt làm thử`
                )
                .join("; ")}
              ) đang bật cờ ẩn khỏi danh sách lớp và điểm chung (quản lý cờ tại{" "}
              <code>/admin/users</code>).
            </div>
          )}
        </div>

        <TeacherStudentsClient
          classes={scopedClasses}
          unenrolledCount={unenrolledCount}
          initialPage={initialPage}
          initialFilters={{
            classId: validClassId,
            q: parsed.q,
            status: parsed.status,
            scoreBand: parsed.scoreBand,
            sort: parsed.sort,
          }}
          currentUserId={user.id}
          isAdmin={isAdmin}
          studentSummary={studentSummary}
          highlightUser={resolvedSearchParams.highlightUser || ""}
        />
      </main>
    </div>
  );
}
