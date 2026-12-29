"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Crown, Flame, Globe, RotateCcw, Sprout } from "lucide-react";
import { prefetchRouteOnce, scheduleIdlePrefetch } from "@/lib/route-prefetch";
import type { QuestionKind } from "@/lib/parsers/types";
import type {
  NormalizedStudentExamItem,
  StudentEnrolledClassInfo,
} from "@/lib/student-exams-data";
import { toSkillNavExamSummary } from "@/lib/student-skill-nav";
import { PageFadeIn } from "./MotionPrimitives";
import { StudentExamsCatalogClient } from "./StudentExamsCatalogClient";
import { StudentPinnedSkillBar } from "./StudentPinnedSkillBar";
import { useAnnouncementBadges } from "./AnnouncementCenter";

const SUPPORTED_LANG_LIST = ["Tiếng Anh", "Tiếng Hàn", "Tiếng Trung", "Khác"] as const;

export function StudentHomeClient({
  classes,
  exams,
  topContent,
  belowFilterContent,
  initialLang = "",
  dueReviewCount = 0,
  effectiveStreak = 0,
  showStreakAndMiniTests = false,
}: {
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
  topContent: React.ReactNode;
  belowFilterContent?: React.ReactNode;
  initialLang?: string;
  dueReviewCount?: number;
  effectiveStreak?: number;
  showStreakAndMiniTests?: boolean;
}) {
  const router = useRouter();
  const unifiedBadges = useAnnouncementBadges();
  const effectiveDueReviewCount =
    unifiedBadges?.studentReviewBadge ?? dueReviewCount;
  const [selectedClassId, setSelectedClassId] = useState<string>("ALL");
  const [selectedLang, setSelectedLang] = useState<string>(initialLang);
  const [skillFilter, setSkillFilter] = useState<QuestionKind | null>(null);
  const [unitFilter, setUnitFilter] = useState<string | null>(null);

  const navExams = useMemo(
    () => exams.map(toSkillNavExamSummary),
    [exams]
  );

  const classOptions = useMemo(
    () =>
      classes.map((c) => ({
        classId: c.classId,
        code: c.code,
        name: c.name,
      })),
    [classes]
  );

  const scopedExams = useMemo(() => {
    let list = exams;
    if (selectedLang) {
      list = list.filter(
        (ex) => ex.language === selectedLang || ex.subject === selectedLang
      );
    }
    if (selectedClassId !== "ALL") {
      list = list.filter((ex) =>
        ex.assignedClassIds.includes(selectedClassId)
      );
    }
    return list;
  }, [exams, selectedClassId, selectedLang]);

  const miniTestItems = useMemo(
    () =>
      scopedExams.filter(
        (item) =>
          item.group === "OPEN" &&
          (item.isMiniTest ||
            item.durationMinutes <= 15 ||
            item.revealMode === "PRACTICE_IMMEDIATE")
      ),
    [scopedExams]
  );

  // Tải trước tối đa 3 trang sinh viên hay bấm nhất (/student/classes + 2 đề ưu tiên đang làm dở/đang mở)
  useEffect(() => {
    const priorityExams = [...exams]
      .filter((e) => e.activeAttemptId || e.group === "OPEN")
      .sort((a, b) => (b.activeAttemptId ? 1 : 0) - (a.activeAttemptId ? 1 : 0))
      .slice(0, 2)
      .map((e) => `/student/exams/${e.id}`);
    return scheduleIdlePrefetch(router, ["/student/classes", ...priorityExams], 280);
  }, [router, exams]);

  function handleSelectLang(nextLang: string) {
    setSelectedLang(nextLang);
    setSkillFilter(null);
    setUnitFilter(null);
    if (typeof window !== "undefined") {
      const nextUrl = nextLang
        ? `/student?lang=${encodeURIComponent(nextLang)}`
        : "/student";
      window.history.replaceState(null, "", nextUrl);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      <PageFadeIn className="space-y-4 sm:space-y-5">
        {exams.length > 0 && (
          <StudentPinnedSkillBar
            exams={navExams}
            activeSkillKey={skillFilter}
            activeUnitKey={unitFilter}
            classes={classOptions}
            selectedClassId={selectedClassId}
            onSelectClassId={(cid) => {
              setSelectedClassId(cid);
              setSkillFilter(null);
              setUnitFilter(null);
            }}
            onSelectSkillFilter={(skill) => setSkillFilter(skill)}
            onSelectUnitFilter={(unitKey) => setUnitFilter(unitKey)}
          />
        )}

        {topContent}

        {/* Lối tắt tính năng học tập + Lọc theo ngôn ngữ (lọc tức thì phía client, không tải lại SSR/chunk) */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-xs sm:px-4 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <div className="grid w-full grid-cols-3 gap-2 lg:flex lg:w-auto lg:items-center lg:gap-2">
            <Link
              href="/student/progress"
              onMouseEnter={() => prefetchRouteOnce(router, "/student/progress")}
              onFocus={() => prefetchRouteOnce(router, "/student/progress")}
              className="flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200/80 bg-emerald-50 px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight text-emerald-800 transition hover:bg-emerald-100 sm:min-h-[36px] sm:flex-row sm:gap-1.5 sm:text-xs lg:h-9 lg:w-auto lg:px-3"
            >
              <Sprout className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span>Cây Tri Thức</span>
            </Link>
            <Link
              href="/student/review"
              onMouseEnter={() => prefetchRouteOnce(router, "/student/review")}
              onFocus={() => prefetchRouteOnce(router, "/student/review")}
              className="flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-amber-200/80 bg-amber-50 px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight text-amber-800 transition hover:bg-amber-100 sm:min-h-[36px] sm:flex-row sm:gap-1.5 sm:text-xs lg:h-9 lg:w-auto lg:px-3"
            >
              <RotateCcw className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span className="sm:hidden">Ôn tập ({effectiveDueReviewCount})</span>
              <span className="hidden sm:inline">
                Ôn tập cần làm ({effectiveDueReviewCount})
              </span>
            </Link>
            <Link
              href="/leaderboard"
              onMouseEnter={() => prefetchRouteOnce(router, "/leaderboard")}
              onFocus={() => prefetchRouteOnce(router, "/leaderboard")}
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
                <button
                  type="button"
                  onClick={() => handleSelectLang("")}
                  className={`inline-flex min-h-[32px] items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1 text-center text-xs font-semibold transition sm:min-h-[28px] ${
                    !selectedLang
                      ? "bg-blue-700 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 sm:bg-transparent sm:hover:bg-slate-200"
                  }`}
                >
                  Tất cả
                </button>
                {SUPPORTED_LANG_LIST.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleSelectLang(lang)}
                    className={`inline-flex min-h-[32px] items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1 text-center text-xs font-semibold transition sm:min-h-[28px] ${
                      selectedLang === lang
                        ? "bg-blue-700 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 sm:bg-transparent sm:hover:bg-slate-200"
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {belowFilterContent}

        {showStreakAndMiniTests && (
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
              <div
                data-testid="student-mini-test-section"
                className="border-t border-orange-200/80 pt-3"
              >
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-800">
                  <span>
                    ⚡ Mini Test &amp; Bài ôn nhanh tích chuỗi (
                    {miniTestItems.length}):
                  </span>
                  {selectedLang && (
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-blue-700">
                      Lọc: {selectedLang}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {miniTestItems.slice(0, 6).map((mt) => (
                    <Link
                      key={`mini-${mt.id}`}
                      href={`/student/exams/${mt.id}`}
                      title={mt.title}
                      onMouseEnter={() => prefetchRouteOnce(router, `/student/exams/${mt.id}`)}
                      onFocus={() => prefetchRouteOnce(router, `/student/exams/${mt.id}`)}
                      onTouchStart={() => prefetchRouteOnce(router, `/student/exams/${mt.id}`)}
                      className="flex min-h-[70px] w-full min-w-0 max-w-full items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white p-2.5 text-xs shadow-2xs transition hover:border-amber-400 hover:bg-amber-50/50"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={mt.coverImageUrl}
                          alt={`Ảnh bìa: ${mt.title}`}
                          loading="lazy"
                          decoding="async"
                          className="mt-0.5 h-11 w-14 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover sm:h-10 sm:w-16"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="break-words [overflow-wrap:anywhere] font-bold leading-snug text-slate-900">
                            {mt.isMiniTest ? "⚡ " : ""}
                            {mt.title}
                          </div>
                          <div className="mt-0.5 break-words text-[11px] text-slate-500">
                            {mt.questionCount} câu · {mt.durationMinutes} phút · Còn{" "}
                            <strong className="text-slate-700">
                              {mt.remainingAttemptsToday ?? mt.maxAttempts}/
                              {mt.dailyMaxAttempts ?? mt.maxAttempts}
                            </strong>{" "}
                            lượt hôm nay
                          </div>
                        </div>
                      </div>
                      <span
                        className={`inline-flex min-w-[68px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                          !mt.activeAttemptId &&
                          (mt.remainingAttemptsToday ?? mt.maxAttempts) === 0
                            ? "bg-slate-200 text-slate-600"
                            : "bg-blue-700 text-white"
                        }`}
                      >
                        {mt.activeAttemptId
                          ? "Làm tiếp"
                          : (mt.remainingAttemptsToday ?? mt.maxAttempts) === 0
                          ? "Hết lượt"
                          : "Làm ngay"}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <StudentExamsCatalogClient
          exams={scopedExams}
          classes={classOptions}
          selectedClassId={selectedClassId}
          onSelectClassId={(cid) => {
            setSelectedClassId(cid);
            setSkillFilter(null);
            setUnitFilter(null);
          }}
          skillFilter={skillFilter}
          onClearSkillFilter={() => setSkillFilter(null)}
          unitFilter={unitFilter}
          onClearUnitFilter={() => setUnitFilter(null)}
          activeLanguageLabel={selectedLang || null}
          onClearLanguageFilter={() => handleSelectLang("")}
        />
      </PageFadeIn>
    </main>
  );
}
