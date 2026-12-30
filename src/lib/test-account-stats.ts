import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "./cache-tags";

export interface TestAccountStatsSummary {
  testAccountCount: number;
  totalTestAttempts: number;
  testAccounts: Array<{
    username: string;
    fullName: string;
    attemptCount: number;
  }>;
  testAttemptsByExamId: Record<string, number>;
}

async function loadTestAccountStatsSummary(options?: {
  teacherId?: string;
}): Promise<TestAccountStatsSummary> {
  const teacherId = options?.teacherId?.trim() || "";
  const testUsers = await prisma.user.findMany({
    where: {
      role: "STUDENT",
      isTestAccount: true,
      deletedAt: null,
      ...(teacherId
        ? {
            enrollments: {
              some: {
                class: { teacherId },
              },
            },
          }
        : {}),
    },
    orderBy: { username: "asc" },
    select: { id: true, username: true, fullName: true },
  });

  if (testUsers.length === 0) {
    return {
      testAccountCount: 0,
      totalTestAttempts: 0,
      testAccounts: [],
      testAttemptsByExamId: {},
    };
  }

  const grouped = await prisma.attempt.groupBy({
    by: ["studentId", "examId"],
    where: {
      studentId: { in: testUsers.map((u) => u.id) },
      deletedAt: null,
      status: { not: "IN_PROGRESS" },
      exam: {
        deletedAt: null,
        ...(teacherId
          ? {
              OR: [
                { creatorId: teacherId },
                { collaborators: { some: { teacherId } } },
                { allowedClasses: { some: { class: { teacherId } } } },
              ],
            }
          : {}),
      },
    },
    _count: { _all: true },
  });

  const byUser = new Map<string, number>();
  const testAttemptsByExamId: Record<string, number> = {};
  let totalTestAttempts = 0;

  for (const row of grouped) {
    const cnt = row._count._all;
    totalTestAttempts += cnt;
    byUser.set(row.studentId, (byUser.get(row.studentId) || 0) + cnt);
    testAttemptsByExamId[row.examId] =
      (testAttemptsByExamId[row.examId] || 0) + cnt;
  }

  return {
    testAccountCount: testUsers.length,
    totalTestAttempts,
    testAccounts: testUsers.map((u) => ({
      username: u.username,
      fullName: u.fullName,
      attemptCount: byUser.get(u.id) || 0,
    })),
    testAttemptsByExamId,
  };
}

const fetchCachedTestAccountStatsSummary = unstable_cache(
  () => loadTestAccountStatsSummary(),
  ["test-account-stats-summary-v2"],
  {
    revalidate: CACHE_TTL_SECONDS.testAccountStats,
    tags: [CACHE_TAGS.testAccountStats],
  }
);

export async function getTestAccountStatsSummary(): Promise<TestAccountStatsSummary> {
  return fetchCachedTestAccountStatsSummary();
}

/**
 * Đọc trực tiếp từ DB (cùng nguồn loadTestAccountStatsSummary) để trang Admin nội bộ luôn khớp realtime.
 */
export async function getTestAccountStatsSummaryRealtime(): Promise<TestAccountStatsSummary> {
  return loadTestAccountStatsSummary();
}

/**
 * Thống kê tài khoản Test chỉ thuộc các lớp do giảng viên đó phụ trách (không lộ TK Test lớp GV khác).
 */
export async function getTestAccountStatsSummaryForTeacher(
  teacherId: string
): Promise<TestAccountStatsSummary> {
  return loadTestAccountStatsSummary({ teacherId });
}
