"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertCircle,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  GraduationCap,
  Headphones,
  Layers,
  Link2,
  ListChecks,
  Lock,
  PenLine,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import type { RevealModeKey } from "@/lib/exam-meta";
import type {
  NormalizedStudentExamItem,
  StudentEnrolledClassInfo,
} from "@/lib/student-exams-data";
import { StudentExamCard } from "./StudentExamCard";
import { StaggerCard, UX_SPRING } from "./MotionPrimitives";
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

// Các phần ôn tập theo kỹ năng, hiện ngay trên đầu trang lớp như web TA1 cũ
const SKILL_GROUPS = [
  { key: "MULTIPLE_CHOICE", label: "Trắc nghiệm", icon: ListChecks, tone: "border-blue-200 bg-blue-50/60", title: "text-blue-800" },
  { key: "READING", label: "Bài đọc", icon: BookOpen, tone: "border-emerald-200 bg-emerald-50/60", title: "text-emerald-800" },
  { key: "ESSAY", label: "Tự luận", icon: PenLine, tone: "border-violet-200 bg-violet-50/60", title: "text-violet-800" },
  { key: "LISTENING", label: "Bài nghe", icon: Headphones, tone: "border-amber-200 bg-amber-50/60", title: "text-amber-800" },
  { key: "MATCHING", label: "Nối cặp", icon: Link2, tone: "border-cyan-200 bg-cyan-50/60", title: "text-cyan-800" },
  { key: "MIXED", label: "Bài tổng hợp", icon: Layers, tone: "border-slate-200 bg-slate-50", title: "text-slate-800" },
] as const;

function examSkillKey(exam: NormalizedStudentExamItem): string {
  const types = exam.sectionTypes ?? [];
  if (types.length === 1) return types[0];
  return "MIXED";
}

export function StudentClassesClient({
  classes,
  exams,
}: {
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
}) {
  const [selectedClassId, setSelectedClassId] = useState(
    classes[0]?.classId ?? ""
  );
  const [todoFilter, setTodoFilter] = useState<ClassTodoFilter>("ALL");
  const [revealTab, setRevealTab] = useState<RevealMenuTab>("ALL");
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

  const skillGroups = useMemo(() => {
    return SKILL_GROUPS.map((g) => ({
      ...g,
      exams: classExams.filter((ex) => examSkillKey(ex) === g.key),
    })).filter((g) => g.exams.length > 0);
  }, [classExams]);

  const visibleExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classExams.filter((ex) => {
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
  }, [classExams, revealTab, searchQuery, todoFilter]);

  if (!activeClass) {
    return (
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
    );
  }

  return (
    <div className="space-y-6">
      {/* Chọn lớp nếu sinh viên thuộc nhiều lớp */}
      {classes.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {classes.map((cls) => {
            const active = cls.classId === activeClass.classId;
            return (
              <button
                key={cls.classId}
                type="button"
                onClick={() => {
                  setSelectedClassId(cls.classId);
                  setTodoFilter("ALL");
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-blue-700 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/40"
                }`}
              >
                <GraduationCap className="h-4 w-4" />
                <span>
                  {cls.code} — {cls.name}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Phần trên của Lớp: Thông tin lớp + 4 thẻ phân loại trạng thái */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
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

        {/* Các phần ôn tập theo kỹ năng: hiện luôn, bấm vào bài là làm ngay */}
        {skillGroups.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-sm font-extrabold text-slate-900">
              Các phần ôn tập
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {skillGroups.map((g) => {
                const Icon = g.icon;
                return (
                  <div
                    key={g.key}
                    className={`rounded-xl border p-3.5 ${g.tone}`}
                  >
                    <div
                      className={`flex items-center justify-between text-sm font-extrabold ${g.title}`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Icon className="h-4 w-4" />
                        {g.label}
                      </span>
                      <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {g.exams.length} bài
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {g.exams.map((ex) => (
                        <Link
                          key={ex.id}
                          href={`/student/exams/${ex.id}`}
                          title={ex.title}
                          className="inline-flex max-w-full items-center gap-1 rounded-lg border border-white bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 shadow-xs transition hover:border-blue-300 hover:text-blue-700"
                        >
                          {ex.submittedCount > 0 && (
                            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                          )}
                          <span className="truncate">{ex.title}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 4 ô trạng thái: Phải làm ngay / Chưa làm / Sắp làm / Đã làm */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() =>
              setTodoFilter((prev) => (prev === "DO_NOW" ? "ALL" : "DO_NOW"))
            }
            className={`rounded-xl border p-3.5 text-left transition ${
              todoFilter === "DO_NOW"
                ? "border-rose-500 bg-rose-50 ring-2 ring-rose-200"
                : "border-rose-200 bg-rose-50/60 hover:border-rose-400"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-rose-800">
              <span>Phải làm ngay</span>
              <Sparkles className="h-4 w-4 text-rose-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-rose-700">
              {countsByTodo.doNow}
            </div>
            <div className="mt-0.5 text-[11px] text-rose-700/80">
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
            className={`rounded-xl border p-3.5 text-left transition ${
              todoFilter === "UNCOMPLETED"
                ? "border-amber-500 bg-amber-50 ring-2 ring-amber-200"
                : "border-amber-200 bg-amber-50/60 hover:border-amber-400"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-amber-800">
              <span>Bài chưa làm</span>
              <BookOpenCheck className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700">
              {countsByTodo.uncompleted}
            </div>
            <div className="mt-0.5 text-[11px] text-amber-800/80">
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
            className={`rounded-xl border p-3.5 text-left transition ${
              todoFilter === "UPCOMING"
                ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200"
                : "border-indigo-200 bg-indigo-50/60 hover:border-indigo-400"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-indigo-800">
              <span>Bài sắp làm</span>
              <Clock className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-indigo-700">
              {countsByTodo.upcoming}
            </div>
            <div className="mt-0.5 text-[11px] text-indigo-800/80">
              Chưa đến giờ mở bài kiểm tra
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setTodoFilter((prev) => (prev === "DONE" ? "ALL" : "DONE"))
            }
            className={`rounded-xl border p-3.5 text-left transition ${
              todoFilter === "DONE"
                ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200"
                : "border-emerald-200 bg-emerald-50/60 hover:border-emerald-400"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-emerald-800">
              <span>Bài đã làm</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700">
              {countsByTodo.done}
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-800/80">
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Menu bar chế độ bài trong lớp"
              className="flex flex-wrap items-center gap-1.5"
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
                    className={`relative rounded-xl px-3.5 py-2 text-left transition ${
                      isActive
                        ? "text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="student-class-menu-pill"
                        transition={{ duration: 0.28, ease: UX_SPRING }}
                        className="absolute inset-0 rounded-xl bg-blue-700 shadow-xs"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2 text-xs font-bold">
                      {tab.key === "EXAM_AFTER_CLOSE" && (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {count}
                      </span>
                    </span>
                    <span
                      className={`relative z-10 mt-0.5 block text-[10px] ${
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
          <div className="grid gap-5 md:grid-cols-2">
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
  );
}
