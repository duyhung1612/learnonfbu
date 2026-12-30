"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { prefetchRouteOnce, scheduleIdlePrefetch } from "@/lib/route-prefetch";
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Hash,
  Layers,
  Lock,
  Presentation,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  formatWatchDuration,
  type LearningResourceKindValue,
} from "@/lib/learning-resources/types";

export interface StudentClassLearningResourceItem {
  id: string;
  classId: string;
  kind: LearningResourceKindValue;
  title: string;
  chapter: string | null;
  description: string | null;
  sortOrder: number;
  isOpen: boolean;
  publishedAt?: string;
  teacherName?: string;
  maxViews: number | null;
  maxViewDurationMinutes: number | null;
  renderedItemCount: number;
  myViewCount: number;
  myTotalDurationSeconds: number;
  myLastItemLabel: string | null;
  myLastViewedAt: string | null;
}
import type { RevealModeKey } from "@/lib/exam-meta";
import type {
  NormalizedStudentExamItem,
  StudentEnrolledClassInfo,
  StudentEnrollmentRequestInfo,
} from "@/lib/student-exams-data";
import { StudentExamCard } from "./StudentExamCard";
import { PageFadeIn, StaggerCard, UX_SPRING } from "./MotionPrimitives";
import { BatchDeadlineCountdown } from "./BatchDeadlineCountdown";
import { PremiumMomentEffect } from "./PremiumMomentEffect";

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
  learningResources = [],
  enrollmentRequests = [],
  initialClassId,
  headerSection,
  purchaseSection,
  isPremium = false,
}: {
  classes: StudentEnrolledClassInfo[];
  exams: NormalizedStudentExamItem[];
  learningResources?: StudentClassLearningResourceItem[];
  enrollmentRequests?: StudentEnrollmentRequestInfo[];
  initialClassId?: string;
  headerSection?: React.ReactNode;
  purchaseSection?: React.ReactNode;
  isPremium?: boolean;
}) {
  const router = useRouter();
  const [selectedClassId, setSelectedClassId] = useState(
    (initialClassId && classes.some((c) => c.classId === initialClassId)
      ? initialClassId
      : classes[0]?.classId) ?? ""
  );
  const [highlightedClassId] = useState(
    initialClassId && classes.some((c) => c.classId === initialClassId)
      ? initialClassId
      : null
  );
  const [todoFilter, setTodoFilter] = useState<ClassTodoFilter>("ALL");

  useEffect(() => {
    if (!highlightedClassId) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById(`student-active-class-${highlightedClassId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [highlightedClassId]);
  const [revealTab, setRevealTab] = useState<RevealMenuTab>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const activeClass =
    classes.find((c) => c.classId === selectedClassId) ?? classes[0] ?? null;

  const classLearningResources = useMemo(() => {
    if (!activeClass) return [];
    return learningResources.filter((r) => r.classId === activeClass.classId);
  }, [activeClass, learningResources]);

  const classExams = useMemo(() => {
    if (!activeClass) return [];
    return exams.filter((exam) => {
      if (exam.assignedClassIds.includes(activeClass.classId)) return true;
      // Nếu bài chỉ giao riêng theo cá nhân không gắn lớp cụ thể
      return exam.assignedClassIds.length === 0 && exam.assignedDirectly;
    });
  }, [activeClass, exams]);

  useEffect(() => {
    const priorityExams = [...classExams]
      .filter((e) => e.activeAttemptId || e.group === "OPEN")
      .sort((a, b) => (b.activeAttemptId ? 1 : 0) - (a.activeAttemptId ? 1 : 0))
      .slice(0, 2)
      .map((e) => `/student/exams/${e.id}`);
    return scheduleIdlePrefetch(router, ["/student", ...priorityExams], 280);
  }, [router, classExams]);

  const classGridCols =
    classes.length === 2
      ? "grid-cols-2"
      : classes.length === 3
      ? "grid-cols-2 md:grid-cols-3"
      : "grid-cols-2 lg:grid-cols-4";

  const hasStudentOrder = activeClass?.studentOrder !== null && activeClass?.studentOrder !== undefined;
  const infoGridCols = hasStudentOrder
    ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
    : "grid-cols-1 sm:grid-cols-3";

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
                      : "Đang chờ Admin/giảng viên duyệt"}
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
                      ? "Đã ghi nhận thanh toán — chờ Admin/giảng viên duyệt mở lớp."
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
              Sau khi Admin hoặc giảng viên phụ trách duyệt yêu cầu vào lớp, toàn bộ bài kiểm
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
              <div className={`grid ${classGridCols} gap-2.5 sm:gap-3`}>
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
                      className={`group flex h-full min-h-[72px] w-full min-w-0 flex-col items-start gap-2.5 rounded-2xl px-3.5 py-3 text-left transition-all duration-200 sm:flex-row sm:items-center sm:gap-3 sm:px-4 ${
                        active
                          ? isPremium
                            ? "fbu-premium-class-tab-active"
                            : "bg-blue-700 bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-md shadow-blue-700/15 ring-2 ring-blue-200/80"
                          : isPremium
                          ? "fbu-premium-class-tab-idle border border-amber-200/80 bg-white text-slate-700 shadow-xs hover:-translate-y-0.5 hover:bg-amber-50/45"
                          : "border border-slate-200/80 bg-white text-slate-700 shadow-xs hover:-translate-y-0.5 hover:border-blue-300 hover:bg-blue-50/40 hover:shadow-sm"
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${
                          active
                            ? isPremium
                              ? "bg-amber-300/20 text-yellow-200 ring-1 ring-amber-200/45"
                              : "bg-white/20 text-white ring-1 ring-white/25"
                            : isPremium
                            ? "border border-amber-200/90 bg-amber-50 text-amber-700 group-hover:border-amber-400"
                            : "border border-slate-200/80 bg-slate-100 text-slate-600 group-hover:border-blue-200/80 group-hover:bg-blue-100 group-hover:text-blue-700"
                        }`}
                      >
                        <GraduationCap className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block break-words font-mono text-xs font-extrabold tracking-tight ${
                            active ? "text-white" : "text-slate-900"
                          }`}
                        >
                          {cls.code}
                        </span>
                        <span
                          className={`mt-0.5 block break-words text-[11px] font-medium leading-snug ${
                            active
                              ? isPremium
                                ? "text-amber-100/90"
                                : "text-blue-100"
                              : "text-slate-500"
                          }`}
                        >
                          {cls.name}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

      {/* Phần trên của Lớp: Thông tin lớp + 4 thẻ phân loại trạng thái */}
      <section
        id={`student-active-class-${activeClass.classId}`}
        className={`relative rounded-2xl border p-4 shadow-sm sm:p-6 space-y-5 scroll-mt-24 ${
          highlightedClassId === activeClass.classId
            ? "fbu-notif-highlight "
            : ""
        }${
          isPremium
            ? "fbu-premium-card border-2 border-amber-400"
            : "border-slate-200/80 bg-white"
        }`}
      >
        {isPremium && (
          <>
            <div aria-hidden="true" className="fbu-premium-sheen-layer" />
            <PremiumMomentEffect
              variant="enter-class"
              scopeKey={activeClass.classId}
            />
          </>
        )}
        <div className="relative z-10 space-y-4">
          {/* Hàng tiêu đề lớp */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:gap-3">
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-xs font-extrabold tracking-wide shadow-xs ${
                  isPremium
                    ? "fbu-premium-badge"
                    : "bg-blue-700 text-white"
                }`}
              >
                <GraduationCap
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isPremium ? "" : "text-blue-100"
                  }`}
                />
                {activeClass.code}
              </span>
              <h2 className="min-w-0 text-lg font-extrabold leading-snug tracking-tight text-slate-900 sm:text-xl">
                {activeClass.name}
              </h2>
            </div>

            {(activeClass.isExpired ||
              activeClass.batchName ||
              activeClass.expiresAt ||
              todoFilter !== "ALL") && (
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {activeClass.isExpired ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {activeClass.batchName ? `${activeClass.batchName} · ` : ""}
                      Đã hết hạn đợt
                    </span>
                  </span>
                ) : activeClass.batchName || activeClass.expiresAt ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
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

                {todoFilter !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => setTodoFilter("ALL")}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                  >
                    <X className="h-3 w-3 shrink-0" />
                    Xem tất cả ({classExams.length})
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Bài giảng PowerPoint & Bài thực hành Excel — đặt nổi bật ngay đầu lớp để điện thoại bấm mở <= 2 chạm */}
          {classLearningResources.length > 0 && (
            <div
              data-testid="student-class-learning-resources"
              className="rounded-2xl border border-amber-200/90 bg-amber-50/45 p-3.5 sm:p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-extrabold text-slate-900 sm:text-sm">
                  <Presentation className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    Bài giảng &amp; Thực hành của lớp ({classLearningResources.length})
                  </span>
                </h3>
                <Link
                  href={`/student/resources?classId=${encodeURIComponent(activeClass.classId)}`}
                  className="text-xs font-bold text-blue-700 hover:underline"
                >
                  Mở trang Bài giảng →
                </Link>
              </div>

              <div className="grid gap-2.5 md:grid-cols-2">
                {classLearningResources.map((res) => {
                  const isPptx = res.kind === "PPTX_LECTURE";
                  const unit = isPptx ? "slide" : "sheet";
                  const reachedLimit =
                    res.maxViews !== null && res.myViewCount >= res.maxViews;
                  return (
                    <Link
                      key={res.id}
                      href={`/student/resources/${res.id}`}
                      data-testid={`open-resource-${res.id}`}
                      onMouseEnter={() =>
                        prefetchRouteOnce(router, `/student/resources/${res.id}`)
                      }
                      onFocus={() =>
                        prefetchRouteOnce(router, `/student/resources/${res.id}`)
                      }
                      onTouchStart={() =>
                        prefetchRouteOnce(router, `/student/resources/${res.id}`)
                      }
                      className="group flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs transition hover:border-amber-400 hover:shadow-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${
                                isPptx
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {isPptx ? (
                                <Presentation className="h-3 w-3" />
                              ) : (
                                <FileSpreadsheet className="h-3 w-3" />
                              )}
                              <span>{isPptx ? "PowerPoint" : "Excel"}</span>
                            </span>
                            {res.chapter && (
                              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-600">
                                {res.chapter}
                              </span>
                            )}
                          </div>
                          <span className="font-mono font-bold text-slate-600">
                            {res.renderedItemCount} {unit}
                          </span>
                        </div>
                        <div className="break-words text-sm font-extrabold leading-snug text-slate-900 group-hover:text-blue-700">
                          {res.title}
                        </div>
                        <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                          {res.teacherName && <span>GV: {res.teacherName}</span>}
                          {res.publishedAt && (
                            <span>
                              Đăng:{" "}
                              {new Intl.DateTimeFormat("vi-VN", {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                timeZone: "Asia/Ho_Chi_Minh",
                              }).format(new Date(res.publishedAt))}
                            </span>
                          )}
                          <span>
                            Đã xem: <strong>{res.myViewCount}</strong>
                            {res.maxViews !== null ? `/${res.maxViews}` : ""}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="min-w-0 truncate text-[11px] text-slate-500">
                          {res.myLastItemLabel
                            ? `Gần nhất: ${res.myLastItemLabel}`
                            : res.myTotalDurationSeconds > 0
                            ? formatWatchDuration(res.myTotalDurationSeconds)
                            : "Bấm để mở xem ngay"}
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                            reachedLimit
                              ? "border border-rose-200 bg-rose-50 text-rose-700"
                              : isPptx
                              ? "bg-amber-600 text-white group-hover:bg-amber-700"
                              : "bg-emerald-700 text-white group-hover:bg-emerald-800"
                          }`}
                        >
                          {reachedLimit ? (
                            <>
                              <Lock className="h-3.5 w-3.5" />
                              <span>Hết lượt</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              <span>{res.myViewCount > 0 ? "Xem tiếp" : "Mở xem"}</span>
                            </>
                          )}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hàng thẻ thông tin chia đều cân đối */}
          <div className={`grid ${infoGridCols} gap-2.5 sm:gap-3`}>
            <div className="flex h-full items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-100 text-emerald-700">
                <ShieldCheck className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium leading-tight text-slate-500">
                  Trạng thái
                </div>
                <div className="mt-0.5 text-[13px] font-bold leading-snug text-emerald-700">
                  Đã được duyệt, vào học
                </div>
              </div>
            </div>

            <div className="flex h-full items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-200/80 bg-sky-100 text-sky-700">
                <Users className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium leading-tight text-slate-500">
                  Sĩ số
                </div>
                <div className="mt-0.5 text-[13px] font-bold leading-snug text-slate-900 tabular-nums">
                  {activeClass.totalActiveStudents}/{activeClass.maxCapacity} sinh viên
                </div>
              </div>
            </div>

            {activeClass.studentOrder !== null && (
              <div
                title={`Số thứ tự bạn đã nhập trong lớp ${activeClass.code}`}
                className="flex h-full items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-100 text-indigo-700">
                  <Hash className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium leading-tight text-slate-500">
                    STT của bạn
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
                    <span className="text-[13px] font-extrabold text-indigo-700 tabular-nums">
                      #{activeClass.studentOrder}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex h-full items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200/80 bg-blue-100 text-blue-700">
                <Layers className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium leading-tight text-slate-500">
                  Tổng bài trong lớp
                </div>
                <div className="mt-0.5 text-[13px] font-bold leading-snug text-blue-800 tabular-nums">
                  {classExams.length} bài
                </div>
              </div>
            </div>
          </div>

          {activeClass.isExpired && (
            <p className="rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-rose-900">
              Gói học theo đợt 20 ngày của lớp này đã hết hạn mở bài thi mới.
              Điểm số và lịch sử làm bài của bạn vẫn được giữ ở mục Lịch sử;
              bạn có thể đăng ký đợt mới ở phần mua lớp phía dưới để tiếp tục
              luyện tập.
            </p>
          )}
        </div>

        {/* 4 ô trạng thái: Phải làm ngay / Chưa làm / Sắp làm / Đã làm */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-slate-200/80 pt-5 sm:gap-3 lg:grid-cols-4">
          <button
            type="button"
            aria-pressed={todoFilter === "DO_NOW"}
            onClick={() =>
              setTodoFilter((prev) => (prev === "DO_NOW" ? "ALL" : "DO_NOW"))
            }
            className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm sm:p-4 ${
              todoFilter === "DO_NOW"
                ? "border-rose-500 bg-rose-50 ring-2 ring-rose-200 shadow-sm"
                : "border-rose-200 bg-rose-50/60 hover:border-rose-400"
            }`}
          >
            <span className="absolute inset-x-0 top-0 h-1 bg-rose-500/80" />
            <div className="flex items-start justify-between gap-2">
              <span className="pt-1 text-xs font-bold leading-snug text-rose-800 sm:text-[13px]">
                Phải làm ngay
              </span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200/80 bg-rose-100 text-rose-600 transition-transform duration-200 group-hover:scale-105 sm:h-10 sm:w-10">
                <Sparkles className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
              </span>
            </div>
            <div className="mt-3 text-3xl font-extrabold leading-none tracking-tight text-rose-700 tabular-nums">
              {countsByTodo.doNow}
            </div>
            <div className="mt-1.5 text-[11px] leading-snug text-rose-700/80 sm:text-[11.5px]">
              Bài đang mở chưa nộp hoặc làm dở
            </div>
          </button>

          <button
            type="button"
            aria-pressed={todoFilter === "UNCOMPLETED"}
            onClick={() =>
              setTodoFilter((prev) =>
                prev === "UNCOMPLETED" ? "ALL" : "UNCOMPLETED"
              )
            }
            className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm sm:p-4 ${
              todoFilter === "UNCOMPLETED"
                ? "border-amber-500 bg-amber-50 ring-2 ring-amber-200 shadow-sm"
                : "border-amber-200 bg-amber-50/60 hover:border-amber-400"
            }`}
          >
            <span className="absolute inset-x-0 top-0 h-1 bg-amber-500/80" />
            <div className="flex items-start justify-between gap-2">
              <span className="pt-1 text-xs font-bold leading-snug text-amber-800 sm:text-[13px]">
                Bài chưa làm
              </span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-200/80 bg-amber-100 text-amber-600 transition-transform duration-200 group-hover:scale-105 sm:h-10 sm:w-10">
                <BookOpenCheck className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
              </span>
            </div>
            <div className="mt-3 text-3xl font-extrabold leading-none tracking-tight text-amber-700 tabular-nums">
              {countsByTodo.uncompleted}
            </div>
            <div className="mt-1.5 text-[11px] leading-snug text-amber-800/80 sm:text-[11.5px]">
              Chưa có lượt nộp bài nào
            </div>
          </button>

          <button
            type="button"
            aria-pressed={todoFilter === "UPCOMING"}
            onClick={() =>
              setTodoFilter((prev) =>
                prev === "UPCOMING" ? "ALL" : "UPCOMING"
              )
            }
            className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm sm:p-4 ${
              todoFilter === "UPCOMING"
                ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200 shadow-sm"
                : "border-indigo-200 bg-indigo-50/60 hover:border-indigo-400"
            }`}
          >
            <span className="absolute inset-x-0 top-0 h-1 bg-indigo-500/80" />
            <div className="flex items-start justify-between gap-2">
              <span className="pt-1 text-xs font-bold leading-snug text-indigo-800 sm:text-[13px]">
                Bài sắp làm
              </span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-100 text-indigo-600 transition-transform duration-200 group-hover:scale-105 sm:h-10 sm:w-10">
                <Clock className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
              </span>
            </div>
            <div className="mt-3 text-3xl font-extrabold leading-none tracking-tight text-indigo-700 tabular-nums">
              {countsByTodo.upcoming}
            </div>
            <div className="mt-1.5 text-[11px] leading-snug text-indigo-800/80 sm:text-[11.5px]">
              Chưa đến giờ mở bài kiểm tra
            </div>
          </button>

          <button
            type="button"
            aria-pressed={todoFilter === "DONE"}
            onClick={() =>
              setTodoFilter((prev) => (prev === "DONE" ? "ALL" : "DONE"))
            }
            className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm sm:p-4 ${
              todoFilter === "DONE"
                ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200 shadow-sm"
                : "border-emerald-200 bg-emerald-50/60 hover:border-emerald-400"
            }`}
          >
            <span className="absolute inset-x-0 top-0 h-1 bg-emerald-500/80" />
            <div className="flex items-start justify-between gap-2">
              <span className="pt-1 text-xs font-bold leading-snug text-emerald-800 sm:text-[13px]">
                Bài đã làm
              </span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-100 text-emerald-600 transition-transform duration-200 group-hover:scale-105 sm:h-10 sm:w-10">
                <CheckCircle2 className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
              </span>
            </div>
            <div className="mt-3 text-3xl font-extrabold leading-none tracking-tight text-emerald-700 tabular-nums">
              {countsByTodo.done}
            </div>
            <div className="mt-1.5 text-[11px] leading-snug text-emerald-800/80 sm:text-[11.5px]">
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
                        className={`absolute inset-0 rounded-lg shadow-xs ${
                          isPremium
                            ? "fbu-premium-class-tab-active"
                            : "bg-blue-700"
                        }`}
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
