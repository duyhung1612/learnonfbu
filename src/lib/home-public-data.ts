import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import { getLeaderboardData } from "@/lib/gamification";
import {
  formatClassDisplayName,
  resolveClassMaterialPrice,
  sortPublicClassesWithPinnedFirst,
  type PublicClassShowcaseItem,
} from "@/lib/class-materials";
import { sanitizeGuestDisplayName } from "@/lib/mask-pii";
import { getActiveSaleBatch, inferModuleTag } from "@/lib/batch-queries";
import { resolveExamCoverUrl } from "@/lib/exam-cover";
import {
  sanitizeClassCardThemeConfig,
  type ClassCardThemeConfig,
} from "@/lib/class-card-theme";
import type { HeroTopThreeItem, HomeLiveStats } from "@/components/HomeClient";

export interface HomeActiveBatchSummary {
  id: string;
  code: string;
  name: string;
  endsAt: string;
  singleModulePrice: number;
  bundle2ModulesPrice: number;
  extraAttemptsPrice: number;
  extraAttemptsCount: number;
}

export interface CachedHomePublicData {
  liveStats: HomeLiveStats;
  topThreeHero: HeroTopThreeItem[];
  classes: PublicClassShowcaseItem[];
  activeBatch: HomeActiveBatchSummary;
  globalCardTheme: ClassCardThemeConfig | null;
}

export const getCachedHomePublicData = unstable_cache(
  async (): Promise<CachedHomePublicData> => {
    const [
      teacherCount,
      examCount,
      submittedAttemptCount,
      monthBoard,
      classesRaw,
      activeBatch,
      appSettingRow,
    ] = await Promise.all([
      prisma.user.count({ where: { role: "TEACHER", status: "ACTIVE", deletedAt: null } }),
      prisma.exam.count({ where: { deletedAt: null } }),
      prisma.attempt.count({
        where: {
          deletedAt: null,
          status: { not: "IN_PROGRESS" },
          exam: { deletedAt: null },
          student: { isTestAccount: false, deletedAt: null },
        },
      }),
      getLeaderboardData({
        period: "month",
        sortBy: "diligence",
      }),
      prisma.class.findMany({
        where: {
          isOpen: true,
          OR: [
            { materials: { some: { isVisible: true } } },
            {
              examAssignments: {
                some: {
                  exam: {
                    deletedAt: null,
                    status: { in: ["PUBLISHED", "CLOSED"] },
                  },
                },
              },
            },
          ],
        },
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
          cardTheme: true,
          _count: {
            select: {
              enrollments: {
                where: {
                  approvalStatus: "APPROVED",
                  student: {
                    role: "STUDENT",
                    status: "ACTIVE",
                    isTestAccount: false,
                    deletedAt: null,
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
                  coverImageUrl: true,
                  updatedAt: true,
                  revealMode: true,
                  isMiniTest: true,
                  durationMinutes: true,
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
      getActiveSaleBatch(),
      prisma.appSetting.findUnique({
        where: { id: "default" },
        select: { classCardThemeGlobal: true },
      }),
    ]);

    const hasMonthActivity = monthBoard.ranked.some(
      (r) => r.completedExamsCount > 0 || r.diligencePoints > 0
    );
    const activeBoard = hasMonthActivity
      ? monthBoard
      : await getLeaderboardData({ period: "all", sortBy: "diligence" });

    const topThreeHero: HeroTopThreeItem[] = activeBoard.ranked
      .filter((r) => r.showOnLeaderboard)
      .slice(0, 3)
      .map((r, idx) => ({
        rank: (idx + 1) as 1 | 2 | 3,
        fullName: sanitizeGuestDisplayName(r.fullName),
        nickname: r.nickname ? sanitizeGuestDisplayName(r.nickname) : null,
        nicknameColor: r.nicknameColor ?? null,
        nicknameSparkle: Boolean(r.nicknameSparkle),
        nicknameIcon: r.nicknameIcon ?? null,
        gender: r.gender,
        isPremium: r.isPremium,
        equippedCharacter: r.equippedCharacter,
      }));

    const liveStats: HomeLiveStats = {
      studentCount: monthBoard.ranked.length,
      teacherCount,
      examCount,
      moduleCount: classesRaw.filter(
        (cls) => cls.materials.length > 0 || cls.examAssignments.length > 0
      ).length,
      submittedAttemptCount,
    };

    const classes: PublicClassShowcaseItem[] = classesRaw.map((cls) => ({
      id: cls.id,
      code: cls.code,
      name: formatClassDisplayName(cls.name, cls.code),
      isOpen: cls.isOpen,
      maxCapacity: cls.maxCapacity,
      studentCount: cls._count.enrollments,
      teacherName: null,
      moduleTag: inferModuleTag(cls.code, cls.name),
      materialPurchaseEnabled: cls.materialPurchaseEnabled,
      materialPrice: resolveClassMaterialPrice(
        cls.materialPrice,
        activeBatch.singleModulePrice
      ),
      materialPaymentNote: cls.materialPaymentNote,
      cardTheme: sanitizeClassCardThemeConfig(cls.cardTheme),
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
          coverImageUrl: resolveExamCoverUrl({
            examId: ea.exam.id,
            updatedAt: ea.exam.updatedAt,
            coverImageUrl: ea.exam.coverImageUrl,
            title: ea.exam.title,
            subject: ea.exam.subject,
            revealMode: ea.exam.revealMode,
            isMiniTest: ea.exam.isMiniTest,
          }),
          revealMode: ea.exam.revealMode,
          isMiniTest: ea.exam.isMiniTest,
          durationMinutes: ea.exam.durationMinutes,
          status: ea.exam.status === "CLOSED" ? "CLOSED" : "PUBLISHED",
          questionCount: ea.exam._count.questions,
          sections: ea.exam.sections,
        })),
    }));

    return {
      liveStats,
      topThreeHero,
      classes: sortPublicClassesWithPinnedFirst(classes),
      activeBatch: {
        id: activeBatch.id,
        code: activeBatch.code,
        name: activeBatch.name,
        endsAt: activeBatch.endsAt.toISOString(),
        singleModulePrice: activeBatch.singleModulePrice,
        bundle2ModulesPrice: activeBatch.bundle2ModulesPrice,
        extraAttemptsPrice: activeBatch.extraAttemptsPrice,
        extraAttemptsCount: activeBatch.extraAttemptsCount,
      },
      globalCardTheme: sanitizeClassCardThemeConfig(
        appSettingRow?.classCardThemeGlobal
      ),
    };
  },
  ["home-public-data-v10"],
  {
    revalidate: CACHE_TTL_SECONDS.homePublic,
    tags: [CACHE_TAGS.homePublic],
  }
);

/**
 * Giữ cache 30 phút cho phần dữ liệu nặng (Top 3, số liệu tổng quan, học liệu, đề mẫu),
 * nhưng luôn phủ giá bán, trạng thái mở lớp và hạn đợt đăng ký mới nhất trực tiếp từ DB (2 truy vấn siêu nhẹ <1ms).
 */
export async function getHomePublicDataWithLivePricing(): Promise<CachedHomePublicData> {
  const [cached, liveBatch, liveClassPricingRows] = await Promise.all([
    getCachedHomePublicData(),
    getActiveSaleBatch(),
    prisma.class
      .findMany({
        select: {
          id: true,
          isOpen: true,
          materialPurchaseEnabled: true,
          materialPrice: true,
        },
      })
      .catch(() => null),
  ]);

  const liveClassMap = liveClassPricingRows
    ? new Map(liveClassPricingRows.map((c) => [c.id, c]))
    : null;

  const classes: PublicClassShowcaseItem[] = [];
  for (const cls of cached.classes) {
    const live = liveClassMap?.get(cls.id);
    if (live && !live.isOpen) {
      continue;
    }
    classes.push({
      ...cls,
      isOpen: live ? live.isOpen : cls.isOpen,
      materialPurchaseEnabled: live
        ? live.materialPurchaseEnabled
        : cls.materialPurchaseEnabled,
      materialPrice: live
        ? resolveClassMaterialPrice(
            live.materialPrice,
            liveBatch.singleModulePrice
          )
        : cls.materialPrice,
    });
  }

  return {
    ...cached,
    classes: sortPublicClassesWithPinnedFirst(classes),
    activeBatch: {
      id: liveBatch.id,
      code: liveBatch.code,
      name: liveBatch.name,
      endsAt: liveBatch.endsAt.toISOString(),
      singleModulePrice: liveBatch.singleModulePrice,
      bundle2ModulesPrice: liveBatch.bundle2ModulesPrice,
      extraAttemptsPrice: liveBatch.extraAttemptsPrice,
      extraAttemptsCount: liveBatch.extraAttemptsCount,
    },
  };
}
