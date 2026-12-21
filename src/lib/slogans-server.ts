import { unstable_cache } from "next/cache";
import {
  ExamSectionType,
  Prisma,
  Role,
  SloganPreferenceMode,
  SloganSpeedMode,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "@/lib/app-settings";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import { isEnrollmentExpired } from "@/lib/batch-queries";
import { getEffectiveStreak } from "@/lib/gamification";
import { getSectionTypeViLabel } from "@/lib/class-materials";
import {
  buildPersonalizedSlogans,
  buildUserSloganTemplateOptions,
  DEFAULT_GUEST_SLOGANS,
  resolveEffectiveSloganSpeed,
  validatePersonalSloganText,
  type PersonalizedSloganContext,
  type PersonalizedSloganPayload,
  type SloganTemplateDTO,
  type UserSloganPreferenceDTO,
  type UserSloganSettingsBundle,
} from "@/lib/slogans";

export interface SloganUserInput {
  id: string;
  role: Role;
  fullName: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  currentStreak: number;
  lastStudyDate: string | null;
  sloganEnabled?: boolean;
  sloganMode?: SloganPreferenceMode;
  sloganTemplateId?: string | null;
  sloganCustomText?: string | null;
  sloganSpeedMode?: SloganSpeedMode;
}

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
  ["slogan-templates-all-v2"],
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

function normalizePreference(user: SloganUserInput): UserSloganPreferenceDTO {
  return {
    enabled: user.sloganEnabled !== false,
    mode: user.sloganMode ?? "DEFAULT",
    templateId: user.sloganTemplateId ?? null,
    customText: user.sloganCustomText ?? null,
    speedMode: user.sloganSpeedMode ?? "DEFAULT",
  };
}

interface CachedSloganDynamicStats {
  courses: string[];
  completedExamsCount: number;
  assignedExamsCount: number;
  pendingExamsCount: number;
  dueReviewCount: number;
  weakAreaLabel: string | null;
}

const fetchCachedUserSloganDynamicStats = unstable_cache(
  async (userId: string, role: Role): Promise<CachedSloganDynamicStats> => {
    const now = new Date();
    if (role === "ADMIN") {
      return {
        courses: [],
        completedExamsCount: 0,
        assignedExamsCount: 0,
        pendingExamsCount: 0,
        dueReviewCount: 0,
        weakAreaLabel: null,
      };
    }

    if (role === "TEACHER") {
      const managedClasses = await prisma.class.findMany({
        where: { teacherId: userId },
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
      return {
        courses,
        completedExamsCount: 0,
        assignedExamsCount: 0,
        pendingExamsCount: 0,
        dueReviewCount: 0,
        weakAreaLabel: null,
      };
    }

    const [enrollments, submittedExamRows, dueReviewCount, weakAreaLabel] =
      await Promise.all([
        prisma.classEnrollment.findMany({
          where: { studentId: userId },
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
            studentId: userId,
            deletedAt: null,
            status: { not: "IN_PROGRESS" },
          },
          select: { examId: true },
          distinct: ["examId"],
        }),
        prisma.reviewCard
          .count({
            where: {
              userId,
              nextReviewAt: { lte: now },
              exam: {
                deletedAt: null,
                status: { in: ["PUBLISHED", "CLOSED"] },
              },
            },
          })
          .catch(() => 0),
        resolveWeakAreaLabelForStudent(userId),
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
                { allowedStudents: { some: { studentId: userId } } },
              ],
            },
          })
        : await prisma.exam.count({
            where: {
              deletedAt: null,
              status: "PUBLISHED",
              allowedStudents: { some: { studentId: userId } },
            },
          });

    const submittedExamIdSet = new Set(submittedExamRows.map((r) => r.examId));
    const completedExamsCount = Math.min(assignedExamsCount, submittedExamIdSet.size);
    const pendingExamsCount = Math.max(0, assignedExamsCount - completedExamsCount);

    return {
      courses,
      completedExamsCount:
        assignedExamsCount > 0 ? completedExamsCount : submittedExamIdSet.size,
      assignedExamsCount,
      pendingExamsCount,
      dueReviewCount,
      weakAreaLabel,
    };
  },
  ["user-slogan-dynamic-stats-v1"],
  {
    revalidate: 5 * 60, // 5 phút để không quét AttemptAnswer 110k+ dòng trên mỗi lần chuyển trang
    tags: [CACHE_TAGS.slogans],
  }
);

async function buildAuthenticatedSloganContext(
  user: SloganUserInput
): Promise<PersonalizedSloganContext> {
  const effectiveStreak = getEffectiveStreak(
    user.currentStreak,
    user.lastStudyDate
  );
  const stats = await fetchCachedUserSloganDynamicStats(user.id, user.role);
  return {
    isAuthenticated: true,
    role: user.role,
    fullName: user.fullName,
    username: user.username,
    currentStreak: effectiveStreak,
    ...stats,
  };
}

function resolveMessagesForPreference(params: {
  pref: UserSloganPreferenceDTO;
  user: SloganUserInput;
  defaultMessages: string[];
  availableTemplates: ReturnType<typeof buildUserSloganTemplateOptions>;
}): string[] {
  const { pref, user, defaultMessages, availableTemplates } = params;

  if (pref.mode === "CUSTOM" && pref.customText) {
    const check = validatePersonalSloganText(pref.customText, [
      user.username,
      user.email,
      user.phone,
    ]);
    if (check.ok) {
      return [check.value];
    }
  }

  if (pref.mode === "TEMPLATE" && pref.templateId) {
    const matched = availableTemplates.find((tpl) => tpl.id === pref.templateId);
    if (matched && matched.resolvedText) {
      return [matched.resolvedText];
    }
  }

  return defaultMessages;
}

export async function loadUserSloganSettingsBundle(
  user: SloganUserInput
): Promise<UserSloganSettingsBundle> {
  const now = new Date();
  const [settings, templates, ctx] = await Promise.all([
    getAppSettings(),
    fetchCachedSloganTemplates(),
    buildAuthenticatedSloganContext(user),
  ]);

  const globalEnabled = settings.sloganEnabled !== false;
  const globalSpeedSeconds = Math.min(
    90,
    Math.max(12, Math.round(settings.sloganSpeedSeconds ?? 34))
  );
  const pref = normalizePreference(user);
  const availableTemplates = buildUserSloganTemplateOptions(
    templates,
    ctx,
    now.getTime()
  );
  const defaultMessages = buildPersonalizedSlogans(templates, ctx, now.getTime());
  const effectiveMessages = resolveMessagesForPreference({
    pref,
    user,
    defaultMessages,
    availableTemplates,
  });
  const effectiveSpeedSeconds = resolveEffectiveSloganSpeed(
    pref.speedMode,
    globalSpeedSeconds
  );

  return {
    globalEnabled,
    globalSpeedSeconds,
    preference: pref,
    effectiveEnabled: globalEnabled && pref.enabled,
    effectiveSpeedSeconds,
    effectiveMessages,
    defaultMessages,
    availableTemplates,
  };
}

export async function loadPersonalizedSloganPayload(
  user: SloganUserInput | null
): Promise<PersonalizedSloganPayload> {
  try {
    const [settings, templates] = await Promise.all([
      getAppSettings(),
      fetchCachedSloganTemplates(),
    ]);

    const globalEnabled = settings.sloganEnabled !== false;
    const globalSpeedSeconds = Math.min(
      90,
      Math.max(12, Math.round(settings.sloganSpeedSeconds ?? 34))
    );

    if (!globalEnabled) {
      return {
        enabled: false,
        globalEnabled: false,
        speedSeconds: globalSpeedSeconds,
        messages: [],
      };
    }

    if (!user) {
      return {
        enabled: true,
        globalEnabled: true,
        speedSeconds: globalSpeedSeconds,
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

    const pref = normalizePreference(user);
    const effectiveSpeedSeconds = resolveEffectiveSloganSpeed(
      pref.speedMode,
      globalSpeedSeconds
    );

    // Nếu riêng tài khoản này đã tắt slogan thì ẩn ngay, không tốn thêm query
    if (!pref.enabled) {
      return {
        enabled: false,
        globalEnabled: true,
        speedSeconds: effectiveSpeedSeconds,
        messages: [],
      };
    }

    // Nếu tài khoản đang dùng slogan cá nhân hợp lệ thì dùng trực tiếp, tiết kiệm query
    if (pref.mode === "CUSTOM" && pref.customText) {
      const check = validatePersonalSloganText(pref.customText, [
        user.username,
        user.email,
        user.phone,
      ]);
      if (check.ok) {
        return {
          enabled: true,
          globalEnabled: true,
          speedSeconds: effectiveSpeedSeconds,
          messages: [check.value],
        };
      }
    }

    const now = new Date();
    const ctx = await buildAuthenticatedSloganContext(user);
    const defaultMessages = buildPersonalizedSlogans(templates, ctx, now.getTime());
    const availableTemplates =
      pref.mode === "TEMPLATE"
        ? buildUserSloganTemplateOptions(templates, ctx, now.getTime())
        : [];

    return {
      enabled: true,
      globalEnabled: true,
      speedSeconds: effectiveSpeedSeconds,
      messages: resolveMessagesForPreference({
        pref,
        user,
        defaultMessages,
        availableTemplates,
      }),
    };
  } catch (err) {
    console.error("Load personalized slogans error:", err);
    return {
      enabled: user ? user.sloganEnabled !== false : true,
      globalEnabled: true,
      speedSeconds: 34,
      messages: user ? [DEFAULT_GUEST_SLOGANS[0]] : DEFAULT_GUEST_SLOGANS,
    };
  }
}
