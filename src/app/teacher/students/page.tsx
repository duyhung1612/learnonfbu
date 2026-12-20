import Link from "next/link";
import { after } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { finalizeExpiredAttemptsForExam } from "@/lib/attempt-service";
import {
  getCachedClassesLite,
  getCachedStudentStatusCounts,
} from "@/lib/shared-cached-queries";
import { getTestAccountStatsSummary } from "@/lib/test-account-stats";
import {
  parseTeacherStudentsParams,
  queryTeacherStudentsPage,
} from "@/lib/teacher-students-query";
import { TeacherStudentsClient } from "@/components/TeacherStudentsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Danh sách Học sinh",
  description: "Theo dõi hồ sơ học sinh, lịch sử làm bài và tiến độ theo lớp.",
  canonicalPath: "/teacher/students",
  noIndex: true,
});

export default async function TeacherStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    classId?: string;
    q?: string;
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
    getCachedClassesLite(),
    getCachedStudentStatusCounts(),
    getTestAccountStatsSummary(),
    isAdmin
      ? prisma.user.count({
          where: {
            role: "STUDENT",
            isTestAccount: false,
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
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Danh sách học sinh theo lớp
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Theo dõi tổng hợp kết quả học tập, duyệt đăng ký chờ, chuyển lớp, quản lý STT và khóa/mở tài khoản sinh viên.
            </p>
          </div>
          <Link
            href={isAdmin ? "/admin/approvals" : "/teacher/approvals"}
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-amber-700"
          >
            Mở trang Duyệt vào lớp →
          </Link>
        </div>
        {testSummary.testAccounts.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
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
        />
      </main>
    </div>
  );
}
