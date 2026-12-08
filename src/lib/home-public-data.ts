import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getLeaderboardData } from "@/lib/gamification";
import type { PublicClassShowcaseItem } from "@/lib/class-materials";
import type { HeroTopThreeItem, HomeLiveStats } from "@/components/HomeClient";

export interface CachedHomePublicData {
  liveStats: HomeLiveStats;
  topThreeHero: HeroTopThreeItem[];
  classes: PublicClassShowcaseItem[];
}

export const getCachedHomePublicData = unstable_cache(
  async (): Promise<CachedHomePublicData> => {
    const [
      studentCount,
      teacherCount,
      examCount,
      submittedAttemptCount,
      monthBoard,
      classesRaw,
    ] = await Promise.all([
      prisma.user.count({
        where: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
      }),
      prisma.user.count({ where: { role: "TEACHER" } }),
      prisma.exam.count({ where: { deletedAt: null } }),
      prisma.attempt.count({
        where: {
          status: { not: "IN_PROGRESS" },
          student: { isTestAccount: false },
        },
      }),
      getLeaderboardData({
        period: "month",
        sortBy: "avg",
      }),
      prisma.class.findMany({
        orderBy: { code: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          maxCapacity: true,
          isOpen: true,
          materialPurchaseEnabled: true,
          materialPrice: true,
          materialPaymentNote: true,
          teacher: { select: { fullName: true } },
          _count: {
            select: {
              enrollments: {
                where: {
                  student: {
                    role: "STUDENT",
                    status: "ACTIVE",
                    isTestAccount: false,
                  },
                },
              },
            },
          },
          materials: {
            where: { isVisible: true },
            orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
            select: {
              id: true,
              title: true,
              description: true,
              kind: true,
              formatLabel: true,
            },
          },
          examAssignments: {
            where: {
              exam: {
                deletedAt: null,
                status: { in: ["PUBLISHED", "CLOSED"] },
              },
            },
            orderBy: { exam: { createdAt: "desc" } },
            select: {
              exam: {
                select: {
                  id: true,
                  title: true,
                  subject: true,
                  language: true,
                  description: true,
                  revealMode: true,
                  isMiniTest: true,
                  durationMinutes: true,
                  sourceFileType: true,
                  status: true,
                  sections: {
                    orderBy: { orderIndex: "asc" },
                    select: { type: true, title: true },
                  },
                  _count: { select: { questions: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    const hasMonthActivity = monthBoard.ranked.some(
      (r) => r.completedExamsCount > 0 || r.diligencePoints > 0
    );
    const activeBoard = hasMonthActivity
      ? monthBoard
      : await getLeaderboardData({ period: "all", sortBy: "avg" });

    const topThreeHero: HeroTopThreeItem[] = activeBoard.ranked
      .slice(0, 3)
      .map((r, idx) => ({
        rank: (idx + 1) as 1 | 2 | 3,
        fullName: r.fullName,
        gender: r.gender,
        equippedCharacter: r.equippedCharacter,
      }));

    const liveStats: HomeLiveStats = {
      studentCount,
      teacherCount,
      examCount,
      submittedAttemptCount,
    };

    const classes: PublicClassShowcaseItem[] = classesRaw.map((cls) => ({
      id: cls.id,
      code: cls.code,
      name: cls.name,
      isOpen: cls.isOpen,
      maxCapacity: cls.maxCapacity,
      studentCount: cls._count.enrollments,
      teacherName: cls.teacher?.fullName ?? null,
      materialPurchaseEnabled: cls.materialPurchaseEnabled,
      materialPrice: cls.materialPrice,
      materialPaymentNote: cls.materialPaymentNote,
      materials: cls.materials,
      examPreviews: cls.examAssignments
        .filter(
          (ea) =>
            ea.exam.status === "PUBLISHED" || ea.exam.status === "CLOSED"
        )
        .map((ea) => ({
          id: ea.exam.id,
          title: ea.exam.title,
          subject: ea.exam.subject,
          language: ea.exam.language,
          description: ea.exam.description,
          revealMode: ea.exam.revealMode,
          isMiniTest: ea.exam.isMiniTest,
          durationMinutes: ea.exam.durationMinutes,
          sourceFileType: ea.exam.sourceFileType,
          status: ea.exam.status === "CLOSED" ? "CLOSED" : "PUBLISHED",
          questionCount: ea.exam._count.questions,
          sections: ea.exam.sections,
        })),
    }));

    return { liveStats, topThreeHero, classes };
  },
  ["home-public-data"],
  { revalidate: 45, tags: ["home-public", "classes"] }
);
