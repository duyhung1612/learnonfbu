import Link from "next/link";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { getCachedActiveSaleBatch } from "@/lib/shared-cached-queries";
import {
  buildLiveBellSummaryFromWorkCounts,
  queryAdminWorkCounts,
} from "@/lib/layout-request-cache";
import { BellSummarySync } from "@/components/BellSummarySync";
import { AdminClassesClient } from "@/components/AdminClassesClient";
import { AdminBatchesPanel } from "@/components/AdminBatchesPanel";
import { ClassCardThemeManager } from "@/components/ClassCardThemeManager";
import { TestAccountExclusionNotice } from "@/components/TestAccountExclusionNotice";
import { getTestAccountStatsSummaryRealtime } from "@/lib/test-account-stats";
import { VISIBLE_STUDENT_WHERE } from "@/lib/class-service";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Quản lý Lớp học",
  description: "Quản lý lớp học phần, đợt ôn thi và sĩ số sinh viên.",
  canonicalPath: "/admin/classes",
  noIndex: true,
});

export default async function AdminClassesPage() {
  await requireRole(["ADMIN"]);
  const activeBatch = await getCachedActiveSaleBatch();

  const [classes, teachers, allStudents, batchesRaw, testSummary, excludedEnrollmentGroups, workCounts] = await Promise.all([
    prisma.class.findMany({
      orderBy: { code: "asc" },
      include: {
        teacher: { select: { id: true, fullName: true, username: true } },
        enrollments: {
          where: {
            approvalStatus: "APPROVED",
            student: VISIBLE_STUDENT_WHERE,
          },
          include: {
            student: { select: { id: true, fullName: true, username: true } },
          },
        },
        _count: {
          select: {
            enrollments: {
              where: {
                approvalStatus: "APPROVED",
                student: VISIBLE_STUDENT_WHERE,
              },
            },
            examAssignments: { where: { exam: { deletedAt: null } } },
            materials: { where: { isVisible: true } },
          },
        },
        examAssignments: {
          where: {
            exam: {
              deletedAt: null,
              status: { in: ["PUBLISHED", "CLOSED"] },
            },
          },
          take: 1,
          select: { id: true },
        },
      },
    }),
    prisma.user.findMany({
      where: { role: "TEACHER", status: "ACTIVE", deletedAt: null },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
    prisma.user.findMany({
      where: VISIBLE_STUDENT_WHERE,
      orderBy: { username: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
    prisma.saleBatch.findMany({
      orderBy: [{ isActive: "desc" }, { endsAt: "desc" }],
      include: {
        _count: {
          select: {
            enrollments: {
              where: {
                student: { role: "STUDENT", isTestAccount: false, deletedAt: null },
              },
            },
            materialOrders: { where: { status: "CONFIRMED" } },
          },
        },
      },
    }),
    getTestAccountStatsSummaryRealtime(),
    prisma.classEnrollment.groupBy({
      by: ["classId"],
      where: {
        student: {
          isTestAccount: false,
          deletedAt: null,
          OR: [
            { role: { not: "STUDENT" } },
            { status: { not: "ACTIVE" } },
          ],
        },
      },
      _count: { _all: true },
    }),
    queryAdminWorkCounts().catch(() => null),
  ]);

  const excludedByClassId = new Map<string, number>();
  for (const row of excludedEnrollmentGroups) {
    excludedByClassId.set(row.classId, row._count._all);
  }

  const formattedClasses = classes.map((c) => {
    const isPublicOnHome =
      c.isOpen && (c._count.materials > 0 || c.examAssignments.length > 0);
    const activeStudents = c.enrollments.map((e) => e.student);
    return {
      id: c.id,
      code: c.code,
      name: c.name,
      maxCapacity: c.maxCapacity,
      isOpen: c.isOpen,
      isPublicOnHome,
      materialPurchaseEnabled: c.materialPurchaseEnabled,
      materialPrice: c.materialPrice,
      materialPaymentNote: c.materialPaymentNote,
      teacher: c.teacher,
      students: activeStudents,
      excludedEnrollmentCount: excludedByClassId.get(c.id) ?? 0,
      _count: {
        enrollments: activeStudents.length,
        examAssignments: c._count.examAssignments,
      },
    };
  });

  const now = new Date();
  const formattedBatches = batchesRaw.map((b) => ({
    id: b.id,
    code: b.code,
    name: b.name,
    startsAt: b.startsAt.toISOString(),
    endsAt: b.endsAt.toISOString(),
    singleModulePrice: b.singleModulePrice,
    bundle2ModulesPrice: b.bundle2ModulesPrice,
    extraAttemptsPrice: b.extraAttemptsPrice,
    extraAttemptsCount: b.extraAttemptsCount,
    isActive: b.isActive,
    isExpired: b.endsAt <= now,
    purgedAt: b.purgedAt?.toISOString() ?? null,
    purgedCount: b.purgedCount,
    studentEnrollmentsCount: b._count.enrollments,
    confirmedOrdersCount: b._count.materialOrders,
  }));

  const bellSyncSummary = workCounts
    ? buildLiveBellSummaryFromWorkCounts("ADMIN", workCounts)
    : null;

  return (
    <div className="flex-1 flex flex-col bg-slate-50 overflow-x-hidden">
      <BellSummarySync summary={bellSyncSummary} />
      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Quản lý lớp học &amp; Đợt bán</h1>
            <p className="mt-1 text-sm text-slate-600">
              Cấu hình đợt ôn thi (20 ngày, bảng giá học phần), xuất Excel &amp; dọn tài khoản sinh viên hết hạn, tạo lớp và xếp sinh viên.
            </p>
          </div>
          {(workCounts?.pendingEnrollments ?? 0) > 0 && (
            <Link
              href="/teacher/classes"
              data-testid="admin-classes-pending-enrollments-link"
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-800 shadow-2xs transition hover:bg-indigo-100"
            >
              <span>Yêu cầu vào lớp chờ duyệt</span>
              <span className="fbu-count-badge rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums">
                {workCounts?.pendingEnrollments}
              </span>
              <span>→</span>
            </Link>
          )}
        </div>
        <TestAccountExclusionNotice
          summary={testSummary}
          scopeLabel="sĩ số lớp & thống kê đợt bán"
        />
        <AdminBatchesPanel initialBatches={formattedBatches} />
        <AdminClassesClient
          initialClasses={formattedClasses}
          teachers={teachers}
          allStudents={allStudents}
          defaultSingleModulePrice={activeBatch.singleModulePrice}
        />
        <ClassCardThemeManager />
      </main>
    </div>
  );
}
