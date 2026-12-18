"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  HelpCircle,
  Loader2,
  RotateCcw,
  Timer,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { ClassSummaryStudentRow } from "@/lib/class-summary";
import type {
  StudentActivityAttemptItem,
  StudentActivityQuestionItem,
  StudentActivityTrashedAttemptItem,
} from "@/app/api/teacher/students/[id]/activity/route";
import {
  maskDisplayName,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";
import { AnimatedModal } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";
import {
  AttemptMoveToTrashModal,
  AttemptPermanentDeleteModal,
  type AttemptTrashInfo,
} from "./AttemptTrashModals";

interface ActivityPayload {
  student: {
    id: string;
    username: string;
    fullName: string;
    currentStreak: number;
    longestStreak: number;
    classes: string[];
  };
  stats: {
    completedExamsCount: number;
    totalAttemptsCount: number;
    avgScore: number | null;
    accuracyPercent?: number;
    totalTimeSeconds: number;
  };
  attempts: StudentActivityAttemptItem[];
  trashedAttempts?: StudentActivityTrashedAttemptItem[];
}

type QuestionFilter = "ALL" | "WRONG" | "CORRECT" | "UNANSWERED";

function formatVnDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatVnTimeOnly(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatTotalMinutesSeconds(seconds: number): string {
  if (seconds <= 0) return "0 giây";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${hrs} giờ ${mins} phút ${secs} giây`;
  }
  if (mins > 0) {
    return `${mins} phút ${secs} giây`;
  }
  return `${secs} giây`;
}

function formatQuestionSeconds(
  seconds: number,
  options?: { estimated?: boolean; unanswered?: boolean }
): string {
  if (seconds <= 0) {
    return options?.unanswered ? "Chưa làm" : "Chưa ghi nhận";
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const base = mins > 0 ? `${mins}p ${secs} giây` : `${secs} giây`;
  return options?.estimated ? `~${base} (ước tính)` : base;
}

export function StudentActivityModal({
  student,
  onClose,
  onAttemptsChanged,
  maskPii = false,
}: {
  student: ClassSummaryStudentRow | null;
  onClose: () => void;
  onAttemptsChanged?: () => void;
  maskPii?: boolean;
}) {
  const { showToast } = useToast();
  const [result, setResult] = useState<{
    studentId: string;
    payload: ActivityPayload;
  } | null>(null);
  const [errorState, setErrorState] = useState<{
    studentId: string;
    message: string;
  } | null>(null);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);
  const [filterByAttempt, setFilterByAttempt] = useState<Record<string, QuestionFilter>>({});
  const [activeTab, setActiveTab] = useState<"active" | "trash">("active");
  const [reloadKey, setReloadKey] = useState(0);
  const [trashTarget, setTrashTarget] = useState<AttemptTrashInfo | null>(null);
  const [permanentTarget, setPermanentTarget] =
    useState<AttemptTrashInfo | null>(null);
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);

  const data =
    student && result?.studentId === student.userId ? result.payload : null;
  const error =
    student && errorState?.studentId === student.userId
      ? errorState.message
      : null;
  const loading = Boolean(student) && !data && !error;

  useEffect(() => {
    if (!student) return;
    let cancelled = false;

    fetch(`/api/teacher/students/${encodeURIComponent(student.userId)}/activity`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || "Không tải được chi tiết bài làm.");
        }
        return json as ActivityPayload;
      })
      .then((payload) => {
        if (cancelled) return;
        setResult({ studentId: student.userId, payload });
        setErrorState(null);
        setExpandedAttemptId(payload.attempts[0]?.id ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorState({
          studentId: student.userId,
          message:
            err instanceof Error ? err.message : "Không tải được dữ liệu.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [student, reloadKey]);

  const trashedAttempts = data?.trashedAttempts ?? [];

  function toTrashInfo(
    att: Pick<
      StudentActivityAttemptItem,
      | "id"
      | "examTitle"
      | "attemptNumber"
      | "score"
      | "essayGradingStatus"
      | "status"
      | "submittedAt"
    > & { deletedAt?: string | null; deletedByName?: string | null }
  ): AttemptTrashInfo {
    return {
      id: att.id,
      studentName: data?.student.fullName ?? student?.fullName ?? "",
      studentUsername: data?.student.username ?? student?.username ?? "",
      examTitle: att.examTitle,
      attemptNumber: att.attemptNumber,
      score: att.score,
      essayGradingStatus: att.essayGradingStatus,
      status: att.status,
      submittedAt: att.submittedAt,
      deletedAt: att.deletedAt ?? null,
      deletedByName: att.deletedByName ?? null,
    };
  }

  async function handleConfirmMoveToTrash() {
    if (!trashTarget || busyAttemptId) return;
    setBusyAttemptId(trashTarget.id);
    try {
      const res = await fetch(`/api/teacher/attempts/${trashTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          json?.error || "Không thể xóa lượt làm bài vào thùng rác.",
          "err"
        );
        return;
      }
      showToast(
        `Đã chuyển lượt #${trashTarget.attemptNumber} bài "${trashTarget.examTitle}" vào thùng rác.`,
        "ok"
      );
      setTrashTarget(null);
      setReloadKey((k) => k + 1);
      onAttemptsChanged?.();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa vào thùng rác.", "err");
    } finally {
      setBusyAttemptId(null);
    }
  }

  async function handleRestoreAttempt(att: StudentActivityTrashedAttemptItem) {
    if (busyAttemptId) return;
    setBusyAttemptId(att.id);
    try {
      const res = await fetch(`/api/teacher/attempts/${att.id}/restore`, {
        method: "POST",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(json?.error || "Không thể khôi phục lượt làm bài.", "err");
        return;
      }
      showToast(
        `Đã khôi phục lượt #${att.attemptNumber} bài "${att.examTitle}".`,
        "ok"
      );
      setReloadKey((k) => k + 1);
      onAttemptsChanged?.();
    } catch {
      showToast("Lỗi kết nối máy chủ khi khôi phục lượt làm bài.", "err");
    } finally {
      setBusyAttemptId(null);
    }
  }

  async function handleConfirmPermanentDelete() {
    if (!permanentTarget || busyAttemptId) return;
    setBusyAttemptId(permanentTarget.id);
    try {
      const res = await fetch(
        `/api/teacher/attempts/${permanentTarget.id}?permanent=true`,
        { method: "DELETE" }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          json?.error || "Không thể xóa vĩnh viễn lượt làm bài.",
          "err"
        );
        return;
      }
      showToast(
        `Đã xóa vĩnh viễn lượt #${permanentTarget.attemptNumber} bài "${permanentTarget.examTitle}".`,
        "ok"
      );
      setPermanentTarget(null);
      setReloadKey((k) => k + 1);
      onAttemptsChanged?.();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa vĩnh viễn.", "err");
    } finally {
      setBusyAttemptId(null);
    }
  }

  const filterQuestion = (
    q: StudentActivityQuestionItem,
    filter: QuestionFilter
  ): boolean => {
    if (filter === "WRONG") return q.status === "WRONG";
    if (filter === "CORRECT") return q.status === "CORRECT";
    if (filter === "UNANSWERED")
      return q.status === "UNANSWERED" || q.status === "PENDING";
    return true;
  };

  return (
    <AnimatedModal
      open={Boolean(student)}
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      panelClassName="p-5 sm:p-6"
    >
      {student && (
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-extrabold text-slate-900">
                  {maskPii ? maskDisplayName(student.fullName) : student.fullName}
                </h3>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                  {maskPii ? maskStudentCode(student.username) : student.username}
                </span>
                {student.classes.map((code) => (
                  <span
                    key={code}
                    className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700"
                  >
                    Lớp {code}
                  </span>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Lịch sử làm bài chi tiết theo giờ, số phút làm bài, thời gian từng câu và câu đúng / sai (theo giờ Việt Nam).
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 4 Thẻ tóm tắt */}
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Bài đã làm
              </div>
              <div className="mt-1 text-lg font-extrabold text-slate-900">
                {student.assignedExamsCount > 0
                  ? `${data ? data.stats.completedExamsCount : student.completedExamsCount}/${student.assignedExamsCount} bài`
                  : `${data?.stats.completedExamsCount ?? student.completedExamsCount} bài`}
              </div>
              <div className="text-[11px] text-slate-500">
                {data?.stats.totalAttemptsCount ?? student.submittedAttemptsCount} lượt đã nộp
              </div>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
              <div className="text-[11px] font-bold uppercase text-indigo-700">
                Điểm TB kiểm tra
              </div>
              <div className="mt-1 text-lg font-extrabold text-indigo-800">
                {(data ? data.stats.avgScore : student.examAvgScore) !== null
                  ? `${data ? data.stats.avgScore : student.examAvgScore}/10`
                  : "—"}
              </div>
              <div className="text-[11px] text-indigo-700">
                Tỷ lệ đúng:{" "}
                {(data?.stats.totalAttemptsCount ?? student.submittedAttemptsCount) > 0
                  ? `${data?.stats.accuracyPercent ?? student.accuracyPercent}%`
                  : "—"}
              </div>
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
              <div className="text-[11px] font-bold uppercase text-blue-700">
                Tổng thời gian làm
              </div>
              <div className="mt-1 text-base font-extrabold text-blue-900">
                {data
                  ? formatTotalMinutesSeconds(data.stats.totalTimeSeconds)
                  : "Đang tải..."}
              </div>
              <div className="text-[11px] text-blue-700">
                Điểm Chăm kỳ này: {student.breakdown.total}đ
              </div>
            </div>

            <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3">
              <div className="text-[11px] font-bold uppercase text-orange-700">
                Chuỗi ngày học
              </div>
              <div className="mt-1 text-lg font-extrabold text-orange-700">
                🔥 {student.currentStreak} ngày
              </div>
              <div className="text-[11px] text-orange-700">
                Kỷ lục: {data?.student.longestStreak ?? student.currentStreak} ngày
              </div>
            </div>
          </div>

          {/* Nội dung lượt làm bài */}
          {data && (
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setActiveTab("active")}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    activeTab === "active"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Lịch sử làm bài ({data.attempts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("trash")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                    activeTab === "trash"
                      ? "bg-white text-red-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Thùng rác ({trashedAttempts.length})</span>
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
              <span>Đang tải chi tiết từng bài và từng câu hỏi...</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          ) : !data ? null : activeTab === "trash" ? (
            trashedAttempts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
                Thùng rác chưa có lượt làm bài nào của sinh viên này.
              </div>
            ) : (
              <div className="space-y-3">
                {trashedAttempts.map((att) => (
                  <div
                    key={att.id}
                    className="rounded-2xl border border-amber-200 bg-amber-50/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-[220px] flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {att.examTitle}
                        </span>
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          {att.shareCode} · Lần {att.attemptNumber}
                        </span>
                        <span className="font-bold text-xs text-blue-700">
                          {att.score !== null
                            ? `${att.score}/10`
                            : att.essayGradingStatus &&
                              att.essayGradingStatus !== "TEACHER_FINALIZED"
                            ? "Chờ chốt TL"
                            : "—"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span>
                          Nộp:{" "}
                          <strong>{formatVnDateTime(att.submittedAt)}</strong>
                        </span>
                        <span>
                          Xóa lúc:{" "}
                          <strong>{formatVnDateTime(att.deletedAt)}</strong>
                          {att.deletedByName
                            ? ` (${
                                maskPii
                                  ? maskPiiInText(att.deletedByName)
                                  : att.deletedByName
                              })`
                            : ""}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link
                        href={`/teacher/attempts/${att.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <span>Chi tiết</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                      {att.canDelete && (
                        <>
                          <button
                            type="button"
                            disabled={busyAttemptId === att.id}
                            onClick={() => handleRestoreAttempt(att)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            {busyAttemptId === att.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" />
                            )}
                            <span>Khôi phục</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAttemptId === att.id}
                            onClick={() => setPermanentTarget(toTrashInfo(att))}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Xóa vĩnh viễn</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : data.attempts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
              Sinh viên này chưa làm bài kiểm tra nào do bạn quản lý.
            </div>
          ) : (
            <div className="space-y-3">
              {data.attempts.map((att) => {
                const isOpen = expandedAttemptId === att.id;
                const activeFilter = filterByAttempt[att.id] || "ALL";
                const filteredQuestions = att.questions.filter((q) =>
                  filterQuestion(q, activeFilter)
                );

                return (
                  <div
                    key={att.id}
                    className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs"
                  >
                    {/* Header mỗi lượt làm */}
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 px-4 py-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAttemptId(isOpen ? null : att.id)
                        }
                        className="flex flex-1 min-w-[240px] items-start gap-2.5 text-left"
                      >
                        <span className="mt-0.5 text-slate-500">
                          {isOpen ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {att.examTitle}
                            </span>
                            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                              {att.shareCode} · Lần {att.attemptNumber}
                            </span>
                            {att.status === "SUBMITTED" ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                Đã nộp
                              </span>
                            ) : att.status === "AUTO_SUBMITTED" ? (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                Tự nộp hết giờ
                              </span>
                            ) : (
                              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                                Đang làm
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                              Làm lúc:{" "}
                              <strong>{formatVnDateTime(att.startedAt)}</strong>
                              {att.submittedAt && (
                                <span> → {formatVnTimeOnly(att.submittedAt)}</span>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Timer className="h-3.5 w-3.5 text-slate-400" />
                              Thời gian:{" "}
                              <strong>
                                {formatTotalMinutesSeconds(att.durationSeconds)}
                              </strong>
                            </span>
                            {att.avgQuestionSeconds !== null && (
                              <span>
                                TB:{" "}
                                <strong>
                                  {att.questionTimingsEstimated ? "~" : ""}
                                  {att.avgQuestionSeconds} giây/câu
                                </strong>
                                {att.questionTimingsEstimated && (
                                  <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    ước tính
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="text-base font-extrabold text-blue-700">
                            {att.score !== null ? `${att.score}/10` : "Đang chấm"}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            <span className="font-semibold text-emerald-700">
                              {att.correctCount} đúng
                            </span>{" "}
                            ·{" "}
                            <span className="font-semibold text-red-600">
                              {att.wrongCount} sai
                            </span>
                            {att.unansweredCount > 0 && (
                              <span className="text-slate-400">
                                {" "}
                                · {att.unansweredCount} bỏ trống
                              </span>
                            )}
                          </div>
                        </div>
                        <Link
                          href={`/teacher/attempts/${att.id}`}
                          title="Mở trang chấm & chi tiết bài làm đầy đủ"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <span>Chi tiết</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                        {att.canDelete && (
                          <button
                            type="button"
                            disabled={busyAttemptId === att.id}
                            onClick={() => setTrashTarget(toTrashInfo(att))}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Xóa vào thùng rác</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Bảng câu hỏi bên trong khi mở */}
                    {isOpen && (
                      <div className="border-t border-slate-200 p-4 space-y-4">
                        {/* Lưới ô nhanh tất cả câu 1..N */}
                        <div>
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            <span>
                              Tổng quan từng câu ({att.questions.length} câu — di chuột để xem thời gian)
                            </span>
                            {att.questionTimingsEstimated && (
                              <span className="normal-case font-medium rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] text-amber-800">
                                Thời gian từng câu là ước tính từ tổng thời gian làm bài (lượt cũ chưa đo từng câu)
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {att.questions.map((q) => {
                              const cls =
                                q.status === "CORRECT"
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                  : q.status === "WRONG"
                                  ? "border-red-300 bg-red-50 text-red-700"
                                  : q.status === "PENDING"
                                  ? "border-amber-300 bg-amber-50 text-amber-800"
                                  : "border-slate-200 bg-slate-100 text-slate-500";
                              return (
                                <span
                                  key={q.id}
                                  title={`Câu ${q.orderIndex}: ${
                                    q.status === "CORRECT"
                                      ? "Đúng"
                                      : q.status === "WRONG"
                                      ? "Sai"
                                      : q.status === "PENDING"
                                      ? "Chờ chấm"
                                      : "Chưa làm"
                                  } · ${formatQuestionSeconds(q.timeSpentSeconds, {
                                    estimated: att.questionTimingsEstimated,
                                    unanswered: q.status === "UNANSWERED",
                                  })}`}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${cls}`}
                                >
                                  <span>{q.orderIndex}</span>
                                  {q.timeSpentSeconds > 0 && (
                                    <span className="opacity-75 text-[10px]">
                                      {att.questionTimingsEstimated ? "~" : ""}
                                      {q.timeSpentSeconds}s
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        </div>

                        {/* Bộ lọc câu hỏi */}
                        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                          {(
                            [
                              {
                                key: "ALL",
                                label: `Tất cả (${att.questions.length})`,
                              },
                              {
                                key: "WRONG",
                                label: `Làm sai (${att.wrongCount})`,
                              },
                              {
                                key: "CORRECT",
                                label: `Làm đúng (${att.correctCount})`,
                              },
                              {
                                key: "UNANSWERED",
                                label: `Chưa làm (${att.unansweredCount})`,
                              },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() =>
                                setFilterByAttempt((prev) => ({
                                  ...prev,
                                  [att.id]: tab.key,
                                }))
                              }
                              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                                activeFilter === tab.key
                                  ? "bg-blue-700 text-white"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        {/* Danh sách câu hỏi chi tiết */}
                        {filteredQuestions.length === 0 ? (
                          <div className="py-4 text-center text-xs text-slate-500">
                            Không có câu hỏi nào ở mục lọc này.
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                            {filteredQuestions.map((q) => (
                              <div
                                key={q.id}
                                className={`rounded-xl border p-3 text-xs ${
                                  q.status === "CORRECT"
                                    ? "border-emerald-200 bg-emerald-50/40"
                                    : q.status === "WRONG"
                                    ? "border-red-200 bg-red-50/40"
                                    : "border-slate-200 bg-slate-50/60"
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                                    {q.status === "CORRECT" ? (
                                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                                    ) : q.status === "WRONG" ? (
                                      <XCircle className="h-4 w-4 text-red-600 shrink-0" />
                                    ) : (
                                      <HelpCircle className="h-4 w-4 text-slate-400 shrink-0" />
                                    )}
                                    <span>Câu {q.orderIndex}</span>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                        q.status === "CORRECT"
                                          ? "bg-emerald-100 text-emerald-800"
                                          : q.status === "WRONG"
                                          ? "bg-red-100 text-red-800"
                                          : q.status === "PENDING"
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-slate-200 text-slate-700"
                                      }`}
                                    >
                                      {q.status === "CORRECT"
                                        ? "Đúng"
                                        : q.status === "WRONG"
                                        ? "Sai"
                                        : q.status === "PENDING"
                                        ? "Chờ chấm"
                                        : "Chưa làm"}
                                    </span>
                                    {q.note && (
                                      <span className="text-[11px] font-medium text-slate-500">
                                        ({q.note})
                                      </span>
                                    )}
                                  </div>

                                  <span className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                    <Timer className="h-3 w-3 text-slate-400" />
                                    <span>
                                      Làm trong:{" "}
                                      <strong>
                                        {formatQuestionSeconds(q.timeSpentSeconds, {
                                          estimated: att.questionTimingsEstimated,
                                          unanswered: q.status === "UNANSWERED",
                                        })}
                                      </strong>
                                    </span>
                                  </span>
                                </div>

                                <div className="mt-1.5 text-slate-800 line-clamp-2">
                                  {q.content}
                                </div>

                                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                                  <div className="rounded-lg bg-white/80 px-2.5 py-1.5 border border-slate-200/80">
                                    <span className="text-slate-500">HS chọn: </span>
                                    <span
                                      className={`font-semibold ${
                                        q.status === "CORRECT"
                                          ? "text-emerald-800"
                                          : q.status === "WRONG"
                                          ? "text-red-700"
                                          : "text-slate-600"
                                      }`}
                                    >
                                      {q.studentAnswer}
                                    </span>
                                  </div>
                                  <div className="rounded-lg bg-white/80 px-2.5 py-1.5 border border-slate-200/80">
                                    <span className="text-slate-500">
                                      Đáp án đúng:{" "}
                                    </span>
                                    <span className="font-semibold text-emerald-800">
                                      {q.correctAnswer}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <AttemptMoveToTrashModal
        target={trashTarget}
        busy={Boolean(trashTarget && busyAttemptId === trashTarget.id)}
        maskPii={maskPii}
        onClose={() => setTrashTarget(null)}
        onConfirm={handleConfirmMoveToTrash}
      />
      <AttemptPermanentDeleteModal
        target={permanentTarget}
        busy={Boolean(permanentTarget && busyAttemptId === permanentTarget.id)}
        maskPii={maskPii}
        onClose={() => setPermanentTarget(null)}
        onConfirm={handleConfirmPermanentDelete}
      />
    </AnimatedModal>
  );
}
