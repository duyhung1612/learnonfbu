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
import type {
  NormalizedStudentExamItem,
  StudentEnrolledClassInfo,
  StudentEnrollmentRequestInfo,
} from "@/lib/student-exams-data";
import { StudentExamCard } from "./StudentExamCard";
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
  enrollmentRequests = [],
  headerSection,
  purchaseSection,
}: {
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
  enrollmentRequests?: StudentEnrollmentRequestInfo[];
  headerSection?: React.ReactNode;
  purchaseSection?: React.ReactNode;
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

  const classGridCols =
    classes.length === 2
      ? "grid-cols-2"
      : classes.length === 3
      ? "grid-cols-2 md:grid-cols-3"
      : "grid-cols-2 lg:grid-cols-4";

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

  const requestsSection =
    enrollmentRequests.length > 0 ? (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Yêu cầu vào lớp đang chờ / chưa được duyệt ({enrollmentRequests.length})
          </h2>
          <span className="text-[11px] text-slate-500">
            Cần hỗ trợ? Zalo CSKH:{" "}
            <a
              href="https://zalo.me/0356458178"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-blue-700 hover:underline"
            >
              0356458178
            </a>
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {enrollmentRequests.map((req) => {
            const isRejected = req.approvalStatus === "REJECTED";
            return (
              <div
                key={req.enrollmentId}
                className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                  isRejected
                    ? "border-rose-300 bg-rose-50 text-rose-950"
                    : "border-amber-300 bg-amber-50 text-amber-950"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-extrabold">
                    {req.code}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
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
                <div className="font-semibold text-slate-900">{req.name}</div>
                {isRejected ? (
                  <p className="text-[11px] leading-relaxed">
                    {req.rejectionReason ? (
                      <>
                        Lý do: <strong>{req.rejectionReason}</strong>.{" "}
                      </>
                    ) : null}
                    {req.hasPaidOrder
                      ? "Đơn thanh toán của bạn vẫn được giữ nguyên để Admin hỗ trợ hoàn/đổi. "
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
                      : "Yêu cầu đang chờ duyệt. Sau khi được duyệt bạn sẽ thấy nút vào học và làm bài tại đây."}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    ) : null;

  if (!activeClass) {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 sm:pb-10 space-y-6">
        <PageFadeIn className="space-y-6">
          {headerSection}
          {requestsSection}
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 shadow-xs space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle className="h-5 w-5 text-amber-700" />
              <span>Bạn chưa có lớp học phần nào được duyệt</span>
            </div>
            <p className="text-xs text-amber-900">
              Sau khi Admin hoặc giáo viên phụ trách duyệt yêu cầu vào lớp, toàn bộ bài kiểm
              tra, bài ôn tập và tiến độ của lớp sẽ hiển thị ngay tại đây. Cần hỗ trợ nhắn Zalo{" "}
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
          </div>
        </PageFadeIn>
        {purchaseSection}
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 sm:px-6 sm:py-6 space-y-5">
      <PageFadeIn className="space-y-5">
        {headerSection}
        {requestsSection}
          <div className="space-y-6">
            {/* Chọn lớp nếu sinh viên thuộc nhiều lớp */}
            {classes.length > 1 && (
              <div className={`grid ${classGridCols} gap-2.5`}>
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
                      }}
                      className={`flex h-full min-h-[60px] w-full min-w-0 flex-col justify-center rounded-xl px-3.5 py-2.5 text-left transition ${
                        active
                          ? "bg-blue-700 text-white shadow-sm ring-2 ring-blue-200"
                          : "border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/40"
                      }`}
                    >
                      <span className="flex w-full items-center gap-1.5 font-mono text-xs font-extrabold">
                        <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                        <span className="break-words">{cls.code}</span>
                      </span>
                      <span
                        className={`mt-1 block w-full break-words leading-snug text-[11px] font-medium ${
                          active ? "text-blue-100" : "text-slate-500"
                        }`}
                      >
                        {cls.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

      {/* Phần trên của Lớp: Thông tin lớp + 4 thẻ phân loại trạng thái */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4 sm:space-y-5">
        <div className="space-y-3 border-b border-slate-100 pb-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="shrink-0 rounded-lg bg-blue-700 px-2.5 py-1 font-mono text-xs font-bold text-white">
                  {activeClass.code}
                </span>
                <h2 className="text-lg font-bold leading-snug text-slate-900 sm:text-xl">
                  {activeClass.name}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Đã được duyệt, vào học
                </span>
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
            </div>

            <div className="flex flex-wrap items-center gap-2 md:justify-end">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                <Users className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                <span>
                  Sĩ số: {activeClass.totalActiveStudents}/
                  {activeClass.maxCapacity} sinh viên
                </span>
              </span>
              {activeClass.studentOrder !== null && (
                <span
                  title={
                    activeClass.studentOrder > activeClass.totalActiveStudents
                      ? `Đây là mã vị trí đã đăng ký (#${activeClass.studentOrder}/${activeClass.maxCapacity}), không phải thứ hạng trong ${activeClass.totalActiveStudents} sinh viên đang hoạt động.`
                      : `Số thứ tự của bạn trong lớp ${activeClass.code}`
                  }
                  className="inline-flex items-center rounded-lg border border-indigo-200/80 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 tabular-nums"
                >
                  {activeClass.studentOrder > activeClass.totalActiveStudents
                    ? `Vị trí đăng ký: #${activeClass.studentOrder} (trên sức chứa ${activeClass.maxCapacity})`
                    : `STT của bạn: #${activeClass.studentOrder}`}
                </span>
              )}
              <span className="inline-flex items-center rounded-lg border border-blue-200/80 bg-blue-50/70 px-2.5 py-1 text-xs font-semibold text-blue-800">
                Tổng bài trong lớp:{" "}
                <strong className="ml-1 font-extrabold tabular-nums">
                  {classExams.length} bài
                </strong>
              </span>
              {todoFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setTodoFilter("ALL")}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Xem tất cả trạng thái ({classExams.length})
                </button>
              )}
            </div>
          </div>

          {activeClass.isExpired && (
            <p className="rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-900">
              Gói học theo đợt 20 ngày của lớp này đã hết hạn mở bài thi mới.
              Điểm số và lịch sử làm bài của bạn vẫn được giữ ở mục Lịch sử;
              bạn có thể đăng ký đợt mới ở phần mua lớp phía dưới để tiếp tục
              luyện tập.
            </p>
          )}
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
          className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div
              role="tablist"
              aria-label="Menu bar chế độ bài trong lớp"
              className="grid flex-1 grid-cols-2 gap-1.5 rounded-xl bg-slate-100/80 p-1 sm:grid-cols-4"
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
                    className={`relative flex h-full min-h-[52px] w-full flex-col justify-center rounded-lg px-3 py-2 text-left transition ${
                      isActive
                        ? "text-white"
                        : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="student-class-menu-pill"
                        transition={{ duration: 0.28, ease: UX_SPRING }}
                        className="absolute inset-0 rounded-lg bg-blue-700 shadow-xs"
                      />
                    )}
                    <span className="relative z-10 flex items-center justify-between gap-1.5 text-xs font-bold">
                      <span className="inline-flex min-w-0 items-center gap-1">
                        {tab.key === "EXAM_AFTER_CLOSE" && (
                          <Lock className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="break-words leading-snug">{tab.label}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-slate-200/90 text-slate-700"
                        }`}
                      >
                        {count}
                      </span>
                    </span>
                    <span
                      className={`relative z-10 mt-0.5 block break-words text-[10px] leading-snug ${
                        isActive ? "text-blue-100" : "text-slate-500"
                      }`}
                    >
                      {tab.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-64 lg:shrink-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm bài trong lớp..."
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-8 pr-8 text-xs outline-none focus:border-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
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
