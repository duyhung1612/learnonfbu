"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock,
  Download,
  Loader2,
  Printer,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  computeQuestionAverageTimings,
  formatDuration,
} from "@/lib/grading";
import { maskDisplayName, maskPiiInText, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { StudentNickname } from "./StudentNickname";
import { StaggerRow } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { useToast } from "./ToastProvider";
import {
  AttemptMoveToTrashModal,
  AttemptPermanentDeleteModal,
  type AttemptTrashInfo,
} from "./AttemptTrashModals";
import {
  TeacherTabSwitchModal,
  type TeacherTabSwitchModalTarget,
} from "./TeacherTabSwitchModal";
import {
  formatTabSummaryDuration,
  type TabSwitchEventEntry,
} from "@/lib/tab-switch-log";

interface SectionScoreItem {
  type: string;
  title: string;
  maxPoints: number;
  earnedPoints: number;
}

interface AttemptRow {
  id: string;
  studentId?: string;
  studentName: string;
  studentUsername: string;
  classNames: string[];
  attemptNumber: number;
  startedAt: string;
  submittedAt: string | null;
  durationSeconds: number | null;
  score: number | null;
  provisionalScore?: number | null;
  sectionScores?: SectionScoreItem[] | null;
  provisionalSectionScores?: SectionScoreItem[] | null;
  essayGradingStatus?: string | null;
  correctCount: number | null;
  provisionalCorrectCount?: number | null;
  totalQuestions: number;
  status: string;
  tabSwitchCount?: number;
  tabSwitchTotalSeconds?: number;
  tabSwitchLogs?: TabSwitchEventEntry[];
  antiCheatFlags?: Array<{ code: string; severity: string; message: string }>;
  questionTimings?: Record<string, number>;
  timingsEstimated?: boolean;
}

interface AssignedStudentRow {
  id: string;
  fullName: string;
  username: string;
  nickname?: string | null;
  classNames: string[];
  attemptCount: number;
  totalTabSwitchCount?: number;
  totalTabSwitchSeconds?: number;
  tabSwitchLogs?: TabSwitchEventEntry[];
  latestAttemptId: string | null;
  bestScore: number | null;
  provisionalBestScore?: number | null;
  pendingEssayCount?: number;
  latestDurationSeconds: number | null;
  latestStartedAt: string | null;
  latestSubmittedAt: string | null;
  statusLabel: string;
}

function formatViScore(val: number): string {
  return val.toLocaleString("vi-VN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

interface QuestionStatRow {
  id: string;
  orderIndex: number;
  content: string;
  correctOptionLabel: string | null;
  correctCount: number;
  correctRate: number;
  avgTimeSeconds?: number | null;
  avgTimeEstimated?: boolean;
}

interface TrashedAttemptRow {
  id: string;
  studentId: string;
  studentName: string;
  studentUsername: string;
  classNames: string[];
  attemptNumber: number;
  startedAt: string;
  submittedAt: string | null;
  durationSeconds: number | null;
  score: number | null;
  essayGradingStatus?: string | null;
  correctCount: number | null;
  totalQuestions: number;
  status: string;
  deletedAt: string | null;
  deletedByName: string | null;
}

export function TeacherExamResultsClient(props: {
  exam: {
    id: string;
    title: string;
    subject: string;
    totalQuestions: number;
    durationMinutes: number;
    shareCode: string;
    sections?: Array<{ type: string; title: string; points: number }>;
  };
  canManageAttempts?: boolean;
  summary: {
    assignedCount: number;
    completedStudentsCount: number;
    inProgressCount?: number;
    notStartedCount: number;
    pendingEssayCount?: number;
    totalAttempts: number;
    highestScore: number | null;
    lowestScore: number | null;
    averageScore: number | null;
    provisionalAverageScore?: number | null;
    provisionalHighestScore?: number | null;
    provisionalLowestScore?: number | null;
  };
  assignedStudents: AssignedStudentRow[];
  attempts: AttemptRow[];
  trashedAttempts?: TrashedAttemptRow[];
  questionStats: QuestionStatRow[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask({ defaultMasked: true });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [scoreBand, setScoreBand] = useState("");
  const [exporting, setExporting] = useState(false);
  const [attemptTab, setAttemptTab] = useState<"active" | "trash">("active");
  const [trashTarget, setTrashTarget] = useState<AttemptTrashInfo | null>(null);
  const [permanentTarget, setPermanentTarget] =
    useState<AttemptTrashInfo | null>(null);
  const [tabSwitchModalTarget, setTabSwitchModalTarget] =
    useState<TeacherTabSwitchModalTarget | null>(null);
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);

  const canManage = props.canManageAttempts !== false;
  const trashedAttemptsList = props.trashedAttempts ?? [];

  const allClasses = Array.from(
    new Set(props.assignedStudents.flatMap((s) => s.classNames))
  ).sort();

  const bandBounds =
    scoreBand === "high"
      ? { min: 8, max: 10 }
      : scoreBand === "mid"
      ? { min: 5, max: 7.99 }
      : scoreBand === "low"
      ? { min: 0, max: 4.99 }
      : { min: null, max: null };

  const filteredStudents = props.assignedStudents.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      s.username.toLowerCase().includes(q) ||
      s.classNames.some((c) => c.toLowerCase().includes(q));
    const matchStatus = !statusFilter || s.statusLabel === statusFilter;
    const matchClass = !classFilter || s.classNames.includes(classFilter);
    const matchScore =
      bandBounds.min === null ||
      (s.bestScore !== null &&
        s.bestScore >= bandBounds.min &&
        s.bestScore <= (bandBounds.max ?? 10));
    return matchQ && matchStatus && matchClass && matchScore;
  });

  const filteredStudentIds = new Set(filteredStudents.map((s) => s.id));
  const filteredStudentUsernames = new Set(
    filteredStudents.map((s) => s.username)
  );

  const filteredAttempts = props.attempts.filter((a) => {
    const matchStudent = a.studentId
      ? filteredStudentIds.has(a.studentId)
      : filteredStudentUsernames.has(a.studentUsername);
    if (!matchStudent) return false;
    if (statusFilter === "Đã làm" && a.status === "IN_PROGRESS") return false;
    if (statusFilter === "Đang làm" && a.status !== "IN_PROGRESS") return false;
    if (statusFilter === "Chưa làm") return false;
    return true;
  });

  const filteredSubmittedAttempts = filteredAttempts.filter(
    (a) => a.status !== "IN_PROGRESS"
  );
  const orderedQuestions = [...props.questionStats].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );
  const unifiedTimingSummary = computeQuestionAverageTimings({
    questionIds: orderedQuestions.map((q) => q.id),
    attempts: filteredSubmittedAttempts.map((a) => ({
      durationSeconds: a.durationSeconds,
      questionTimings: a.questionTimings || {},
      timingsEstimated: Boolean(a.timingsEstimated),
    })),
  });
  const hasEstimatedTimingRows = filteredSubmittedAttempts.some(
    (a) => a.timingsEstimated
  );

  const filteredTrashedAttempts = trashedAttemptsList.filter((a) => {
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      a.studentName.toLowerCase().includes(q) ||
      a.studentUsername.toLowerCase().includes(q) ||
      a.classNames.some((c) => c.toLowerCase().includes(q));
    const matchClass = !classFilter || a.classNames.includes(classFilter);
    return matchQ && matchClass;
  });

  function toTrashInfo(
    a: Pick<
      AttemptRow,
      | "id"
      | "studentName"
      | "studentUsername"
      | "attemptNumber"
      | "score"
      | "essayGradingStatus"
      | "status"
      | "submittedAt"
    > & { deletedAt?: string | null; deletedByName?: string | null }
  ): AttemptTrashInfo {
    return {
      id: a.id,
      studentName: a.studentName,
      studentUsername: a.studentUsername,
      examTitle: props.exam.title,
      attemptNumber: a.attemptNumber,
      score: a.score,
      essayGradingStatus: a.essayGradingStatus,
      status: a.status,
      submittedAt: a.submittedAt,
      deletedAt: a.deletedAt ?? null,
      deletedByName: a.deletedByName ?? null,
    };
  }

  async function handleConfirmMoveToTrash() {
    if (!trashTarget || busyAttemptId) return;
    setBusyAttemptId(trashTarget.id);
    try {
      const res = await fetch(`/api/teacher/attempts/${trashTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể xóa lượt làm bài vào thùng rác.",
          "err"
        );
        return;
      }
      showToast(
        `Đã chuyển lượt #${trashTarget.attemptNumber} của ${trashTarget.studentName} vào thùng rác.`,
        "ok"
      );
      setTrashTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa vào thùng rác.", "err");
    } finally {
      setBusyAttemptId(null);
    }
  }

  async function handleRestoreAttempt(a: TrashedAttemptRow) {
    if (busyAttemptId) return;
    setBusyAttemptId(a.id);
    try {
      const res = await fetch(`/api/teacher/attempts/${a.id}/restore`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể khôi phục lượt làm bài.", "err");
        return;
      }
      showToast(
        `Đã khôi phục lượt #${a.attemptNumber} của ${a.studentName}.`,
        "ok"
      );
      router.refresh();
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
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể xóa vĩnh viễn lượt làm bài.",
          "err"
        );
        return;
      }
      showToast(
        `Đã xóa vĩnh viễn lượt #${permanentTarget.attemptNumber} của ${permanentTarget.studentName}.`,
        "ok"
      );
      setPermanentTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa vĩnh viễn.", "err");
    } finally {
      setBusyAttemptId(null);
    }
  }

  const exportParams = new URLSearchParams();
  if (search.trim()) exportParams.set("q", search.trim());
  if (statusFilter) exportParams.set("status", statusFilter);
  if (classFilter) exportParams.set("classCode", classFilter);
  if (bandBounds.min !== null) exportParams.set("minScore", String(bandBounds.min));
  if (bandBounds.max !== null) exportParams.set("maxScore", String(bandBounds.max));
  const exportUrl = `/api/teacher/exams/${props.exam.id}/export?${exportParams.toString()}`;

  async function handleExportExcel() {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await fetch(exportUrl);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || "Không thể xuất file Excel.", "err");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bang-diem-${props.exam.shareCode}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Xuất bảng điểm Excel (.xlsx) thành công!", "ok");
    } catch {
      showToast("Lỗi kết nối khi tải file Excel.", "err");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Thống kê tổng quan */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Đã làm / Tổng SV
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {props.summary.completedStudentsCount} / {props.summary.assignedCount}
          </div>
          {((props.summary.inProgressCount ?? 0) > 0 ||
            (props.summary.pendingEssayCount ?? 0) > 0) && (
            <div className="mt-1 text-[11px] text-slate-500">
              {(props.summary.inProgressCount ?? 0) > 0
                ? `+${props.summary.inProgressCount} đang làm`
                : ""}
              {(props.summary.inProgressCount ?? 0) > 0 &&
              (props.summary.pendingEssayCount ?? 0) > 0
                ? " · "
                : ""}
              {(props.summary.pendingEssayCount ?? 0) > 0
                ? `${props.summary.pendingEssayCount} bài chưa chốt tự luận`
                : ""}
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Chưa làm
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">
            {props.summary.notStartedCount}
          </div>
          {(props.summary.inProgressCount ?? 0) > 0 && (
            <div className="mt-1 text-[11px] text-blue-700 font-medium">
              Đang làm: {props.summary.inProgressCount} SV
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            TB mọi lượt
          </div>
          <div className="mt-1.5 text-2xl font-bold text-blue-700 tabular-nums">
            {props.summary.averageScore !== null ? (
              `${formatViScore(props.summary.averageScore)}/10`
            ) : (props.summary.pendingEssayCount ?? 0) > 0 ? (
              <span className="text-base font-bold text-amber-700">Chưa chốt tự luận</span>
            ) : (
              "—"
            )}
          </div>
          {props.summary.averageScore === null &&
            props.summary.provisionalAverageScore !== null &&
            props.summary.provisionalAverageScore !== undefined && (
              <div className="mt-1 text-[11px] text-slate-500">
                Tạm tính phần tự động: ~{formatViScore(props.summary.provisionalAverageScore)}/10
              </div>
            )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Điểm cao nhất
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
            {props.summary.highestScore !== null ? (
              `${formatViScore(props.summary.highestScore)}/10`
            ) : (props.summary.pendingEssayCount ?? 0) > 0 ? (
              <span className="text-base font-bold text-amber-700">Chưa chốt tự luận</span>
            ) : (
              "—"
            )}
          </div>
          {props.summary.highestScore === null &&
            props.summary.provisionalHighestScore !== null &&
            props.summary.provisionalHighestScore !== undefined && (
              <div className="mt-1 text-[11px] text-slate-500">
                Tạm tính phần tự động: ~{formatViScore(props.summary.provisionalHighestScore)}/10
              </div>
            )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Điểm thấp nhất
          </div>
          <div className="mt-1.5 text-2xl font-bold text-red-700 tabular-nums">
            {props.summary.lowestScore !== null ? (
              `${formatViScore(props.summary.lowestScore)}/10`
            ) : (props.summary.pendingEssayCount ?? 0) > 0 ? (
              <span className="text-base font-bold text-amber-700">Chưa chốt tự luận</span>
            ) : (
              "—"
            )}
          </div>
          {props.summary.lowestScore === null &&
            props.summary.provisionalLowestScore !== null &&
            props.summary.provisionalLowestScore !== undefined && (
              <div className="mt-1 text-[11px] text-slate-500">
                Tạm tính phần tự động: ~{formatViScore(props.summary.provisionalLowestScore)}/10
              </div>
            )}
        </div>
      </div>

      {/* Bảng theo dõi từng sinh viên được giao */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-base font-bold text-slate-900">
            Kết quả theo sinh viên ({filteredStudents.length})
          </h2>
          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, MSV, lớp..."
                className="rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-600"
              />
            </div>

            {allClasses.length > 1 && (
              <AnimatedSelect
                ariaLabel="Lọc theo lớp"
                size="sm"
                value={classFilter}
                onChange={setClassFilter}
                className="min-w-[140px]"
                options={[
                  { value: "", label: "Tất cả lớp" },
                  ...allClasses.map((c) => ({ value: c, label: c })),
                ]}
              />
            )}

            <AnimatedSelect
              ariaLabel="Lọc theo trạng thái"
              size="sm"
              value={statusFilter}
              onChange={setStatusFilter}
              className="min-w-[150px]"
              options={[
                { value: "", label: "Tất cả trạng thái" },
                { value: "Đã làm", label: "Đã làm" },
                { value: "Đang làm", label: "Đang làm" },
                { value: "Chưa làm", label: "Chưa làm" },
              ]}
            />

            <AnimatedSelect
              ariaLabel="Lọc theo khoảng điểm"
              size="sm"
              value={scoreBand}
              onChange={setScoreBand}
              className="min-w-[165px]"
              options={[
                { value: "", label: "Mọi khoảng điểm" },
                { value: "high", label: "Giỏi (8 – 10)" },
                { value: "mid", label: "Trung bình – Khá (5 – 7.9)" },
                { value: "low", label: "Dưới trung bình (< 5)" },
              ]}
            />

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-50 active:scale-[0.97]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>In / Xuất PDF</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.97] disabled:opacity-60"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>{exporting ? "Đang xuất Excel..." : "Xuất Excel (.xlsx)"}</span>
            </button>

            <AdminPiiMaskToggle defaultMasked />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4 whitespace-nowrap">MSV</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Họ tên</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Lớp</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Trạng thái</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Số lần làm</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Điểm cao nhất</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Thời gian làm gần nhất</th>
                <th className="py-2.5 text-right whitespace-nowrap">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((s, idx) => (
                <StaggerRow
                  key={s.id}
                  index={idx}
                  className="transition-colors duration-150 hover:bg-slate-50/90"
                >
                  <td className="py-3 pr-4 font-mono text-xs font-semibold">
                    {masked ? maskStudentCode(s.username) : s.username}
                  </td>
                  <td className="py-3 pr-4 text-sm font-medium text-slate-900">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{masked ? maskDisplayName(s.fullName) : s.fullName}</span>
                      {s.nickname && (
                        <StudentNickname nickname={s.nickname} staffMode compact />
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    {s.classNames.join(", ")}
                  </td>
                  <td className="py-3 pr-4 text-xs font-semibold">
                    {s.statusLabel === "Đã làm" ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                        Đã làm
                      </span>
                    ) : s.statusLabel === "Đang làm" ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                        Đang làm
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">
                        Chưa làm
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs">
                    <div>{s.attemptCount}</div>
                    {(s.totalTabSwitchCount ?? 0) > 0 && (
                      <button
                        type="button"
                        data-testid={`student-tab-switch-btn-${s.id}`}
                        onClick={() =>
                          setTabSwitchModalTarget({
                            studentName: s.fullName,
                            studentUsername: s.username,
                            subtitle: `Tổng hợp ${s.attemptCount} lượt làm`,
                            count: s.totalTabSwitchCount ?? 0,
                            totalDurationSeconds: s.totalTabSwitchSeconds ?? 0,
                            events: s.tabSwitchLogs ?? [],
                          })
                        }
                        className="mt-1 inline-flex items-center whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                      >
                        Chuyển tab: {s.totalTabSwitchCount} lần ·{" "}
                        {formatTabSummaryDuration({
                          totalDurationSeconds: s.totalTabSwitchSeconds ?? 0,
                          count: s.totalTabSwitchCount ?? 0,
                          eventCount: s.tabSwitchLogs?.length ?? 0,
                          unreturnedCount: (s.tabSwitchLogs ?? []).filter(
                            (ev) => !ev.returnedAt
                          ).length,
                        })}
                      </button>
                    )}
                  </td>
                  <td className="py-3 pr-4 font-bold text-blue-700">
                    {s.bestScore !== null ? (
                      `${formatViScore(s.bestScore)}/10`
                    ) : (s.pendingEssayCount ?? 0) > 0 ? (
                      <div className="space-y-0.5">
                        <span className="inline-block whitespace-nowrap rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          Chưa chốt tự luận
                        </span>
                        {s.provisionalBestScore !== null &&
                          s.provisionalBestScore !== undefined && (
                            <div className="text-[11px] font-normal text-slate-500">
                              Tạm tính: ~{formatViScore(s.provisionalBestScore)}/10
                            </div>
                          )}
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    {s.latestDurationSeconds !== null ? (
                      <>
                        {formatDuration(s.latestDurationSeconds)}
                        {s.statusLabel === "Đang làm" ? " (đang làm)" : ""}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 text-right">
                    {s.latestAttemptId ? (
                      <Link
                        href={`/teacher/attempts/${s.latestAttemptId}`}
                        className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Xem bài làm
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </StaggerRow>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Chi tiết tất cả lượt làm */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            Lịch sử từng lượt làm bài ({filteredAttempts.length} lượt)
          </h2>
          <div className="no-print inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setAttemptTab("active")}
              className={`rounded-lg px-3 py-1.5 transition ${
                attemptTab === "active"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Lượt làm bài ({filteredAttempts.length})
            </button>
            <button
              type="button"
              onClick={() => setAttemptTab("trash")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                attemptTab === "trash"
                  ? "bg-white text-red-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Thùng rác ({trashedAttemptsList.length})</span>
            </button>
          </div>
        </div>

        {attemptTab === "active" ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4 whitespace-nowrap">Sinh viên</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Lần thứ</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Bắt đầu</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Nộp bài</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Thời gian làm</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Số câu đúng</th>
                {props.exam.sections && props.exam.sections.length > 1 &&
                  props.exam.sections.map((sec) => (
                    <th key={sec.type} className="py-2.5 pr-3 whitespace-nowrap">
                      {sec.title.replace("Phần ", "")} (/{sec.points})
                    </th>
                  ))}
                <th className="py-2.5 pr-4 whitespace-nowrap">Tổng điểm</th>
                {props.exam.sections?.some((s) => s.type === "ESSAY") && (
                  <th className="py-2.5 pr-4 whitespace-nowrap">Tự luận</th>
                )}
                <th className="py-2.5 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAttempts.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      8 +
                      (props.exam.sections && props.exam.sections.length > 1
                        ? props.exam.sections.length
                        : 0) +
                      (props.exam.sections?.some((s) => s.type === "ESSAY")
                        ? 1
                        : 0)
                    }
                    className="py-6 text-center text-slate-500"
                  >
                    Chưa có lượt làm bài nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredAttempts.map((a, idx) => (
                  <StaggerRow
                    key={a.id}
                    index={idx}
                    className="transition-colors duration-150 hover:bg-slate-50/90"
                  >
                    <td className="py-3 pr-4 min-w-[200px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 whitespace-nowrap">
                          {masked ? maskDisplayName(a.studentName) : a.studentName}
                        </span>
                        <span className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          MSV: {masked ? maskStudentCode(a.studentUsername) : a.studentUsername}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {a.classNames.join(", ") || "—"}
                      </div>
                      {((a.tabSwitchCount ?? 0) > 0 ||
                        (a.antiCheatFlags && a.antiCheatFlags.length > 0)) && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {(a.tabSwitchCount ?? 0) > 0 && (
                            <button
                              type="button"
                              data-testid={`attempt-tab-switch-btn-${a.id}`}
                              onClick={() =>
                                setTabSwitchModalTarget({
                                  studentName: a.studentName,
                                  studentUsername: a.studentUsername,
                                  subtitle: `Lượt làm thứ ${a.attemptNumber}`,
                                  count: a.tabSwitchCount ?? 0,
                                  totalDurationSeconds: a.tabSwitchTotalSeconds ?? 0,
                                  startedAt: a.startedAt,
                                  submittedAt: a.submittedAt,
                                  submitModeLabel:
                                    a.status === "AUTO_SUBMITTED"
                                      ? "Tự nộp do hết giờ"
                                      : a.status === "SUBMITTED"
                                      ? "Sinh viên bấm nộp"
                                      : "Đang làm",
                                  events: a.tabSwitchLogs ?? [],
                                })
                              }
                              className="whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                            >
                              Chuyển tab: {a.tabSwitchCount} lần ·{" "}
                              {formatTabSummaryDuration({
                                totalDurationSeconds: a.tabSwitchTotalSeconds ?? 0,
                                count: a.tabSwitchCount ?? 0,
                                eventCount: a.tabSwitchLogs?.length ?? 0,
                                unreturnedCount: (a.tabSwitchLogs ?? []).filter(
                                  (ev) => !ev.returnedAt
                                ).length,
                              })}
                            </button>
                          )}
                          {a.antiCheatFlags?.some((f) => f.code === "SPEED_TOO_FAST") && (
                            <span className="whitespace-nowrap rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800">
                              🚨 Làm quá nhanh
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs whitespace-nowrap">Lần {a.attemptNumber}</td>
                    <td className="py-3 pr-4 text-xs text-slate-600 whitespace-nowrap">
                      {new Date(a.startedAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 whitespace-nowrap">
                      {a.submittedAt ? (
                        <div className="space-y-0.5">
                          <div>
                            {new Date(a.submittedAt).toLocaleString("vi-VN", {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })}
                          </div>
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              a.status === "AUTO_SUBMITTED"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {a.status === "AUTO_SUBMITTED"
                              ? "Tự nộp do hết giờ"
                              : "Sinh viên bấm nộp"}
                          </span>
                        </div>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Đang làm
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">
                      {a.durationSeconds !== null ? (
                        <>
                          {formatDuration(a.durationSeconds)}
                          {a.status === "IN_PROGRESS" ? " (đang làm)" : ""}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs whitespace-nowrap">
                      {a.correctCount !== null ? (
                        `${a.correctCount}/${a.totalQuestions}`
                      ) : a.provisionalCorrectCount !== null &&
                        a.provisionalCorrectCount !== undefined ? (
                        <span title="Tạm tính số câu đã khớp (trước khi GV chấm chốt tự luận)">
                          {a.provisionalCorrectCount}/{a.totalQuestions}
                          <span className="ml-1 text-[10px] text-amber-700">
                            (sơ bộ)
                          </span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    {props.exam.sections && props.exam.sections.length > 1 &&
                      props.exam.sections.map((sec) => {
                        const finalizedItem = a.sectionScores?.find(
                          (s) => s.type === sec.type
                        );
                        const provisionalItem =
                          a.provisionalSectionScores?.find(
                            (s) => s.type === sec.type
                          );
                        const isAwaitingEssay =
                          Boolean(a.essayGradingStatus) &&
                          a.essayGradingStatus !== "TEACHER_FINALIZED";
                        return (
                          <td
                            key={sec.type}
                            className="py-3 pr-3 font-mono text-xs font-semibold text-slate-700"
                          >
                            {finalizedItem ? (
                              formatViScore(finalizedItem.earnedPoints)
                            ) : provisionalItem ? (
                              sec.type === "ESSAY" && isAwaitingEssay ? (
                                <span
                                  className="font-sans text-[11px] font-semibold text-amber-700"
                                  title={`Tự luận chưa chốt (tạm tính: ~${formatViScore(provisionalItem.earnedPoints)})`}
                                >
                                  Chưa chốt
                                </span>
                              ) : (
                                formatViScore(provisionalItem.earnedPoints)
                              )
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      })}
                    <td className="py-3 pr-4 font-bold text-blue-700">
                      {a.score !== null ? (
                        `${formatViScore(a.score)}/10`
                      ) : a.essayGradingStatus &&
                        a.essayGradingStatus !== "TEACHER_FINALIZED" ? (
                        <div className="space-y-0.5">
                          <span className="inline-block whitespace-nowrap rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            Chưa chốt tự luận
                          </span>
                          {a.provisionalScore !== null &&
                            a.provisionalScore !== undefined && (
                              <div className="text-[11px] font-normal text-slate-500">
                                Tạm tính: ~{formatViScore(a.provisionalScore)}/10
                              </div>
                            )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    {props.exam.sections?.some((s) => s.type === "ESSAY") && (
                      <td className="py-3 pr-4 text-xs whitespace-nowrap">
                        {a.essayGradingStatus === "TEACHER_FINALIZED" ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                            Đã chốt
                          </span>
                        ) : a.essayGradingStatus === "AUTO_GRADED" ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                            Chưa chốt (Web đã chấm)
                          </span>
                        ) : a.essayGradingStatus ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                            Chưa chốt (chờ GV)
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Link
                          href={`/teacher/attempts/${a.id}`}
                          className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          {a.essayGradingStatus &&
                          a.essayGradingStatus !== "TEACHER_FINALIZED"
                            ? "Chấm & chốt"
                            : "Chi tiết"}
                        </Link>
                        {canManage && (
                          <button
                            type="button"
                            disabled={busyAttemptId === a.id}
                            onClick={() => setTrashTarget(toTrashInfo(a))}
                            className="no-print inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Xóa vào thùng rác</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </StaggerRow>
                ))
              )}
            </tbody>
          </table>
        </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4 whitespace-nowrap">Sinh viên</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Lần thứ</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Điểm</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Thời gian nộp</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Đã chuyển vào thùng rác</th>
                <th className="py-2.5 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTrashedAttempts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    Thùng rác chưa có lượt làm bài nào.
                  </td>
                </tr>
              ) : (
                filteredTrashedAttempts.map((a, idx) => (
                  <StaggerRow
                    key={a.id}
                    index={idx}
                    className="bg-amber-50/30 transition-colors duration-150 hover:bg-amber-50/70"
                  >
                    <td className="py-3 pr-4 min-w-[200px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 whitespace-nowrap">
                          {masked ? maskDisplayName(a.studentName) : a.studentName}
                        </span>
                        <span className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          MSV: {masked ? maskStudentCode(a.studentUsername) : a.studentUsername}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {a.classNames.join(", ") || "—"}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs whitespace-nowrap">
                      Lần {a.attemptNumber}
                    </td>
                    <td className="py-3 pr-4 font-bold text-blue-700 whitespace-nowrap">
                      {a.essayGradingStatus &&
                      a.essayGradingStatus !== "TEACHER_FINALIZED"
                        ? "Chưa chốt tự luận"
                        : a.score !== null
                        ? `${formatViScore(a.score)}/10`
                        : "—"}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 whitespace-nowrap">
                      {a.submittedAt
                        ? new Date(a.submittedAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
                        : "Chưa nộp"}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      <div>
                        {a.deletedAt
                          ? new Date(a.deletedAt).toLocaleString("vi-VN", {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })
                          : "—"}
                      </div>
                      {a.deletedByName && (
                        <div className="text-[11px] text-slate-500">
                          Bởi: {masked ? maskPiiInText(a.deletedByName) : a.deletedByName}
                        </div>
                      )}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Link
                          href={`/teacher/attempts/${a.id}`}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Chi tiết
                        </Link>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              disabled={busyAttemptId === a.id}
                              onClick={() => handleRestoreAttempt(a)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                            >
                              {busyAttemptId === a.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                              <span>Khôi phục</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAttemptId === a.id}
                              onClick={() => setPermanentTarget(toTrashInfo(a))}
                              className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa vĩnh viễn</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </StaggerRow>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* Bảng quản lý thời gian làm bài theo từng câu */}
      {(() => {
        const submittedAttempts = filteredSubmittedAttempts;
        if (orderedQuestions.length === 0) return null;

        const hasEstimatedRows = hasEstimatedTimingRows;
        const realTimedCount = unifiedTimingSummary.realTimedAttemptCount;
        const avgIsEstimated = unifiedTimingSummary.estimated;
        const avgTotalSec = unifiedTimingSummary.avgTotalDurationSeconds;
        const avgByQuestionId = unifiedTimingSummary.avgByQuestionId;

        return (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Clock className="h-4 w-4 text-blue-600" />
                  <span>Bảng quản lý thời gian làm bài theo từng câu</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Thời gian làm từng câu theo thời điểm trả lời &amp; đồng hồ câu
                  hỏi (tổng khớp Tổng thời gian làm bài).
                  {hasEstimatedRows
                    ? " Dữ liệu ký hiệu ~ là ước tính chia đều từ tổng thời gian thật cho các lượt làm cũ chưa lưu thời gian từng câu."
                    : ""}
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {submittedAttempts.length} lượt đã nộp · {orderedQuestions.length} câu
              </span>
            </div>

            {submittedAttempts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                Chưa có lượt nộp bài phù hợp để hiển thị bảng thời gian từng câu.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-600">
                    <tr>
                      <th className="sticky left-0 z-10 min-w-[180px] border-r border-slate-200 bg-slate-50 px-3.5 py-2.5">
                        Sinh viên
                      </th>
                      {orderedQuestions.map((q) => (
                        <th
                          key={q.id}
                          className="min-w-[74px] px-2.5 py-2.5 text-center whitespace-nowrap font-mono"
                          title={`Câu ${q.orderIndex}: ${q.content}`}
                        >
                          Câu {q.orderIndex}
                        </th>
                      ))}
                      <th className="sticky right-0 z-10 min-w-[130px] border-l border-slate-200 bg-slate-50 px-3.5 py-2.5 text-right whitespace-nowrap">
                        Tổng thời gian làm bài
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr className="bg-blue-50/90 border-b-2 border-blue-200 font-bold text-blue-950">
                      <td className="sticky left-0 z-10 border-r border-blue-200 bg-blue-50 px-3.5 py-2.5">
                        <div>⏱ Thời gian trung bình theo câu</div>
                        <div className="text-[10px] font-medium text-blue-700">
                          {avgIsEstimated
                            ? `~Ước tính từ ${submittedAttempts.length} lượt cũ chưa có dữ liệu từng câu`
                            : realTimedCount < submittedAttempts.length
                            ? `Đo thật trên ${realTimedCount} lượt (${submittedAttempts.length - realTimedCount} lượt cũ ~ước tính không gộp)`
                            : `Đo thật trên ${realTimedCount} lượt nộp`}
                        </div>
                      </td>
                      {orderedQuestions.map((q) => {
                        const avgSec = avgByQuestionId[q.id] ?? null;
                        return (
                          <td
                            key={`avg-${q.id}`}
                            className="px-2.5 py-2.5 text-center font-mono tabular-nums whitespace-nowrap text-blue-900"
                            title={
                              typeof avgSec === "number"
                                ? avgIsEstimated
                                  ? `Ước tính Câu ${q.orderIndex}: ~${formatDuration(avgSec)} (${avgSec} giây, chia đều từ lượt cũ)`
                                  : `Trung bình đo thật Câu ${q.orderIndex}: ${formatDuration(avgSec)} (${avgSec} giây)`
                                : undefined
                            }
                          >
                            {typeof avgSec === "number"
                              ? `${avgIsEstimated ? "~" : ""}${formatDuration(avgSec)}`
                              : "—"}
                          </td>
                        );
                      })}
                      <td className="sticky right-0 z-10 border-l border-blue-200 bg-blue-50 px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-blue-900">
                        {avgTotalSec !== null ? formatDuration(avgTotalSec) : "—"}
                      </td>
                    </tr>
                    {submittedAttempts.map((a) => {
                      const timings = a.questionTimings || {};
                      const hasTimingValues = Object.keys(timings).length > 0;
                      return (
                        <tr
                          key={`timing-${a.id}`}
                          className="transition-colors hover:bg-blue-50/40"
                        >
                          <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3.5 py-2.5">
                            <div className="font-semibold text-slate-900">
                              {masked ? maskDisplayName(a.studentName) : a.studentName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {masked ? maskStudentCode(a.studentUsername) : a.studentUsername} · Lần #{a.attemptNumber}
                              {a.timingsEstimated ? " · ~chia đều" : ""}
                            </div>
                          </td>
                          {orderedQuestions.map((q) => {
                            const sec = timings[q.id];
                            const hasSec = typeof sec === "number";
                            return (
                              <td
                                key={`${a.id}-${q.id}`}
                                className="px-2.5 py-2.5 text-center font-mono tabular-nums whitespace-nowrap"
                              >
                                {hasSec ? (
                                  <span
                                    className={`inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                                      sec <= 3
                                        ? "bg-amber-50 text-amber-800"
                                        : "text-slate-700"
                                    }`}
                                    title={
                                      a.timingsEstimated
                                        ? `~${sec} giây (ước tính chia đều từ tổng thời gian thật)`
                                        : `${sec} giây`
                                    }
                                  >
                                    {a.timingsEstimated ? "~" : ""}
                                    {formatDuration(sec)}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">
                                    {hasTimingValues ? "00:00" : "—"}
                                  </span>
                                )}
                              </td>
                            );
                          })}
                          <td className="sticky right-0 z-10 border-l border-slate-200 bg-white px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-blue-700 whitespace-nowrap">
                            {formatDuration(a.durationSeconds)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

      {/* Thống kê tỉ lệ đúng theo câu */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-4">
          Tỉ lệ làm đúng theo từng câu hỏi (phát hiện câu sai nhiều nhất)
        </h2>
        <div className="space-y-3">
          {props.questionStats.map((qs) => (
            <div
              key={qs.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900">
                  Câu {qs.orderIndex}: {qs.content}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(() => {
                    const unifiedAvg =
                      unifiedTimingSummary.avgByQuestionId[qs.id] ?? null;
                    const avgEstimated = unifiedTimingSummary.estimated;
                    if (typeof unifiedAvg !== "number" || unifiedAvg <= 0) {
                      return null;
                    }
                    return (
                      <span
                        className="rounded-full bg-slate-200/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700"
                        title={
                          avgEstimated
                            ? `Ước tính từ lượt làm cũ chưa lưu đồng hồ từng câu (~${unifiedAvg} giây)`
                            : `Thời gian trung bình đo thật từng câu (${unifiedAvg} giây)`
                        }
                      >
                        TB {avgEstimated ? "~" : ""}
                        {formatDuration(unifiedAvg)}/câu
                        {avgEstimated ? " (ước tính)" : ""}
                      </span>
                    );
                  })()}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      qs.correctRate >= 70
                        ? "bg-emerald-100 text-emerald-800"
                        : qs.correctRate >= 40
                        ? "bg-amber-100 text-amber-800"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    Đúng {qs.correctRate}% ({qs.correctCount} lượt)
                  </span>
                </div>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    qs.correctRate >= 70
                      ? "bg-emerald-500"
                      : qs.correctRate >= 40
                      ? "bg-amber-500"
                      : "bg-red-500"
                  }`}
                  style={{ width: `${qs.correctRate}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <AttemptMoveToTrashModal
        target={trashTarget}
        busy={Boolean(trashTarget && busyAttemptId === trashTarget.id)}
        maskPii={masked}
        onClose={() => setTrashTarget(null)}
        onConfirm={handleConfirmMoveToTrash}
      />
      <AttemptPermanentDeleteModal
        target={permanentTarget}
        busy={Boolean(permanentTarget && busyAttemptId === permanentTarget.id)}
        maskPii={masked}
        onClose={() => setPermanentTarget(null)}
        onConfirm={handleConfirmPermanentDelete}
      />
      <TeacherTabSwitchModal
        target={tabSwitchModalTarget}
        maskPii={masked}
        onClose={() => setTabSwitchModalTarget(null)}
      />
    </div>
  );
}
