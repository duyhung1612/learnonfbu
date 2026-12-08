import { prisma } from "@/lib/db/prisma";
import { finalizeAttempt } from "@/lib/attempt-service";
import { resolveExamCoverUrl } from "@/lib/exam-cover";
import {
  getStudentExtraAttemptsMap,
  isEnrollmentExpired,
} from "@/lib/batch-access";
import {
  resolveStudentTodoBucket,
  type StudentTodoBucket,
} from "@/lib/exam-meta";
import type { StudentExamCardData } from "@/components/StudentExamCard";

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
}

export async function loadStudentClassesAndExams(params: {
  studentId: string;
  language?: string;
}): Promise<{
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
}> {
  const { studentId, language } = params;

  const enrollments = await prisma.classEnrollment.findMany({
    where: { studentId },
    orderBy: { class: { code: "asc" } },
    select: {
      classId: true,
      studentOrder: true,
      expiresAt: true,
      batch: { select: { name: true, endsAt: true, isActive: true } },
      class: {
        select: {
          id: true,
          code: true,
          name: true,
          maxCapacity: true,
          teacher: { select: { fullName: true } },
          enrollments: {
            where: {
              student: {
                role: "STUDENT",
                status: "ACTIVE",
                isTestAccount: false,
              },
            },
            select: { studentId: true },
          },
        },
      },
    },
  });

  const now = new Date();
  const classIds = enrollments.map((e) => e.classId);
  const activeClassIdSet = new Set(
    enrollments.filter((e) => !isEnrollmentExpired(e, now)).map((e) => e.classId)
  );
  const classStudentSetByClassId = new Map<string, Set<string>>();
  const classes: StudentEnrolledClassInfo[] = enrollments.map((e) => {
    const memberIds = new Set(e.class.enrollments.map((m) => m.studentId));
    classStudentSetByClassId.set(e.classId, memberIds);
    const expired = isEnrollmentExpired(e, now);
    const resolvedExpiresAt = e.expiresAt ?? e.batch?.endsAt ?? null;
    return {
      classId: e.classId,
      code: e.class.code,
      name: e.class.name,
      maxCapacity: e.class.maxCapacity,
      teacherName: e.class.teacher?.fullName ?? null,
      studentOrder: e.studentOrder,
      totalActiveStudents: memberIds.size,
      batchName: e.batch?.name ?? null,
      expiresAt: resolvedExpiresAt ? resolvedExpiresAt.toISOString() : null,
      isExpired: expired,
    };
  });

  const rawExams = await prisma.exam.findMany({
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
      creator: { select: { fullName: true } },
      allowedClasses: {
        select: { class: { select: { id: true, code: true, name: true } } },
      },
      allowedStudents: {
        where: { studentId },
        select: { studentId: true },
      },
      _count: { select: { questions: true } },
      attempts: {
        where: { studentId },
        orderBy: { attemptNumber: "desc" },
      },
    },
  });

  const allEnrolledStudentIds = Array.from(
    new Set(
      enrollments.flatMap((e) =>
        e.class.enrollments.map((m) => m.studentId)
      )
    )
  );
  const examIds = rawExams.map((e) => e.id);

  const [classmateAttempts, extraAttemptsMap] = await Promise.all([
    examIds.length > 0 && allEnrolledStudentIds.length > 0
      ? prisma.attempt.findMany({
          where: {
            examId: { in: examIds },
            studentId: { in: allEnrolledStudentIds },
            status: { not: "IN_PROGRESS" },
          },
          select: { examId: true, studentId: true },
        })
      : Promise.resolve([]),
    getStudentExtraAttemptsMap(studentId, examIds),
  ]);

  const completedStudentsByExamId = new Map<string, Set<string>>();
  for (const row of classmateAttempts) {
    let set = completedStudentsByExamId.get(row.examId);
    if (!set) {
      set = new Set<string>();
      completedStudentsByExamId.set(row.examId, set);
    }
    set.add(row.studentId);
  }

  const exams = await Promise.all(
    rawExams.map(async (exam): Promise<NormalizedStudentExamItem> => {
      const attempts = await Promise.all(
        exam.attempts.map(async (att) => {
          if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
            const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
            return fin ?? att;
          }
          return att;
        })
      );

      const extraAttempts = extraAttemptsMap.get(exam.id) ?? 0;
      const effectiveMaxAttempts = exam.maxAttempts + extraAttempts;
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
      const exhausted =
        submitted.length >= effectiveMaxAttempts && !active;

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
      const matchingEnrolledClassIds = assignedClassIds.filter((cid) =>
        classStudentSetByClassId.has(cid)
      );
      const peerSet = new Set<string>();
      for (const cid of matchingEnrolledClassIds.length > 0
        ? matchingEnrolledClassIds
        : classIds) {
        const members = classStudentSetByClassId.get(cid);
        if (members) {
          for (const sid of members) peerSet.add(sid);
        }
      }
      const completedAll = completedStudentsByExamId.get(exam.id);
      let classCompletedCount = 0;
      if (completedAll) {
        for (const sid of peerSet) {
          if (completedAll.has(sid)) classCompletedCount++;
        }
      }

      return {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        language: exam.language,
        description: exam.description,
        coverImageUrl: resolveExamCoverUrl({
          coverImageUrl: exam.coverImageUrl,
          title: exam.title,
          subject: exam.subject,
          revealMode: exam.revealMode,
          isMiniTest: exam.isMiniTest,
        }),
        shareCode: exam.shareCode,
        creatorName: exam.creator.fullName,
        durationMinutes: exam.durationMinutes,
        maxAttempts: effectiveMaxAttempts,
        extraAttempts,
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
        classTotalStudents: peerSet.size,
        classCompletedCount,
        todoBucket,
        group,
        assignedClassIds,
        assignedDirectly: exam.allowedStudents.length > 0,
      };
    })
  );

  return { classes, exams };
}
