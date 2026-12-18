import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { VISIBLE_STUDENT_WHERE } from "@/lib/class-service";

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
              where: { student: VISIBLE_STUDENT_WHERE },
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
  ["shared-classes-lite"],
  { revalidate: 60, tags: ["classes", "home-public"] }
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
  ["shared-student-status-counts"],
  { revalidate: 45, tags: ["classes", "home-public"] }
);

export async function getCachedStudentStatusCounts(): Promise<StudentStatusCounts> {
  return fetchCachedStudentStatusCounts();
}
