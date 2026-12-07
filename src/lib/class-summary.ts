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
  completedExamsCount: number;
  assignedExamsCount: number;
  examAvgScore: number | null;
  currentStreak: number;
  points7d: number;
  breakdown: {
    practice: number;
    exam: number;
    review: number;
    onTime: number;
    bug: number;
    total: number;
  };
  rank: number;
}

export async function buildTeacherClassSummary(params: {
  classId?: string;
  period: "week" | "month" | "all";
}) {
  const todayKey = getTodayVietnamDateKey();
  const monthKey = todayKey.slice(0, 7);
  const sevenDaysAgoKey = shiftVietnamDateKey(todayKey, -6);

  const [classes, students, assignedExams, attempts, logs] =
    await Promise.all([
      prisma.class.findMany({
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true },
      }),
      prisma.user.findMany({
        where: {
          role: "STUDENT",
          status: "ACTIVE",
          ...(params.classId
            ? { enrollments: { some: { classId: params.classId } } }
            : {}),
        },
        select: {
          id: true,
          username: true,
          fullName: true,
          currentStreak: true,
          lastStudyDate: true,
          enrollments: {
            select: { classId: true, class: { select: { code: true } } },
          },
        },
      }),
      prisma.exam.findMany({
        where: {
          status: { in: ["PUBLISHED", "CLOSED"] },
          ...(params.classId
            ? { allowedClasses: { some: { classId: params.classId } } }
            : {}),
        },
        select: {
          id: true,
          allowedClasses: { select: { classId: true } },
          allowedStudents: { select: { studentId: true } },
        },
      }),
      prisma.attempt.findMany({
        where: { status: { not: "IN_PROGRESS" } },
        select: {
          studentId: true,
          examId: true,
          score: true,
          essayGradingStatus: true,
        },
      }),
      prisma.diligenceLog.findMany({
        where:
          params.period === "week"
            ? { dateKey: { gte: sevenDaysAgoKey, lte: todayKey } }
            : params.period === "month"
            ? { monthKey }
            : undefined,
        select: { userId: true, source: true, points: true },
      }),
    ]);

  const pointsMap = new Map<
    string,
    {
      practice: number;
      exam: number;
      review: number;
      onTime: number;
      bug: number;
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
      total: 0,
    };
    cur.total += log.points;
    if (log.source === "PRACTICE") cur.practice += log.points;
    else if (log.source === "EXAM") cur.exam += log.points;
    else if (log.source === "REVIEW") cur.review += log.points;
    else if (log.source === "ON_TIME") cur.onTime += log.points;
    else if (log.source === "BUG_REPORT") cur.bug += log.points;
    pointsMap.set(log.userId, cur);
  }

  const doneExamsByStudent = new Map<string, Set<string>>();
  const bestScoreByStudentExam = new Map<string, Map<string, number>>();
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

    if (typeof att.score === "number" && Number.isFinite(att.score)) {
      let scoreMap = bestScoreByStudentExam.get(att.studentId);
      if (!scoreMap) {
        scoreMap = new Map();
        bestScoreByStudentExam.set(att.studentId, scoreMap);
      }
      const prev = scoreMap.get(att.examId);
      if (prev === undefined || att.score > prev) {
        scoreMap.set(att.examId, att.score);
      }
    }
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

    const studentBestMap = bestScoreByStudentExam.get(s.id);
    const scoreValues: number[] = [];
    if (studentBestMap) {
      for (const [eid, sc] of studentBestMap.entries()) {
        if (!params.classId || assignedSet.has(eid)) {
          scoreValues.push(sc);
        }
      }
    }
    const examAvgScore =
      scoreValues.length > 0
        ? Math.round(
            (scoreValues.reduce((acc, v) => acc + v, 0) / scoreValues.length) *
              100
          ) / 100
        : null;

    const br = pointsMap.get(s.id) || {
      practice: 0,
      exam: 0,
      review: 0,
      onTime: 0,
      bug: 0,
      total: 0,
    };

    const completedExamsCount = params.classId ? doneInScope : doneSet.size;
    const assignedExamsCount = params.classId
      ? assignedSet.size
      : Math.max(assignedSet.size, doneSet.size);

    return {
      userId: s.id,
      username: s.username,
      fullName: s.fullName,
      classes: s.enrollments.map((e) => e.class.code),
      completedExamsCount,
      assignedExamsCount,
      examAvgScore,
      currentStreak: getEffectiveStreak(s.currentStreak, s.lastStudyDate, todayKey),
      points7d: br.total,
      breakdown: br,
    };
  });

  const sorted: ClassSummaryStudentRow[] = rowsRaw
    .sort((a, b) => {
      if (b.breakdown.total !== a.breakdown.total) {
        return b.breakdown.total - a.breakdown.total;
      }
      if (b.completedExamsCount !== a.completedExamsCount) {
        return b.completedExamsCount - a.completedExamsCount;
      }
      if ((b.examAvgScore ?? -1) !== (a.examAvgScore ?? -1)) {
        return (b.examAvgScore ?? -1) - (a.examAvgScore ?? -1);
      }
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
        b.completedExamsCount - a.completedExamsCount ||
        (b.examAvgScore ?? -1) - (a.examAvgScore ?? -1) ||
        b.currentStreak - a.currentStreak
    )
    .slice(0, 3);

  return {
    classes,
    totalAssignedExams: assignedExams.length,
    totalClassPoints,
    avgPoints,
    activeWithPoints,
    totalStudents: sorted.length,
    hardestWorking7d: hardestWorking,
    students: sorted,
  };
}
