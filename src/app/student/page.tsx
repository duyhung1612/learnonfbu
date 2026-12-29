import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  FileSpreadsheet,
  Flame,
  GraduationCap,
  History,
  KeyRound,
  Presentation,
} from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { getTodayVietnamDateKey } from "@/lib/dashboard-analytics";
import { getEffectiveStreak } from "@/lib/gamification";
import {
  buildLiveBellSummaryFromWorkCounts,
  getReqLayoutUserSummary,
} from "@/lib/layout-request-cache";
import { BellSummarySync } from "@/components/BellSummarySync";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import { StudentHomeClient } from "@/components/StudentHomeClient";
import { AvatarCharacter, StyledUserName } from "@/components/AvatarCharacter";
import { PremiumMomentEffect } from "@/components/PremiumMomentEffect";
import { resolveStudentEffectiveEquippedCharacter } from "@/lib/avatar-shop-server";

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

  const [catalogData, todayPtsAgg, layoutSummary, rawPublishedResources] =
    await Promise.all([
      loadStudentClassesAndExams({
        studentId: user.id,
        isPremium: user.isPremium,
      }),
      prisma.diligenceLog.aggregate({
        where: { userId: user.id, dateKey: todayKey },
        _sum: { points: true },
      }),
      getReqLayoutUserSummary(user.id, user.role),
      prisma.learningResource.findMany({
        where: {
          deletedAt: null,
          status: "PUBLISHED",
          isOpen: true,
          class: {
            enrollments: {
              some: {
                studentId: user.id,
                approvalStatus: "APPROVED",
              },
            },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
        take: 12,
        select: {
          id: true,
          classId: true,
          kind: true,
          title: true,
          chapter: true,
          renderedItemCount: true,
          publishedAt: true,
          createdAt: true,
          class: { select: { code: true, name: true } },
        },
      }),
    ]);

  const { classes, exams, enrollmentRequests } = catalogData;
  const activeClassIdSet = new Set(
    classes.filter((c) => !c.isExpired).map((c) => c.classId)
  );
  const quickResources = rawPublishedResources.filter((r) =>
    activeClassIdSet.has(r.classId)
  );
  const dueReviewCount = layoutSummary.dueReviewCount;
  const todayDiligencePoints = todayPtsAgg._sum.points ?? 0;
  const effectiveStreak = getEffectiveStreak(
    user.currentStreak,
    user.lastStudyDate ?? null,
    todayKey
  );

  const equippedChar = user.isPremium
    ? await resolveStudentEffectiveEquippedCharacter({
        userId: user.id,
        equippedCharacter: user.equippedCharacter,
        gender: user.gender,
        isPremium: user.isPremium,
        currentStreak: user.currentStreak,
        longestStreak: user.longestStreak,
        knownDiligenceSum: layoutSummary.diligenceSum,
      })
    : null;

  const studentBellSyncSummary = layoutSummary.workCounts
    ? buildLiveBellSummaryFromWorkCounts("STUDENT", {
        pendingOrders: 0,
        pendingEnrollments: 0,
        newFeedback: 0,
        newSupport: 0,
        pendingUsers: 0,
        pendingPasswordResets: 0,
        toeicIssues: 0,
        studentPendingEnrollments:
          layoutSummary.workCounts.studentPendingEnrollments ?? 0,
        dueReviewCount,
      })
    : null;

  return (
    <div
      className={`flex-1 flex flex-col ${
        user.isPremium ? "fbu-premium-page-bg" : "bg-slate-50"
      }`}
    >
      <BellSummarySync summary={studentBellSyncSummary} />
      {user.isPremium && <PremiumMomentEffect variant="login" />}

      <StudentHomeClient
        classes={classes}
        exams={exams}
        initialLang={selectedLang}
        dueReviewCount={dueReviewCount}
        effectiveStreak={effectiveStreak}
        showStreakAndMiniTests
        topContent={
          <>
            <div
              className={`relative flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4 ${
                user.isPremium
                  ? "fbu-premium-card border-2"
                  : "border border-slate-200 bg-white shadow-xs"
              }`}
            >
              {user.isPremium && (
                <div aria-hidden="true" className="fbu-premium-sheen-layer" />
              )}
              <div className="relative z-10 flex items-center gap-3 min-w-0 flex-1">
                {user.isPremium && equippedChar && (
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
                    {user.isPremium && equippedChar ? (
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
                      MSV:{" "}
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
              <div className="relative z-10 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0 lg:flex-nowrap lg:justify-end">
                <Link
                  href="/student/progress"
                  className={`inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-center text-xs font-bold leading-snug transition sm:order-2 sm:h-9 sm:min-h-0 sm:w-auto sm:whitespace-nowrap ${
                    user.isPremium
                      ? "fbu-premium-btn"
                      : "border-orange-200 bg-orange-50 text-orange-800 hover:bg-orange-100"
                  }`}
                >
                  <Flame
                    className={`h-3.5 w-3.5 shrink-0 ${
                      user.isPremium ? "" : "text-orange-600"
                    }`}
                  />
                  <span>
                    Chuỗi {effectiveStreak} ngày · {todayDiligencePoints}/100đ Chăm
                  </span>
                </Link>
                <div className="grid grid-cols-1 gap-2 min-[390px]:grid-cols-2 sm:contents">
                  <Link
                    href="/student/classes"
                    className={`inline-flex min-h-[40px] w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-center text-xs font-bold leading-snug transition sm:order-1 sm:h-9 sm:min-h-0 sm:w-auto sm:whitespace-nowrap ${
                      user.isPremium
                        ? "fbu-premium-btn-soft"
                        : "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                    }`}
                  >
                    <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-normal sm:whitespace-nowrap">
                      Vào không gian Lớp ({classes.length})
                    </span>
                  </Link>
                  <Link
                    href="/student/resources"
                    data-testid="student-home-resources-link"
                    className="inline-flex min-h-[40px] w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-center text-xs font-bold leading-snug text-amber-900 transition hover:bg-amber-100 sm:order-1 sm:h-9 sm:min-h-0 sm:w-auto sm:whitespace-nowrap"
                  >
                    <BookOpen className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span className="whitespace-normal sm:whitespace-nowrap">
                      Bài giảng ({quickResources.length})
                    </span>
                  </Link>
                  <Link
                    href="/student/history"
                    className={`inline-flex min-h-[40px] w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-center text-xs font-bold leading-snug transition sm:order-3 sm:h-9 sm:min-h-0 sm:w-auto sm:whitespace-nowrap ${
                      user.isPremium
                        ? "fbu-premium-btn-soft"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <History className={`h-3.5 w-3.5 shrink-0 ${user.isPremium ? "" : "text-slate-500"}`} />
                    <span className="whitespace-normal sm:whitespace-nowrap">
                      Xem lịch sử làm bài
                    </span>
                  </Link>
                </div>
              </div>
            </div>

            {quickResources.length > 0 && (
              <section
                data-testid="student-home-quick-resources"
                className="rounded-2xl border border-amber-200/90 bg-white p-3.5 shadow-xs sm:p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 sm:text-sm">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                      <Presentation className="h-4 w-4" />
                    </span>
                    <span>Bài giảng của lớp ({quickResources.length})</span>
                  </div>
                  <Link
                    href="/student/resources"
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline"
                  >
                    <span>Xem tất cả</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {quickResources.slice(0, 6).map((res) => {
                    const isPptx = res.kind === "PPTX_LECTURE";
                    return (
                      <Link
                        key={res.id}
                        href={`/student/resources/${res.id}`}
                        data-testid={`student-home-resource-${res.id}`}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 transition hover:border-amber-400 hover:bg-amber-50/60"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              isPptx
                                ? "bg-amber-100 text-amber-700"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {isPptx ? (
                              <Presentation className="h-4 w-4" />
                            ) : (
                              <FileSpreadsheet className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-900">
                              {res.title}
                            </div>
                            <div className="truncate text-[11px] text-slate-500">
                              <strong className="font-mono text-blue-700">
                                {res.class.code}
                              </strong>{" "}
                              · {res.renderedItemCount}{" "}
                              {isPptx ? "slide" : "sheet"}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white">
                          Xem
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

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

          </>
        }
        belowFilterContent={
          <>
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
                              : "Đang chờ Admin/giảng viên duyệt"}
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
                              ? "Đã ghi nhận thanh toán — chờ Admin/giảng viên duyệt mở lớp."
                              : "Chưa mở quyền làm bài cho đến khi Admin hoặc giảng viên lớp duyệt."}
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
          </>
        }
      />
    </div>
  );
}
