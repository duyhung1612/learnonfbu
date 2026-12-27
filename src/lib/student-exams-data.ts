import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { isEffectivePremium } from "@/lib/account-lifecycle";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import { getAppSettings } from "@/lib/app-settings";
import { prisma } from "@/lib/db/prisma";
import { finalizeAttempt } from "@/lib/attempt-service";
import { isAttemptHardExpired } from "@/lib/grading";
import { resolveExamCoverUrl } from "@/lib/exam-cover";
import {
  resolveEffectiveClassCardTheme,
  sanitizeClassCardThemeConfig,
} from "@/lib/class-card-theme";
import {
  getStudentExtraAttemptsMap,
  isEnrollmentExpired,
} from "@/lib/batch-queries";
import { summarizeDailyAttempts } from "@/lib/daily-attempts";
import {
  resolveStudentTodoBucket,
  type StudentTodoBucket,
} from "@/lib/exam-meta";
import type {
  ExamTicketSeasonTheme,
  StudentExamCardData,
} from "@/components/StudentExamCard";
import type { QuestionKind } from "@/lib/parsers/types";
import {
  scopeSkillNavSummariesForCurrentExam,
  summarizeExamUnits,
  type StudentExamUnitInfo,
  type StudentSkillNavExamSummary,
  type UnitAssignableQuestionInput,
} from "@/lib/student-skill-nav";

export interface StudentEnrollmentRequestInfo {
  enrollmentId: string;
  classId: string;
  code: string;
  name: string;
  approvalStatus: "PENDING" | "REJECTED";
  requestedAt: string;
  rejectedAt: string | null;
  rejectionReason: string | null;
  requestSource: string | null;
  hasPaidOrder: boolean;
}

export interface StudentEnrolledClassInfo {
  classId: string;
  code: string;
  name: string;
  maxCapacity: number;
  teacherName: string | null;
  studentOrder: number | null;
  totalActiveStudents: number;
  batchName: string | null;
  expiresAt: string | null;
  isExpired: boolean;
}

export interface NormalizedStudentExamItem extends StudentExamCardData {
  group: "OPEN" | "UPCOMING" | "COMPLETED" | "CLOSED";
  assignedClassIds: string[];
  assignedDirectly: boolean;
  sectionTypes: string[];
  questionCountsByType: Partial<Record<QuestionKind, number>>;
  unitSummaries: StudentExamUnitInfo[];
}

interface ClassExamPeerStat {
  totalStudents: number;
  completedStudents: number;
}

const getCachedClassExamPeerStats = unstable_cache(
  async (
    sortedClassIds: string[],
    sortedExamIds: string[]
  ): Promise<{
    byExam: Record<string, ClassExamPeerStat>;
    byClassExam: Record<string, ClassExamPeerStat>;
    fallbackTotalStudents: number;
    fallbackCompletedByExam: Record<string, number>;
  }> => {
    if (sortedClassIds.length === 0 || sortedExamIds.length === 0) {
      return {
        byExam: {},
        byClassExam: {},
        fallbackTotalStudents: 0,
        fallbackCompletedByExam: {},
      };
    }

    const [classExamRows, perClassExamRows, fallbackTotalRows, fallbackCompletedRows] =
      await Promise.all([
        prisma.$queryRaw<
          Array<{
            examId: string;
            totalStudents: number;
            completedStudents: number;
          }>
        >(Prisma.sql`
          SELECT
            ec."examId" AS "examId",
            COUNT(DISTINCT ce."studentId")::int AS "totalStudents",
            COUNT(DISTINCT CASE
              WHEN EXISTS (
                SELECT 1
                FROM "Attempt" a
                WHERE a."examId" = ec."examId"
                  AND a."studentId" = ce."studentId"
                  AND a."deletedAt" IS NULL
                  AND a."status" <> 'IN_PROGRESS'
              )
              THEN ce."studentId"
            END)::int AS "completedStudents"
          FROM "ExamClass" ec
          JOIN "ClassEnrollment" ce ON ce."classId" = ec."classId"
          JOIN "User" u ON u."id" = ce."studentId"
          WHERE ec."examId" IN (${Prisma.join(sortedExamIds)})
            AND ec."classId" IN (${Prisma.join(sortedClassIds)})
            AND ce."approvalStatus" = 'APPROVED'
            AND u."role" = 'STUDENT'
            AND u."status" = 'ACTIVE'
            AND u."isTestAccount" = false
            AND u."deletedAt" IS NULL
          GROUP BY ec."examId"
        `),
        prisma.$queryRaw<
          Array<{
            classId: string;
            examId: string;
            totalStudents: number;
            completedStudents: number;
          }>
        >(Prisma.sql`
          SELECT
            ec."classId" AS "classId",
            ec."examId" AS "examId",
            COUNT(DISTINCT ce."studentId")::int AS "totalStudents",
            COUNT(DISTINCT CASE
              WHEN EXISTS (
                SELECT 1
                FROM "Attempt" a
                WHERE a."examId" = ec."examId"
                  AND a."studentId" = ce."studentId"
                  AND a."deletedAt" IS NULL
                  AND a."status" <> 'IN_PROGRESS'
              )
              THEN ce."studentId"
            END)::int AS "completedStudents"
          FROM "ExamClass" ec
          JOIN "ClassEnrollment" ce ON ce."classId" = ec."classId"
          JOIN "User" u ON u."id" = ce."studentId"
          WHERE ec."examId" IN (${Prisma.join(sortedExamIds)})
            AND ec."classId" IN (${Prisma.join(sortedClassIds)})
            AND ce."approvalStatus" = 'APPROVED'
            AND u."role" = 'STUDENT'
            AND u."status" = 'ACTIVE'
            AND u."isTestAccount" = false
            AND u."deletedAt" IS NULL
          GROUP BY ec."classId", ec."examId"
        `),
        prisma.$queryRaw<Array<{ cnt: number }>>(Prisma.sql`
          SELECT COUNT(DISTINCT ce."studentId")::int AS "cnt"
          FROM "ClassEnrollment" ce
          JOIN "User" u ON u."id" = ce."studentId"
          WHERE ce."classId" IN (${Prisma.join(sortedClassIds)})
            AND ce."approvalStatus" = 'APPROVED'
            AND u."role" = 'STUDENT'
            AND u."status" = 'ACTIVE'
            AND u."isTestAccount" = false
            AND u."deletedAt" IS NULL
        `),
        prisma.$queryRaw<Array<{ examId: string; cnt: number }>>(Prisma.sql`
          SELECT
            a."examId" AS "examId",
            COUNT(DISTINCT a."studentId")::int AS "cnt"
          FROM "Attempt" a
          JOIN "User" u ON u."id" = a."studentId"
          WHERE a."examId" IN (${Prisma.join(sortedExamIds)})
            AND a."deletedAt" IS NULL
            AND a."status" <> 'IN_PROGRESS'
            AND u."role" = 'STUDENT'
            AND u."status" = 'ACTIVE'
            AND u."isTestAccount" = false
            AND u."deletedAt" IS NULL
            AND EXISTS (
              SELECT 1
              FROM "ClassEnrollment" ce
              WHERE ce."studentId" = a."studentId"
                AND ce."approvalStatus" = 'APPROVED'
                AND ce."classId" IN (${Prisma.join(sortedClassIds)})
            )
          GROUP BY a."examId"
        `),
      ]);

    const byExam: Record<string, ClassExamPeerStat> = {};
    for (const row of classExamRows) {
      byExam[row.examId] = {
        totalStudents: Number(row.totalStudents) || 0,
        completedStudents: Number(row.completedStudents) || 0,
      };
    }

    const byClassExam: Record<string, ClassExamPeerStat> = {};
    for (const row of perClassExamRows) {
      byClassExam[`${row.classId}:${row.examId}`] = {
        totalStudents: Number(row.totalStudents) || 0,
        completedStudents: Number(row.completedStudents) || 0,
      };
    }

    const fallbackCompletedByExam: Record<string, number> = {};
    for (const row of fallbackCompletedRows) {
      fallbackCompletedByExam[row.examId] = Number(row.cnt) || 0;
    }

    return {
      byExam,
      byClassExam,
      fallbackTotalStudents: Number(fallbackTotalRows[0]?.cnt) || 0,
      fallbackCompletedByExam,
    };
  },
  ["student-class-exam-peer-stats-v2"],
  {
    revalidate: CACHE_TTL_SECONDS.peerStats,
    tags: [CACHE_TAGS.peerStats],
  }
);

interface CachedExamSkillUnitMeta {
  countsByType: Partial<Record<QuestionKind, number>>;
  realTypes: QuestionKind[];
  unitSummaries: StudentExamUnitInfo[];
}

const getCachedExamsSkillAndUnitMeta = unstable_cache(
  async (
    sortedExamIds: string[]
  ): Promise<Record<string, CachedExamSkillUnitMeta>> => {
    if (sortedExamIds.length === 0) return {};

    // 1) Đếm số câu theo từng kỹ năng ngay trong PostgreSQL (không kéo nội dung câu hỏi/bài đọc qua mạng)
    // 2) Chỉ tìm những đề thực sự có chứa từ khóa "unit <số>" ở câu hỏi để tính Unit summaries
    const [groupedCounts, unitCandidateExamRows] = await Promise.all([
      prisma.$queryRaw<
        Array<{
          examId: string;
          questionType: string;
          cnt: number;
          firstOrder: number;
        }>
      >(Prisma.sql`
        SELECT
          q."examId" AS "examId",
          q."questionType"::text AS "questionType",
          COUNT(*)::int AS "cnt",
          MIN(q."orderIndex")::int AS "firstOrder"
        FROM "Question" q
        WHERE q."examId" IN (${Prisma.join(sortedExamIds)})
        GROUP BY q."examId", q."questionType"
        ORDER BY q."examId" ASC, MIN(q."orderIndex") ASC
      `),
      prisma.$queryRaw<Array<{ examId: string }>>(Prisma.sql`
        SELECT DISTINCT q."examId" AS "examId"
        FROM "Question" q
        WHERE q."examId" IN (${Prisma.join(sortedExamIds)})
          AND (
            COALESCE(q."readingPassage", '') ~* 'unit[[:space:]]*0*[1-9]'
            OR COALESCE(q."content", '') ~* 'unit[[:space:]]*0*[1-9]'
            OR COALESCE(q."essayPromptHint", '') ~* 'unit[[:space:]]*0*[1-9]'
            OR COALESCE(q."explanation", '') ~* 'unit[[:space:]]*0*[1-9]'
          )
      `),
    ]);

    const countsByExam = new Map<string, Partial<Record<QuestionKind, number>>>();
    const realTypesByExam = new Map<string, QuestionKind[]>();
    for (const row of groupedCounts) {
      const qType = row.questionType as QuestionKind;
      const cur = countsByExam.get(row.examId) ?? {};
      cur[qType] = Number(row.cnt) || 0;
      countsByExam.set(row.examId, cur);
      const arr = realTypesByExam.get(row.examId) ?? [];
      if (!arr.includes(qType)) {
        arr.push(qType);
      }
      realTypesByExam.set(row.examId, arr);
    }

    const questionsByExam = new Map<string, UnitAssignableQuestionInput[]>();
    const unitCandidateIds = unitCandidateExamRows.map((r) => r.examId);
    if (unitCandidateIds.length > 0) {
      // Chỉ tải tối thiểu các trường cần thiết cho những đề thực sự có nhãn "Unit N"
      const unitMetaRows = await prisma.question.findMany({
        where: { examId: { in: unitCandidateIds } },
        orderBy: [{ examId: "asc" }, { orderIndex: "asc" }],
        select: {
          id: true,
          examId: true,
          questionType: true,
          readingPassage: true,
          content: true,
          essayPromptHint: true,
          explanation: true,
        },
      });
      for (const row of unitMetaRows) {
        const qList = questionsByExam.get(row.examId) ?? [];
        qList.push({
          id: row.id,
          questionType: row.questionType as QuestionKind,
          readingPassage: row.readingPassage,
          content: row.content,
          essayPromptHint: row.essayPromptHint,
          explanation: row.explanation,
        });
        questionsByExam.set(row.examId, qList);
      }
    }

    const result: Record<string, CachedExamSkillUnitMeta> = {};
    for (const eId of sortedExamIds) {
      const qList = questionsByExam.get(eId) ?? [];
      result[eId] = {
        countsByType: countsByExam.get(eId) ?? {},
        realTypes: realTypesByExam.get(eId) ?? [],
        unitSummaries: qList.length > 0 ? summarizeExamUnits(qList) : [],
      };
    }
    return result;
  },
  ["student-exams-skill-unit-meta-v2"],
  {
    revalidate: CACHE_TTL_SECONDS.examMeta,
    tags: [CACHE_TAGS.examMeta],
  }
);

export async function loadStudentClassesAndExams(params: {
  studentId: string;
  language?: string;
  isPremium?: boolean;
}): Promise<{
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
  enrollmentRequests: StudentEnrollmentRequestInfo[];
}> {
  const { studentId, language } = params;

  const [appSettings, allEnrollments, userRecord] = await Promise.all([
    getAppSettings().catch(() => null),
    prisma.classEnrollment.findMany({
      where: { studentId },
      orderBy: { class: { code: "asc" } },
      select: {
        id: true,
        classId: true,
        studentOrder: true,
        expiresAt: true,
        sourceOrderId: true,
        approvalStatus: true,
        requestSource: true,
        requestedAt: true,
        rejectedAt: true,
        rejectionReason: true,
        batch: { select: { name: true, endsAt: true, isActive: true } },
        class: {
          select: {
            id: true,
            code: true,
            name: true,
            maxCapacity: true,
            cardTheme: true,
            teacher: { select: { fullName: true } },
            _count: {
              select: {
                enrollments: {
                  where: {
                    approvalStatus: "APPROVED",
                    student: {
                      role: "STUDENT",
                      status: "ACTIVE",
                      isTestAccount: false,
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    typeof params.isPremium === "boolean"
      ? Promise.resolve(null)
      : prisma.user.findUnique({
          where: { id: studentId },
          select: { isPremium: true, premiumExpiresAt: true },
        }),
  ]);
  const enrollments = allEnrollments.filter(
    (e) => e.approvalStatus === "APPROVED"
  );
  const rawRequests = allEnrollments.filter(
    (e) => e.approvalStatus === "PENDING" || e.approvalStatus === "REJECTED"
  );
  const reqOrderIds = rawRequests
    .map((e) => e.sourceOrderId)
    .filter((id): id is string => Boolean(id));
  const isPremium =
    typeof params.isPremium === "boolean"
      ? Boolean(appSettings?.premiumEnabled && params.isPremium)
      : isEffectivePremium(userRecord, Boolean(appSettings?.premiumEnabled));

  const now = new Date();
  const classIds = enrollments.map((e) => e.classId);
  const enrolledClassIdSet = new Set(classIds);
  const activeClassIdSet = new Set(
    enrollments.filter((e) => !isEnrollmentExpired(e, now)).map((e) => e.classId)
  );
  const activeClassMetaMap = new Map<
    string,
    { expiresAt: Date | null; cardTheme: ReturnType<typeof sanitizeClassCardThemeConfig> }
  >();
  for (const e of enrollments) {
    if (!isEnrollmentExpired(e, now)) {
      activeClassMetaMap.set(e.classId, {
        expiresAt: e.expiresAt ?? e.batch?.endsAt ?? null,
        cardTheme: sanitizeClassCardThemeConfig(e.class.cardTheme),
      });
    }
  }
  const globalCardTheme = appSettings?.classCardThemeGlobal ?? null;

  const classes: StudentEnrolledClassInfo[] = enrollments.map((e) => {
    const expired = isEnrollmentExpired(e, now);
    const resolvedExpiresAt = e.expiresAt ?? e.batch?.endsAt ?? null;
    return {
      classId: e.classId,
      code: e.class.code,
      name: e.class.name,
      maxCapacity: e.class.maxCapacity,
      teacherName: null,
      studentOrder: e.studentOrder,
      totalActiveStudents: e.class._count.enrollments,
      batchName: e.batch?.name ?? null,
      expiresAt: resolvedExpiresAt ? resolvedExpiresAt.toISOString() : null,
      isExpired: expired,
    };
  });

  const [relatedOrders, rawExams] = await Promise.all([
    reqOrderIds.length > 0
      ? prisma.classMaterialOrder.findMany({
          where: { id: { in: reqOrderIds } },
          select: {
            id: true,
            status: true,
            approvalStatus: true,
            paymentConfirmed: true,
            amountVnd: true,
          },
        })
      : Promise.resolve([]),
    prisma.exam.findMany({
      where: {
        deletedAt: null,
        status: { in: ["PUBLISHED", "CLOSED"] },
        ...(language ? { language } : {}),
        OR: [
          ...(classIds.length > 0
            ? [{ allowedClasses: { some: { classId: { in: classIds } } } }]
            : []),
          { allowedStudents: { some: { studentId } } },
        ],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        subject: true,
        language: true,
        description: true,
        coverImageUrl: true,
        updatedAt: true,
        shareCode: true,
        durationMinutes: true,
        maxAttempts: true,
        displayMode: true,
        revealMode: true,
        antiCheatMode: true,
        blockCopyPaste: true,
        shuffleQuestions: true,
        shuffleChoices: true,
        isMiniTest: true,
        openAt: true,
        closeAt: true,
        status: true,
        sections: { select: { type: true } },
        allowedClasses: {
          select: { class: { select: { id: true, code: true, name: true } } },
        },
        allowedStudents: {
          where: { studentId },
          select: { studentId: true },
        },
        _count: { select: { questions: true } },
        attempts: {
          where: { studentId, deletedAt: null },
          orderBy: { attemptNumber: "desc" },
          select: {
            id: true,
            attemptNumber: true,
            status: true,
            startedAt: true,
            expiresAt: true,
            submittedAt: true,
            score: true,
            essayGradingStatus: true,
          },
        },
      },
    }),
  ]);

  const paidOrderIdSet = new Set<string>();
  const staleCancelledOrderIdSet = new Set<string>();
  for (const ro of relatedOrders) {
    if (ro.paymentConfirmed && (ro.amountVnd ?? 0) > 0) {
      paidOrderIdSet.add(ro.id);
    }
    if (ro.status === "CANCELLED" || ro.approvalStatus === "REJECTED") {
      staleCancelledOrderIdSet.add(ro.id);
    }
  }
  const enrollmentRequests: StudentEnrollmentRequestInfo[] = rawRequests
    .filter(
      (e) =>
        !(
          e.approvalStatus === "PENDING" &&
          e.sourceOrderId &&
          staleCancelledOrderIdSet.has(e.sourceOrderId)
        )
    )
    .map((e) => ({
      enrollmentId: e.id,
      classId: e.classId,
      code: e.class.code,
      name: e.class.name,
      approvalStatus: e.approvalStatus as "PENDING" | "REJECTED",
      requestedAt: e.requestedAt.toISOString(),
      rejectedAt: e.rejectedAt ? e.rejectedAt.toISOString() : null,
      rejectionReason: e.rejectionReason ?? null,
      requestSource: e.requestSource ?? null,
      hasPaidOrder: Boolean(e.sourceOrderId && paidOrderIdSet.has(e.sourceOrderId)),
    }));

  const examIds = rawExams.map((e) => e.id);
  const sortedClassIds = Array.from(new Set(classIds)).sort();
  const sortedExamIds = Array.from(new Set(examIds)).sort();

  const [peerStats, extraAttemptsMap, examMetaById] = await Promise.all([
    getCachedClassExamPeerStats(sortedClassIds, sortedExamIds),
    getStudentExtraAttemptsMap(studentId, examIds, prisma, now),
    getCachedExamsSkillAndUnitMeta(sortedExamIds),
  ]);

  const exams = await Promise.all(
    rawExams.map(async (exam): Promise<NormalizedStudentExamItem> => {
      const attempts = await Promise.all(
        exam.attempts.map(async (att) => {
          if (isAttemptHardExpired(att, now)) {
            const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
            return fin ?? att;
          }
          return att;
        })
      );

      const extraAttempts = extraAttemptsMap.get(exam.id) ?? 0;
      const daily = summarizeDailyAttempts({
        attempts,
        baseMaxAttempts: exam.maxAttempts,
        extraAttempts,
        isPremium,
        freeDailyMaxAttempts: appSettings?.freeStudentDailyMaxAttempts,
        premiumDailyMaxAttempts: appSettings?.premiumStudentDailyMaxAttempts,
        now,
      });
      const effectiveMaxAttempts = daily.dailyMaxAttempts;
      const isPremiumAttemptBoost = isPremium;
      const hasActiveClass = exam.allowedClasses.some((ac) =>
        activeClassIdSet.has(ac.class.id)
      );
      const isDirect = exam.allowedStudents.length > 0;
      const isBatchExpired =
        !isDirect && !hasActiveClass && exam.allowedClasses.length > 0;

      const submitted = attempts.filter((a) => a.status !== "IN_PROGRESS");
      const active = attempts.find((a) => a.status === "IN_PROGRESS");
      const isUpcoming = Boolean(exam.openAt && now < exam.openAt);
      const isClosedByTime = Boolean(exam.closeAt && now >= exam.closeAt);
      const isClosed = exam.status === "CLOSED" || isClosedByTime;
      const exhausted = daily.exhaustedToday;

      let group: "OPEN" | "UPCOMING" | "COMPLETED" | "CLOSED" = "OPEN";
      if (isBatchExpired) group = submitted.length > 0 ? "COMPLETED" : "CLOSED";
      else if (isUpcoming && !isClosed) group = "UPCOMING";
      else if (isClosed) group = submitted.length > 0 ? "COMPLETED" : "CLOSED";
      else if (exhausted) group = "COMPLETED";
      else group = "OPEN";

      const bestScore = submitted
        .filter(
          (a) =>
            !a.essayGradingStatus ||
            a.essayGradingStatus === "TEACHER_FINALIZED"
        )
        .map((a) => a.score)
        .filter((s): s is number => s !== null)
        .reduce<number | null>(
          (max, cur) => (max === null || cur > max ? cur : max),
          null
        );
      const hasPendingEssayReview = submitted.some(
        (a) =>
          Boolean(a.essayGradingStatus) &&
          a.essayGradingStatus !== "TEACHER_FINALIZED"
      );

      const todoBucket: StudentTodoBucket = resolveStudentTodoBucket({
        isUpcoming,
        isClosed: isClosed || isBatchExpired,
        hasActiveAttempt: Boolean(active) && !isBatchExpired,
        submittedCount: submitted.length,
        maxAttempts: effectiveMaxAttempts,
      });

      const assignedClassIds = exam.allowedClasses.map((ac) => ac.class.id);
      const hasMatchingEnrolledClass = assignedClassIds.some((cid) =>
        enrolledClassIdSet.has(cid)
      );
      const matchedStat = peerStats.byExam[exam.id];
      const classTotalStudents = hasMatchingEnrolledClass
        ? matchedStat?.totalStudents ?? 0
        : peerStats.fallbackTotalStudents;
      const classCompletedCount = hasMatchingEnrolledClass
        ? matchedStat?.completedStudents ?? 0
        : peerStats.fallbackCompletedByExam[exam.id] ?? 0;

      const peerStatsByClass: Record<string, ClassExamPeerStat> = {};
      for (const cid of sortedClassIds) {
        const clsStat = peerStats.byClassExam[`${cid}:${exam.id}`];
        if (clsStat) {
          peerStatsByClass[cid] = clsStat;
        }
      }

      const activeExamClasses = assignedClassIds
        .map((cid) => activeClassMetaMap.get(cid))
        .filter((m): m is NonNullable<typeof m> => Boolean(m));
      const nearestBatchDate = activeExamClasses
        .map((m) => m.expiresAt)
        .filter((dt): dt is Date => Boolean(dt))
        .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

      const primaryMatchedTheme =
        activeExamClasses.find((m) => m.cardTheme)?.cardTheme ?? null;
      const resolvedCardTheme = resolveEffectiveClassCardTheme({
        classTheme: primaryMatchedTheme,
        globalTheme: globalCardTheme,
        nowMs: now.getTime(),
      });
      const resolvedType = resolvedCardTheme.config.themeType;
      const seasonalTheme: ExamTicketSeasonTheme =
        resolvedType !== "normal"
          ? resolvedType
          : resolvedCardTheme.source === "default" &&
            !globalCardTheme &&
            !primaryMatchedTheme &&
            appSettings?.christmasThemeEnabled
          ? "christmas"
          : null;

      return {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        language: exam.language,
        description: exam.description,
        coverImageUrl: resolveExamCoverUrl({
          examId: exam.id,
          updatedAt: exam.updatedAt,
          coverImageUrl: exam.coverImageUrl,
          title: exam.title,
          subject: exam.subject,
          revealMode: exam.revealMode,
          isMiniTest: exam.isMiniTest,
        }),
        shareCode: exam.shareCode,
        creatorName: "",
        questionCountsByType: examMetaById[exam.id]?.countsByType ?? {},
        unitSummaries: examMetaById[exam.id]?.unitSummaries ?? [],
        sectionTypes:
          (examMetaById[exam.id]?.realTypes?.length ?? 0) > 0
            ? (examMetaById[exam.id]!.realTypes as string[])
            : Array.from(new Set(exam.sections.map((sec) => sec.type))),
        durationMinutes: exam.durationMinutes,
        maxAttempts: effectiveMaxAttempts,
        dailyMaxAttempts: daily.dailyMaxAttempts,
        attemptsUsedToday: daily.usedToday,
        remainingAttemptsToday: daily.remainingToday,
        dailyResetAt: daily.nextDayStartUtc.toISOString(),
        overLimitToday: daily.overLimitToday,
        extraAttempts,
        isPremiumAttemptBoost,
        isBatchExpired,
        displayMode: exam.displayMode,
        revealMode: exam.revealMode,
        antiCheatMode: exam.antiCheatMode,
        blockCopyPaste: exam.blockCopyPaste,
        shuffleQuestions: exam.shuffleQuestions,
        shuffleChoices: exam.shuffleChoices,
        isMiniTest: exam.isMiniTest,
        openAt: exam.openAt ? exam.openAt.toISOString() : null,
        closeAt: exam.closeAt ? exam.closeAt.toISOString() : null,
        batchExpiresAt: nearestBatchDate ? nearestBatchDate.toISOString() : null,
        seasonalTheme,
        status: exam.status,
        questionCount: exam._count.questions,
        submittedCount: submitted.length,
        activeAttemptId: active?.id ?? null,
        latestSubmittedId: submitted[0]?.id ?? null,
        bestScore,
        hasPendingEssayReview,
        classLabels: exam.allowedClasses.map((ac) => ({
          code: ac.class.code,
          name: ac.class.name,
        })),
        classTotalStudents,
        classCompletedCount,
        peerStatsByClass,
        todoBucket,
        group,
        assignedClassIds,
        assignedDirectly: exam.allowedStudents.length > 0,
      };
    })
  );

  return { classes, exams, enrollmentRequests };
}

/**
 * Phiên bản siêu nhẹ của loadStudentClassesAndExams dành riêng cho thanh điều hướng kỹ năng/Unit
 * trên các trang chi tiết đề, làm bài và kết quả.
 * Không chạy 4 câu SQL peerStats, không đếm sĩ số lớp, không tải JSON questionOrder/choiceOrders
 * và không gọi finalizeAttempt khi chỉ đọc điều hướng.
 */
export async function loadStudentCourseNavExams(params: {
  studentId: string;
  currentExamId: string;
  isPremium?: boolean;
}): Promise<{
  courseExams: StudentSkillNavExamSummary[];
  currentExamSummary: StudentSkillNavExamSummary | null;
}> {
  const { studentId, currentExamId } = params;
  const now = new Date();

  const [appSettings, enrollments, userRecord] = await Promise.all([
    getAppSettings().catch(() => null),
    prisma.classEnrollment.findMany({
      where: { studentId, approvalStatus: "APPROVED" },
      select: {
        classId: true,
        expiresAt: true,
        batch: { select: { endsAt: true, isActive: true } },
      },
    }),
    typeof params.isPremium === "boolean"
      ? Promise.resolve(null)
      : prisma.user.findUnique({
          where: { id: studentId },
          select: { isPremium: true, premiumExpiresAt: true },
        }),
  ]);

  const isPremium =
    typeof params.isPremium === "boolean"
      ? Boolean(appSettings?.premiumEnabled && params.isPremium)
      : isEffectivePremium(userRecord, Boolean(appSettings?.premiumEnabled));

  const classIds = enrollments.map((e) => e.classId);
  const activeClassIdSet = new Set(
    enrollments.filter((e) => !isEnrollmentExpired(e, now)).map((e) => e.classId)
  );

  const rawExams = await prisma.exam.findMany({
    where: {
      deletedAt: null,
      status: { in: ["PUBLISHED", "CLOSED"] },
      OR: [
        ...(classIds.length > 0
          ? [{ allowedClasses: { some: { classId: { in: classIds } } } }]
          : []),
        { allowedStudents: { some: { studentId } } },
        { id: currentExamId },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      shareCode: true,
      durationMinutes: true,
      maxAttempts: true,
      revealMode: true,
      openAt: true,
      closeAt: true,
      status: true,
      allowedClasses: { select: { classId: true } },
      allowedStudents: { where: { studentId }, select: { studentId: true } },
      _count: { select: { questions: true } },
      attempts: {
        where: { studentId, deletedAt: null },
        orderBy: { attemptNumber: "desc" },
        select: {
          id: true,
          status: true,
          startedAt: true,
          expiresAt: true,
        },
      },
    },
  });

  if (rawExams.length === 0) {
    return { courseExams: [], currentExamSummary: null };
  }

  const examIds = rawExams.map((e) => e.id);
  const sortedExamIds = Array.from(new Set(examIds)).sort();

  const [extraAttemptsMap, examMetaById] = await Promise.all([
    getStudentExtraAttemptsMap(studentId, examIds, prisma, now),
    getCachedExamsSkillAndUnitMeta(sortedExamIds),
  ]);

  const summaries: StudentSkillNavExamSummary[] = rawExams.map((exam) => {
    const normalizedAttempts = exam.attempts.map((att) =>
      isAttemptHardExpired(att, now)
        ? { ...att, status: "AUTO_SUBMITTED" as const }
        : att
    );
    const extraAttempts = extraAttemptsMap.get(exam.id) ?? 0;
    const daily = summarizeDailyAttempts({
      attempts: normalizedAttempts,
      baseMaxAttempts: exam.maxAttempts,
      extraAttempts,
      isPremium,
      freeDailyMaxAttempts: appSettings?.freeStudentDailyMaxAttempts,
      premiumDailyMaxAttempts: appSettings?.premiumStudentDailyMaxAttempts,
      now,
    });
    const assignedClassIds = exam.allowedClasses.map((ac) => ac.classId);
    const hasActiveClass = assignedClassIds.some((cid) =>
      activeClassIdSet.has(cid)
    );
    const isDirect = exam.allowedStudents.length > 0;
    const isBatchExpired =
      !isDirect && !hasActiveClass && assignedClassIds.length > 0;

    const submittedCount = normalizedAttempts.filter(
      (a) => a.status !== "IN_PROGRESS"
    ).length;
    const active = normalizedAttempts.find((a) => a.status === "IN_PROGRESS");
    const isUpcoming = Boolean(exam.openAt && now < exam.openAt);
    const isClosedByTime = Boolean(exam.closeAt && now >= exam.closeAt);
    const isClosed = exam.status === "CLOSED" || isClosedByTime;
    const exhausted = daily.exhaustedToday;

    let group: "OPEN" | "UPCOMING" | "COMPLETED" | "CLOSED" = "OPEN";
    if (isBatchExpired) group = submittedCount > 0 ? "COMPLETED" : "CLOSED";
    else if (isUpcoming && !isClosed) group = "UPCOMING";
    else if (isClosed) group = submittedCount > 0 ? "COMPLETED" : "CLOSED";
    else if (exhausted) group = "COMPLETED";
    else group = "OPEN";

    return {
      id: exam.id,
      title: exam.title,
      shareCode: exam.shareCode,
      group,
      isBatchExpired,
      questionCount: exam._count.questions,
      questionCountsByType: examMetaById[exam.id]?.countsByType ?? {},
      unitSummaries: examMetaById[exam.id]?.unitSummaries ?? [],
      activeAttemptId: active?.id ?? null,
      submittedCount,
      maxAttempts: daily.dailyMaxAttempts,
      dailyMaxAttempts: daily.dailyMaxAttempts,
      attemptsUsedToday: daily.usedToday,
      remainingAttemptsToday: daily.remainingToday,
      dailyResetAt: daily.nextDayStartUtc.toISOString(),
      overLimitToday: daily.overLimitToday,
      durationMinutes: exam.durationMinutes,
      revealMode: exam.revealMode,
      assignedClassIds,
      canStart:
        !isBatchExpired &&
        group === "OPEN" &&
        exam._count.questions > 0 &&
        (Boolean(active) || daily.remainingToday > 0),
    };
  });

  const currentExamSummary =
    summaries.find((e) => e.id === currentExamId) ?? null;
  const courseExams = scopeSkillNavSummariesForCurrentExam(
    summaries,
    currentExamId
  );
  return { courseExams, currentExamSummary };
}
