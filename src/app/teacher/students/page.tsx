import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import {
  TeacherStudentStats,
  TeacherStudentsClient,
} from "@/components/TeacherStudentsClient";
import { mapAndSortClassStudents } from "@/lib/class-service";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Danh sách Học sinh",
  description: "Theo dõi hồ sơ học sinh, lịch sử làm bài và tiến độ theo lớp.",
  canonicalPath: "/teacher/students",
  noIndex: true,
});

export default async function TeacherStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ classId?: string }>;
}) {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const isAdmin = user.role === "ADMIN";
  const resolvedSearchParams = await searchParams;

  const [classes, unenrolledRaw, submittedAttempts, testAccountsRaw] = await Promise.all([
    prisma.class.findMany({
      where: isAdmin ? undefined : { teacherId: user.id },
      orderBy: { code: "asc" },
      include: {
        teacher: { select: { fullName: true, username: true } },
        enrollments: {
          where: { student: { isTestAccount: false } },
          select: {
            studentOrder: true,
            student: {
              select: {
                id: true,
                fullName: true,
                username: true,
                status: true,
                role: true,
                isTestAccount: true,
              },
            },
          },
        },
      },
    }),
    isAdmin
      ? prisma.user.findMany({
          where: {
            role: "STUDENT",
            isTestAccount: false,
            enrollments: { none: {} },
          },
          orderBy: { username: "asc" },
          select: {
            id: true,
            fullName: true,
            username: true,
            status: true,
          },
        })
      : Promise.resolve([]),
    prisma.attempt.findMany({
      where: {
        deletedAt: null,
        status: { not: "IN_PROGRESS" },
        student: { isTestAccount: false },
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
        examId: true,
        score: true,
        essayGradingStatus: true,
        submittedAt: true,
      },
    }),
    prisma.user.findMany({
      where: { role: "STUDENT", isTestAccount: true },
      orderBy: { username: "asc" },
      select: {
        username: true,
        fullName: true,
        _count: { select: { attempts: { where: { deletedAt: null } } } },
      },
    }),
  ]);

  const rawAgg = new Map<
    string,
    {
      attemptCount: number;
      bestByExam: Map<string, number>;
      bestScore: number | null;
      lastSubmittedAt: Date | null;
    }
  >();

  for (const a of submittedAttempts) {
    const cur = rawAgg.get(a.studentId) || {
      attemptCount: 0,
      bestByExam: new Map<string, number>(),
      bestScore: null,
      lastSubmittedAt: null,
    };
    cur.attemptCount += 1;
    const isFinalized =
      !a.essayGradingStatus || a.essayGradingStatus === "TEACHER_FINALIZED";
    if (isFinalized && a.score !== null) {
      const prevExamBest = cur.bestByExam.get(a.examId);
      if (prevExamBest === undefined || a.score > prevExamBest) {
        cur.bestByExam.set(a.examId, a.score);
      }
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
    const examScores = Array.from(agg.bestByExam.values());
    statsMap.set(studentId, {
      attemptCount: agg.attemptCount,
      avgScore:
        examScores.length > 0
          ? Number(
              (
                examScores.reduce((sum, s) => sum + s, 0) / examScores.length
              ).toFixed(2)
            )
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
          {testAccountsRaw.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              Lưu ý thống kê: Hiện có{" "}
              <strong>{testAccountsRaw.length} tài khoản Test</strong> (
              {testAccountsRaw
                .map(
                  (t) =>
                    `${t.username} · ${t.fullName}: ${t._count.attempts} lượt làm thử`
                )
                .join("; ")}
              ) đang bật cờ ẩn khỏi danh sách lớp và điểm chung (quản lý cờ tại{" "}
              <code>/admin/users</code>).
            </div>
          )}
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
