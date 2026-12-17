import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/session";
import {
  buildStudentProgressSummary,
  getEffectiveStreak,
  getLeaderboardData,
} from "@/lib/gamification";
import { buildAvatarShopState } from "@/lib/avatar-shop-server";
import { Navbar } from "@/components/Navbar";
import { StudentProfileClient } from "@/components/StudentProfileClient";
import { PremiumBadge } from "@/components/PremiumBadge";

export async function UnifiedProfileView() {
  const user = await requireUser();
  const isStudent = user.role === "STUDENT";

  const [dbUser, shopState, progress, leaderboard, awards, recentAttempts, managedExamsCount] =
    await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: {
          id: true,
          fullName: true,
          username: true,
          email: true,
          reduceMotion: true,
          role: true,
          isPremium: true,
          gender: true,
          avatarUrl: true,
          currentStreak: true,
          longestStreak: true,
          lastStudyDate: true,
          enrollments: {
            select: { class: { select: { code: true } } },
          },
        },
      }),
      buildAvatarShopState(user.id),
      isStudent
        ? buildStudentProgressSummary(user.id)
        : Promise.resolve({
            todayDiligencePoints: 0,
            totalDiligencePoints: 0,
            completedAttemptsCount: 0,
          }),
      isStudent
        ? getLeaderboardData({ period: "month", currentUserId: user.id })
        : Promise.resolve({ mine: null }),
      isStudent
        ? prisma.monthlyAward.findMany({
            where: { userId: user.id },
            orderBy: { monthKey: "desc" },
          })
        : Promise.resolve([]),
      isStudent
        ? prisma.attempt.findMany({
            where: {
              studentId: user.id,
              deletedAt: null,
              status: { not: "IN_PROGRESS" },
            },
            orderBy: { submittedAt: "desc" },
            take: 15,
            include: {
              exam: { select: { id: true, title: true, language: true } },
            },
          })
        : Promise.resolve([]),
      !isStudent
        ? prisma.exam.count({ where: { creatorId: user.id } })
        : Promise.resolve(0),
    ]);

  return (
    <div
      className={`min-h-screen flex flex-col ${
        dbUser.isPremium
          ? "fbu-premium-page-bg fbu-premium-starry-snow"
          : "bg-slate-50"
      }`}
    >
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">
              {isStudent
                ? "Trang cá nhân & Nhân vật sinh viên"
                : dbUser.role === "TEACHER"
                ? "Trang cá nhân & Nhân vật Giảng viên"
                : "Trang cá nhân & Nhân vật Quản trị viên"}
            </h1>
            {dbUser.isPremium && <PremiumBadge size="md" />}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Chỉnh sửa thông tin cá nhân, chọn giới tính &amp; trang trí nhân vật hoạt họa bằng Xu Chăm tích lũy (hoàn toàn miễn phí, không thu tiền).
          </p>
        </div>

        <StudentProfileClient
          user={{
            id: dbUser.id,
            fullName: dbUser.fullName,
            username: dbUser.username,
            email: dbUser.email,
            reduceMotion: dbUser.reduceMotion,
            role: dbUser.role,
            isPremium: dbUser.isPremium,
            gender: dbUser.gender,
            avatarUrl: dbUser.avatarUrl,
            currentStreak: getEffectiveStreak(
              dbUser.currentStreak,
              dbUser.lastStudyDate
            ),
            longestStreak: dbUser.longestStreak,
            classes: dbUser.enrollments.map((e) => e.class.code),
          }}
          initialShop={shopState}
          managedExamsCount={managedExamsCount}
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
            submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
            score:
              a.essayGradingStatus &&
              a.essayGradingStatus !== "TEACHER_FINALIZED"
                ? null
                : a.score,
            waitingEssayFinalization:
              Boolean(a.essayGradingStatus) &&
              a.essayGradingStatus !== "TEACHER_FINALIZED",
          }))}
        />
      </main>
    </div>
  );
}
