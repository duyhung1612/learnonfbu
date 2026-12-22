"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock3,
  ExternalLink,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  maskDisplayName,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { StudentNickname } from "./StudentNickname";
import { StaggerRow } from "./MotionPrimitives";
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

export interface TeacherSubmissionRow {
  id: string;
  attemptNumber: number;
  status: string;
  score: number | null;
  essayGradingStatus: string | null;
  correctCount: number | null;
  totalQuestions: number;
  startedAt: string;
  submittedAt: string | null;
  durationFormatted: string;
  tabSwitchCount?: number;
  tabSwitchTotalSeconds?: number;
  tabSwitchLogs?: TabSwitchEventEntry[];
  deletedAt: string | null;
  deletedByName: string | null;
  canManage: boolean;
  student: {
    id: string;
    username: string;
    fullName: string;
    nickname?: string | null;
  };
  exam: {
    id: string;
    title: string;
    shareCode: string;
    revealMode: string;
  };
}

export function TeacherSubmissionsClient(props: {
  attempts: TeacherSubmissionRow[];
  trashedAttempts: TeacherSubmissionRow[];
  validDays: number | null;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask({ defaultMasked: true });
  const [tab, setTab] = useState<"active" | "trash">("active");
  const [trashTarget, setTrashTarget] = useState<AttemptTrashInfo | null>(null);
  const [permanentTarget, setPermanentTarget] =
    useState<AttemptTrashInfo | null>(null);
  const [tabSwitchModalTarget, setTabSwitchModalTarget] =
    useState<TeacherTabSwitchModalTarget | null>(null);
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);

  function toTrashInfo(row: TeacherSubmissionRow): AttemptTrashInfo {
    return {
      id: row.id,
      studentName: row.student.fullName,
      studentUsername: row.student.username,
      examTitle: row.exam.title,
      attemptNumber: row.attemptNumber,
      score:
        row.essayGradingStatus && row.essayGradingStatus !== "TEACHER_FINALIZED"
          ? null
          : row.score,
      essayGradingStatus: row.essayGradingStatus,
      status: row.status,
      submittedAt: row.submittedAt,
      deletedAt: row.deletedAt,
      deletedByName: row.deletedByName,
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

  async function handleRestore(row: TeacherSubmissionRow) {
    if (busyAttemptId) return;
    setBusyAttemptId(row.id);
    try {
      const res = await fetch(`/api/teacher/attempts/${row.id}/restore`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể khôi phục lượt làm bài.", "err");
        return;
      }
      showToast(
        `Đã khôi phục lượt #${row.attemptNumber} của ${row.student.fullName}.`,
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

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500">
          {tab === "active" ? (
            <>
              Hiển thị <strong>{props.attempts.length}</strong> lượt nộp bài
              {props.validDays ? ` trong ${props.validDays} ngày gần nhất` : ""}
              {props.attempts.length === 250 ? " (tối đa 250 lượt mới nhất)" : ""}.
            </>
          ) : (
            <>
              Đang có <strong>{props.trashedAttempts.length}</strong> lượt làm bài
              trong thùng rác.
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AdminPiiMaskToggle defaultMasked />
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab("active")}
              className={`rounded-lg px-3 py-1.5 transition ${
                tab === "active"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Lượt đã nộp ({props.attempts.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("trash")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                tab === "trash"
                  ? "bg-white text-red-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Thùng rác ({props.trashedAttempts.length})</span>
            </button>
          </div>
        </div>
      </div>

      {tab === "active" ? (
        props.attempts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-500">
            Không tìm thấy lượt nộp bài nào phù hợp điều kiện lọc.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-2 whitespace-nowrap">STT</th>
                  <th className="py-2.5 pr-2 whitespace-nowrap">MSV</th>
                  <th className="py-2.5 pr-2 whitespace-nowrap">Sinh viên</th>
                  <th className="py-2.5 pr-2 whitespace-nowrap">Bài kiểm tra</th>
                  <th className="py-2.5 pr-2 whitespace-nowrap">Điểm</th>
                  <th className="py-2.5 pr-2 whitespace-nowrap">Đúng</th>
                  <th className="py-2.5 pr-2 whitespace-nowrap">Thời gian</th>
                  <th className="py-2.5 pr-2 whitespace-nowrap">Nộp lúc</th>
                  <th className="py-2.5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {props.attempts.map((a, idx) => (
                  <StaggerRow
                    key={a.id}
                    index={idx}
                    delayStepMs={22}
                    className="hover:bg-slate-50/80"
                  >
                    <td className="py-2.5 pr-2 text-xs font-semibold text-slate-500 whitespace-nowrap">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 pr-2 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {masked
                        ? maskStudentCode(a.student.username)
                        : a.student.username}
                    </td>
                    <td className="py-2.5 pr-2 font-medium text-slate-800 whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>
                          {masked
                            ? maskDisplayName(a.student.fullName)
                            : a.student.fullName}
                        </span>
                        {a.student.nickname && (
                          <StudentNickname
                            nickname={a.student.nickname}
                            staffMode
                            compact
                          />
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-2 min-w-[150px] max-w-[230px]">
                      <Link
                        href={`/teacher/exams/${a.exam.id}/results`}
                        className="font-medium text-slate-900 hover:text-blue-700 hover:underline leading-snug"
                      >
                        {a.exam.title}
                      </Link>
                      <div className="text-[11px] text-slate-500">
                        Mã: {a.exam.shareCode} · Lần {a.attemptNumber} ·{" "}
                        {a.exam.revealMode === "PRACTICE_IMMEDIATE"
                          ? "Ôn tập"
                          : "Kiểm tra"}
                      </div>
                      {(a.tabSwitchCount ?? 0) > 0 && (
                        <button
                          type="button"
                          data-testid={`submission-tab-switch-btn-${a.id}`}
                          onClick={() =>
                            setTabSwitchModalTarget({
                              studentName: a.student.fullName,
                              studentUsername: a.student.username,
                              subtitle: `${a.exam.title} · Lượt ${a.attemptNumber}`,
                              count: a.tabSwitchCount ?? 0,
                              totalDurationSeconds: a.tabSwitchTotalSeconds ?? 0,
                              events: a.tabSwitchLogs ?? [],
                            })
                          }
                          className="mt-1 inline-flex items-center whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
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
                    </td>
                    <td className="py-2.5 pr-2 font-bold text-blue-700 whitespace-nowrap">
                      {a.essayGradingStatus &&
                      a.essayGradingStatus !== "TEACHER_FINALIZED" ? (
                        <span className="inline-block whitespace-nowrap rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          Chưa chốt tự luận
                        </span>
                      ) : a.score !== null ? (
                        a.score.toFixed(2)
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-xs text-slate-700 whitespace-nowrap">
                      {a.essayGradingStatus &&
                      a.essayGradingStatus !== "TEACHER_FINALIZED" ? (
                        <span className="font-medium text-amber-700">
                          {a.correctCount !== null
                            ? `${a.correctCount}/${a.totalQuestions} (chưa chốt TL)`
                            : "Chưa chốt TL"}
                        </span>
                      ) : a.correctCount !== null ? (
                        `${a.correctCount}/${a.totalQuestions}`
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-xs text-slate-600 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {a.status === "AUTO_SUBMITTED" ? (
                          <Clock3 className="h-3.5 w-3.5 text-amber-600" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                        {a.durationFormatted}
                      </span>
                    </td>
                    <td className="py-2.5 pr-2 text-xs text-slate-600 whitespace-nowrap">
                      {a.submittedAt
                        ? new Date(a.submittedAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
                        : "—"}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1">
                        <Link
                          href={`/teacher/attempts/${a.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <span>Chi tiết</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </Link>
                        {a.canManage && (
                          <button
                            type="button"
                            disabled={busyAttemptId === a.id}
                            title="Xóa vào thùng rác"
                            aria-label="Xóa vào thùng rác"
                            onClick={() => setTrashTarget(toTrashInfo(a))}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                          >
                            <Trash2 className="h-3 w-3 shrink-0" />
                            <span>Thùng rác</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </StaggerRow>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : props.trashedAttempts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-500">
          Thùng rác chưa có lượt làm bài nào.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2.5 pr-3 whitespace-nowrap">MSV</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Sinh viên</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Bài kiểm tra</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Điểm</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Nộp lúc</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Chuyển vào thùng rác</th>
                <th className="py-2.5 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {props.trashedAttempts.map((a, idx) => (
                <StaggerRow
                  key={a.id}
                  index={idx}
                  delayStepMs={22}
                  className="bg-amber-50/30 hover:bg-amber-50/70"
                >
                  <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {masked
                      ? maskStudentCode(a.student.username)
                      : a.student.username}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-slate-800 whitespace-nowrap">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>
                        {masked
                          ? maskDisplayName(a.student.fullName)
                          : a.student.fullName}
                      </span>
                      {a.student.nickname && (
                        <StudentNickname
                          nickname={a.student.nickname}
                          staffMode
                          compact
                        />
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 min-w-[200px]">
                    <Link
                      href={`/teacher/exams/${a.exam.id}/results`}
                      className="font-medium text-slate-900 hover:text-blue-700 hover:underline"
                    >
                      {a.exam.title}
                    </Link>
                    <div className="text-[11px] text-slate-500">
                      Mã: {a.exam.shareCode} · Lần {a.attemptNumber}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 font-bold text-blue-700 whitespace-nowrap">
                    {a.essayGradingStatus &&
                    a.essayGradingStatus !== "TEACHER_FINALIZED" ? (
                      <span className="inline-block whitespace-nowrap rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        Chưa chốt tự luận
                      </span>
                    ) : a.score !== null ? (
                      `${a.score.toFixed(2)}/10`
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-slate-600 whitespace-nowrap">
                    {a.submittedAt
                      ? new Date(a.submittedAt).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })
                      : "Chưa nộp"}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-slate-600">
                    <div>
                      {a.deletedAt
                        ? new Date(a.deletedAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
                        : "—"}
                    </div>
                    {a.deletedByName && (
                      <div className="text-[11px] text-slate-500">
                        Bởi:{" "}
                        {masked
                          ? maskPiiInText(a.deletedByName)
                          : a.deletedByName}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <Link
                        href={`/teacher/attempts/${a.id}`}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Chi tiết
                      </Link>
                      {a.canManage && (
                        <>
                          <button
                            type="button"
                            disabled={busyAttemptId === a.id}
                            onClick={() => handleRestore(a)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            {busyAttemptId === a.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3 shrink-0" />
                            )}
                            <span>Khôi phục</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAttemptId === a.id}
                            onClick={() => setPermanentTarget(toTrashInfo(a))}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                          >
                            <Trash2 className="h-3 w-3 shrink-0" />
                            <span>Xóa vĩnh viễn</span>
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </StaggerRow>
              ))}
            </tbody>
          </table>
        </div>
      )}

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
    </>
  );
}
