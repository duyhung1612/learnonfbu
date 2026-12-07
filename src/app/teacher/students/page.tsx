import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import {
  TeacherStudentStats,
  TeacherStudentsClient,
} from "@/components/TeacherStudentsClient";
import { mapAndSortClassStudents } from "@/lib/class-service";

export const dynamic = "force-dynamic";

export default async function TeacherStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ classId?: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";
  const resolvedSearchParams = await searchParams;

  const [classes, unenrolledRaw, submittedAttempts] = await Promise.all([
    prisma.class.findMany({
      orderBy: { code: "asc" },
      include: {
        teacher: { select: { fullName: true, username: true } },
        enrollments: {
          select: {
            studentOrder: true,
            student: {
              select: {
                id: true,
                fullName: true,
                username: true,
                status: true,
                role: true,
              },
            },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: {
        role: "STUDENT",
        enrollments: { none: {} },
      },
      orderBy: { username: "asc" },
      select: {
        id: true,
        fullName: true,
        username: true,
        status: true,
      },
    }),
    prisma.attempt.findMany({
      where: {
        status: { not: "IN_PROGRESS" },
        ...(isAdmin
          ? {}
          : {
              exam: {
                OR: [
                  { creatorId: user.id },
                  { collaborators: { some: { teacherId: user.id } } },
                ],
              },
            }),
      },
      select: {
        studentId: true,
        score: true,
        submittedAt: true,
      },
    }),
  ]);

  const rawAgg = new Map<
    string,
    {
      attemptCount: number;
      scoredCount: number;
      scoreSum: number;
      bestScore: number | null;
      lastSubmittedAt: Date | null;
    }
  >();

  for (const a of submittedAttempts) {
    const cur = rawAgg.get(a.studentId) || {
      attemptCount: 0,
      scoredCount: 0,
      scoreSum: 0,
      bestScore: null,
      lastSubmittedAt: null,
    };
    cur.attemptCount += 1;
    if (a.score !== null) {
      cur.scoredCount += 1;
      cur.scoreSum += a.score;
      cur.bestScore =
        cur.bestScore === null ? a.score : Math.max(cur.bestScore, a.score);
    }
    if (
      a.submittedAt &&
      (!cur.lastSubmittedAt || a.submittedAt > cur.lastSubmittedAt)
    ) {
      cur.lastSubmittedAt = a.submittedAt;
    }
    rawAgg.set(a.studentId, cur);
  }

  const statsMap = new Map<string, TeacherStudentStats>();
  for (const [studentId, agg] of rawAgg.entries()) {
    statsMap.set(studentId, {
      attemptCount: agg.attemptCount,
      avgScore:
        agg.scoredCount > 0
          ? Number((agg.scoreSum / agg.scoredCount).toFixed(2))
          : null,
      bestScore:
        agg.bestScore !== null ? Number(agg.bestScore.toFixed(2)) : null,
      lastSubmittedAt: agg.lastSubmittedAt
        ? agg.lastSubmittedAt.toISOString()
        : null,
    });
  }

  const emptyStats: TeacherStudentStats = {
    attemptCount: 0,
    avgScore: null,
    bestScore: null,
    lastSubmittedAt: null,
  };

  const formattedClasses = classes.map((cls) => ({
    id: cls.id,
    code: cls.code,
    name: cls.name,
    teacherId: cls.teacherId,
    maxCapacity: cls.maxCapacity,
    isOpen: cls.isOpen,
    teacher: cls.teacher,
    students: mapAndSortClassStudents(cls.enrollments).map((st) => ({
      ...st,
      stats: statsMap.get(st.id) || emptyStats,
    })),
  }));

  const formattedUnenrolled = unenrolledRaw.map((st) => ({
    ...st,
    studentOrder: null,
    stats: statsMap.get(st.id) || emptyStats,
  }));

  const requestedClassId = resolvedSearchParams.classId;
  const initialSelectedClassIds =
    requestedClassId &&
    formattedClasses.some((cls) => cls.id === requestedClassId)
      ? [requestedClassId]
      : formattedClasses.map((cls) => cls.id);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Danh sách học sinh theo lớp
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi tổng hợp kết quả học tập, duyệt đăng ký chờ, chuyển lớp, quản lý STT và khóa/mở tài khoản sinh viên.
          </p>
        </div>

        <TeacherStudentsClient
          initialClasses={formattedClasses}
          initialUnenrolledStudents={formattedUnenrolled}
          initialSelectedClassIds={initialSelectedClassIds}
          currentUserId={user.id}
          isAdmin={user.role === "ADMIN"}
        />
      </main>
    </div>
  );
}
