import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { VISIBLE_STUDENT_WHERE } from "@/lib/class-service";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import { getActiveSaleBatch } from "@/lib/batch-queries";

export interface CachedClassLite {
  id: string;
  code: string;
  name: string;
  teacherId: string | null;
  maxCapacity: number;
  isOpen: boolean;
  teacher: { fullName: string; username: string } | null;
  studentCount: number;
}

const fetchCachedClassesLite = unstable_cache(
  async (): Promise<CachedClassLite[]> => {
    const rows = await prisma.class.findMany({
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
    });
    return rows.map((cls) => ({
      id: cls.id,
      code: cls.code,
      name: cls.name,
      teacherId: cls.teacherId,
      maxCapacity: cls.maxCapacity,
      isOpen: cls.isOpen,
      teacher: cls.teacher,
      studentCount: cls._count.enrollments,
    }));
  },
  ["shared-classes-lite-v2"],
  {
    revalidate: CACHE_TTL_SECONDS.classesLite,
    tags: [CACHE_TAGS.classes],
  }
);

export async function getCachedClassesLite(): Promise<CachedClassLite[]> {
  return fetchCachedClassesLite();
}

export interface StudentStatusCounts {
  activeCount: number;
  pendingCount: number;
  lockedCount: number;
}

const fetchCachedStudentStatusCounts = unstable_cache(
  async (): Promise<StudentStatusCounts> => {
    const grouped = await prisma.user.groupBy({
      by: ["status"],
      where: { role: "STUDENT", isTestAccount: false },
      _count: { _all: true },
    });
    let activeCount = 0;
    let pendingCount = 0;
    let lockedCount = 0;
    for (const row of grouped) {
      if (row.status === "ACTIVE") activeCount = row._count._all;
      else if (row.status === "PENDING") pendingCount = row._count._all;
      else if (row.status === "LOCKED") lockedCount = row._count._all;
    }
    return { activeCount, pendingCount, lockedCount };
  },
  ["shared-student-status-counts-v2"],
  {
    revalidate: CACHE_TTL_SECONDS.studentStatusCounts,
    tags: [CACHE_TAGS.studentStatusCounts],
  }
);

export async function getCachedStudentStatusCounts(): Promise<StudentStatusCounts> {
  return fetchCachedStudentStatusCounts();
}

const fetchCachedAccessLogActions = unstable_cache(
  async (): Promise<string[]> => {
    const rows = await prisma.$queryRaw<Array<{ action: string }>>`
      SELECT DISTINCT "action"
      FROM "AccessLog"
      ORDER BY "action" ASC
    `;
    return rows.map((r) => r.action);
  },
  ["access-log-distinct-actions-v1"],
  {
    revalidate: CACHE_TTL_SECONDS.accessLogActions,
    tags: [CACHE_TAGS.accessLogActions],
  }
);

export async function getCachedAccessLogActions(): Promise<string[]> {
  return fetchCachedAccessLogActions();
}

export interface SerializedActiveSaleBatch {
  id: string;
  code: string;
  name: string;
  startsAt: string;
  endsAt: string;
  singleModulePrice: number;
  bundle2ModulesPrice: number;
  extraAttemptsPrice: number;
  extraAttemptsCount: number;
  isActive: boolean;
}

const fetchCachedActiveSaleBatch = unstable_cache(
  async (): Promise<SerializedActiveSaleBatch> => {
    const batch = await getActiveSaleBatch();
    return {
      id: batch.id,
      code: batch.code,
      name: batch.name,
      startsAt: batch.startsAt.toISOString(),
      endsAt: batch.endsAt.toISOString(),
      singleModulePrice: batch.singleModulePrice,
      bundle2ModulesPrice: batch.bundle2ModulesPrice,
      extraAttemptsPrice: batch.extraAttemptsPrice,
      extraAttemptsCount: batch.extraAttemptsCount,
      isActive: batch.isActive,
    };
  },
  ["active-sale-batch-v1"],
  {
    revalidate: CACHE_TTL_SECONDS.saleBatches,
    tags: [CACHE_TAGS.saleBatches, CACHE_TAGS.homePublic],
  }
);

/**
 * Dùng cho hiển thị công khai và trang Admin đọc danh sách giá đợt.
 * Thanh toán / cấp quyền trong transaction vẫn gọi trực tiếp getActiveSaleBatch(tx).
 */
export async function getCachedActiveSaleBatch(): Promise<SerializedActiveSaleBatch> {
  return fetchCachedActiveSaleBatch();
}
