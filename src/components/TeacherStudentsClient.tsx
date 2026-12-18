"use client";

import { useMemo, useState } from "react";
import { UserStatus } from "@prisma/client";
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Lock,
  Search,
  Unlock,
  X,
  XCircle,
} from "lucide-react";
import { maskDisplayName, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { ClassCheckboxGroup } from "./ClassCheckboxGroup";
import { InlineStudentOrderCell } from "./InlineStudentOrderCell";
import { AnimatedModal, PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";
import { withDisplayOrders } from "@/lib/student-order";

const CLASS_PAGE_SIZE = 25;

export interface TeacherStudentStats {
  attemptCount: number;
  avgScore: number | null;
  bestScore: number | null;
  pendingEssayCount?: number;
  lastSubmittedAt: string | null;
}

export interface TeacherStudentRow {
  id: string;
  fullName: string;
  username: string;
  status: UserStatus;
  studentOrder: number | null;
  stats: TeacherStudentStats;
}

export interface TeacherClassStudents {
  id: string;
  code: string;
  name: string;
  teacherId: string | null;
  maxCapacity: number;
  isOpen: boolean;
  teacher: { fullName: string; username: string } | null;
  students: TeacherStudentRow[];
}

type StatusFilter = "ALL" | UserStatus;
type ScoreBandFilter = "ALL" | "NONE" | "HIGH" | "MID" | "LOW";
type SortMode = "ORDER" | "AVG_DESC" | "AVG_ASC" | "ATTEMPTS_DESC";

const STATUS_META: Record<UserStatus, { label: string; badgeClass: string }> = {
  ACTIVE: {
    label: "Hoạt động",
    badgeClass: "bg-emerald-100 text-emerald-800",
  },
  PENDING: {
    label: "Chờ duyệt",
    badgeClass: "bg-amber-100 text-amber-800",
  },
  LOCKED: {
    label: "Đã khóa",
    badgeClass: "bg-red-100 text-red-800",
  },
};

function matchesScoreBand(
  stats: TeacherStudentStats,
  band: ScoreBandFilter
): boolean {
  if (band === "ALL") return true;
  if (band === "NONE") return stats.attemptCount === 0 || stats.avgScore === null;
  if (stats.avgScore === null) return false;
  if (band === "HIGH") return stats.avgScore >= 7;
  if (band === "MID") return stats.avgScore >= 5 && stats.avgScore < 7;
  return stats.avgScore < 5;
}

export function TeacherStudentsClient(props: {
  initialClasses: TeacherClassStudents[];
  initialUnenrolledStudents?: TeacherStudentRow[];
  initialSelectedClassIds: string[];
  currentUserId: string;
  isAdmin: boolean;
  studentSummary?: {
    activeCount: number;
    pendingCount: number;
    lockedCount: number;
  };
}) {
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask({ defaultMasked: true });
  const [classes, setClasses] = useState<TeacherClassStudents[]>(
    props.initialClasses
  );
  const [unenrolledStudents, setUnenrolledStudents] = useState<
    TeacherStudentRow[]
  >(props.initialUnenrolledStudents || []);
  const [includeUnenrolled, setIncludeUnenrolled] = useState(true);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(
    props.initialSelectedClassIds
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [scoreFilter, setScoreFilter] = useState<ScoreBandFilter>("ALL");
  const [sortMode, setSortMode] = useState<SortMode>("ORDER");
  const [pageByClassId, setPageByClassId] = useState<Record<string, number>>(
    {}
  );
  const [unenrolledPage, setUnenrolledPage] = useState(1);

  function resetAllPages() {
    setPageByClassId({});
    setUnenrolledPage(1);
  }

  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<{
    studentId: string;
    label: string;
  } | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const [rejectModal, setRejectModal] = useState<{
    studentIds: string[];
    title: string;
    reason: string;
  } | null>(null);

  const [transferModal, setTransferModal] = useState<{
    fromClassId: string;
    fromClassCode: string;
    student: TeacherStudentRow;
    targetClassId: string;
  } | null>(null);

  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function canManageClass(cls: TeacherClassStudents): boolean {
    return props.isAdmin || cls.teacherId === props.currentUserId;
  }

  async function handleStatusChange(
    student: TeacherStudentRow,
    nextStatus: "ACTIVE" | "LOCKED"
  ) {
    if (busyAction?.studentId === student.id) return;
    setBanner(null);
    setBusyAction({
      studentId: student.id,
      label: nextStatus === "ACTIVE" ? "ACTIVE" : "LOCKED",
    });

    try {
      const res = await fetch(`/api/teacher/students/${student.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();

      if (!res.ok) {
        const errText = data.error || "Không thể cập nhật trạng thái tài khoản.";
        setBanner({ type: "err", text: errText });
        showToast(errText, "err");
        return;
      }

      const updatedStatus = data.student.status as UserStatus;
      setClasses((prev) =>
        prev.map((cls) => ({
          ...cls,
          students: cls.students.map((st) =>
            st.id === student.id ? { ...st, status: updatedStatus } : st
          ),
        }))
      );
      setUnenrolledStudents((prev) =>
        prev.map((st) =>
          st.id === student.id ? { ...st, status: updatedStatus } : st
        )
      );
      setSelectedPendingIds((prev) => prev.filter((id) => id !== student.id));

      const okText =
        data.message ||
        (updatedStatus === "LOCKED"
          ? `Đã khóa tài khoản ${student.username}.`
          : `Đã cập nhật trạng thái ${student.username}.`);
      setBanner({ type: "ok", text: okText });
      showToast(okText, "ok");
    } catch {
      const errText = "Lỗi kết nối máy chủ. Vui lòng thử lại.";
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleBatchApprove(ids: string[]) {
    if (ids.length === 0 || batchBusy) return;
    setBatchBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/teacher/students/batch-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "APPROVE", studentIds: ids }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = data.error || "Không thể duyệt hàng loạt.";
        setBanner({ type: "err", text: errText });
        showToast(errText, "err");
        return;
      }
      const processedSet = new Set<string>(data.processedIds || ids);
      setClasses((prev) =>
        prev.map((cls) => ({
          ...cls,
          students: cls.students.map((st) =>
            processedSet.has(st.id) ? { ...st, status: "ACTIVE" } : st
          ),
        }))
      );
      setSelectedPendingIds((prev) => prev.filter((id) => !processedSet.has(id)));
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
    } catch {
      const errText = "Lỗi kết nối máy chủ khi duyệt hàng loạt.";
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
    } finally {
      setBatchBusy(false);
    }
  }

  async function submitRejectModal() {
    if (!rejectModal || batchBusy) return;
    const reason = rejectModal.reason.trim();
    if (reason.length < 3) {
      showToast("Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự).", "err");
      return;
    }
    setBatchBusy(true);
    setBanner(null);

    try {
      const isSingle = rejectModal.studentIds.length === 1;
      const res = isSingle
        ? await fetch(
            `/api/teacher/students/${rejectModal.studentIds[0]}/status`,
            {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ reason }),
            }
          )
        : await fetch("/api/teacher/students/batch-review", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "REJECT",
              studentIds: rejectModal.studentIds,
              reason,
            }),
          });

      const data = await res.json();
      if (!res.ok) {
        const errText = data.error || "Không thể từ chối tài khoản.";
        setBanner({ type: "err", text: errText });
        showToast(errText, "err");
        return;
      }

      const removedSet = new Set<string>(
        data.processedIds ||
          (data.rejectedId ? [data.rejectedId] : rejectModal.studentIds)
      );
      setClasses((prev) =>
        prev.map((cls) => ({
          ...cls,
          students: cls.students.filter((st) => !removedSet.has(st.id)),
        }))
      );
      setSelectedPendingIds((prev) => prev.filter((id) => !removedSet.has(id)));
      setRejectModal(null);
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
    } catch {
      const errText = "Lỗi kết nối máy chủ khi từ chối tài khoản.";
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
    } finally {
      setBatchBusy(false);
    }
  }

  async function submitTransferModal() {
    if (!transferModal || batchBusy) return;
    if (!transferModal.targetClassId) {
      showToast("Vui lòng chọn lớp chuyển đến.", "err");
      return;
    }
    setBatchBusy(true);
    setBanner(null);
    const isAssignFromUnenrolled = transferModal.fromClassId === "__UNENROLLED__";
    try {
      const endpoint = isAssignFromUnenrolled
        ? `/api/teacher/classes/${transferModal.targetClassId}/students`
        : `/api/teacher/classes/${transferModal.fromClassId}/students`;
      const payload = isAssignFromUnenrolled
        ? {
            action: "add",
            studentId: transferModal.student.id,
          }
        : {
            action: "transfer",
            studentId: transferModal.student.id,
            targetClassId: transferModal.targetClassId,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = data.error || "Không thể chuyển lớp cho sinh viên.";
        setBanner({ type: "err", text: errText });
        showToast(errText, "err");
        return;
      }

      const movedStudent: TeacherStudentRow = {
        ...transferModal.student,
        studentOrder: data.student?.studentOrder ?? null,
      };
      if (isAssignFromUnenrolled) {
        setUnenrolledStudents((prev) =>
          prev.filter((s) => s.id !== movedStudent.id)
        );
      }
      setClasses((prev) =>
        prev.map((cls) => {
          if (!isAssignFromUnenrolled && cls.id === transferModal.fromClassId) {
            return {
              ...cls,
              students: cls.students.filter((s) => s.id !== movedStudent.id),
            };
          }
          if (cls.id === transferModal.targetClassId) {
            const exists = cls.students.some((s) => s.id === movedStudent.id);
            return exists
              ? cls
              : { ...cls, students: [...cls.students, movedStudent] };
          }
          return cls;
        })
      );
      setTransferModal(null);
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
    } catch {
      const errText = "Lỗi kết nối máy chủ khi chuyển lớp.";
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
    } finally {
      setBatchBusy(false);
    }
  }

  const visibleClasses = useMemo(
    () => classes.filter((cls) => selectedClassIds.includes(cls.id)),
    [classes, selectedClassIds]
  );

  const manageableTargetClasses = useMemo(
    () => classes.filter((c) => canManageClass(c)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [classes, props.currentUserId, props.isAdmin]
  );

  const totalPendingInVisible = useMemo(() => {
    const ids = new Set<string>();
    for (const cls of visibleClasses) {
      if (!canManageClass(cls)) continue;
      for (const st of cls.students) {
        if (st.status === "PENDING") ids.add(st.id);
      }
    }
    return Array.from(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleClasses, props.currentUserId, props.isAdmin]);

  const queryNorm = searchQuery.trim().toLowerCase();

  const distinctActiveInScope = useMemo(() => {
    const ids = new Set<string>();
    for (const cls of classes) {
      for (const st of cls.students) {
        if (st.status === "ACTIVE") ids.add(st.id);
      }
    }
    for (const st of unenrolledStudents) {
      if (st.status === "ACTIVE") ids.add(st.id);
    }
    return ids.size;
  }, [classes, unenrolledStudents]);

  return (
    <PageFadeIn className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          {props.studentSummary ? (
            <>
              <span>
                Tổng học viên đang hoạt động (toàn hệ thống):{" "}
                <strong className="text-slate-900">
                  {props.studentSummary.activeCount.toLocaleString("vi-VN")}
                </strong>
              </span>
              {props.studentSummary.pendingCount > 0 && (
                <span className="text-amber-700 font-medium">
                  · {props.studentSummary.pendingCount} chờ duyệt
                </span>
              )}
              {props.studentSummary.lockedCount > 0 && (
                <span className="text-red-700 font-medium">
                  · {props.studentSummary.lockedCount} đã khóa
                </span>
              )}
            </>
          ) : (
            <span>
              Học viên đang hoạt động trong phạm vi:{" "}
              <strong className="text-slate-900">
                {distinctActiveInScope.toLocaleString("vi-VN")}
              </strong>
            </span>
          )}
          <span className="text-slate-400">
            · Điểm TB tính trung bình trên tất cả lượt đã chấm chốt
          </span>
        </div>
        <AdminPiiMaskToggle defaultMasked />
      </div>

      {classes.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <ClassCheckboxGroup
            label="Lọc theo lớp học phần (có thể chọn nhiều lớp cùng lúc)"
            classes={classes.map((cls) => ({
              id: cls.id,
              code: cls.code,
              name: cls.name,
              studentCount: cls.students.filter((s) => s.status === "ACTIVE").length,
              maxCapacity: cls.maxCapacity,
              isOpen: cls.isOpen,
            }))}
            selectedClassIds={selectedClassIds}
            onChange={(nextIds) => {
              setSelectedClassIds(nextIds);
              resetAllPages();
            }}
          />

          <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  resetAllPages();
                }}
                placeholder="Tìm MSSV hoặc họ tên..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <AnimatedSelect<StatusFilter>
              ariaLabel="Lọc theo trạng thái sinh viên"
              size="sm"
              value={statusFilter}
              onChange={(v) => {
                setStatusFilter(v);
                resetAllPages();
              }}
              className="min-w-[155px]"
              options={[
                { value: "ALL", label: "Tất cả trạng thái" },
                { value: "PENDING", label: "Chờ duyệt" },
                { value: "ACTIVE", label: "Đang hoạt động" },
                { value: "LOCKED", label: "Đã khóa" },
              ]}
            />

            <AnimatedSelect<ScoreBandFilter>
              ariaLabel="Lọc theo mức điểm"
              size="sm"
              value={scoreFilter}
              onChange={(v) => {
                setScoreFilter(v);
                resetAllPages();
              }}
              className="min-w-[175px]"
              options={[
                { value: "ALL", label: "Tất cả mức điểm" },
                { value: "HIGH", label: "Khá / Giỏi (TB ≥ 7.0)" },
                { value: "MID", label: "Trung bình (5.0 – <7.0)" },
                { value: "LOW", label: "Cần ôn thêm (< 5.0)" },
                { value: "NONE", label: "Chưa làm bài nào" },
              ]}
            />

            <AnimatedSelect<SortMode>
              ariaLabel="Sắp xếp danh sách sinh viên"
              size="sm"
              value={sortMode}
              onChange={(v) => {
                setSortMode(v);
                resetAllPages();
              }}
              className="min-w-[215px]"
              options={[
                { value: "ORDER", label: "Sắp xếp: STT danh sách" },
                { value: "AVG_DESC", label: "Sắp xếp: Điểm TB cao → thấp" },
                { value: "AVG_ASC", label: "Sắp xếp: Điểm TB thấp → cao" },
                {
                  value: "ATTEMPTS_DESC",
                  label: "Sắp xếp: Số bài đã làm nhiều nhất",
                },
              ]}
            />
          </div>
          {unenrolledStudents.length > 0 && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-amber-800">
                <input
                  type="checkbox"
                  checked={includeUnenrolled}
                  onChange={(e) => setIncludeUnenrolled(e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
                <span>
                  Hiển thị danh sách sinh viên chưa xếp lớp ({unenrolledStudents.length}{" "}bạn)
                </span>
              </label>
            </div>
          )}
        </section>
      )}

      {(totalPendingInVisible.length > 0 || selectedPendingIds.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">
              Có {totalPendingInVisible.length} sinh viên chờ duyệt trong các lớp đang xem.
            </span>
            {selectedPendingIds.length > 0 && (
              <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 font-bold text-amber-900">
                Đang chọn {selectedPendingIds.length}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelectedPendingIds(
                  selectedPendingIds.length === totalPendingInVisible.length
                    ? []
                    : totalPendingInVisible
                )
              }
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
            >
              {selectedPendingIds.length === totalPendingInVisible.length
                ? "Bỏ chọn tất cả"
                : "Chọn tất cả chờ duyệt"}
            </button>
            {selectedPendingIds.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={batchBusy}
                  onClick={() => void handleBatchApprove(selectedPendingIds)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Duyệt ({selectedPendingIds.length})</span>
                </button>
                <button
                  type="button"
                  disabled={batchBusy}
                  onClick={() =>
                    setRejectModal({
                      studentIds: selectedPendingIds,
                      title: `Từ chối ${selectedPendingIds.length} tài khoản chờ duyệt`,
                      reason: "",
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Từ chối ({selectedPendingIds.length})</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {banner && (
        <div
          role={banner.type === "err" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {classes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Chưa có lớp học nào.
        </div>
      ) : visibleClasses.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Vui lòng tích chọn ít nhất một lớp học phần bên trên để xem danh sách học sinh.
        </div>
      ) : (
        visibleClasses.map((cls) => {
          const manageable = canManageClass(cls);
          const orderedAll = withDisplayOrders(cls.students);
          const filteredRows = orderedAll.filter((st) => {
            if (
              queryNorm &&
              !st.username.toLowerCase().includes(queryNorm) &&
              !st.fullName.toLowerCase().includes(queryNorm)
            ) {
              return false;
            }
            if (statusFilter !== "ALL" && st.status !== statusFilter) {
              return false;
            }
            if (!matchesScoreBand(st.stats, scoreFilter)) {
              return false;
            }
            return true;
          });

          const sortedRows = [...filteredRows].sort((a, b) => {
            if (sortMode === "AVG_DESC") {
              return (b.stats.avgScore ?? -1) - (a.stats.avgScore ?? -1);
            }
            if (sortMode === "AVG_ASC") {
              return (a.stats.avgScore ?? 999) - (b.stats.avgScore ?? 999);
            }
            if (sortMode === "ATTEMPTS_DESC") {
              return b.stats.attemptCount - a.stats.attemptCount;
            }
            return a.displayOrder - b.displayOrder;
          });

          const classPendingIds = manageable
            ? sortedRows.filter((s) => s.status === "PENDING").map((s) => s.id)
            : [];
          const allClassPendingSelected =
            classPendingIds.length > 0 &&
            classPendingIds.every((id) => selectedPendingIds.includes(id));

          const activeInClass = cls.students.filter(
            (s) => s.status === "ACTIVE"
          ).length;
          const totalPagesForClass = Math.max(
            1,
            Math.ceil(sortedRows.length / CLASS_PAGE_SIZE)
          );
          const currentPageForClass = Math.min(
            Math.max(1, pageByClassId[cls.id] ?? 1),
            totalPagesForClass
          );
          const pagedRows = sortedRows.slice(
            (currentPageForClass - 1) * CLASS_PAGE_SIZE,
            currentPageForClass * CLASS_PAGE_SIZE
          );

          return (
            <section
              key={cls.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {cls.code} — {cls.name}
                  </h2>
                  <div className="text-xs text-slate-500">
                    Phụ trách:{" "}
                    {cls.teacher
                      ? `${
                          masked
                            ? maskDisplayName(cls.teacher.fullName)
                            : cls.teacher.fullName
                        } (${
                          masked
                            ? maskStudentCode(cls.teacher.username)
                            : cls.teacher.username
                        })`
                      : "Chưa gán"}
                  </div>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800 whitespace-nowrap">
                  {sortedRows.length !== cls.students.length
                    ? `Hiển thị ${sortedRows.length} / ${cls.students.length} (${activeInClass} hoạt động · tối đa ${cls.maxCapacity})`
                    : `${activeInClass} hoạt động${
                        cls.students.length > activeInClass
                          ? ` / ${cls.students.length} tổng`
                          : ""
                      } (tối đa ${cls.maxCapacity})`}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      {manageable && classPendingIds.length > 0 && (
                        <th className="py-2 pr-2 w-8">
                          <input
                            type="checkbox"
                            aria-label={`Chọn tất cả chờ duyệt lớp ${cls.code}`}
                            checked={allClassPendingSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedPendingIds((prev) =>
                                  Array.from(
                                    new Set([...prev, ...classPendingIds])
                                  )
                                );
                              } else {
                                setSelectedPendingIds((prev) =>
                                  prev.filter(
                                    (id) => !classPendingIds.includes(id)
                                  )
                                );
                              }
                            }}
                            className="h-4 w-4 accent-amber-600"
                          />
                        </th>
                      )}
                      <th className="py-2 pr-3 whitespace-nowrap">STT</th>
                      <th className="py-2 pr-3 whitespace-nowrap">MSSV</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Họ và tên</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Lớp</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Số bài</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Điểm TB</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Cao nhất</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Gần nhất</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Trạng thái</th>
                      <th className="py-2 pl-3 text-center whitespace-nowrap">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={manageable && classPendingIds.length > 0 ? 11 : 10}
                          className="py-5 text-center text-xs text-slate-500"
                        >
                          {cls.students.length === 0
                            ? "Lớp chưa có học sinh."
                            : "Không có sinh viên nào khớp bộ lọc hiện tại."}
                        </td>
                      </tr>
                    ) : (
                      pagedRows.map((st, idx) => {
                        const statusInfo = STATUS_META[st.status];
                        const isBusy = busyAction?.studentId === st.id;
                        const checked = selectedPendingIds.includes(st.id);
                        const displayName = masked
                          ? maskDisplayName(st.fullName)
                          : st.fullName;
                        const displayCode = masked
                          ? maskStudentCode(st.username)
                          : st.username;

                        return (
                          <StaggerRow
                            key={st.id}
                            index={idx}
                            className="transition-colors duration-150 hover:bg-blue-50/40"
                          >
                            {manageable && classPendingIds.length > 0 && (
                              <td className="py-2.5 pr-2">
                                {st.status === "PENDING" ? (
                                  <input
                                    type="checkbox"
                                    aria-label={`Chọn ${st.username}`}
                                    checked={checked}
                                    onChange={(e) => {
                                      setSelectedPendingIds((prev) =>
                                        e.target.checked
                                          ? Array.from(new Set([...prev, st.id]))
                                          : prev.filter((id) => id !== st.id)
                                      );
                                    }}
                                    className="h-4 w-4 accent-amber-600"
                                  />
                                ) : (
                                  <span className="text-xs text-slate-300">
                                    —
                                  </span>
                                )}
                              </td>
                            )}
                            <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                              <InlineStudentOrderCell
                                classId={cls.id}
                                studentId={st.id}
                                studentOrder={st.studentOrder}
                                displayOrder={st.displayOrder}
                                maxCapacity={cls.maxCapacity}
                                canEdit={manageable}
                                onSaved={(newOrder, message) => {
                                  setClasses((prev) =>
                                    prev.map((item) =>
                                      item.id === cls.id
                                        ? {
                                            ...item,
                                            students: item.students.map((s) =>
                                              s.id === st.id
                                                ? { ...s, studentOrder: newOrder }
                                                : s
                                            ),
                                          }
                                        : item
                                    )
                                  );
                                  setBanner({ type: "ok", text: message });
                                  showToast(message, "ok");
                                }}
                                onError={(errText) => {
                                  setBanner({ type: "err", text: errText });
                                  showToast(errText, "err");
                                }}
                              />
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                              {displayCode}
                            </td>
                            <td className="py-2.5 pr-3 text-sm text-slate-800 whitespace-nowrap">
                              {displayName}
                            </td>
                            <td className="py-2.5 pr-3 text-xs text-slate-600 whitespace-nowrap">
                              {cls.code}
                            </td>
                            <td className="py-2.5 pr-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                              {st.stats.attemptCount}
                            </td>
                            <td className="py-2.5 pr-3 text-xs font-bold whitespace-nowrap">
                              {st.stats.avgScore !== null ? (
                                <span
                                  className={
                                    st.stats.avgScore >= 7
                                      ? "text-emerald-700"
                                      : st.stats.avgScore >= 5
                                      ? "text-blue-700"
                                      : "text-red-700"
                                  }
                                >
                                  {st.stats.avgScore.toFixed(2)}
                                </span>
                              ) : (st.stats.pendingEssayCount ?? 0) > 0 ? (
                                <span className="inline-block rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                  Chưa chốt TL
                                </span>
                              ) : (
                                <span className="font-normal text-slate-400">
                                  —
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                              {st.stats.bestScore !== null
                                ? st.stats.bestScore.toFixed(2)
                                : (st.stats.pendingEssayCount ?? 0) > 0
                                ? "Chưa chốt TL"
                                : "—"}
                            </td>
                            <td className="py-2.5 pr-3 text-xs text-slate-500 whitespace-nowrap">
                              {st.stats.lastSubmittedAt
                                ? new Date(
                                    st.stats.lastSubmittedAt
                                  ).toLocaleDateString("vi-VN", {
                                    timeZone: "Asia/Ho_Chi_Minh",
                                  })
                                : "—"}
                            </td>
                            <td className="py-2.5 pr-3 text-xs font-semibold whitespace-nowrap">
                              <span
                                className={`inline-flex whitespace-nowrap items-center rounded-full px-2.5 py-0.5 ${statusInfo.badgeClass}`}
                              >
                                {statusInfo.label}
                              </span>
                            </td>
                            <td className="py-2.5 pl-3 text-center whitespace-nowrap">
                              {!manageable ? (
                                <span className="text-xs text-slate-400">
                                  Chỉ GV phụ trách
                                </span>
                              ) : (
                                <div className="inline-flex flex-nowrap items-center justify-center gap-1.5">
                                  {st.status === "PENDING" ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isBusy || batchBusy}
                                        onClick={() =>
                                          void handleStatusChange(st, "ACTIVE")
                                        }
                                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.97] disabled:opacity-50"
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                        <span>
                                          {isBusy &&
                                          busyAction?.label === "ACTIVE"
                                            ? "Đang duyệt..."
                                            : "Duyệt"}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy || batchBusy}
                                        onClick={() =>
                                          setRejectModal({
                                            studentIds: [st.id],
                                            title: `Từ chối đăng ký của ${displayName} (${displayCode})`,
                                            reason: "",
                                          })
                                        }
                                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50 active:scale-[0.97] disabled:opacity-50"
                                      >
                                        <XCircle className="h-3.5 w-3.5" />
                                        <span>Từ chối</span>
                                      </button>
                                    </>
                                  ) : st.status === "LOCKED" ? (
                                    <button
                                      type="button"
                                      disabled={isBusy || batchBusy}
                                      onClick={() =>
                                        void handleStatusChange(st, "ACTIVE")
                                      }
                                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-50 active:scale-[0.97] disabled:opacity-50"
                                    >
                                      <Unlock className="h-3.5 w-3.5" />
                                      <span>
                                        {isBusy &&
                                        busyAction?.label === "ACTIVE"
                                          ? "Đang xử lý..."
                                          : "Mở khóa"}
                                      </span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy || batchBusy}
                                      onClick={() =>
                                        void handleStatusChange(st, "LOCKED")
                                      }
                                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50 active:scale-[0.97] disabled:opacity-50"
                                    >
                                      <Lock className="h-3.5 w-3.5" />
                                      <span>
                                        {isBusy &&
                                        busyAction?.label === "LOCKED"
                                          ? "Đang xử lý..."
                                          : "Khóa"}
                                      </span>
                                    </button>
                                  )}

                                  {manageableTargetClasses.some(
                                    (target) => target.id !== cls.id
                                  ) && (
                                    <button
                                      type="button"
                                      disabled={isBusy || batchBusy}
                                      onClick={() => {
                                        setTransferModal({
                                          fromClassId: cls.id,
                                          fromClassCode: cls.code,
                                          student: st,
                                          targetClassId: "",
                                        });
                                      }}
                                      title="Chuyển sinh viên sang lớp học phần khác"
                                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100 active:scale-[0.97] disabled:opacity-50"
                                    >
                                      <ArrowRightLeft className="h-3.5 w-3.5" />
                                      <span>Chuyển lớp</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </StaggerRow>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                page={currentPageForClass}
                totalPages={totalPagesForClass}
                totalItems={sortedRows.length}
                pageSize={CLASS_PAGE_SIZE}
                itemLabel="học sinh"
                onPageChange={(nextPage) =>
                  setPageByClassId((prev) => ({
                    ...prev,
                    [cls.id]: nextPage,
                  }))
                }
              />
            </section>
          );
        })
      )}

      {includeUnenrolled &&
        unenrolledStudents.length > 0 &&
        (() => {
          const filteredUnenrolled = unenrolledStudents.filter((st) => {
            if (
              queryNorm &&
              !st.username.toLowerCase().includes(queryNorm) &&
              !st.fullName.toLowerCase().includes(queryNorm)
            ) {
              return false;
            }
            if (statusFilter !== "ALL" && st.status !== statusFilter) {
              return false;
            }
            if (!matchesScoreBand(st.stats, scoreFilter)) {
              return false;
            }
            return true;
          });
          if (queryNorm && filteredUnenrolled.length === 0) return null;

          const totalUnenrolledPages = Math.max(
            1,
            Math.ceil(filteredUnenrolled.length / CLASS_PAGE_SIZE)
          );
          const safeUnenrolledPage = Math.min(
            Math.max(1, unenrolledPage),
            totalUnenrolledPages
          );
          const pagedUnenrolled = filteredUnenrolled.slice(
            (safeUnenrolledPage - 1) * CLASS_PAGE_SIZE,
            safeUnenrolledPage * CLASS_PAGE_SIZE
          );

          return (
            <section className="rounded-2xl border border-amber-200 bg-white p-5 sm:p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Sinh viên chưa xếp lớp
                  </h2>
                  <p className="text-xs text-slate-500">
                    Các tài khoản sinh viên chưa được gán vào lớp học phần nào (bạn vẫn tìm kiếm và xếp lớp ngay tại đây).
                  </p>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 whitespace-nowrap">
                  {filteredUnenrolled.length} / {unenrolledStudents.length}{" "}sinh viên
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 whitespace-nowrap">STT</th>
                      <th className="py-2 pr-3 whitespace-nowrap">MSSV</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Họ và tên</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Số bài</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Điểm TB</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Trạng thái</th>
                      <th className="py-2 pl-3 text-center whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedUnenrolled.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-4 text-center text-xs text-slate-500">
                          Không có sinh viên chưa xếp lớp khớp bộ lọc.
                        </td>
                      </tr>
                    ) : (
                      pagedUnenrolled.map((st, idx) => {
                        const statusInfo = STATUS_META[st.status];
                        const rowNumber =
                          (safeUnenrolledPage - 1) * CLASS_PAGE_SIZE + idx + 1;
                        return (
                          <tr key={st.id} className="hover:bg-amber-50/40">
                            <td className="py-2.5 pr-3 text-xs text-slate-500 whitespace-nowrap">
                              {rowNumber}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                              {masked
                                ? maskStudentCode(st.username)
                                : st.username}
                            </td>
                            <td className="py-2.5 pr-3 text-sm text-slate-800 whitespace-nowrap">
                              {masked
                                ? maskDisplayName(st.fullName)
                                : st.fullName}
                            </td>
                            <td className="py-2.5 pr-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                              {st.stats.attemptCount}
                            </td>
                            <td className="py-2.5 pr-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                              {st.stats.avgScore !== null ? (
                                st.stats.avgScore.toFixed(2)
                              ) : (st.stats.pendingEssayCount ?? 0) > 0 ? (
                                <span className="inline-block rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                  Chưa chốt TL
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                              <span
                                className={`inline-flex whitespace-nowrap items-center rounded-full px-2.5 py-0.5 font-semibold ${statusInfo.badgeClass}`}
                              >
                                {statusInfo.label}
                              </span>
                            </td>
                            <td className="py-2.5 pl-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {manageableTargetClasses.length > 0 && (
                                  <button
                                    type="button"
                                    disabled={batchBusy}
                                    onClick={() =>
                                      setTransferModal({
                                        fromClassId: "__UNENROLLED__",
                                        fromClassCode: "Chưa xếp lớp",
                                        student: st,
                                        targetClassId: "",
                                      })
                                    }
                                    className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                                  >
                                    <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" />
                                    <span>Xếp vào lớp</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                page={safeUnenrolledPage}
                totalPages={totalUnenrolledPages}
                totalItems={filteredUnenrolled.length}
                pageSize={CLASS_PAGE_SIZE}
                itemLabel="sinh viên"
                onPageChange={(nextPage) => setUnenrolledPage(nextPage)}
              />
            </section>
          );
        })()}

      <AnimatedModal
        open={Boolean(rejectModal)}
        onClose={() => setRejectModal(null)}
        maxWidthClass="max-w-md"
      >
        {rejectModal && (
          <>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                {rejectModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Yêu cầu đăng ký chờ duyệt sẽ bị xóa khỏi hệ thống và ghi nhật ký kèm lý do bên dưới.
            </p>
            <textarea
              rows={3}
              value={rejectModal.reason}
              onChange={(e) =>
                setRejectModal({ ...rejectModal, reason: e.target.value })
              }
              placeholder="Ví dụ: Sai MSSV, đăng ký nhầm lớp, không thuộc danh sách lớp..."
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void submitRejectModal()}
                className="whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {batchBusy ? "Đang xử lý..." : "Xác nhận từ chối"}
              </button>
            </div>
          </>
        )}
      </AnimatedModal>

      <AnimatedModal
        open={Boolean(transferModal)}
        onClose={() => setTransferModal(null)}
        maxWidthClass="max-w-md"
      >
        {transferModal && (
          <>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Chuyển lớp cho sinh viên
              </h3>
              <button
                type="button"
                onClick={() => setTransferModal(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Sinh viên:{" "}
              <strong>
                {masked
                  ? maskDisplayName(transferModal.student.fullName)
                  : transferModal.student.fullName}{" "}
                (
                {masked
                  ? maskStudentCode(transferModal.student.username)
                  : transferModal.student.username}
                )
              </strong>{" "}
              · Lớp hiện tại: <strong>{transferModal.fromClassCode}</strong>
            </p>
            <label className="mt-4 block text-xs font-semibold text-slate-700">
              Chọn lớp học phần chuyển đến *
            </label>
            <AnimatedSelect
              ariaLabel="Chọn lớp học phần chuyển đến"
              size="md"
              value={transferModal.targetClassId}
              onChange={(val) =>
                setTransferModal({
                  ...transferModal,
                  targetClassId: val,
                })
              }
              className="mt-1.5"
              options={[
                { value: "", label: "-- Chọn lớp đích --" },
                ...manageableTargetClasses
                  .filter((c) => c.id !== transferModal.fromClassId)
                  .map((c) => ({
                    value: c.id,
                    label: `${c.code} — ${c.name} (${c.students.length}/${c.maxCapacity})`,
                  })),
              ]}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferModal(null)}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={batchBusy || !transferModal.targetClassId}
                onClick={() => void submitTransferModal()}
                className="whitespace-nowrap rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {batchBusy ? "Đang chuyển..." : "Xác nhận chuyển lớp"}
              </button>
            </div>
          </>
        )}
      </AnimatedModal>
    </PageFadeIn>
  );
}
