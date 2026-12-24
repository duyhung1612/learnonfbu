import { prisma } from "@/lib/db/prisma";
import { getEffectiveStreak } from "./gamification";
import {
  getTodayVietnamDateKey,
  shiftVietnamDateKey,
} from "./dashboard-analytics";

export interface ClassSummaryStudentRow {
  userId: string;
  username: string;
  fullName: string;
  classes: string[];
  classIds: string[];
  completedExamsCount: number;
  assignedExamsCount: number;
  submittedAttemptsCount: number;
  accuracyPercent: number;
  examAvgScore: number | null;
  currentStreak: number;
  points7d: number;
  breakdown: {
    practice: number;
    exam: number;
    review: number;
    onTime: number;
    bug: number;
    bonus: number;
    total: number;
  };
  rank: number;
}

export interface ClassSummaryScopeInfo {
  kind: "all_system" | "teacher_managed" | "single_class" | "invalid_class";
  classCount: number;
  classCode: string | null;
  className: string | null;
  unassignedStudentsCount: number;
}

export async function buildTeacherClassSummary(params: {
  classId?: string;
  teacherId?: string;
  period: "week" | "month" | "all";
}) {
  const todayKey = getTodayVietnamDateKey();
  const monthKey = todayKey.slice(0, 7);
  const sevenDaysAgoKey = shiftVietnamDateKey(todayKey, -6);

  const classes = await prisma.class.findMany({
    where: params.teacherId ? { teacherId: params.teacherId } : undefined,
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  });

  const matchedClass = params.classId
    ? classes.find((c) => c.id === params.classId) ?? null
    : null;

  if (params.classId && !matchedClass) {
    return {
      classes,
      scope: {
        kind: "invalid_class",
        classCount: 0,
        classCode: null,
        className: null,
        unassignedStudentsCount: 0,
      } satisfies ClassSummaryScopeInfo,
      totalAssignedExams: 0,
      totalClassPoints: 0,
      avgPoints: 0,
      activeWithPoints: 0,
      totalStudents: 0,
      hardestWorking7d: [] as ClassSummaryStudentRow[],
      students: [] as ClassSummaryStudentRow[],
    };
  }

  const [students, assignedExams] = await Promise.all([
    prisma.user.findMany({
      where: {
        role: "STUDENT",
        status: "ACTIVE",
        isTestAccount: false,
        ...(params.classId || params.teacherId
          ? {
              enrollments: {
                some: {
                  approvalStatus: "APPROVED",
                  ...(params.classId ? { classId: params.classId } : {}),
                  ...(params.teacherId
                    ? { class: { teacherId: params.teacherId } }
                    : {}),
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        currentStreak: true,
        lastStudyDate: true,
        enrollments: {
          where: {
            approvalStatus: "APPROVED",
            ...(params.teacherId ? { class: { teacherId: params.teacherId } } : {}),
          },
          select: { classId: true, class: { select: { code: true } } },
        },
      },
    }),
    prisma.exam.findMany({
      where: {
        deletedAt: null,
        status: { in: ["PUBLISHED", "CLOSED"] },
        ...(params.classId || params.teacherId
          ? {
              allowedClasses: {
                some: {
                  ...(params.classId ? { classId: params.classId } : {}),
                  ...(params.teacherId
                    ? { class: { teacherId: params.teacherId } }
                    : {}),
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        allowedClasses: { select: { classId: true } },
        allowedStudents: { select: { studentId: true } },
      },
    }),
  ]);

  const studentIds = students.map((s) => s.id);
  const assignedExamIds = assignedExams.map((ex) => ex.id);
  const isScoped = Boolean(params.classId || params.teacherId);
  const [attempts, logs] =
    studentIds.length > 0
      ? await Promise.all([
          assignedExamIds.length === 0
            ? Promise.resolve([])
            : prisma.attempt.findMany({
                where: {
                  deletedAt: null,
                  status: { not: "IN_PROGRESS" },
                  studentId: { in: studentIds },
                  examId: { in: assignedExamIds },
                },
                select: {
                  studentId: true,
                  examId: true,
                  score: true,
                  correctCount: true,
                  totalQuestions: true,
                  essayGradingStatus: true,
                },
              }),
          prisma.diligenceLog.findMany({
            where: {
              userId: { in: studentIds },
              ...(params.period === "week"
                ? { dateKey: { gte: sevenDaysAgoKey, lte: todayKey } }
                : params.period === "month"
                ? { monthKey }
                : {}),
            },
            select: { userId: true, source: true, points: true },
          }),
        ])
      : [[], []];

  const pointsMap = new Map<
    string,
    {
      practice: number;
      exam: number;
      review: number;
      onTime: number;
      bug: number;
      bonus: number;
      total: number;
    }
  >();

  for (const log of logs) {
    const cur = pointsMap.get(log.userId) || {
      practice: 0,
      exam: 0,
      review: 0,
      onTime: 0,
      bug: 0,
      bonus: 0,
      total: 0,
    };
    cur.total += log.points;
    if (log.source === "PRACTICE") cur.practice += log.points;
    else if (log.source === "EXAM") cur.exam += log.points;
    else if (log.source === "REVIEW") cur.review += log.points;
    else if (log.source === "ON_TIME") cur.onTime += log.points;
    else if (log.source === "BUG_REPORT") cur.bug += log.points;
    else if (log.source === "STREAK_BONUS") cur.bonus += log.points;
    pointsMap.set(log.userId, cur);
  }

  const doneExamsByStudent = new Map<string, Set<string>>();
  const finalizedAttemptsByStudent = new Map<
    string,
    Array<{
      examId: string;
      score: number | null;
      correctCount: number;
      totalQuestions: number;
    }>
  >();
  for (const att of attempts) {
    const isFinalized =
      !att.essayGradingStatus ||
      att.essayGradingStatus === "TEACHER_FINALIZED";
    if (!isFinalized) continue;

    let set = doneExamsByStudent.get(att.studentId);
    if (!set) {
      set = new Set();
      doneExamsByStudent.set(att.studentId, set);
    }
    set.add(att.examId);

    let list = finalizedAttemptsByStudent.get(att.studentId);
    if (!list) {
      list = [];
      finalizedAttemptsByStudent.set(att.studentId, list);
    }
    list.push({
      examId: att.examId,
      score: typeof att.score === "number" && Number.isFinite(att.score) ? att.score : null,
      correctCount: att.correctCount ?? 0,
      totalQuestions: att.totalQuestions ?? 0,
    });
  }

  const rowsRaw = students.map((s) => {
    const stuClassIds = new Set(s.enrollments.map((e) => e.classId));
    const stuAssigned = assignedExams.filter(
      (ex) =>
        ex.allowedClasses.some((ac) => stuClassIds.has(ac.classId)) ||
        ex.allowedStudents.some((as) => as.studentId === s.id)
    );
    const assignedSet = new Set(stuAssigned.map((ex) => ex.id));
    const doneSet = doneExamsByStudent.get(s.id) || new Set<string>();
    let doneInScope = 0;
    doneSet.forEach((eid) => {
      if (assignedSet.has(eid)) doneInScope++;
    });

    const rawAttempts = finalizedAttemptsByStudent.get(s.id) || [];
    const scopedAttempts =
      params.classId || params.teacherId
        ? rawAttempts.filter((a) => assignedSet.has(a.examId))
        : rawAttempts;
    const scoreValues = scopedAttempts
      .map((a) => a.score)
      .filter((v): v is number => v !== null);
    const examAvgScore =
      scoreValues.length > 0
        ? Math.round(
            (scoreValues.reduce((acc, v) => acc + v, 0) / scoreValues.length) *
              100
          ) / 100
        : null;
    const submittedAttemptsCount = scopedAttempts.length;
    const totalCorrect = scopedAttempts.reduce((acc, a) => acc + a.correctCount, 0);
    const totalQuestions = scopedAttempts.reduce((acc, a) => acc + a.totalQuestions, 0);
    const accuracyPercent =
      totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

    const br = pointsMap.get(s.id) || {
      practice: 0,
      exam: 0,
      review: 0,
      onTime: 0,
      bug: 0,
      bonus: 0,
      total: 0,
    };

    const completedExamsCount = isScoped ? doneInScope : doneSet.size;
    const assignedExamsCount = isScoped
      ? assignedSet.size
      : Math.max(assignedSet.size, doneSet.size);

    return {
      userId: s.id,
      username: s.username,
      fullName: s.fullName,
      classes: s.enrollments.map((e) => e.class.code),
      classIds: Array.from(stuClassIds),
      completedExamsCount,
      assignedExamsCount,
      submittedAttemptsCount,
      accuracyPercent,
      examAvgScore,
      currentStreak: getEffectiveStreak(s.currentStreak, s.lastStudyDate, todayKey),
      points7d: br.total,
      breakdown: br,
    };
  });

  const allowedClassIdSet = new Set(classes.map((c) => c.id));
  const sorted: ClassSummaryStudentRow[] = rowsRaw
    .filter((r) => {
      if (params.classId && !r.classIds.includes(params.classId)) return false;
      if (params.teacherId && !r.classIds.some((cid) => allowedClassIdSet.has(cid))) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (b.breakdown.total !== a.breakdown.total) {
        return b.breakdown.total - a.breakdown.total;
      }
      const aHas = a.examAvgScore !== null ? 1 : 0;
      const bHas = b.examAvgScore !== null ? 1 : 0;
      if (bHas !== aHas) return bHas - aHas;
      if ((b.examAvgScore ?? -1) !== (a.examAvgScore ?? -1)) {
        return (b.examAvgScore ?? -1) - (a.examAvgScore ?? -1);
      }
      if (b.submittedAttemptsCount !== a.submittedAttemptsCount) {
        return b.submittedAttemptsCount - a.submittedAttemptsCount;
      }
      if (b.accuracyPercent !== a.accuracyPercent) {
        return b.accuracyPercent - a.accuracyPercent;
      }
      if (b.currentStreak !== a.currentStreak) {
        return b.currentStreak - a.currentStreak;
      }
      const nameCmp = a.fullName.localeCompare(b.fullName, "vi");
      if (nameCmp !== 0) return nameCmp;
      return a.username.localeCompare(b.username);
    })
    .map((r, idx) => ({ ...r, rank: idx + 1 }));

  const totalClassPoints = sorted.reduce((sum, r) => sum + r.breakdown.total, 0);
  const activeWithPoints = sorted.filter((r) => r.breakdown.total > 0).length;
  const avgPoints =
    sorted.length > 0 ? Math.round((totalClassPoints / sorted.length) * 10) / 10 : 0;

  const hardestWorking = [...sorted]
    .filter((r) => r.breakdown.total > 0)
    .sort(
      (a, b) =>
        b.breakdown.total - a.breakdown.total ||
        b.submittedAttemptsCount - a.submittedAttemptsCount ||
        (b.examAvgScore ?? -1) - (a.examAvgScore ?? -1) ||
        b.currentStreak - a.currentStreak
    )
    .slice(0, 3);

  const unassignedStudentsCount = sorted.filter(
    (r) => r.classIds.length === 0
  ).length;
  const scope: ClassSummaryScopeInfo = {
    kind: matchedClass
      ? "single_class"
      : params.teacherId
      ? "teacher_managed"
      : "all_system",
    classCount: matchedClass ? 1 : classes.length,
    classCode: matchedClass?.code ?? null,
    className: matchedClass?.name ?? null,
    unassignedStudentsCount,
  };

  return {
    classes,
    scope,
    totalAssignedExams: assignedExams.length,
    totalClassPoints,
    avgPoints,
    activeWithPoints,
    totalStudents: sorted.length,
    hardestWorking7d: hardestWorking,
    students: sorted,
  };
}
