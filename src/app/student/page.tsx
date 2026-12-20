import Link from "next/link";
import {
  AlertCircle,
  Crown,
  Flame,
  Globe,
  GraduationCap,
  History,
  KeyRound,
  RotateCcw,
  Sprout,
} from "lucide-react";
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

  const { classes, exams, enrollmentRequests } = catalogData;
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
              className={`flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4 ${
                user.isPremium
                  ? "fbu-premium-card border-2"
                  : "border border-slate-200 bg-white shadow-xs"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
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
                  <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl flex flex-wrap items-center gap-1.5">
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
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                    <span>
                      MSSV:{" "}
                      <strong className="font-mono font-semibold text-slate-800">
                        {user.username}
                      </strong>
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="min-w-0 break-words">
                      Lớp:{" "}
                      <strong className="font-semibold text-slate-800">
                        {classes.length > 0
                          ? classes.map((c) => c.code).join(", ")
                          : "Chưa xếp lớp"}
                      </strong>
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0 lg:flex-nowrap lg:justify-end">
                <Link
                  href="/student/progress"
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-1.5 text-center text-xs font-bold leading-snug text-orange-800 transition hover:bg-orange-100 sm:order-2 sm:h-9 sm:min-h-0 sm:w-auto sm:whitespace-nowrap"
                >
                  <Flame className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                  <span>
                    Chuỗi {effectiveStreak} ngày · {todayDiligencePoints}/100đ Chăm
                  </span>
                </Link>
                <div className="grid grid-cols-1 gap-2 min-[390px]:grid-cols-2 sm:contents">
                  <Link
                    href="/student/classes"
                    className="inline-flex min-h-[40px] w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-center text-xs font-bold leading-snug text-blue-700 transition hover:bg-blue-100 sm:order-1 sm:h-9 sm:min-h-0 sm:w-auto sm:whitespace-nowrap"
                  >
                    <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-normal sm:whitespace-nowrap">
                      Vào không gian Lớp ({classes.length})
                    </span>
                  </Link>
                  <Link
                    href="/student/history"
                    className="inline-flex min-h-[40px] w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-center text-xs font-bold leading-snug text-slate-700 transition hover:bg-slate-100 sm:order-3 sm:h-9 sm:min-h-0 sm:w-auto sm:whitespace-nowrap"
                  >
                    <History className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span className="whitespace-normal sm:whitespace-nowrap">
                      Xem lịch sử làm bài
                    </span>
                  </Link>
                </div>
              </div>
            </div>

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
                  className="inline-flex w-full items-center justify-center rounded-xl bg-rose-600 px-3 py-1.5 text-center text-xs font-bold text-white hover:bg-rose-700 sm:w-auto"
                >
                  Xem &amp; gia hạn lớp
                </Link>
              </div>
            )}

            {/* Lối tắt tính năng học tập + Lọc theo ngôn ngữ */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-xs sm:px-4 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
              <div className="grid w-full grid-cols-3 gap-2 lg:flex lg:w-auto lg:items-center lg:gap-2">
                <Link
                  href="/student/progress"
                  className="flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200/80 bg-emerald-50 px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight text-emerald-800 transition hover:bg-emerald-100 sm:min-h-[36px] sm:flex-row sm:gap-1.5 sm:text-xs lg:h-9 lg:w-auto lg:px-3"
                >
                  <Sprout className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
                  <span>Cây Tri Thức</span>
                </Link>
                <Link
                  href="/student/review"
                  className="flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-amber-200/80 bg-amber-50 px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight text-amber-800 transition hover:bg-amber-100 sm:min-h-[36px] sm:flex-row sm:gap-1.5 sm:text-xs lg:h-9 lg:w-auto lg:px-3"
                >
                  <RotateCcw className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
                  <span className="sm:hidden">Ôn tập ({dueReviewCount})</span>
                  <span className="hidden sm:inline">
                    Ôn tập hôm nay ({dueReviewCount})
                  </span>
                </Link>
                <Link
                  href="/leaderboard"
                  className="flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-blue-200/80 bg-blue-50 px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight text-blue-800 transition hover:bg-blue-100 sm:min-h-[36px] sm:flex-row sm:gap-1.5 sm:text-xs lg:h-9 lg:w-auto lg:px-3"
                >
                  <Crown className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
                  <span className="sm:hidden">Phong Thần</span>
                  <span className="hidden sm:inline">Bảng Phong Thần</span>
                </Link>
              </div>

              <div className="w-full border-t border-slate-100 pt-2.5 lg:w-auto lg:border-t-0 lg:border-l lg:border-slate-200 lg:pl-4 lg:pt-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between lg:justify-end lg:gap-2.5">
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-500">
                    <Globe className="h-3.5 w-3.5 text-slate-400" />
                    <span>Ngôn ngữ:</span>
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 sm:inline-flex sm:flex-wrap sm:items-center sm:gap-1 sm:rounded-xl sm:bg-slate-100 sm:p-1">
                    <Link
                      href="/student"
                      className={`inline-flex min-h-[32px] items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1 text-center text-xs font-semibold transition sm:min-h-[28px] ${
                        !selectedLang
                          ? "bg-blue-700 text-white shadow-2xs"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200 sm:bg-transparent sm:hover:bg-slate-200"
                      }`}
                    >
                      Tất cả
                    </Link>
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <Link
                        key={lang}
                        href={`/student?lang=${encodeURIComponent(lang)}`}
                        className={`inline-flex min-h-[32px] items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1 text-center text-xs font-semibold transition sm:min-h-[28px] ${
                          selectedLang === lang
                            ? "bg-blue-700 text-white shadow-2xs"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200 sm:bg-transparent sm:hover:bg-slate-200"
                        }`}
                      >
                        {lang}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {enrollmentRequests.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                  Trạng thái yêu cầu vào lớp mới ({enrollmentRequests.length})
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {enrollmentRequests.map((req) => {
                    const isRejected = req.approvalStatus === "REJECTED";
                    return (
                      <div
                        key={req.enrollmentId}
                        className={`rounded-xl border p-3 text-xs space-y-1 ${
                          isRejected
                            ? "border-rose-300 bg-rose-50 text-rose-950"
                            : "border-amber-300 bg-amber-50 text-amber-950"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold">
                            {req.code} — {req.name}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              isRejected
                                ? "bg-rose-200 text-rose-900"
                                : "bg-amber-200 text-amber-900"
                            }`}
                          >
                            {isRejected
                              ? "Yêu cầu chưa được duyệt"
                              : "Đang chờ Admin/giáo viên duyệt"}
                          </span>
                        </div>
                        {isRejected ? (
                          <p className="text-[11px] leading-relaxed">
                            {req.rejectionReason ? (
                              <>
                                Lý do: <strong>{req.rejectionReason}</strong>.{" "}
                              </>
                            ) : null}
                            {req.hasPaidOrder
                              ? "Đơn thanh toán vẫn được giữ nguyên để Admin hỗ trợ hoàn/đổi. "
                              : null}
                            Liên hệ CSKH/Zalo:{" "}
                            <a
                              href="https://zalo.me/0356458178"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-bold underline"
                            >
                              0356458178
                            </a>
                            .
                          </p>
                        ) : (
                          <p className="text-[11px] leading-relaxed">
                            {req.hasPaidOrder
                              ? "Đã ghi nhận thanh toán — chờ Admin/giáo viên duyệt mở lớp."
                              : "Chưa mở quyền làm bài cho đến khi Admin hoặc giáo viên lớp duyệt."}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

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
                  className="inline-flex w-full items-center justify-center rounded-lg bg-amber-700 px-3 py-1.5 text-center text-xs font-semibold text-white hover:bg-amber-800 sm:w-auto"
                >
                  Đổi mật khẩu ngay
                </Link>
              </div>
            )}

            {/* Quy tắc Chuỗi (Streak) + Mini Test nhanh */}
            <div className="overflow-hidden rounded-2xl border border-orange-200 bg-gradient-to-r from-amber-50 via-orange-50/70 to-white px-4 py-3.5 shadow-xs space-y-3 sm:px-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
                    <Flame className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wide text-orange-800">
                        Quy tắc tích Chuỗi hằng ngày
                      </span>
                      <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800 tabular-nums">
                        Hiện tại: {effectiveStreak} ngày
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
                </div>
                <div className="shrink-0">
                  <Link
                    href="/student/review"
                    className="inline-flex h-9 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-600 px-4 text-xs font-bold text-white shadow-2xs transition hover:bg-amber-700 md:w-auto"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    <span>Ôn thẻ giữ chuỗi ngay ({dueReviewCount})</span>
                  </Link>
                </div>
              </div>

              {miniTestItems.length > 0 && (
                <div className="border-t border-orange-200/80 pt-3">
                  <div className="mb-2 text-xs font-bold text-slate-800">
                    ⚡ Mini Test &amp; Bài ôn nhanh tích chuỗi (
                    {miniTestItems.length}):
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {miniTestItems.slice(0, 6).map((mt) => (
                      <Link
                        key={`mini-${mt.id}`}
                        href={`/student/exams/${mt.id}`}
                        title={mt.title}
                        className="flex min-h-[70px] w-full min-w-0 max-w-full items-center justify-between gap-2 overflow-hidden rounded-xl border border-amber-200 bg-white p-2.5 text-xs shadow-2xs transition hover:border-amber-400 hover:bg-amber-50/50"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={mt.coverImageUrl}
                            alt={`Ảnh bìa: ${mt.title}`}
                            loading="lazy"
                            decoding="async"
                            className="h-11 w-14 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover sm:h-10 sm:w-16"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-1 break-all font-bold text-slate-900">
                              {mt.isMiniTest ? "⚡ " : ""}
                              {mt.title}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-slate-500">
                              {mt.questionCount} câu · {mt.durationMinutes} phút · Còn{" "}
                              <strong className="text-slate-700">
                                {mt.remainingAttemptsToday ?? mt.maxAttempts}/
                                {mt.dailyMaxAttempts ?? mt.maxAttempts}
                              </strong>{" "}
                              lượt
                            </div>
                          </div>
                        </div>
                        <span className="inline-flex min-w-[68px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-bold text-white">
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
