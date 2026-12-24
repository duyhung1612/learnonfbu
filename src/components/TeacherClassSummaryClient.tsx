"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  Download,
  Flame,
  Info,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type {
  ClassSummaryScopeInfo,
  ClassSummaryStudentRow,
} from "@/lib/class-summary";
import { maskDisplayName, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { PageFadeIn, StaggerCard, StaggerRow } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { StudentActivityModal } from "./StudentActivityModal";

interface Props {
  classes: Array<{ id: string; code: string; name: string }>;
  scope: ClassSummaryScopeInfo;
  isAdmin: boolean;
  selectedClassId: string;
  selectedPeriod: "week" | "month" | "all";
  initialPage?: number;
  totalAssignedExams: number;
  totalClassPoints: number;
  avgPoints: number;
  activeWithPoints: number;
  totalStudents: number;
  hardestWorking7d: ClassSummaryStudentRow[];
  students: ClassSummaryStudentRow[];
}

export function TeacherClassSummaryClient(props: Props) {
  const router = useRouter();
  const { masked } = useAdminPiiMask({ defaultMasked: true });
  const [isFiltering, startTransition] = useTransition();
  const [pendingFilter, setPendingFilter] = useState<{
    classId: string;
    period: "week" | "month" | "all";
    page: number;
  } | null>(null);
  const [activityFilter, setActivityFilter] = useState<
    "ALL" | "ACTIVE" | "INACTIVE" | "HAS_ATTEMPTS" | "NO_ATTEMPTS"
  >("ALL");
  const [scoreBandFilter, setScoreBandFilter] = useState<
    "ALL" | "HIGH" | "MID" | "LOW" | "NONE"
  >("ALL");
  const [streakFilter, setStreakFilter] = useState<
    "ALL" | "STREAK_1" | "STREAK_7" | "STREAK_0"
  >("ALL");
  const [studentSearch, setStudentSearch] = useState("");
  const [pointSourceFilter, setPointSourceFilter] = useState<
    "ALL" | "PRACTICE" | "EXAM" | "REVIEW" | "ON_TIME" | "BUG" | "BONUS"
  >("ALL");
  const [sortBy, setSortBy] = useState<
    | "DEFAULT"
    | "POINTS_DESC"
    | "SCORE_DESC"
    | "STREAK_DESC"
    | "COMPLETED_DESC"
    | "NAME_ASC"
  >("DEFAULT");
  const [clientPage, setClientPage] = useState<number>(props.initialPage || 1);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    null
  );
  const selectedStudent = selectedStudentId
    ? props.students.find((s) => s.userId === selectedStudentId) ??
      props.hardestWorking7d.find((s) => s.userId === selectedStudentId) ??
      null
    : null;

  const selectedClassId =
    isFiltering && pendingFilter ? pendingFilter.classId : props.selectedClassId;
  const selectedPeriod =
    isFiltering && pendingFilter ? pendingFilter.period : props.selectedPeriod;

  const searchNorm = studentSearch.trim().toLowerCase();
  const topFilterCount =
    (activityFilter !== "ALL" ? 1 : 0) +
    (scoreBandFilter !== "ALL" ? 1 : 0) +
    (streakFilter !== "ALL" ? 1 : 0);
  const tableFilterCount =
    (searchNorm !== "" ? 1 : 0) +
    (pointSourceFilter !== "ALL" ? 1 : 0) +
    (sortBy !== "DEFAULT" ? 1 : 0);
  const narrowingFilterCount =
    topFilterCount +
    (searchNorm !== "" ? 1 : 0) +
    (pointSourceFilter !== "ALL" ? 1 : 0);

  function resetTopFilters() {
    setActivityFilter("ALL");
    setScoreBandFilter("ALL");
    setStreakFilter("ALL");
    setClientPage(1);
  }

  function resetTableFilters() {
    setStudentSearch("");
    setPointSourceFilter("ALL");
    setSortBy("DEFAULT");
    setClientPage(1);
  }

  function resetAllClientFilters() {
    setActivityFilter("ALL");
    setScoreBandFilter("ALL");
    setStreakFilter("ALL");
    setStudentSearch("");
    setPointSourceFilter("ALL");
    setSortBy("DEFAULT");
    setClientPage(1);
  }

  const filteredStudents = props.students
    .filter((s) => {
      if (activityFilter === "ACTIVE" && s.breakdown.total <= 0) return false;
      if (activityFilter === "INACTIVE" && s.breakdown.total > 0) return false;
      if (activityFilter === "HAS_ATTEMPTS" && s.completedExamsCount <= 0) {
        return false;
      }
      if (activityFilter === "NO_ATTEMPTS" && s.completedExamsCount > 0) {
        return false;
      }

      if (scoreBandFilter === "HIGH" && (s.examAvgScore === null || s.examAvgScore < 8)) {
        return false;
      }
      if (
        scoreBandFilter === "MID" &&
        (s.examAvgScore === null || s.examAvgScore < 5 || s.examAvgScore >= 8)
      ) {
        return false;
      }
      if (scoreBandFilter === "LOW" && (s.examAvgScore === null || s.examAvgScore >= 5)) {
        return false;
      }
      if (scoreBandFilter === "NONE" && s.examAvgScore !== null) return false;

      if (streakFilter === "STREAK_1" && s.currentStreak < 1) return false;
      if (streakFilter === "STREAK_7" && s.currentStreak < 7) return false;
      if (streakFilter === "STREAK_0" && s.currentStreak !== 0) return false;

      if (searchNorm) {
        const matchUser = s.username.toLowerCase().includes(searchNorm);
        const matchName = s.fullName.toLowerCase().includes(searchNorm);
        const matchClass = s.classes.join(" ").toLowerCase().includes(searchNorm);
        if (!matchUser && !matchName && !matchClass) return false;
      }

      if (pointSourceFilter === "PRACTICE" && s.breakdown.practice <= 0) return false;
      if (pointSourceFilter === "EXAM" && s.breakdown.exam <= 0) return false;
      if (pointSourceFilter === "REVIEW" && s.breakdown.review <= 0) return false;
      if (pointSourceFilter === "ON_TIME" && s.breakdown.onTime <= 0) return false;
      if (pointSourceFilter === "BUG" && s.breakdown.bug <= 0) return false;
      if (pointSourceFilter === "BONUS" && s.breakdown.bonus <= 0) return false;

      return true;
    })
    .sort((a, b) => {
      if (sortBy === "POINTS_DESC") {
        return b.breakdown.total - a.breakdown.total || a.rank - b.rank;
      }
      if (sortBy === "SCORE_DESC") {
        return (b.examAvgScore ?? -1) - (a.examAvgScore ?? -1) || a.rank - b.rank;
      }
      if (sortBy === "STREAK_DESC") {
        return b.currentStreak - a.currentStreak || a.rank - b.rank;
      }
      if (sortBy === "COMPLETED_DESC") {
        return (
          b.completedExamsCount - a.completedExamsCount ||
          b.submittedAttemptsCount - a.submittedAttemptsCount ||
          a.rank - b.rank
        );
      }
      if (sortBy === "NAME_ASC") {
        return a.fullName.localeCompare(b.fullName, "vi");
      }
      return a.rank - b.rank;
    });

  // Thẻ thống kê tổng hợp & Top 3 luôn giữ đúng phạm vi lớp/kỳ đang chọn, không tụt về 0 khi tìm/lọc trong bảng
  const displayTotalStudents = props.totalStudents;
  const displayTotalPoints = props.totalClassPoints;
  const displayActiveWithPoints = props.activeWithPoints;
  const displayAvgPoints = props.avgPoints;
  const activePct =
    displayTotalStudents > 0
      ? Math.round((displayActiveWithPoints / displayTotalStudents) * 1000) / 10
      : 0;
  const doneExamCount = props.students.filter(
    (s) => s.completedExamsCount > 0
  ).length;
  const doneExamPct =
    displayTotalStudents > 0
      ? Math.round((doneExamCount / displayTotalStudents) * 1000) / 10
      : 0;
  const totalSubmittedAttempts = props.students.reduce(
    (sum, s) => sum + s.submittedAttemptsCount,
    0
  );
  const activeStreakCount = props.students.filter(
    (s) => s.currentStreak > 0
  ).length;
  const maxStreak = props.students.reduce(
    (max, s) => Math.max(max, s.currentStreak),
    0
  );

  const SUMMARY_PAGE_SIZE = 30;
  const totalSummaryPages = Math.max(
    1,
    Math.ceil(filteredStudents.length / SUMMARY_PAGE_SIZE)
  );
  const safeSummaryPage = Math.min(Math.max(1, clientPage), totalSummaryPages);
  const pagedStudents = filteredStudents.slice(
    (safeSummaryPage - 1) * SUMMARY_PAGE_SIZE,
    safeSummaryPage * SUMMARY_PAGE_SIZE
  );

  function applyFilter(
    nextClass: string,
    nextPeriod: "week" | "month" | "all",
    nextPage = 1
  ) {
    setClientPage(nextPage);
    setPendingFilter({
      classId: nextClass,
      period: nextPeriod,
      page: nextPage,
    });
    const sp = new URLSearchParams();
    if (nextClass) sp.set("classId", nextClass);
    if (nextPeriod) sp.set("period", nextPeriod);
    if (nextPage > 1) sp.set("page", String(nextPage));
    startTransition(() => {
      router.push(`/teacher/classes/summary?${sp.toString()}`);
    });
  }

  const exportParams = new URLSearchParams();
  if (selectedClassId) exportParams.set("classId", selectedClassId);
  exportParams.set("period", selectedPeriod);
  const exportHref = `/api/teacher/classes/summary/export?${exportParams.toString()}`;

  const hardestHeading =
    props.selectedPeriod === "week"
      ? "Chăm chỉ nhất tuần này (7 ngày qua)"
      : props.selectedPeriod === "month"
      ? "Chăm chỉ nhất tháng này"
      : "Chăm chỉ nhất toàn thời gian";

  const hardestBadge =
    props.selectedPeriod === "week"
      ? "Tuần"
      : props.selectedPeriod === "month"
      ? "Tháng"
      : "Tất cả";

  const periodLabel =
    props.selectedPeriod === "week"
      ? "7 ngày qua"
      : props.selectedPeriod === "month"
      ? "Tháng này"
      : "Toàn bộ thời gian";

  const allClassesOptionLabel = props.isAdmin
    ? "Tất cả lớp trên hệ thống"
    : "Tất cả lớp bạn phụ trách";

  const scopeTitle =
    props.scope.kind === "single_class"
      ? `Chỉ lớp ${props.scope.classCode} — ${props.scope.className}${
          props.isAdmin ? "" : " (lớp bạn phụ trách)"
        }`
      : props.scope.kind === "teacher_managed"
      ? `Chỉ các lớp bạn phụ trách (${props.scope.classCount.toLocaleString("vi-VN")} lớp)`
      : props.scope.kind === "invalid_class"
      ? "Lớp không tồn tại hoặc không thuộc phạm vi bạn phụ trách"
      : `Tất cả lớp trên hệ thống (${props.scope.classCount.toLocaleString("vi-VN")} lớp)`;

  const scopeStudentDetail =
    props.scope.kind === "all_system"
      ? props.scope.unassignedStudentsCount > 0
        ? `trong đó ${props.scope.unassignedStudentsCount.toLocaleString("vi-VN")} SV chưa xếp lớp`
        : "đang hoạt động"
      : "đã duyệt trong phạm vi lớp";

  return (
    <PageFadeIn className="space-y-6">
      {/* Bộ lọc tổng hợp & nút xuất Excel */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-xs">
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:gap-2">
          <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:flex xl:flex-1 xl:flex-nowrap xl:items-center xl:gap-2">
            <AnimatedSelect
              ariaLabel="Lọc theo lớp"
              size="sm"
              value={selectedClassId}
              onChange={(v) => applyFilter(v, selectedPeriod)}
              className="col-span-2 w-full sm:col-span-2 lg:col-span-1 xl:min-w-0 xl:flex-[1.35] xl:basis-0"
              options={[
                { value: "", label: allClassesOptionLabel },
                ...props.classes.map((c) => ({
                  value: c.id,
                  label: `Lớp ${c.code} — ${c.name}`,
                })),
              ]}
            />

            <AnimatedSelect<"week" | "month" | "all">
              ariaLabel="Lọc theo thời gian"
              size="sm"
              value={selectedPeriod}
              onChange={(v) => applyFilter(selectedClassId, v)}
              className="w-full xl:min-w-0 xl:flex-[0.95] xl:basis-0"
              options={[
                { value: "month", label: "Tháng này" },
                { value: "week", label: "7 ngày qua" },
                { value: "all", label: "Toàn bộ thời gian" },
              ]}
            />

            <AnimatedSelect<
              "ALL" | "ACTIVE" | "INACTIVE" | "HAS_ATTEMPTS" | "NO_ATTEMPTS"
            >
              ariaLabel="Lọc theo mức độ hoạt động"
              size="sm"
              value={activityFilter}
              onChange={(v) => {
                setActivityFilter(v);
                setClientPage(1);
              }}
              className="w-full xl:min-w-0 xl:flex-[1.1] xl:basis-0"
              options={[
                { value: "ALL", label: "Tất cả hoạt động" },
                { value: "ACTIVE", label: "Có Điểm Chăm (> 0đ)" },
                { value: "INACTIVE", label: "Chưa có điểm (0đ)" },
                { value: "HAS_ATTEMPTS", label: "Đã làm bài tập" },
                { value: "NO_ATTEMPTS", label: "Chưa làm bài nào" },
              ]}
            />

            <AnimatedSelect<"ALL" | "HIGH" | "MID" | "LOW" | "NONE">
              ariaLabel="Lọc theo mức TB mọi lượt"
              size="sm"
              value={scoreBandFilter}
              onChange={(v) => {
                setScoreBandFilter(v);
                setClientPage(1);
              }}
              className="w-full xl:min-w-0 xl:flex-[1.05] xl:basis-0"
              options={[
                { value: "ALL", label: "Tất cả TB mọi lượt" },
                { value: "HIGH", label: "Giỏi / Khá (≥ 8.0)" },
                { value: "MID", label: "Trung bình (5.0 – <8.0)" },
                { value: "LOW", label: "Cần cải thiện (< 5.0)" },
                { value: "NONE", label: "Chưa có TB mọi lượt" },
              ]}
            />

            <AnimatedSelect<"ALL" | "STREAK_1" | "STREAK_7" | "STREAK_0">
              ariaLabel="Lọc theo chuỗi ngày học"
              size="sm"
              value={streakFilter}
              onChange={(v) => {
                setStreakFilter(v);
                setClientPage(1);
              }}
              className="w-full xl:min-w-0 xl:flex-1 xl:basis-0"
              options={[
                { value: "ALL", label: "Tất cả chuỗi" },
                { value: "STREAK_1", label: "Đang có chuỗi (≥ 1 ngày)" },
                { value: "STREAK_7", label: "Chuỗi tốt (≥ 7 ngày)" },
                { value: "STREAK_0", label: "Chưa có chuỗi (0 ngày)" },
              ]}
            />
          </div>

          <div className="flex w-full items-center justify-end gap-2 border-t border-slate-100 pt-2.5 xl:w-auto xl:shrink-0 xl:border-t-0 xl:pt-0">
            {topFilterCount > 0 && (
              <button
                type="button"
                onClick={resetTopFilters}
                className="mr-auto inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.97] xl:mr-0"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span>Xóa lọc ({topFilterCount})</span>
              </button>
            )}

            <AdminPiiMaskToggle iconOnly defaultMasked />

            <a
              href={exportHref}
              aria-disabled={isFiltering}
              title="Xuất báo cáo Excel theo lớp và thời gian đang chọn"
              onClick={(e) => {
                if (isFiltering) e.preventDefault();
              }}
              className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-800 active:scale-[0.97] ${
                isFiltering ? "opacity-60 pointer-events-none" : ""
              }`}
            >
              {isFiltering ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Download className="h-4 w-4 shrink-0" />
              )}
              <span>{isFiltering ? "Đang lọc..." : "Xuất Excel (.xlsx)"}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Ghi rõ phạm vi số liệu */}
      <div
        data-testid="class-summary-scope"
        className="flex items-start gap-2.5 rounded-2xl border border-blue-200 bg-blue-50/75 px-4 py-3 text-xs leading-relaxed text-blue-950"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
        <div className="min-w-0 space-y-0.5">
          <div>
            <strong>Phạm vi số liệu:</strong>{" "}
            <strong className="text-blue-900">{scopeTitle}</strong> ·{" "}
            <strong>{displayTotalStudents.toLocaleString("vi-VN")}</strong> sinh
            viên ({scopeStudentDetail}) ·{" "}
            <strong>{props.totalAssignedExams.toLocaleString("vi-VN")}</strong>{" "}
            bài đang mở/đã đóng ·{" "}
            <strong>{totalSubmittedAttempts.toLocaleString("vi-VN")}</strong>{" "}
            lượt nộp đã chốt điểm (cùng phạm vi, đã tách TK Test).
          </div>
          <div className="text-[11px] text-blue-900/85">
            Điểm Chăm &amp; Top 3 tính theo kỳ{" "}
            <strong>{periodLabel}</strong> (toàn bộ điểm chăm chỉ của sinh viên
            trong phạm vi, không tách riêng theo từng lớp); số bài, lượt nộp và
            TB mọi lượt tính lũy kế trong cùng phạm vi lớp. Các thẻ thống kê
            &amp; Top 3 giữ nguyên khi tìm hoặc lọc trong bảng.
          </div>
        </div>
      </div>

      {/* 6 thẻ thống kê tổng hợp lớp */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div
          data-testid="summary-stat-exams"
          className="group flex flex-col justify-between gap-2 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Bài tập của lớp
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 ring-1 ring-slate-200/80">
              <BookOpen className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {props.totalAssignedExams.toLocaleString("vi-VN")} bài
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-slate-500">
              Đang mở / Đã giao
            </div>
          </div>
        </div>

        <div
          data-testid="summary-stat-points"
          className="group flex flex-col justify-between gap-2 rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/90 to-indigo-50/60 p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-blue-700">
              Tổng Điểm Chăm lớp
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100/90 text-blue-700 ring-1 ring-blue-200/80">
              <Trophy className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-blue-900 tabular-nums">
              {displayTotalPoints.toLocaleString("vi-VN")}đ
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-blue-700">
              Tổng điểm các sinh viên
            </div>
          </div>
        </div>

        <div
          data-testid="summary-stat-avg"
          className="group flex flex-col justify-between gap-2 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 to-teal-50/60 p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
              Trung bình mỗi bạn
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100/90 text-emerald-700 ring-1 ring-emerald-200/80">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-emerald-900 tabular-nums">
              {displayAvgPoints.toLocaleString("vi-VN", {
                minimumFractionDigits: 0,
                maximumFractionDigits: 1,
              })}
              đ
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-emerald-700">
              Điểm Chăm TB / sinh viên
            </div>
          </div>
        </div>

        <div
          data-testid="summary-stat-active"
          className="group flex flex-col justify-between gap-2 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/90 to-yellow-50/60 p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
              Số bạn có điểm
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100/90 text-amber-700 ring-1 ring-amber-200/80">
              <UserCheck className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-amber-950 tabular-nums">
              {displayActiveWithPoints.toLocaleString("vi-VN")} /{" "}
              {displayTotalStudents.toLocaleString("vi-VN")}
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-amber-800">
              {activePct.toLocaleString("vi-VN")}% sinh viên tích cực
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-amber-200/70">
              <div
                className="h-full rounded-full bg-amber-500 transition-all duration-300"
                style={{ width: `${Math.min(100, activePct)}%` }}
              />
            </div>
          </div>
        </div>

        <div
          data-testid="summary-stat-done"
          className="group flex flex-col justify-between gap-2 rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/90 to-purple-50/60 p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-violet-700">
              Đã làm bài tập
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100/90 text-violet-700 ring-1 ring-violet-200/80">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-violet-950 tabular-nums">
              {doneExamCount.toLocaleString("vi-VN")} /{" "}
              {displayTotalStudents.toLocaleString("vi-VN")}
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-violet-700">
              {doneExamPct.toLocaleString("vi-VN")}% ·{" "}
              {totalSubmittedAttempts.toLocaleString("vi-VN")} lượt nộp
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-violet-200/70">
              <div
                className="h-full rounded-full bg-violet-500 transition-all duration-300"
                style={{ width: `${Math.min(100, doneExamPct)}%` }}
              />
            </div>
          </div>
        </div>

        <div
          data-testid="summary-stat-streak"
          className="group flex flex-col justify-between gap-2 rounded-2xl border border-orange-200 bg-gradient-to-br from-orange-50/90 to-rose-50/60 p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-orange-700">
              Đang giữ chuỗi
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-100/90 text-orange-600 ring-1 ring-orange-200/80">
              <Flame className="h-4 w-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-orange-950 tabular-nums">
              {activeStreakCount.toLocaleString("vi-VN")} bạn
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-orange-700">
              Chuỗi cao nhất: {maxStreak.toLocaleString("vi-VN")} ngày
            </div>
          </div>
        </div>
      </div>

      {/* Chăm chỉ nhất theo kỳ */}
      {props.hardestWorking7d.length > 0 && (
        <section
          data-testid="summary-top3-section"
          className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-5 shadow-sm"
        >
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="h-5 w-5 text-amber-600" />
            <h2 className="text-base font-bold text-slate-900">
              {hardestHeading}
            </h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {props.hardestWorking7d.map((s, idx) => (
              <StaggerCard
                key={s.userId}
                index={idx}
                onClick={() => setSelectedStudentId(s.userId)}
                className="rounded-xl border border-amber-200 bg-white p-3.5 flex items-center justify-between gap-2 cursor-pointer transition hover:border-amber-400 hover:shadow-xs"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-700 whitespace-nowrap">
                    Top {idx + 1} {hardestBadge}
                  </div>
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {masked ? maskDisplayName(s.fullName) : s.fullName}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {masked ? maskStudentCode(s.username) : s.username}
                  </div>
                </div>
                <div className="text-right shrink-0 whitespace-nowrap">
                  <div className="text-base font-extrabold text-blue-700">
                    +{s.breakdown.total}đ
                  </div>
                  <div className="text-[11px] font-bold text-orange-600">
                    🔥 {s.currentStreak} ngày liên tiếp
                  </div>
                </div>
              </StaggerCard>
            ))}
          </div>
        </section>
      )}

      {/* Bảng chi tiết từng sinh viên */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="h-5 w-5 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">
              Bảng chi tiết tiến độ &amp; Điểm Chăm
            </h2>
            <span
              data-testid="summary-match-badge"
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                narrowingFilterCount > 0
                  ? "border-blue-200 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-slate-100 text-slate-700"
              }`}
            >
              {narrowingFilterCount > 0
                ? `Khớp ${filteredStudents.length.toLocaleString("vi-VN")} / ${props.students.length.toLocaleString("vi-VN")} sinh viên`
                : `${props.students.length.toLocaleString("vi-VN")} sinh viên`}
            </span>
          </div>
        </div>

        {/* Thanh tìm kiếm & bộ lọc riêng cho bảng sinh viên */}
        <div className="mb-4 flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <div className="relative min-w-0 flex-1 basis-full lg:basis-auto lg:min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => {
                setStudentSearch(e.target.value);
                setClientPage(1);
              }}
              placeholder="Tìm MSV, họ tên hoặc mã lớp…"
              className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
            />
            {studentSearch && (
              <button
                type="button"
                onClick={() => {
                  setStudentSearch("");
                  setClientPage(1);
                }}
                aria-label="Xóa từ khóa tìm sinh viên"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:w-auto lg:flex-nowrap lg:items-center">
            <AnimatedSelect<
              "ALL" | "PRACTICE" | "EXAM" | "REVIEW" | "ON_TIME" | "BUG" | "BONUS"
            >
              ariaLabel="Lọc theo nguồn Điểm Chăm"
              size="sm"
              value={pointSourceFilter}
              onChange={(v) => {
                setPointSourceFilter(v);
                setClientPage(1);
              }}
              className="w-full lg:w-auto lg:min-w-[175px]"
              options={[
                { value: "ALL", label: "Tất cả nguồn điểm" },
                { value: "PRACTICE", label: "Có điểm Ôn tập" },
                { value: "EXAM", label: "Có điểm Kiểm tra" },
                { value: "REVIEW", label: "Có điểm Ôn thẻ" },
                { value: "ON_TIME", label: "Có điểm Đúng hạn" },
                { value: "BUG", label: "Có điểm Báo lỗi" },
                { value: "BONUS", label: "Có điểm Thưởng" },
              ]}
            />

            <AnimatedSelect<
              | "DEFAULT"
              | "POINTS_DESC"
              | "SCORE_DESC"
              | "STREAK_DESC"
              | "COMPLETED_DESC"
              | "NAME_ASC"
            >
              ariaLabel="Sắp xếp bảng sinh viên"
              size="sm"
              value={sortBy}
              onChange={(v) => {
                setSortBy(v);
                setClientPage(1);
              }}
              className="w-full lg:w-auto lg:min-w-[185px]"
              options={[
                { value: "DEFAULT", label: "Sắp xếp: Mặc định (Hạng)" },
                { value: "POINTS_DESC", label: "Tổng Điểm Chăm cao nhất" },
                { value: "SCORE_DESC", label: "TB mọi lượt cao nhất" },
                { value: "STREAK_DESC", label: "Chuỗi ngày cao nhất" },
                { value: "COMPLETED_DESC", label: "Số bài đã làm nhiều nhất" },
                { value: "NAME_ASC", label: "Họ và tên (A → Z)" },
              ]}
            />
          </div>

          {tableFilterCount > 0 && (
            <button
              type="button"
              onClick={resetTableFilters}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.97]"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>Xóa lọc ({tableFilterCount})</span>
            </button>
          )}
        </div>

        {/* Giao diện thẻ gọn cho điện thoại (< md), tránh phải kéo ngang 14 cột */}
        <div className="space-y-2.5 md:hidden">
          {pagedStudents.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 py-8 text-center text-xs text-slate-500">
              {props.students.length === 0 ? (
                "Chưa có sinh viên nào trong lớp đã chọn."
              ) : (
                <div className="flex flex-col items-center gap-2.5">
                  <span>
                    Không tìm thấy sinh viên nào phù hợp với bộ lọc hiện tại.
                  </span>
                  <button
                    type="button"
                    onClick={resetAllClientFilters}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Xóa bộ lọc</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            pagedStudents.map((s) => (
              <article
                key={`mobile-${s.userId}`}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-600">{`#${s.rank}`}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(s.userId)}
                        className="text-left text-sm font-bold text-blue-700 hover:underline break-words"
                      >
                        {masked ? maskDisplayName(s.fullName) : s.fullName}
                      </button>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                      <span className="font-mono">
                        {masked ? maskStudentCode(s.username) : s.username}
                      </span>
                      <span>·</span>
                      <span className="break-words">
                        {s.classes.length > 0
                          ? s.classes.join(", ")
                          : "Chưa xếp lớp"}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-extrabold text-blue-700 tabular-nums">
                      {s.breakdown.total}đ
                    </div>
                    <div className="text-[10px] font-bold text-orange-600 tabular-nums">
                      🔥 {s.currentStreak} ngày
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-slate-200/70 bg-white p-2.5 text-[11px]">
                  <div>
                    <span className="text-slate-500">Bài đã làm:</span>{" "}
                    <strong className="text-slate-800">
                      {s.assignedExamsCount > 0
                        ? `${s.completedExamsCount}/${s.assignedExamsCount}`
                        : s.completedExamsCount > 0
                        ? `${s.completedExamsCount} bài`
                        : "Chưa giao"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">TB mọi lượt:</span>{" "}
                    <strong className="text-indigo-700 tabular-nums">
                      {s.examAvgScore !== null
                        ? `${s.examAvgScore.toLocaleString("vi-VN", {
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                          })}/10`
                        : "—"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Ôn tập:</span>{" "}
                    <strong className="tabular-nums">{s.breakdown.practice}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Kiểm tra:</span>{" "}
                    <strong className="tabular-nums">{s.breakdown.exam}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Ôn thẻ:</span>{" "}
                    <strong className="tabular-nums">{s.breakdown.review}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Đúng hạn:</span>{" "}
                    <strong className="tabular-nums">{s.breakdown.onTime}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Báo lỗi:</span>{" "}
                    <strong className="tabular-nums">{s.breakdown.bug}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Thưởng:</span>{" "}
                    <strong className="text-amber-700 tabular-nums">
                      {s.breakdown.bonus > 0 ? `+${s.breakdown.bonus}` : "0"}
                    </strong>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-2 whitespace-nowrap">Hạng (Điểm Chăm)</th>
                <th className="py-2 pr-2 whitespace-nowrap">MSV</th>
                <th className="py-2 pr-2.5 whitespace-nowrap">Họ và tên</th>
                <th className="py-2 pr-2 whitespace-nowrap">Lớp</th>
                <th className="py-2 pr-2 whitespace-nowrap">Bài đã làm</th>
                <th className="py-2 pr-2 whitespace-nowrap">TB mọi lượt</th>
                <th className="py-2 pr-2 whitespace-nowrap">Chuỗi</th>
                <th className="py-2 pr-2 whitespace-nowrap">Ôn tập</th>
                <th className="py-2 pr-2 whitespace-nowrap">Kiểm tra</th>
                <th className="py-2 pr-2 whitespace-nowrap">Ôn thẻ</th>
                <th className="py-2 pr-2 whitespace-nowrap">Đúng hạn</th>
                <th className="py-2 pr-2 whitespace-nowrap">Báo lỗi</th>
                <th
                  className="py-2 pr-2 whitespace-nowrap"
                  title="Điểm thưởng chuỗi hoặc quà Điểm Chăm do Admin trao (không tính vào giới hạn 100đ học tập/ngày)"
                >
                  Thưởng
                </th>
                <th className="py-2 text-right whitespace-nowrap">Tổng Điểm Chăm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedStudents.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-8 text-center text-slate-500">
                    {props.students.length === 0 ? (
                      "Chưa có sinh viên nào trong lớp đã chọn."
                    ) : (
                      <div className="flex flex-col items-center gap-2.5">
                        <span>
                          Không tìm thấy sinh viên nào phù hợp với bộ lọc hiện tại.
                        </span>
                        <button
                          type="button"
                          onClick={resetAllClientFilters}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Xóa bộ lọc</span>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                pagedStudents.map((s, rowIdx) => (
                  <StaggerRow
                    key={s.userId}
                    index={rowIdx}
                    delayStepMs={24}
                    className="transition-colors hover:bg-blue-50/50"
                  >
                    <td className="py-2.5 pr-2 font-bold whitespace-nowrap">{`#${s.rank}`}</td>
                    <td className="py-2.5 pr-2 font-mono text-[11px] whitespace-nowrap">
                      {masked ? maskStudentCode(s.username) : s.username}
                    </td>
                    <td className="py-2.5 pr-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(s.userId)}
                        className="text-left font-semibold text-blue-700 hover:underline"
                        title="Xem chi tiết bài đã làm, giờ làm, số phút và câu đúng/sai"
                      >
                        {masked ? maskDisplayName(s.fullName) : s.fullName}
                      </button>
                    </td>
                    <td
                      className="py-2.5 pr-2 max-w-[120px] truncate text-[11px] text-slate-600 whitespace-nowrap"
                      title={s.classes.join(", ") || "Chưa xếp lớp"}
                    >
                      {s.classes.length > 0 ? (
                        s.classes.join(", ")
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Chưa xếp lớp
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 font-semibold text-slate-800 whitespace-nowrap">
                      {s.assignedExamsCount > 0 ? (
                        <>
                          {s.completedExamsCount}/{s.assignedExamsCount} bài
                          {s.submittedAttemptsCount > s.completedExamsCount
                            ? ` (${s.submittedAttemptsCount} lượt)`
                            : ""}
                        </>
                      ) : s.completedExamsCount > 0 ? (
                        <span>
                          {s.completedExamsCount} bài đã làm
                          {s.submittedAttemptsCount > s.completedExamsCount
                            ? ` (${s.submittedAttemptsCount} lượt)`
                            : ""}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-slate-400">
                          Chưa giao bài
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 font-bold text-indigo-700 whitespace-nowrap">
                      {s.examAvgScore !== null
                        ? `${s.examAvgScore.toLocaleString("vi-VN", {
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                          })}/10`
                        : "—"}
                    </td>
                    <td className="py-2.5 pr-2 text-xs font-bold text-orange-600 whitespace-nowrap">
                      <span className="inline-flex whitespace-nowrap items-center gap-0.5">
                        <Flame className="h-3.5 w-3.5 shrink-0" />
                        {s.currentStreak} ngày
                      </span>
                    </td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.practice}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.exam}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.review}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.onTime}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.bug}</td>
                    <td
                      className="py-2.5 pr-2 whitespace-nowrap text-amber-700 font-semibold"
                      title={
                        s.breakdown.bonus > 0
                          ? `Thưởng chuỗi / Admin tặng +${s.breakdown.bonus}đ`
                          : "Không có điểm thưởng riêng trong kỳ"
                      }
                    >
                      {s.breakdown.bonus > 0 ? `+${s.breakdown.bonus}` : "0"}
                    </td>
                    <td className="py-2.5 text-right font-extrabold text-blue-700 whitespace-nowrap">
                      {s.breakdown.total}đ
                    </td>
                  </StaggerRow>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={safeSummaryPage}
          totalPages={totalSummaryPages}
          totalItems={filteredStudents.length}
          pageSize={SUMMARY_PAGE_SIZE}
          itemLabel="sinh viên"
          onPageChange={(nextPage) => setClientPage(nextPage)}
        />
      </section>

      <StudentActivityModal
        student={selectedStudent}
        maskPii={masked}
        onClose={() => setSelectedStudentId(null)}
        onAttemptsChanged={() => router.refresh()}
      />
    </PageFadeIn>
  );
}
