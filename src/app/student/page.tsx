import Link from "next/link";
import { AlertCircle, Crown, Flame, KeyRound, RotateCcw, Sprout } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings";
import { getTodayVietnamDateKey } from "@/lib/dashboard-analytics";
import {
  buildVisibleReviewCardWhere,
  getEffectiveStreak,
} from "@/lib/gamification";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import { StudentHomeClient } from "@/components/StudentHomeClient";
import { AvatarCharacter, StyledUserName } from "@/components/AvatarCharacter";
import { PremiumBenefitsCard } from "@/components/PremiumBenefitsCard";
import { resolveEffectiveEquippedCharacter } from "@/lib/avatar-shop";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Không gian Sinh viên",
  description: "Danh sách bài kiểm tra, chuỗi ngày và tiến độ học tiếng Anh FBU.",
  canonicalPath: "/student",
  noIndex: true,
});

export default async function StudentHomePage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const [user, resolvedSearch] = await Promise.all([
    requireRole(["STUDENT"]),
    searchParams,
  ]);
  const selectedLang = resolvedSearch.lang?.trim() || "";
  const todayKey = getTodayVietnamDateKey();

  const [catalogData, todayPtsAgg, dueReviewCount, streakUser] =
    await Promise.all([
      loadStudentClassesAndExams({
        studentId: user.id,
        language: selectedLang || undefined,
        isPremium: user.isPremium,
      }),
      prisma.diligenceLog.aggregate({
        where: { userId: user.id, dateKey: todayKey },
        _sum: { points: true },
      }),
      prisma.reviewCard.count({
        where: {
          ...buildVisibleReviewCardWhere(user.id),
          nextReviewAt: { lte: new Date() },
        },
      }),
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          currentStreak: true,
          lastStudyDate: true,
          equippedCharacter: true,
        },
      }),
    ]);

  const { classes, exams } = catalogData;
  const todayDiligencePoints = todayPtsAgg._sum.points ?? 0;
  const effectiveStreak = getEffectiveStreak(
    streakUser?.currentStreak ?? user.currentStreak,
    streakUser?.lastStudyDate ?? null,
    todayKey
  );

  const miniTestItems = exams.filter(
    (item) =>
      item.group === "OPEN" &&
      (item.isMiniTest ||
        item.durationMinutes <= 15 ||
        item.revealMode === "PRACTICE_IMMEDIATE")
  );

  const equippedChar = resolveEffectiveEquippedCharacter(
    streakUser?.equippedCharacter,
    user.gender,
    { allowPremiumItems: user.isPremium }
  );

  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <StudentHomeClient
        classes={classes}
        exams={exams}
        topContent={
          <>
            <div
              className={`flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between ${
                user.isPremium
                  ? "fbu-premium-card rounded-2xl border-2 p-4"
                  : ""
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                {user.isPremium && (
                  <Link href="/profile" className="shrink-0" title="Tùy chỉnh nhân vật Premium">
                    <AvatarCharacter
                      gender={user.gender}
                      equipped={equippedChar}
                      size="sm"
                      isPremium
                    />
                  </Link>
                )}
                <div className="min-w-0">
                  <h1 className="text-xl font-bold text-slate-900 sm:text-2xl flex flex-wrap items-center gap-2">
                    <span>Xin chào,</span>
                    {user.isPremium ? (
                      <StyledUserName
                        name={user.fullName}
                        effectKey={equippedChar.nameEffect}
                        isPremium
                        showPremiumBadge
                        badgeSize="sm"
                      />
                    ) : (
                      <span>{user.fullName}</span>
                    )}
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    MSSV: <strong className="font-mono">{user.username}</strong> ·{" "}
                    Lớp:{" "}
                    <strong>
                      {classes.length > 0
                        ? classes.map((c) => c.code).join(", ")
                        : "Chưa xếp lớp"}
                    </strong>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                <Link
                  href="/student/classes"
                  className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 whitespace-nowrap hover:bg-blue-100"
                >
                  Vào không gian Lớp ({classes.length})
                </Link>
                <Link
                  href="/student/progress"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800 whitespace-nowrap hover:bg-orange-100"
                >
                  <Flame className="h-3.5 w-3.5 text-orange-600" />
                  <span>
                    Chuỗi {effectiveStreak} ngày · {todayDiligencePoints}/100đ Chăm
                  </span>
                </Link>
                <Link
                  href="/student/history"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-100"
                >
                  Xem lịch sử làm bài
                </Link>
              </div>
            </div>

            <PremiumBenefitsCard
              variant="student-home"
              isPremium={user.isPremium}
            />

            {classes.some((c) => c.isExpired) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 shadow-xs">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div>
                    <p className="font-bold">
                      Có học phần đã hết hạn đợt 20 ngày (
                      {classes
                        .filter((c) => c.isExpired)
                        .map((c) => c.code)
                        .join(", ")}
                      )
                    </p>
                    <p className="mt-0.5 text-rose-800">
                      Điểm và lịch sử bài làm của bạn vẫn được giữ nguyên. Để mở
                      làm bài lại, hãy mua gói đợt mới ở trang Lớp học phần.
                    </p>
                  </div>
                </div>
                <Link
                  href="/student/classes"
                  className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                >
                  Xem &amp; gia hạn lớp
                </Link>
              </div>
            )}

            {/* Lối tắt tính năng học tập + Lọc theo ngôn ngữ */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/student/progress"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <Sprout className="h-3.5 w-3.5" />
                  Cây Tri Thức
                </Link>
                <Link
                  href="/student/review"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Ôn tập hôm nay ({dueReviewCount})
                </Link>
                <Link
                  href="/leaderboard"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
                >
                  <Crown className="h-3.5 w-3.5" />
                  Bảng Phong Thần
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-slate-500 mr-1">
                  Ngôn ngữ:
                </span>
                <Link
                  href="/student"
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    !selectedLang
                      ? "bg-blue-700 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  Tất cả
                </Link>
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <Link
                    key={lang}
                    href={`/student?lang=${encodeURIComponent(lang)}`}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      selectedLang === lang
                        ? "bg-blue-700 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {lang}
                  </Link>
                ))}
              </div>
            </div>

            {classes.length === 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 shadow-xs">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs text-amber-950">
                    Trạng thái: Chưa xếp lớp
                  </span>
                  <span>
                    Tài khoản của bạn đã được duyệt nhưng chưa thuộc lớp học phần
                    nào
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-amber-900">
                  Hệ thống hiển thị bài kiểm tra theo lớp học phần được giao. Vui
                  lòng liên hệ giảng viên phụ trách hoặc chờ Quản trị viên xếp
                  bạn vào lớp học phần tương ứng để bắt đầu làm bài.
                </p>
              </div>
            )}

            {user.isDefaultPassword && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-amber-700 shrink-0" />
                  <span>
                    Bạn đang dùng mật khẩu tạm / cấp lần đầu. Hãy đổi mật khẩu cá
                    nhân (tối thiểu 8 ký tự gồm chữ &amp; số) để bảo mật tài khoản.
                  </span>
                </div>
                <Link
                  href="/account/password"
                  className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  Đổi mật khẩu ngay
                </Link>
              </div>
            )}

            {/* Quy tắc Chuỗi (Streak) + Mini Test nhanh */}
            <div className="rounded-2xl border border-orange-200 bg-gradient-to-r from-amber-50 via-orange-50/70 to-white p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase text-orange-800">
                    <Flame className="h-4 w-4 text-orange-600" />
                    <span>
                      Quy tắc tích Chuỗi hằng ngày (hiện tại: {effectiveStreak}{" "}
                      ngày)
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700">
                    Chuỗi chỉ được tính khi bạn{" "}
                    <strong>hoàn thành nộp 1 bài kiểm tra / Mini Test</strong>,{" "}
                    <strong>ôn thẻ chống quên</strong> hoặc{" "}
                    <strong>hoàn thành câu hỏi Nhạc &amp; Phim</strong> trong ngày.{" "}
                    <span className="text-slate-500">
                      Chỉ đăng nhập hoặc vào xem bài mà chưa nộp sẽ không tăng
                      chuỗi.
                    </span>
                  </p>
                </div>
                <Link
                  href="/student/review"
                  className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span>Ôn thẻ giữ chuỗi ngay ({dueReviewCount})</span>
                </Link>
              </div>

              {miniTestItems.length > 0 && (
                <div className="border-t border-orange-200/80 pt-3">
                  <div className="mb-2 text-xs font-bold text-slate-800">
                    ⚡ Mini Test &amp; Bài ôn nhanh tích chuỗi (
                    {miniTestItems.length}):
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {miniTestItems.slice(0, 6).map((mt) => (
                      <Link
                        key={`mini-${mt.id}`}
                        href={`/student/exams/${mt.id}`}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-white p-2.5 text-xs shadow-2xs transition hover:border-amber-400 hover:bg-amber-50/50"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={mt.coverImageUrl}
                            alt={`Ảnh bìa: ${mt.title}`}
                            loading="lazy"
                            decoding="async"
                            className="h-10 w-16 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900">
                              {mt.isMiniTest ? "⚡ " : ""}
                              {mt.title}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {mt.questionCount} câu · {mt.durationMinutes} phút · Còn{" "}
                              <strong className="text-slate-700">
                                {mt.remainingAttemptsToday ?? mt.maxAttempts}/
                                {mt.dailyMaxAttempts ?? mt.maxAttempts}
                              </strong>{" "}
                              lượt hôm nay
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 whitespace-nowrap rounded-lg bg-blue-700 px-2.5 py-1 text-[11px] font-bold text-white">
                          {mt.activeAttemptId ? "Làm tiếp" : "Làm ngay"}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        }
      />
    </div>
  );
}
