import { prisma } from "@/lib/db/prisma";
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

  const [classes, students, assignedExams, attempts, logs, logs7d] =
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
        select: { studentId: true, examId: true },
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
      prisma.diligenceLog.findMany({
        where: { dateKey: { gte: sevenDaysAgoKey, lte: todayKey } },
        select: { userId: true, points: true },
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

  const points7dMap = new Map<string, number>();
  for (const l of logs7d) {
    points7dMap.set(l.userId, (points7dMap.get(l.userId) || 0) + l.points);
  }

  const doneExamsByStudent = new Map<string, Set<string>>();
  for (const att of attempts) {
    let set = doneExamsByStudent.get(att.studentId);
    if (!set) {
      set = new Set();
      doneExamsByStudent.set(att.studentId, set);
    }
    set.add(att.examId);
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

    const br = pointsMap.get(s.id) || {
      practice: 0,
      exam: 0,
      review: 0,
      onTime: 0,
      bug: 0,
      total: 0,
    };

    return {
      userId: s.id,
      username: s.username,
      fullName: s.fullName,
      classes: s.enrollments.map((e) => e.class.code),
      completedExamsCount: doneInScope,
      assignedExamsCount: assignedSet.size,
      currentStreak: s.currentStreak,
      points7d: points7dMap.get(s.id) || 0,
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
      return a.username.localeCompare(b.username);
    })
    .map((r, idx) => ({ ...r, rank: idx + 1 }));

  const totalClassPoints = sorted.reduce((sum, r) => sum + r.breakdown.total, 0);
  const activeWithPoints = sorted.filter((r) => r.breakdown.total > 0).length;
  const avgPoints =
    sorted.length > 0 ? Math.round((totalClassPoints / sorted.length) * 10) / 10 : 0;

  const hardestWorking7d = [...sorted]
    .sort((a, b) => b.points7d - a.points7d || b.currentStreak - a.currentStreak)
    .slice(0, 3);

  return {
    classes,
    totalAssignedExams: assignedExams.length,
    totalClassPoints,
    avgPoints,
    activeWithPoints,
    totalStudents: sorted.length,
    hardestWorking7d,
    students: sorted,
  };
}
