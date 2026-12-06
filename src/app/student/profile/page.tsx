import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import {
  buildStudentProgressSummary,
  getLeaderboardData,
} from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import { StudentProfileClient } from "@/components/StudentProfileClient";

export const dynamic = "force-dynamic";

export default async function StudentProfilePage() {
  const user = await requireRole(["STUDENT"]);

  const [dbUser, progress, leaderboard, awards, recentAttempts] =
    await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: {
          id: true,
          fullName: true,
          username: true,
          avatarUrl: true,
          currentStreak: true,
          longestStreak: true,
          enrollments: {
            select: { class: { select: { code: true } } },
          },
        },
      }),
      buildStudentProgressSummary(user.id),
      getLeaderboardData({ period: "month", currentUserId: user.id }),
      prisma.monthlyAward.findMany({
        where: { userId: user.id },
        orderBy: { monthKey: "desc" },
      }),
      prisma.attempt.findMany({
        where: { studentId: user.id, status: { not: "IN_PROGRESS" } },
        orderBy: { submittedAt: "desc" },
        take: 15,
        include: {
          exam: { select: { id: true, title: true, language: true } },
        },
      }),
    ]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Trang cá nhân sinh viên
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Chỉnh sửa họ tên, MSSV, mật khẩu, ảnh đại diện và theo dõi chuỗi ngày học, Điểm Chăm cùng thành tích cá nhân.
          </p>
        </div>

        <StudentProfileClient
          user={{
            id: dbUser.id,
            fullName: dbUser.fullName,
            username: dbUser.username,
            avatarUrl: dbUser.avatarUrl,
            currentStreak: dbUser.currentStreak,
            longestStreak: dbUser.longestStreak,
            classes: dbUser.enrollments.map((e) => e.class.code),
          }}
          progress={{
            todayDiligencePoints: progress.todayDiligencePoints,
            totalDiligencePoints: progress.totalDiligencePoints,
            completedAttemptsCount: progress.completedAttemptsCount,
          }}
          myRank={leaderboard.mine?.rank ?? null}
          awards={awards}
          recentAttempts={recentAttempts.map((a) => ({
            id: a.id,
            examId: a.examId,
            examTitle: a.exam.title,
            language: a.exam.language,
            submittedAt: a.submittedAt?.toISOString() ?? null,
            score: a.score,
            waitingEssayFinalization: Boolean(
              a.essayGradingStatus && a.essayGradingStatus !== "TEACHER_FINALIZED"
            ),
          }))}
        />
      </main>
    </div>
  );
}
