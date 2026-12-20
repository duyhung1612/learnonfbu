import { unstable_cache } from "next/cache";
import { ExamSectionType, Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "@/lib/app-settings";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import { isEnrollmentExpired } from "@/lib/batch-access";
import { getEffectiveStreak } from "@/lib/gamification";
import { getSectionTypeViLabel } from "@/lib/class-materials";
import {
  buildPersonalizedSlogans,
  type PersonalizedSloganContext,
  type PersonalizedSloganPayload,
  type SloganTemplateDTO,
} from "@/lib/slogans";

const fetchCachedSloganTemplates = unstable_cache(
  async (): Promise<SloganTemplateDTO[]> => {
    const rows = await prisma.sloganTemplate.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      take: 100,
    });
    return rows.map((row) => ({
      id: row.id,
      text: row.text,
      category: row.category,
      audience: row.audience,
      eventLabel: row.eventLabel,
      startsAt: row.startsAt ? row.startsAt.toISOString() : null,
      endsAt: row.endsAt ? row.endsAt.toISOString() : null,
      isActive: row.isActive,
      sortOrder: row.sortOrder,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  },
  ["slogan-templates-all-v1"],
  {
    revalidate: CACHE_TTL_SECONDS.slogans,
    tags: [CACHE_TAGS.slogans],
  }
);

export async function getAllSloganTemplatesForAdmin(): Promise<SloganTemplateDTO[]> {
  return prisma.sloganTemplate
    .findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      take: 200,
    })
    .then((rows) =>
      rows.map((row) => ({
        id: row.id,
        text: row.text,
        category: row.category,
        audience: row.audience,
        eventLabel: row.eventLabel,
        startsAt: row.startsAt ? row.startsAt.toISOString() : null,
        endsAt: row.endsAt ? row.endsAt.toISOString() : null,
        isActive: row.isActive,
        sortOrder: row.sortOrder,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }))
    );
}

async function resolveWeakAreaLabelForStudent(userId: string): Promise<string | null> {
  try {
    const rows = await prisma.$queryRaw<
      Array<{ qType: ExamSectionType; wrongCount: number }>
    >(Prisma.sql`
      SELECT q."questionType" AS "qType", COUNT(*)::int AS "wrongCount"
      FROM "AttemptAnswer" aa
      JOIN "Attempt" a ON a."id" = aa."attemptId"
      JOIN "Question" q ON q."id" = aa."questionId"
      WHERE a."studentId" = ${userId}
        AND a."deletedAt" IS NULL
        AND a."status" <> 'IN_PROGRESS'
        AND aa."isCorrect" = false
      GROUP BY q."questionType"
      ORDER BY "wrongCount" DESC
      LIMIT 1
    `);
    const top = rows[0];
    if (!top || (Number(top.wrongCount) || 0) <= 0) return null;
    return getSectionTypeViLabel(top.qType);
  } catch {
    return null;
  }
}

export async function loadPersonalizedSloganPayload(
  user: {
    id: string;
    role: Role;
    fullName: string;
    username: string;
    currentStreak: number;
    lastStudyDate: string | null;
  } | null
): Promise<PersonalizedSloganPayload> {
  try {
    const [settings, templates] = await Promise.all([
      getAppSettings(),
      fetchCachedSloganTemplates(),
    ]);

    if (settings.sloganEnabled === false) {
      return {
        enabled: false,
        speedSeconds: Math.min(90, Math.max(12, settings.sloganSpeedSeconds ?? 34)),
        messages: [],
      };
    }

    const speedSeconds = Math.min(90, Math.max(12, settings.sloganSpeedSeconds ?? 34));

    if (!user) {
      return {
        enabled: true,
        speedSeconds,
        messages: buildPersonalizedSlogans(templates, {
          isAuthenticated: false,
          courses: [],
          currentStreak: 0,
          completedExamsCount: 0,
          assignedExamsCount: 0,
          pendingExamsCount: 0,
          dueReviewCount: 0,
          weakAreaLabel: null,
        }),
      };
    }

    const now = new Date();
    const effectiveStreak = getEffectiveStreak(
      user.currentStreak,
      user.lastStudyDate
    );

    if (user.role === "ADMIN") {
      const ctx: PersonalizedSloganContext = {
        isAuthenticated: true,
        role: "ADMIN",
        fullName: user.fullName,
        username: user.username,
        courses: [],
        currentStreak: effectiveStreak,
        completedExamsCount: 0,
        assignedExamsCount: 0,
        pendingExamsCount: 0,
        dueReviewCount: 0,
        weakAreaLabel: null,
      };
      return {
        enabled: true,
        speedSeconds,
        messages: buildPersonalizedSlogans(templates, ctx, now.getTime()),
      };
    }

    if (user.role === "TEACHER") {
      const managedClasses = await prisma.class.findMany({
        where: { teacherId: user.id },
        orderBy: { code: "asc" },
        take: 6,
        select: { name: true, moduleGroup: true },
      });
      const courses = Array.from(
        new Set(
          managedClasses
            .map((c) => (c.moduleGroup || c.name || "").trim())
            .filter(Boolean)
        )
      );
      const ctx: PersonalizedSloganContext = {
        isAuthenticated: true,
        role: "TEACHER",
        fullName: user.fullName,
        username: user.username,
        courses,
        currentStreak: effectiveStreak,
        completedExamsCount: 0,
        assignedExamsCount: 0,
        pendingExamsCount: 0,
        dueReviewCount: 0,
        weakAreaLabel: null,
      };
      return {
        enabled: true,
        speedSeconds,
        messages: buildPersonalizedSlogans(templates, ctx, now.getTime()),
      };
    }

    // STUDENT: tải song song dữ liệu thật (lớp/học phần, tiến độ bài thi, thẻ ôn tập, phần còn yếu)
    const [enrollments, submittedExamRows, dueReviewCount, weakAreaLabel] =
      await Promise.all([
        prisma.classEnrollment.findMany({
          where: { studentId: user.id },
          orderBy: { class: { code: "asc" } },
          select: {
            classId: true,
            expiresAt: true,
            batch: { select: { endsAt: true, isActive: true } },
            class: { select: { name: true, moduleGroup: true } },
          },
        }),
        prisma.attempt.findMany({
          where: {
            studentId: user.id,
            deletedAt: null,
            status: { not: "IN_PROGRESS" },
          },
          select: { examId: true },
          distinct: ["examId"],
        }),
        prisma.reviewCard
          .count({
            where: {
              userId: user.id,
              nextReviewAt: { lte: now },
              exam: {
                deletedAt: null,
                status: { in: ["PUBLISHED", "CLOSED"] },
              },
            },
          })
          .catch(() => 0),
        resolveWeakAreaLabelForStudent(user.id),
      ]);

    const activeEnrollments = enrollments.filter(
      (e) => !isEnrollmentExpired(e, now)
    );
    const activeClassIds = activeEnrollments.map((e) => e.classId);
    const courses = Array.from(
      new Set(
        activeEnrollments
          .map((e) => (e.class.moduleGroup || e.class.name || "").trim())
          .filter(Boolean)
      )
    );

    const assignedExamsCount =
      activeClassIds.length > 0
        ? await prisma.exam.count({
            where: {
              deletedAt: null,
              status: "PUBLISHED",
              OR: [
                { allowedClasses: { some: { classId: { in: activeClassIds } } } },
                { allowedStudents: { some: { studentId: user.id } } },
              ],
            },
          })
        : await prisma.exam.count({
            where: {
              deletedAt: null,
              status: "PUBLISHED",
              allowedStudents: { some: { studentId: user.id } },
            },
          });

    const submittedExamIdSet = new Set(submittedExamRows.map((r) => r.examId));
    const completedExamsCount = Math.min(assignedExamsCount, submittedExamIdSet.size);
    const pendingExamsCount = Math.max(0, assignedExamsCount - completedExamsCount);

    const ctx: PersonalizedSloganContext = {
      isAuthenticated: true,
      role: "STUDENT",
      fullName: user.fullName,
      username: user.username,
      courses,
      currentStreak: effectiveStreak,
      completedExamsCount:
        assignedExamsCount > 0 ? completedExamsCount : submittedExamIdSet.size,
      assignedExamsCount,
      pendingExamsCount,
      dueReviewCount,
      weakAreaLabel,
    };

    return {
      enabled: true,
      speedSeconds,
      messages: buildPersonalizedSlogans(templates, ctx, now.getTime()),
    };
  } catch (err) {
    console.error("Load personalized slogans error:", err);
    return {
      enabled: true,
      speedSeconds: 34,
      messages: [
        "Chào mừng bạn đến với Learn on FBU — nền tảng luyện tập và kiểm tra trực tuyến dành cho sinh viên FBU!",
      ],
    };
  }
}
