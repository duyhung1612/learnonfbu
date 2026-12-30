"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserStatus } from "@prisma/client";
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  EyeOff,
  Loader2,
  Lock,
  Search,
  Unlock,
  X,
  XCircle,
} from "lucide-react";
import { maskDisplayName, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { dispatchNotificationSummary } from "@/lib/notification-sync";
import type { CachedClassLite } from "@/lib/shared-cached-queries";
import type {
  TeacherStudentPageRow,
  TeacherStudentScoreBandFilter,
  TeacherStudentSortMode,
  TeacherStudentsPageResult,
  TeacherStudentStats,
  TeacherStudentStatusFilter,
} from "@/lib/teacher-students-query";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { StudentNickname } from "./StudentNickname";
import { InlineStudentOrderCell } from "./InlineStudentOrderCell";
import { AnimatedModal, PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";

export type { TeacherStudentStats };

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
  REJECTED: {
    label: "Đã từ chối",
    badgeClass: "bg-rose-100 text-rose-800",
  },
};

export interface TeacherStudentsInitialFilters {
  classId: string;
  q: string;
  status: TeacherStudentStatusFilter;
  scoreBand: TeacherStudentScoreBandFilter;
  sort: TeacherStudentSortMode;
}

export function TeacherStudentsClient(props: {
  classes: CachedClassLite[];
  unenrolledCount: number;
  initialPage: TeacherStudentsPageResult;
  initialFilters: TeacherStudentsInitialFilters;
  currentUserId: string;
  isAdmin: boolean;
  highlightUser?: string;
  studentSummary?: {
    activeCount: number;
    pendingCount: number;
    lockedCount: number;
  };
}) {
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask({ defaultMasked: true });
  const highlightUsername = (props.highlightUser || "").trim().toUpperCase();

  useEffect(() => {
    if (!highlightUsername) return;
    const timer = window.setTimeout(() => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>("[data-student-username]")
      ).filter(
        (el) =>
          el.dataset.studentUsername === highlightUsername &&
          el.offsetParent !== null
      );
      nodes[0]?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [highlightUsername]);

  const [classId, setClassId] = useState(props.initialFilters.classId);
  const [searchQuery, setSearchQuery] = useState(props.initialFilters.q);
  const [statusFilter, setStatusFilter] = useState<TeacherStudentStatusFilter>(
    props.initialFilters.status
  );
  const [scoreFilter, setScoreFilter] = useState<TeacherStudentScoreBandFilter>(
    props.initialFilters.scoreBand
  );
  const [sortMode, setSortMode] = useState<TeacherStudentSortMode>(
    props.initialFilters.sort
  );

  const [pageData, setPageData] = useState<TeacherStudentsPageResult>(
    props.initialPage
  );
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const isFirstSearchEffect = useRef(true);
  const filtersRef = useRef({
    classId,
    q: searchQuery,
    status: statusFilter,
    scoreBand: scoreFilter,
    sort: sortMode,
    page: props.initialPage.page,
  });

  useEffect(() => {
    filtersRef.current = {
      classId,
      q: searchQuery,
      status: statusFilter,
      scoreBand: scoreFilter,
      sort: sortMode,
      page: pageData.page,
    };
  }, [classId, searchQuery, statusFilter, scoreFilter, sortMode, pageData.page]);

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
    student: TeacherStudentPageRow;
    targetClassId: string;
  } | null>(null);

  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const fetchPage = useCallback(
    async (
      overrides?: Partial<{
        classId: string;
        q: string;
        status: TeacherStudentStatusFilter;
        scoreBand: TeacherStudentScoreBandFilter;
        sort: TeacherStudentSortMode;
        page: number;
      }>
    ) => {
      const merged = {
        ...filtersRef.current,
        ...overrides,
      };
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setLoadError("");

      const sp = new URLSearchParams();
      if (merged.classId && merged.classId !== "ALL") {
        sp.set("classId", merged.classId);
      }
      if (merged.q.trim()) sp.set("q", merged.q.trim());
      if (merged.status !== "ALL") sp.set("status", merged.status);
      if (merged.scoreBand !== "ALL") sp.set("scoreBand", merged.scoreBand);
      if (merged.sort !== "ORDER") sp.set("sort", merged.sort);
      sp.set("page", String(Math.max(1, merged.page)));
      sp.set("pageSize", String(props.initialPage.pageSize));

      try {
        const res = await fetch(`/api/teacher/students?${sp.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) {
          setLoadError(
            data?.error || "Không thể tải danh sách sinh viên. Vui lòng thử lại."
          );
          return;
        }
        setPageData(data as TeacherStudentsPageResult);
        setSelectedPendingIds([]);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setLoadError("Lỗi kết nối máy chủ khi tải danh sách sinh viên.");
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [props.initialPage.pageSize]
  );

  // Debounce khi gõ tìm kiếm MSSV / họ tên
  useEffect(() => {
    if (isFirstSearchEffect.current) {
      isFirstSearchEffect.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchPage({ q: searchQuery, page: 1 });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery, fetchPage]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const manageableTargetClasses = useMemo(
    () =>
      props.classes.filter(
        (c) => props.isAdmin || c.teacherId === props.currentUserId
      ),
    [props.classes, props.isAdmin, props.currentUserId]
  );

  const selectedClassMeta = useMemo(
    () => props.classes.find((c) => c.id === classId) || null,
    [props.classes, classId]
  );

  const isUnenrolledView = props.isAdmin && classId === "__UNENROLLED__";
  const pendingIdsOnPage = pageData.pendingIdsOnPage;
  const allPendingSelected =
    pendingIdsOnPage.length > 0 &&
    pendingIdsOnPage.every((id) => selectedPendingIds.includes(id));

  async function handleStatusChange(
    student: TeacherStudentPageRow,
    nextStatus: "ACTIVE" | "LOCKED"
  ) {
    if (busyAction?.studentId === student.id) return;
    setBanner(null);
    setBusyAction({
      studentId: student.id,
      label: nextStatus,
    });

    try {
      const res = await fetch(`/api/teacher/students/${student.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();

      if (!res.ok) {
        const errText =
          data.error || "Không thể cập nhật trạng thái tài khoản.";
        setBanner({ type: "err", text: errText });
        showToast(errText, "err");
        return;
      }

      const updatedStatus = data.student.status as UserStatus;
      const okText =
        data.message ||
        (updatedStatus === "LOCKED"
          ? `Đã khóa tài khoản ${student.username}.`
          : `Đã cập nhật trạng thái ${student.username}.`);
      setBanner({ type: "ok", text: okText });
      showToast(okText, "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await fetchPage();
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
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await fetchPage();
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

      setRejectModal(null);
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await fetchPage();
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
        ? { action: "add", studentId: transferModal.student.id }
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

      setTransferModal(null);
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
      await fetchPage();
    } catch {
      const errText = "Lỗi kết nối máy chủ khi chuyển lớp.";
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
    } finally {
      setBatchBusy(false);
    }
  }

  const classOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      {
        value: "ALL",
        label: props.isAdmin
          ? `Tất cả lớp (${props.classes.length})`
          : `Lớp bạn phụ trách (${props.classes.length})`,
      },
      ...props.classes.map((cls) => ({
        value: cls.id,
        label: `${cls.code} — ${cls.name} (${cls.studentCount} SV)`,
      })),
    ];
    if (props.isAdmin && props.unenrolledCount > 0) {
      opts.push({
        value: "__UNENROLLED__",
        label: `Chưa xếp lớp (${props.unenrolledCount} SV)`,
      });
    }
    return opts;
  }, [props.classes, props.isAdmin, props.unenrolledCount]);

  return (
    <PageFadeIn className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          {props.studentSummary && (
            <>
              <span>
                {props.isAdmin
                  ? "Tổng học viên đang hoạt động (toàn hệ thống):"
                  : "Tổng học viên đang hoạt động (lớp bạn phụ trách):"}{" "}
                <strong className="text-slate-900">
                  {props.studentSummary.activeCount.toLocaleString("vi-VN")}
                </strong>
              </span>
              {props.studentSummary.pendingCount > 0 && (
                <span className="font-medium text-amber-700">
                  · {props.studentSummary.pendingCount} chờ duyệt
                </span>
              )}
              {props.studentSummary.lockedCount > 0 && (
                <span className="font-medium text-red-700">
                  · {props.studentSummary.lockedCount} đã khóa
                </span>
              )}
            </>
          )}
          <span className="text-slate-400">
            · TB mọi lượt tính trung bình trên tất cả lượt đã chấm chốt
          </span>
        </div>
        <AdminPiiMaskToggle defaultMasked />
      </div>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <AnimatedSelect<string>
            ariaLabel="Chọn lớp học phần"
            size="sm"
            value={classId}
            onChange={(v) => {
              setClassId(v);
              void fetchPage({ classId: v, page: 1 });
            }}
            options={classOptions}
          />

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm MSV hoặc họ tên..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <AnimatedSelect<TeacherStudentStatusFilter>
            ariaLabel="Lọc theo trạng thái sinh viên"
            size="sm"
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              void fetchPage({ status: v, page: 1 });
            }}
            options={[
              { value: "ALL", label: "Tất cả trạng thái" },
              { value: "PENDING", label: "Chờ duyệt" },
              { value: "ACTIVE", label: "Đang hoạt động" },
              { value: "LOCKED", label: "Đã khóa" },
            ]}
          />

          <AnimatedSelect<TeacherStudentScoreBandFilter>
            ariaLabel="Lọc theo mức điểm"
            size="sm"
            value={scoreFilter}
            onChange={(v) => {
              setScoreFilter(v);
              void fetchPage({ scoreBand: v, page: 1 });
            }}
            options={[
              { value: "ALL", label: "Tất cả mức điểm" },
              { value: "HIGH", label: "Khá / Giỏi (TB ≥ 7.0)" },
              { value: "MID", label: "Trung bình (5.0 – <7.0)" },
              { value: "LOW", label: "Cần ôn thêm (< 5.0)" },
              { value: "NONE", label: "Chưa làm bài nào" },
            ]}
          />

          <AnimatedSelect<TeacherStudentSortMode>
            ariaLabel="Sắp xếp danh sách sinh viên"
            size="sm"
            value={sortMode}
            onChange={(v) => {
              setSortMode(v);
              void fetchPage({ sort: v, page: 1 });
            }}
            options={[
              { value: "ORDER", label: "Sắp xếp: STT sinh viên tự khai" },
              { value: "AVG_DESC", label: "Sắp xếp: TB mọi lượt cao → thấp" },
              { value: "AVG_ASC", label: "Sắp xếp: TB mọi lượt thấp → cao" },
              {
                value: "ATTEMPTS_DESC",
                label: "Sắp xếp: Số bài đã làm nhiều nhất",
              },
            ]}
          />
        </div>
      </section>

      {(pendingIdsOnPage.length > 0 || selectedPendingIds.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">
              Có {pendingIdsOnPage.length} sinh viên chờ duyệt trên trang hiện tại.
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
                setSelectedPendingIds(allPendingSelected ? [] : pendingIdsOnPage)
              }
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
            >
              {allPendingSelected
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

      {loadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {loadError}
        </div>
      )}

      <section
        className={`rounded-2xl border bg-white p-5 sm:p-6 shadow-sm ${
          isUnenrolledView ? "border-amber-200" : "border-slate-200"
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isUnenrolledView
                ? "Sinh viên chưa xếp lớp"
                : selectedClassMeta
                ? `${selectedClassMeta.code} — ${selectedClassMeta.name}`
                : "Tất cả sinh viên trong các lớp"}
            </h2>
            {selectedClassMeta && (
              <div className="text-xs text-slate-500">
                Phụ trách:{" "}
                {selectedClassMeta.teacher
                  ? `${
                      masked
                        ? maskDisplayName(selectedClassMeta.teacher.fullName)
                        : selectedClassMeta.teacher.fullName
                    } (${
                      masked
                        ? maskStudentCode(selectedClassMeta.teacher.username)
                        : selectedClassMeta.teacher.username
                    })`
                  : "Chưa gán"}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {loading && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Đang tải...
              </span>
            )}
            <span className="whitespace-nowrap rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
              {pageData.totalCount.toLocaleString("vi-VN")} sinh viên
              {selectedClassMeta
                ? ` · tối đa ${selectedClassMeta.maxCapacity}`
                : ""}
            </span>
          </div>
        </div>

        {/* Giao diện thẻ gọn cho điện thoại (< md), tránh phải kéo ngang 10 cột */}
        <div
          className={`space-y-2.5 md:hidden transition-opacity duration-150 ${
            loading ? "opacity-65" : "opacity-100"
          }`}
        >
          {pendingIdsOnPage.length > 0 && (
            <label className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                aria-label="Chọn tất cả chờ duyệt trên trang"
                checked={allPendingSelected}
                onChange={(e) =>
                  setSelectedPendingIds(
                    e.target.checked ? pendingIdsOnPage : []
                  )
                }
                className="h-4 w-4 accent-amber-600"
              />
              <span>Chọn tất cả chờ duyệt ({pendingIdsOnPage.length})</span>
            </label>
          )}
          {pageData.rows.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 py-8 text-center text-xs text-slate-500">
              Không có sinh viên nào khớp bộ lọc hiện tại.
            </div>
          ) : (
            pageData.rows.map((st) => {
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
                <article
                  key={`mobile-${st.rowKey}`}
                  data-student-username={st.username.toUpperCase()}
                  className={`rounded-xl border p-3 space-y-2.5 text-xs ${
                    highlightUsername &&
                    st.username.toUpperCase() === highlightUsername
                      ? "fbu-notif-highlight border-blue-400 bg-blue-50/50"
                      : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      {st.canManage && st.status === "PENDING" && (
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
                          className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                        />
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="break-words text-sm font-bold text-slate-900">
                          {displayName}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-mono font-semibold text-slate-700">
                            {displayCode}
                          </span>
                          {!isUnenrolledView && st.classCode && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono font-bold text-blue-800">
                              {st.classCode}
                            </span>
                          )}
                          <span className="text-slate-500">
                            STT: {st.studentOrder ?? st.displayOrder ?? "—"}
                          </span>
                          {st.nickname && (
                            <StudentNickname nickname={st.nickname} staffMode compact />
                          )}
                          {st.showOnLeaderboard === false && (
                            <span className="inline-flex items-center gap-0.5 rounded-full border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                              <EyeOff className="h-2.5 w-2.5" />
                              Ẩn BPT
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${statusInfo.badgeClass}`}
                    >
                      {statusInfo.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-white p-2.5 text-[11px] border border-slate-200/70">
                    <div>
                      <span className="text-slate-500">Số bài:</span>{" "}
                      <strong className="text-slate-900 tabular-nums">
                        {st.stats.attemptCount}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">TB:</span>{" "}
                      <strong
                        className={`tabular-nums ${
                          st.stats.avgScore !== null
                            ? st.stats.avgScore >= 7
                              ? "text-emerald-700"
                              : st.stats.avgScore >= 5
                              ? "text-blue-700"
                              : "text-red-700"
                            : "text-slate-500"
                        }`}
                      >
                        {st.stats.avgScore !== null
                          ? st.stats.avgScore.toFixed(2)
                          : (st.stats.pendingEssayCount ?? 0) > 0
                          ? "Chưa chốt TL"
                          : "—"}
                      </strong>
                    </div>
                    {!isUnenrolledView && (
                      <>
                        <div>
                          <span className="text-slate-500">Cao nhất:</span>{" "}
                          <strong className="text-slate-800 tabular-nums">
                            {st.stats.bestScore !== null
                              ? st.stats.bestScore.toFixed(2)
                              : (st.stats.pendingEssayCount ?? 0) > 0
                              ? "Chưa chốt TL"
                              : "—"}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Gần nhất:</span>{" "}
                          <strong className="text-slate-800 tabular-nums">
                            {st.stats.lastSubmittedAt
                              ? new Date(
                                  st.stats.lastSubmittedAt
                                ).toLocaleDateString("vi-VN", {
                                  timeZone: "Asia/Ho_Chi_Minh",
                                })
                              : "—"}
                          </strong>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2">
                    {isUnenrolledView ? (
                      manageableTargetClasses.length > 0 ? (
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
                          className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-blue-700 disabled:opacity-50"
                        >
                          <ArrowRightLeft className="h-3 w-3 shrink-0" />
                          <span>Xếp vào lớp</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )
                    ) : !st.canManage ? (
                      <span className="text-[11px] text-slate-400">
                        Chỉ GV phụ trách
                      </span>
                    ) : (
                      <>
                        {st.status === "PENDING" ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy || batchBusy}
                              onClick={() =>
                                void handleStatusChange(st, "ACTIVE")
                              }
                              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-semibold text-white disabled:opacity-50"
                            >
                              <Check className="h-3 w-3 shrink-0" />
                              <span>Duyệt</span>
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
                              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-medium text-red-700 disabled:opacity-50"
                            >
                              <XCircle className="h-3 w-3 shrink-0" />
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
                            className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 text-[11px] font-medium text-emerald-700 disabled:opacity-50"
                          >
                            <Unlock className="h-3 w-3 shrink-0" />
                            <span>Mở khóa</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy || batchBusy}
                            onClick={() =>
                              void handleStatusChange(st, "LOCKED")
                            }
                            className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-medium text-red-700 disabled:opacity-50"
                          >
                            <Lock className="h-3 w-3 shrink-0" />
                            <span>Khóa</span>
                          </button>
                        )}
                        {st.classId &&
                          manageableTargetClasses.some(
                            (target) => target.id !== st.classId
                          ) && (
                            <button
                              type="button"
                              disabled={isBusy || batchBusy}
                              onClick={() =>
                                setTransferModal({
                                  fromClassId: st.classId!,
                                  fromClassCode: st.classCode || "",
                                  student: st,
                                  targetClassId: "",
                                })
                              }
                              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-medium text-blue-700 disabled:opacity-50"
                            >
                              <ArrowRightLeft className="h-3 w-3 shrink-0" />
                              <span>Chuyển lớp</span>
                            </button>
                          )}
                      </>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div
          className={`hidden md:block overflow-x-auto transition-opacity duration-150 ${
            loading ? "opacity-65" : "opacity-100"
          }`}
        >
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                {pendingIdsOnPage.length > 0 && (
                  <th className="w-8 py-2 pr-2">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả chờ duyệt trên trang"
                      checked={allPendingSelected}
                      onChange={(e) =>
                        setSelectedPendingIds(
                          e.target.checked ? pendingIdsOnPage : []
                        )
                      }
                      className="h-4 w-4 accent-amber-600"
                    />
                  </th>
                )}
                <th
                  className="py-2 pr-3 whitespace-nowrap"
                  title="STT do sinh viên tự khai khi đăng ký (giữ nguyên số gốc, không tự đổi số)"
                >
                  STT tự khai
                </th>
                <th className="py-2 pr-3 whitespace-nowrap">MSV</th>
                <th className="py-2 pr-3 whitespace-nowrap">Họ và tên</th>
                {!isUnenrolledView && (
                  <th className="py-2 pr-3 whitespace-nowrap">Lớp</th>
                )}
                <th className="py-2 pr-3 whitespace-nowrap">Số bài</th>
                <th className="py-2 pr-3 whitespace-nowrap">TB mọi lượt</th>
                {!isUnenrolledView && (
                  <>
                    <th className="py-2 pr-3 whitespace-nowrap">Cao nhất</th>
                    <th className="py-2 pr-3 whitespace-nowrap">Gần nhất</th>
                  </>
                )}
                <th className="py-2 pr-3 whitespace-nowrap">Trạng thái</th>
                <th className="py-2 pl-3 text-center whitespace-nowrap">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageData.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      (isUnenrolledView ? 7 : 10) +
                      (pendingIdsOnPage.length > 0 ? 1 : 0)
                    }
                    className="py-6 text-center text-xs text-slate-500"
                  >
                    Không có sinh viên nào khớp bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                pageData.rows.map((st, idx) => {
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
                      key={st.rowKey}
                      index={idx}
                      data-student-username={st.username.toUpperCase()}
                      className={`transition-colors duration-150 hover:bg-blue-50/40 ${
                        highlightUsername &&
                        st.username.toUpperCase() === highlightUsername
                          ? "fbu-notif-highlight bg-blue-50/70"
                          : ""
                      }`}
                    >
                      {pendingIdsOnPage.length > 0 && (
                        <td className="py-2.5 pr-2">
                          {st.canManage && st.status === "PENDING" ? (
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
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </td>
                      )}
                      <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                        {st.classId && st.classMaxCapacity ? (
                          <InlineStudentOrderCell
                            classId={st.classId}
                            studentId={st.id}
                            studentOrder={st.studentOrder}
                            displayOrder={st.displayOrder}
                            maxCapacity={st.classMaxCapacity}
                            canEdit={st.canManage}
                            onSaved={(_newOrder, message) => {
                              setBanner({ type: "ok", text: message });
                              showToast(message, "ok");
                              void fetchPage();
                            }}
                            onError={(errText) => {
                              setBanner({ type: "err", text: errText });
                              showToast(errText, "err");
                            }}
                          />
                        ) : (
                          st.studentOrder ?? st.displayOrder ?? "—"
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {displayCode}
                      </td>
                      <td className="py-2.5 pr-3 text-sm text-slate-800 whitespace-nowrap">
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span>{displayName}</span>
                          {st.nickname && (
                            <StudentNickname nickname={st.nickname} staffMode compact />
                          )}
                          {st.showOnLeaderboard === false && (
                            <span
                              data-testid={`teacher-student-hidden-bpt-${st.id}`}
                              title="Sinh viên đang tắt hiển thị tên trên Bảng Phong Thần công khai"
                              className="inline-flex items-center gap-0.5 rounded-full border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700"
                            >
                              <EyeOff className="h-2.5 w-2.5" />
                              Ẩn BPT
                            </span>
                          )}
                        </span>
                      </td>
                      {!isUnenrolledView && (
                        <td className="py-2.5 pr-3 text-xs text-slate-600 whitespace-nowrap">
                          {st.classCode || "—"}
                        </td>
                      )}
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
                          <span className="font-normal text-slate-400">—</span>
                        )}
                      </td>
                      {!isUnenrolledView && (
                        <>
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
                        </>
                      )}
                      <td className="py-2.5 pr-3 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={`inline-flex whitespace-nowrap items-center rounded-full px-2.5 py-0.5 ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 text-center whitespace-nowrap">
                        {isUnenrolledView ? (
                          manageableTargetClasses.length > 0 ? (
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
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )
                        ) : !st.canManage ? (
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
                                    {isBusy && busyAction?.label === "ACTIVE"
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
                                  {isBusy && busyAction?.label === "ACTIVE"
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
                                  {isBusy && busyAction?.label === "LOCKED"
                                    ? "Đang xử lý..."
                                    : "Khóa"}
                                </span>
                              </button>
                            )}

                            {st.classId &&
                              manageableTargetClasses.some(
                                (target) => target.id !== st.classId
                              ) && (
                                <button
                                  type="button"
                                  disabled={isBusy || batchBusy}
                                  onClick={() =>
                                    setTransferModal({
                                      fromClassId: st.classId!,
                                      fromClassCode: st.classCode || "",
                                      student: st,
                                      targetClassId: "",
                                    })
                                  }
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
          page={pageData.page}
          totalPages={pageData.totalPages}
          totalItems={pageData.totalCount}
          pageSize={pageData.pageSize}
          itemLabel="sinh viên"
          onPageChange={(nextPage) => void fetchPage({ page: nextPage })}
        />
      </section>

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
              placeholder="Ví dụ: Sai MSV, đăng ký nhầm lớp, không thuộc danh sách lớp..."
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
                    label: `${c.code} — ${c.name} (${c.studentCount}/${c.maxCapacity})`,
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
