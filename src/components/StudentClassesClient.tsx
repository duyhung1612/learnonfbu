"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  GraduationCap,
  Lock,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { RevealModeKey } from "@/lib/exam-meta";
import type { QuestionKind } from "@/lib/parsers/types";
import type {
  NormalizedStudentExamItem,
  StudentEnrolledClassInfo,
} from "@/lib/student-exams-data";
import {
  SKILL_NAV_META,
  doesExamMatchUnitKey,
  formatUnitKeyLabel,
  toSkillNavExamSummary,
} from "@/lib/student-skill-nav";
import { StudentExamCard } from "./StudentExamCard";
import { StudentPinnedSkillBar } from "./StudentPinnedSkillBar";
import { PageFadeIn, StaggerCard, UX_SPRING } from "./MotionPrimitives";
import { BatchDeadlineCountdown } from "./BatchDeadlineCountdown";

type ClassTodoFilter = "ALL" | "DO_NOW" | "UNCOMPLETED" | "UPCOMING" | "DONE";
type RevealMenuTab = "ALL" | RevealModeKey;

const REVEAL_MENU_TABS: Array<{
  key: RevealMenuTab;
  label: string;
  subtitle: string;
}> = [
  {
    key: "ALL",
    label: "Tất cả bài",
    subtitle: "Toàn bộ bài được giao",
  },
  {
    key: "EXAM_AFTER_SUBMIT",
    label: "Bài kiểm tra",
    subtitle: "Hiện đáp án sau khi nộp",
  },
  {
    key: "PRACTICE_IMMEDIATE",
    label: "Ôn tập",
    subtitle: "Hiện ngay từng câu",
  },
  {
    key: "EXAM_AFTER_CLOSE",
    label: "Kiểm tra chặt",
    subtitle: "Hiện sau giờ đóng bài",
  },
];

export function StudentClassesClient({
  classes,
  exams,
  headerSection,
  purchaseSection,
}: {
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
  headerSection?: React.ReactNode;
  purchaseSection?: React.ReactNode;
}) {
  const [selectedClassId, setSelectedClassId] = useState(
    classes[0]?.classId ?? ""
  );
  const [todoFilter, setTodoFilter] = useState<ClassTodoFilter>("ALL");
  const [revealTab, setRevealTab] = useState<RevealMenuTab>("ALL");
  const [skillFilter, setSkillFilter] = useState<QuestionKind | null>(null);
  const [unitFilter, setUnitFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const activeClass =
    classes.find((c) => c.classId === selectedClassId) ?? classes[0] ?? null;

  const classExams = useMemo(() => {
    if (!activeClass) return [];
    return exams.filter((exam) => {
      if (exam.assignedClassIds.includes(activeClass.classId)) return true;
      // Nếu bài chỉ giao riêng theo cá nhân không gắn lớp cụ thể
      return exam.assignedClassIds.length === 0 && exam.assignedDirectly;
    });
  }, [activeClass, exams]);

  const classNavExams = useMemo(
    () => classExams.map(toSkillNavExamSummary),
    [classExams]
  );

  const countsByTodo = useMemo(() => {
    let doNow = 0;
    let uncompleted = 0;
    let upcoming = 0;
    let done = 0;
    for (const ex of classExams) {
      if (ex.todoBucket === "DO_NOW" || ex.todoBucket === "IN_PROGRESS") {
        doNow++;
      }
      if (ex.submittedCount === 0) uncompleted++;
      if (ex.todoBucket === "UPCOMING") upcoming++;
      if (ex.submittedCount > 0) done++;
    }
    return { doNow, uncompleted, upcoming, done };
  }, [classExams]);

  const countsByReveal = useMemo(() => {
    return {
      ALL: classExams.length,
      EXAM_AFTER_SUBMIT: classExams.filter(
        (e) => e.revealMode === "EXAM_AFTER_SUBMIT"
      ).length,
      PRACTICE_IMMEDIATE: classExams.filter(
        (e) => e.revealMode === "PRACTICE_IMMEDIATE"
      ).length,
      EXAM_AFTER_CLOSE: classExams.filter(
        (e) => e.revealMode === "EXAM_AFTER_CLOSE"
      ).length,
    };
  }, [classExams]);

  const visibleExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classExams.filter((ex) => {
      if (skillFilter) {
        const hasCount = (ex.questionCountsByType?.[skillFilter] ?? 0) > 0;
        const hasType =
          ex.questionCount > 0 && ex.sectionTypes.includes(skillFilter);
        if (!hasCount && !hasType) return false;
      }
      if (unitFilter && !doesExamMatchUnitKey(ex, unitFilter)) {
        return false;
      }
      if (revealTab !== "ALL" && ex.revealMode !== revealTab) return false;
      if (
        todoFilter === "DO_NOW" &&
        ex.todoBucket !== "DO_NOW" &&
        ex.todoBucket !== "IN_PROGRESS"
      ) {
        return false;
      }
      if (todoFilter === "UNCOMPLETED" && ex.submittedCount > 0) return false;
      if (todoFilter === "UPCOMING" && ex.todoBucket !== "UPCOMING") {
        return false;
      }
      if (todoFilter === "DONE" && ex.submittedCount === 0) return false;
      if (q) {
        const hay =
          `${ex.title} ${ex.shareCode} ${ex.subject} ${ex.language}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classExams, revealTab, searchQuery, skillFilter, todoFilter, unitFilter]);

  if (!activeClass) {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <PageFadeIn className="space-y-6">
          {headerSection}
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 shadow-xs space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle className="h-5 w-5 text-amber-700" />
              <span>Bạn chưa được xếp vào lớp học phần nào</span>
            </div>
            <p className="text-xs text-amber-900">
              Sau khi Quản trị viên hoặc Giảng viên duyệt xếp lớp, toàn bộ bài kiểm
              tra, bài ôn tập và tiến độ của lớp sẽ hiển thị ngay tại đây.
            </p>
          </div>
        </PageFadeIn>
        {purchaseSection}
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6 space-y-5">
      <PageFadeIn className="space-y-5">
        {classNavExams.length > 0 && (
          <StudentPinnedSkillBar
            exams={classNavExams}
            activeSkillKey={skillFilter}
            activeUnitKey={unitFilter}
            onSelectSkillFilter={(skill) => setSkillFilter(skill)}
            onSelectUnitFilter={(unitKey) => setUnitFilter(unitKey)}
          />
        )}
        {headerSection}
          <div className="space-y-6">
            {/* Chọn lớp nếu sinh viên thuộc nhiều lớp */}
            {classes.length > 1 && (
              <div
                className={`grid ${
                  classes.length === 1 ? "grid-cols-1" : "grid-cols-2"
                } gap-2 md:flex md:flex-wrap`}
              >
                {classes.map((cls) => {
                  const active = cls.classId === activeClass.classId;
                  return (
                    <button
                      key={cls.classId}
                      type="button"
                      title={`${cls.code} — ${cls.name}`}
                      onClick={() => {
                        setSelectedClassId(cls.classId);
                        setTodoFilter("ALL");
                        setSkillFilter(null);
                        setUnitFilter(null);
                      }}
                      className={`flex h-full min-h-[58px] w-full min-w-0 flex-col items-start justify-center rounded-xl px-3 py-2 text-left text-xs transition md:inline-flex md:h-auto md:min-h-0 md:w-auto md:flex-row md:items-center md:gap-2 md:px-4 ${
                        active
                          ? "bg-blue-700 text-white shadow-sm"
                          : "border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/40"
                      }`}
                    >
                      <span className="w-full min-w-0 md:hidden">
                        <span className="flex w-full items-center gap-1.5 font-mono text-xs font-extrabold">
                          <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{cls.code}</span>
                        </span>
                        <span
                          className={`mt-0.5 block w-full truncate text-[11px] font-medium ${
                            active ? "text-blue-100" : "text-slate-500"
                          }`}
                        >
                          {cls.name}
                        </span>
                      </span>
                      <span className="hidden md:inline-flex md:items-center md:gap-2 font-bold">
                        <GraduationCap className="h-4 w-4 shrink-0" />
                        <span>
                          {cls.code} — {cls.name}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

      {/* Phần trên của Lớp: Thông tin lớp + 4 thẻ phân loại trạng thái */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-blue-700 px-2.5 py-1 font-mono text-xs font-bold text-white">
                {activeClass.code}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                <Users className="h-3.5 w-3.5 text-blue-600" />
                Sĩ số: {activeClass.totalActiveStudents}/
                {activeClass.maxCapacity} sinh viên
              </span>
              {activeClass.studentOrder !== null && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                  STT của bạn: #{activeClass.studentOrder}
                </span>
              )}
              {activeClass.isExpired ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700">
                  <AlertCircle className="h-3.5 w-3.5" />
                  {activeClass.batchName ? `${activeClass.batchName} · ` : ""}
                  Đã hết hạn đợt
                </span>
              ) : (activeClass.batchName || activeClass.expiresAt) ? (
                <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>{activeClass.batchName || "Đợt học hiện tại"}</span>
                  {activeClass.expiresAt && (
                    <BatchDeadlineCountdown
                      endsAt={activeClass.expiresAt}
                      prefix="· Hạn "
                      compact
                    />
                  )}
                </span>
              ) : null}
            </div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
              {activeClass.name}
            </h1>
            <p className="text-xs text-slate-600">
              Tổng bài trong lớp: <strong>{classExams.length} bài</strong>
            </p>
            {activeClass.isExpired && (
              <p className="mt-1 rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-900">
                Gói học theo đợt 20 ngày của lớp này đã hết hạn mở bài thi mới.
                Điểm số và lịch sử làm bài của bạn vẫn được giữ ở mục Lịch sử;
                bạn có thể đăng ký đợt mới ở phần mua lớp phía dưới để tiếp tục
                luyện tập.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {skillFilter && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 ring-1 ring-blue-200">
                <span>Phần: {SKILL_NAV_META[skillFilter].label}</span>
                <button
                  type="button"
                  onClick={() => setSkillFilter(null)}
                  aria-label="Bỏ lọc phần kỹ năng"
                  className="rounded-full p-0.5 hover:bg-blue-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
            {unitFilter && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200">
                <span>{formatUnitKeyLabel(unitFilter, classExams)}</span>
                <button
                  type="button"
                  onClick={() => setUnitFilter(null)}
                  aria-label="Bỏ lọc Unit"
                  className="rounded-full p-0.5 hover:bg-indigo-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
            {todoFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setTodoFilter("ALL")}
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Xem tất cả trạng thái ({classExams.length})
              </button>
            )}
          </div>
        </div>

        {/* 4 ô trạng thái: Phải làm ngay / Chưa làm / Sắp làm / Đã làm */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() =>
              setTodoFilter((prev) => (prev === "DO_NOW" ? "ALL" : "DO_NOW"))
            }
            className={`flex h-full flex-col justify-between rounded-xl border p-3 text-left transition sm:p-3.5 ${
              todoFilter === "DO_NOW"
                ? "border-rose-500 bg-rose-50 ring-2 ring-rose-200"
                : "border-rose-200 bg-rose-50/60 hover:border-rose-400"
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-bold text-rose-800">
              <span className="leading-snug">Phải làm ngay</span>
              <Sparkles className="h-4 w-4 shrink-0 text-rose-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-rose-700 tabular-nums">
              {countsByTodo.doNow}
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-rose-700/80">
              Bài đang mở chưa nộp hoặc làm dở
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setTodoFilter((prev) =>
                prev === "UNCOMPLETED" ? "ALL" : "UNCOMPLETED"
              )
            }
            className={`flex h-full flex-col justify-between rounded-xl border p-3 text-left transition sm:p-3.5 ${
              todoFilter === "UNCOMPLETED"
                ? "border-amber-500 bg-amber-50 ring-2 ring-amber-200"
                : "border-amber-200 bg-amber-50/60 hover:border-amber-400"
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-bold text-amber-800">
              <span className="leading-snug">Bài chưa làm</span>
              <BookOpenCheck className="h-4 w-4 shrink-0 text-amber-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
              {countsByTodo.uncompleted}
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-amber-800/80">
              Chưa có lượt nộp bài nào
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setTodoFilter((prev) =>
                prev === "UPCOMING" ? "ALL" : "UPCOMING"
              )
            }
            className={`flex h-full flex-col justify-between rounded-xl border p-3 text-left transition sm:p-3.5 ${
              todoFilter === "UPCOMING"
                ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200"
                : "border-indigo-200 bg-indigo-50/60 hover:border-indigo-400"
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-bold text-indigo-800">
              <span className="leading-snug">Bài sắp làm</span>
              <Clock className="h-4 w-4 shrink-0 text-indigo-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-indigo-700 tabular-nums">
              {countsByTodo.upcoming}
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-indigo-800/80">
              Chưa đến giờ mở bài kiểm tra
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setTodoFilter((prev) => (prev === "DONE" ? "ALL" : "DONE"))
            }
            className={`flex h-full flex-col justify-between rounded-xl border p-3 text-left transition sm:p-3.5 ${
              todoFilter === "DONE"
                ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200"
                : "border-emerald-200 bg-emerald-50/60 hover:border-emerald-400"
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-bold text-emerald-800">
              <span className="leading-snug">Bài đã làm</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
              {countsByTodo.done}
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-emerald-800/80">
              Đã hoàn thành tối thiểu 1 lượt
            </div>
          </button>
        </div>
      </section>

      {/* Bên dưới của Lớp: Menu bar phân loại theo Chế độ hiện đáp án */}
      <section className="space-y-4">
        <div
          data-testid="class-reveal-menubar"
          className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div
              role="tablist"
              aria-label="Menu bar chế độ bài trong lớp"
              className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:flex sm:flex-wrap sm:items-center sm:gap-1.5"
            >
              {REVEAL_MENU_TABS.map((tab) => {
                const isActive = revealTab === tab.key;
                const count = countsByReveal[tab.key];
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`class-tab-${tab.key}`}
                    onClick={() => setRevealTab(tab.key)}
                    className={`relative flex h-full min-h-[54px] w-full flex-col justify-center rounded-xl border px-3 py-2 text-left transition sm:h-auto sm:min-h-0 sm:w-auto sm:border-0 sm:px-3.5 ${
                      isActive
                        ? "border-blue-700 text-white"
                        : "border-slate-200/80 bg-slate-50/70 text-slate-700 hover:bg-slate-100 sm:bg-transparent"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="student-class-menu-pill"
                        transition={{ duration: 0.28, ease: UX_SPRING }}
                        className="absolute inset-0 rounded-xl bg-blue-700 shadow-xs"
                      />
                    )}
                    <span className="relative z-10 flex items-center justify-between gap-1.5 text-xs font-bold sm:justify-start sm:gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1">
                        {tab.key === "EXAM_AFTER_CLOSE" && (
                          <Lock className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">{tab.label}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {count}
                      </span>
                    </span>
                    <span
                      className={`relative z-10 mt-0.5 block text-[10px] leading-snug ${
                        isActive ? "text-blue-100" : "text-slate-500"
                      }`}
                    >
                      {tab.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm bài trong lớp..."
                className="w-full rounded-xl border border-slate-300 py-2 pl-8 pr-3 text-xs outline-none focus:border-blue-600"
              />
            </div>
          </div>
        </div>

        {/* Danh sách bài bên dưới menu bar */}
        {visibleExams.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Không có bài kiểm tra hay bài ôn tập nào khớp mục đã chọn trong lớp{" "}
            <strong>{activeClass.code}</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:gap-5">
            {visibleExams.map((exam, idx) => {
              const clsPeer = exam.peerStatsByClass?.[activeClass.classId];
              const scopedExam = clsPeer
                ? {
                    ...exam,
                    classTotalStudents: clsPeer.totalStudents,
                    classCompletedCount: clsPeer.completedStudents,
                  }
                : exam;
              return (
                <StaggerCard key={exam.id} index={idx}>
                  <StudentExamCard exam={scopedExam} />
                </StaggerCard>
              );
            })}
          </div>
        )}
      </section>
          </div>
        </PageFadeIn>
        {purchaseSection}
      </main>
  );
}
