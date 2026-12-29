"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Download,
  Edit,
  FolderArchive,
  Loader2,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings-shared";
import { AnimatedModal, PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { RouteActionLink } from "./RouteActionLink";
import { useToast } from "./ToastProvider";

const UNASSIGNED_CLASS_FILTER = "__unassigned__";

export interface TeacherExamClassOption {
  id: string;
  code: string;
  name: string;
}

export interface TeacherExamRowItem {
  id: string;
  title: string;
  subject: string;
  language?: string;
  coverImageUrl?: string;
  shareCode: string;
  revealMode: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  durationMinutes: number;
  closeAt: string | null;
  deletedAt: string | null;
  scheduledPurgeAt: string | null;
  sourceFileKey: string | null;
  allowedClassCodes: string[];
  questionCount: number;
  sectionCount?: number;
  totalPoints?: number;
  attemptCount: number;
  testAttemptCount?: number;
  hasAudience?: boolean;
  canEdit?: boolean;
  canDelete: boolean;
}

export function TeacherExamsClient(props: {
  exams: TeacherExamRowItem[];
  activeTab: "active" | "trash";
  canUseTrash: boolean;
  activeTotalCount: number;
  trashCount: number;
  closing72hFilter: boolean;
  closing72hCount: number;
  classOptions: TeacherExamClassOption[];
  initialClassFilter: string;
  initialLangFilter: string;
  initialSearch: string;
  initialStatus: "" | "PUBLISHED" | "DRAFT" | "CLOSED";
  initialMode: "" | "PRACTICE" | "EXAM";
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isFilteringPending, startFilterTransition] = useTransition();
  const [searchQuery, setSearchQuery] = useState(props.initialSearch);
  const inputFocusedRef = useRef(false);
  const lastSubmittedRef = useRef(props.initialSearch.trim());
  const lastSyncedPropRef = useRef(props.initialSearch);
  const [publishTarget, setPublishTarget] = useState<TeacherExamRowItem | null>(
    null
  );
  const [trashTarget, setTrashTarget] = useState<TeacherExamRowItem | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<TeacherExamRowItem | null>(null);
  const [busyExamId, setBusyExamId] = useState<string | null>(null);

  const isTrashTab = props.activeTab === "trash";
  const classFilter = props.initialClassFilter;
  const statusFilter = props.initialStatus;
  const modeFilter = props.initialMode;
  const langFilter = props.initialLangFilter;

  useEffect(() => {
    if (props.initialSearch === lastSyncedPropRef.current) return;
    lastSyncedPropRef.current = props.initialSearch;
    if (inputFocusedRef.current) return;
    if (props.initialSearch.trim() === lastSubmittedRef.current) return;
    lastSubmittedRef.current = props.initialSearch.trim();
    setSearchQuery(props.initialSearch);
  }, [props.initialSearch]);

  function buildExamUrl(
    nextPage: number,
    overrides?: {
      q?: string;
      classId?: string;
      status?: "" | "PUBLISHED" | "DRAFT" | "CLOSED";
      mode?: "" | "PRACTICE" | "EXAM";
      lang?: string;
      closing72h?: boolean;
      tab?: "active" | "trash";
    }
  ) {
    const nextTab = overrides?.tab ?? props.activeTab;
    const nextQ = (overrides?.q ?? searchQuery).trim();
    const nextClassId = (overrides?.classId ?? classFilter).trim();
    const nextStatus = overrides?.status ?? statusFilter;
    const nextMode = overrides?.mode ?? modeFilter;
    const nextLang = (overrides?.lang ?? langFilter).trim();
    const nextClosing72h = overrides?.closing72h ?? props.closing72hFilter;

    const sp = new URLSearchParams();
    if (nextTab === "trash") {
      sp.set("tab", "trash");
      if (nextQ) sp.set("q", nextQ);
    } else {
      if (nextClosing72h) sp.set("filter", "closing72h");
      if (nextQ) sp.set("q", nextQ);
      if (nextClassId) sp.set("classId", nextClassId);
      if (nextStatus) sp.set("status", nextStatus);
      if (nextMode) sp.set("mode", nextMode);
      if (nextLang) sp.set("lang", nextLang);
    }
    if (nextPage > 1) sp.set("page", String(nextPage));
    const qs = sp.toString();
    return qs ? `/teacher/exams?${qs}` : "/teacher/exams";
  }

  function navigateExams(
    nextPage: number,
    overrides?: {
      q?: string;
      classId?: string;
      status?: "" | "PUBLISHED" | "DRAFT" | "CLOSED";
      mode?: "" | "PRACTICE" | "EXAM";
      lang?: string;
      closing72h?: boolean;
      tab?: "active" | "trash";
    }
  ) {
    if (overrides?.q !== undefined) {
      lastSubmittedRef.current = overrides.q.trim();
    }
    const nextUrl = buildExamUrl(nextPage, overrides);
    startFilterTransition(() => {
      router.push(nextUrl);
    });
  }

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed === lastSubmittedRef.current) return;
    const timer = window.setTimeout(() => {
      lastSubmittedRef.current = trimmed;
      const nextUrl = buildExamUrl(1, {
        q: trimmed,
        classId: props.initialClassFilter,
        status: props.initialStatus,
        mode: props.initialMode,
        lang: props.initialLangFilter,
        closing72h: props.closing72hFilter,
        tab: props.activeTab,
      });
      startFilterTransition(() => {
        router.replace(nextUrl, { scroll: false });
      });
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, props.initialClassFilter, props.initialStatus, props.initialMode, props.initialLangFilter, props.closing72hFilter, props.activeTab]);

  const displayedExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const serverQ = props.initialSearch.trim().toLowerCase();
    if (!q || q === serverQ) return props.exams;
    // Khi toàn bộ kết quả đang nằm trên 1 trang, lọc tức thì 0ms ngay lúc gõ trong khi chờ SSR xác nhận
    if (props.totalPages === 1 && (!serverQ || q.startsWith(serverQ))) {
      return props.exams.filter((e) => {
        const hay = `${e.title} ${e.subject} ${e.shareCode} ${e.language ?? ""} ${e.allowedClassCodes.join(" ")}`.toLowerCase();
        return hay.includes(q);
      });
    }
    return props.exams;
  }, [props.exams, props.initialSearch, props.totalPages, searchQuery]);

  const hasActiveFilter = !isTrashTab
    ? Boolean(
        searchQuery.trim() ||
          classFilter ||
          statusFilter ||
          modeFilter ||
          langFilter ||
          props.closing72hFilter
      )
    : Boolean(searchQuery.trim());

  function handleResetFilters() {
    lastSubmittedRef.current = "";
    setSearchQuery("");
    router.replace(isTrashTab ? "/teacher/exams?tab=trash" : "/teacher/exams", {
      scroll: false,
    });
  }

  async function handleConfirmPublishExam() {
    if (!publishTarget || busyExamId) return;
    setBusyExamId(publishTarget.id);
    try {
      const res = await fetch(`/api/teacher/exams/${publishTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể chuyển bài nháp thành bài làm.",
          "err"
        );
        return;
      }
      showToast(
        `Đã xuất bản "${publishTarget.title}" thành bài làm cho sinh viên!`,
        "ok"
      );
      setPublishTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xuất bản bài.", "err");
    } finally {
      setBusyExamId(null);
    }
  }

  async function handleConfirmMoveToTrash() {
    if (!trashTarget || busyExamId) return;
    setBusyExamId(trashTarget.id);
    try {
      const res = await fetch(`/api/teacher/exams/${trashTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể chuyển bài vào thùng rác.", "err");
        return;
      }
      showToast(
        `Đã chuyển "${trashTarget.title}" vào thùng rác (tự xóa vĩnh viễn sau 30 ngày).`,
        "ok"
      );
      setTrashTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa bài.", "err");
    } finally {
      setBusyExamId(null);
    }
  }

  async function handleRestoreFromTrash(exam: TeacherExamRowItem) {
    if (busyExamId) return;
    setBusyExamId(exam.id);
    try {
      const res = await fetch(`/api/teacher/exams/${exam.id}/restore`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể khôi phục bài kiểm tra.", "err");
        return;
      }
      showToast(
        `Đã khôi phục "${exam.title}" về danh sách Bài của tôi.`,
        "ok"
      );
      router.refresh();
    } catch {
      showToast("Lỗi kết nối khi khôi phục bài.", "err");
    } finally {
      setBusyExamId(null);
    }
  }

  async function handleConfirmPermanentDelete() {
    if (!purgeTarget || busyExamId) return;
    setBusyExamId(purgeTarget.id);
    try {
      const res = await fetch(
        `/api/teacher/exams/${purgeTarget.id}?permanent=true`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể xóa vĩnh viễn bài kiểm tra.", "err");
        return;
      }
      showToast(`Đã xóa vĩnh viễn "${purgeTarget.title}".`, "ok");
      setPurgeTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối khi xóa vĩnh viễn.", "err");
    } finally {
      setBusyExamId(null);
    }
  }

  function renderStatusBadge(status: TeacherExamRowItem["status"]) {
    if (status === "PUBLISHED") {
      return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
          Đã xuất bản
        </span>
      );
    }
    if (status === "DRAFT") {
      return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
          Nháp
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
        Đã đóng
      </span>
    );
  }

  function renderModeBadge(revealMode: string) {
    if (revealMode === "PRACTICE_IMMEDIATE") {
      return (
        <span className="inline-flex items-center whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          Ôn tập
        </span>
      );
    }
    return (
      <span className="inline-flex items-center whitespace-nowrap rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
        Kiểm tra
      </span>
    );
  }

  return (
    <PageFadeIn className="space-y-4">
      {/* Thanh điều khiển & lọc thống nhất */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
          {props.canUseTrash && (
            <div
              role="tablist"
              aria-label="Chuyển danh sách bài kiểm tra"
              className="inline-grid h-[38px] w-full shrink-0 grid-cols-2 items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100 p-[3px] sm:inline-flex sm:w-auto"
            >
              <Link
                href="/teacher/exams"
                role="tab"
                aria-selected={!isTrashTab}
                className={`inline-flex h-[30px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-all duration-150 ${
                  !isTrashTab
                    ? "bg-white text-blue-700 shadow-xs ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                }`}
              >
                <FolderArchive className="h-3.5 w-3.5 shrink-0" />
                <span>Bài đang dùng</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                    !isTrashTab
                      ? "bg-blue-50 text-blue-700"
                      : "bg-slate-200/80 text-slate-600"
                  }`}
                >
                  {props.activeTotalCount}
                </span>
              </Link>
              <Link
                href="/teacher/exams?tab=trash"
                role="tab"
                aria-selected={isTrashTab}
                className={`inline-flex h-[30px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-all duration-150 ${
                  isTrashTab
                    ? "bg-white text-red-700 shadow-xs ring-1 ring-red-200/80"
                    : "text-slate-600 hover:bg-white/60 hover:text-red-700"
                }`}
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Thùng rác</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                    isTrashTab || props.trashCount > 0
                      ? "bg-red-50 text-red-700"
                      : "bg-slate-200/80 text-slate-600"
                  }`}
                >
                  {props.trashCount}
                </span>
              </Link>
            </div>
          )}

          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 xl:justify-end">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                navigateExams(1, { q: searchQuery });
              }}
              className="relative w-full sm:min-w-[200px] sm:flex-1 xl:max-w-[260px]"
            >
              {isFilteringPending ? (
                <Loader2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-blue-600" />
              ) : (
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              )}
              <input
                type="search"
                value={searchQuery}
                onFocus={() => {
                  inputFocusedRef.current = true;
                }}
                onBlur={() => {
                  inputFocusedRef.current = false;
                }}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isTrashTab
                    ? "Tìm bài trong thùng rác..."
                    : "Tìm bài kiểm tra, mã đề, lớp…"
                }
                aria-label="Tìm kiếm bài kiểm tra"
                className="h-[38px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    navigateExams(1, { q: "" });
                  }}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>

            {!isTrashTab && (
              <>
                <AnimatedSelect
                  ariaLabel="Lọc theo lớp"
                  size="sm"
                  value={classFilter}
                  fallbackLabel="Lớp đã chọn"
                  minMenuWidth={240}
                  onChange={(v) => {
                    navigateExams(1, { classId: v });
                  }}
                  className="w-full sm:w-auto sm:min-w-[144px] sm:max-w-[200px]"
                  buttonClassName="h-[38px]"
                  options={[
                    { value: "", label: "Tất cả lớp" },
                    ...props.classOptions.map((c) => {
                      const trimmedName = c.name.trim();
                      const label =
                        trimmedName &&
                        trimmedName.toLowerCase() !== c.code.trim().toLowerCase()
                          ? `${c.code} — ${trimmedName}`
                          : c.code;
                      return { value: c.id, label };
                    }),
                    { value: UNASSIGNED_CLASS_FILTER, label: "Chưa gán lớp" },
                  ]}
                />

                <AnimatedSelect
                  ariaLabel="Lọc theo trạng thái"
                  size="sm"
                  value={statusFilter}
                  onChange={(v) => {
                    const nextStatus = v as "" | "PUBLISHED" | "DRAFT" | "CLOSED";
                    navigateExams(1, { status: nextStatus });
                  }}
                  className="w-[calc(50%-4px)] sm:w-auto sm:min-w-[148px]"
                  buttonClassName="h-[38px]"
                  options={[
                    { value: "", label: "Tất cả trạng thái" },
                    { value: "PUBLISHED", label: "Đã xuất bản" },
                    { value: "DRAFT", label: "Bài nháp" },
                    { value: "CLOSED", label: "Đã đóng" },
                  ]}
                />

                <AnimatedSelect
                  ariaLabel="Lọc theo chế độ"
                  size="sm"
                  value={modeFilter}
                  onChange={(v) => {
                    const nextMode = v as "" | "PRACTICE" | "EXAM";
                    navigateExams(1, { mode: nextMode });
                  }}
                  className="w-[calc(50%-4px)] sm:w-auto sm:min-w-[132px]"
                  buttonClassName="h-[38px]"
                  options={[
                    { value: "", label: "Tất cả chế độ" },
                    { value: "PRACTICE", label: "Ôn tập" },
                    { value: "EXAM", label: "Kiểm tra" },
                  ]}
                />

                <AnimatedSelect
                  ariaLabel="Lọc theo ngôn ngữ"
                  size="sm"
                  value={langFilter}
                  onChange={(v) => {
                    navigateExams(1, { lang: v });
                  }}
                  className="w-[calc(50%-4px)] sm:w-auto sm:min-w-[146px]"
                  buttonClassName="h-[38px]"
                  options={[
                    { value: "", label: "Tất cả ngôn ngữ" },
                    ...SUPPORTED_LANGUAGES.map((l) => ({ value: l, label: l })),
                  ]}
                />

                <Link
                  href={buildExamUrl(1, {
                    closing72h: !props.closing72hFilter,
                  })}
                  className={`inline-flex h-[38px] w-[calc(50%-4px)] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-all duration-150 sm:w-auto ${
                    props.closing72hFilter
                      ? "border-amber-300 bg-amber-100 text-amber-900 shadow-2xs"
                      : props.closing72hCount > 0
                      ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                      : "border-slate-300 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>Sắp đóng 72h</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                      props.closing72hFilter
                        ? "bg-amber-200/80 text-amber-950"
                        : props.closing72hCount > 0
                        ? "bg-amber-100 text-amber-900"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {props.closing72hCount}
                  </span>
                </Link>
              </>
            )}

            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span>Đặt lại</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Banner ngữ cảnh (chỉ hiện khi cần) */}
      {!isTrashTab && props.closing72hFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-950">
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              Đang lọc <strong>{props.totalCount}</strong> bài sắp đóng trong 72 giờ tới. Bấm vào tên bài để chỉnh sửa hạn đóng bài.
            </span>
          </div>
          <Link
            href={buildExamUrl(1, { closing72h: false })}
            className="font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-950"
          >
            Bỏ lọc
          </Link>
        </div>
      )}

      {isTrashTab && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950">
          <div>
            <strong>Thùng rác giữ bài trong 30 ngày:</strong> Bài trong thùng rác bị ẩn ngay khỏi sinh viên nhưng{" "}
            <strong>điểm số &amp; lượt đã nộp của sinh viên vẫn được giữ nguyên</strong> để bạn có thể khôi phục bất kỳ lúc nào. Sau 30 ngày (quét định kỳ lúc 02:00 hằng ngày), bài sẽ tự động xóa vĩnh viễn.
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* Giao diện thẻ gọn cho điện thoại (< md), tránh phải kéo ngang 8 cột */}
        <div className="space-y-2.5 p-3 md:hidden">
          {displayedExams.length === 0 ? (
            <div className="py-10 text-center space-y-3 text-slate-500">
              <p className="text-sm">
                {isTrashTab
                  ? hasActiveFilter
                    ? "Không tìm thấy bài nào trong thùng rác khớp từ khóa."
                    : "Thùng rác trống. Không có bài kiểm tra nào đang chờ xóa."
                  : props.closing72hFilter
                  ? "Không có bài kiểm tra nào sắp đóng trong 72 giờ tới."
                  : hasActiveFilter
                  ? "Không tìm thấy bài kiểm tra nào khớp với bộ lọc hiện tại."
                  : "Chưa có bài kiểm tra nào."}
              </p>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Đặt lại bộ lọc</span>
                </button>
              )}
            </div>
          ) : !isTrashTab ? (
            displayedExams.map((e) => (
              <article
                key={`mobile-exam-${e.id}`}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <RouteActionLink
                      href={`/teacher/exams/${e.id}/edit`}
                      label={e.title}
                      pendingLabel="Đang mở..."
                      className="block break-words text-sm font-bold leading-snug text-slate-900 hover:text-blue-700"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>{e.subject}</span>
                      <span>·</span>
                      <code className="font-mono text-slate-700">{e.shareCode}</code>
                    </div>
                  </div>
                  <div className="shrink-0">{renderStatusBadge(e.status)}</div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {renderModeBadge(e.revealMode)}
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 tabular-nums text-slate-700">
                    {e.questionCount} câu / {e.durationMinutes}p
                  </span>
                  <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-bold tabular-nums text-blue-700">
                    {e.totalPoints ?? 10}đ
                  </span>
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-semibold tabular-nums text-slate-800">
                    {e.attemptCount} lượt
                  </span>
                  {(e.testAttemptCount ?? 0) > 0 && (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      +{e.testAttemptCount} test
                    </span>
                  )}
                </div>

                <div className="text-[11px] text-slate-600 break-words">
                  <span>
                    Lớp:{" "}
                    <strong className="text-slate-800">
                      {e.allowedClassCodes.length > 0
                        ? e.allowedClassCodes.join(", ")
                        : "Chưa chọn"}
                    </strong>
                  </span>
                  {e.closeAt && (
                    <span className="block mt-0.5 text-amber-700 font-medium">
                      Đóng:{" "}
                      {new Date(e.closeAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2">
                  {e.status === "DRAFT" && e.canEdit !== false && (
                    <button
                      type="button"
                      onClick={() => setPublishTarget(e)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <Send className="h-3 w-3 shrink-0" />
                      <span>Xuất bản</span>
                    </button>
                  )}
                  {e.sourceFileKey && (
                    <a
                      href={`/api/files/${e.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700"
                    >
                      <Download className="h-3 w-3 shrink-0" />
                      <span>File gốc</span>
                    </a>
                  )}
                  <RouteActionLink
                    href={`/teacher/exams/${e.id}/edit`}
                    icon={<Edit className="h-3 w-3 shrink-0" />}
                    label="Sửa"
                    pendingLabel="Đang mở..."
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700"
                  />
                  <RouteActionLink
                    href={`/teacher/exams/${e.id}/results`}
                    icon={<BarChart3 className="h-3 w-3 shrink-0" />}
                    label="Kết quả"
                    pendingLabel="Đang mở..."
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-blue-700"
                  />
                  {e.canDelete && (
                    <button
                      type="button"
                      onClick={() => setTrashTarget(e)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-medium text-red-600"
                    >
                      <Trash2 className="h-3 w-3 shrink-0" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>
              </article>
            ))
          ) : (
            displayedExams.map((e) => {
              const isBusy = busyExamId === e.id;
              return (
                <article
                  key={`mobile-trash-${e.id}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-sm font-bold text-slate-900">
                        {e.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {e.subject} · <code className="font-mono">{e.shareCode}</code>
                      </div>
                    </div>
                    <div className="shrink-0">{renderStatusBadge(e.status)}</div>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                    <span>
                      Lượt giữ lại: <strong>{e.attemptCount}</strong>
                    </span>
                    <span>
                      Xóa:{" "}
                      {e.deletedAt
                        ? new Date(e.deletedAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
                        : "—"}
                    </span>
                    <span className="text-red-700 font-medium">
                      Xóa vĩnh viễn:{" "}
                      {e.scheduledPurgeAt
                        ? new Date(e.scheduledPurgeAt).toLocaleDateString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
                        : "—"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRestoreFromTrash(e)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3 shrink-0" />
                      <span>Khôi phục</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setPurgeTarget(e)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 text-[11px] font-semibold text-red-700 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3 shrink-0" />
                      <span>Xóa vĩnh viễn</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          {!isTrashTab ? (
            <table className="w-full min-w-[780px] lg:min-w-0 lg:table-fixed text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="w-[28%] py-3 pl-4 pr-2 sm:pl-5 lg:whitespace-normal xl:whitespace-nowrap">Tên bài</th>
                  <th className="w-[8%] py-3 px-2 lg:whitespace-normal xl:whitespace-nowrap">Chế độ</th>
                  <th className="w-[10%] py-3 px-2 lg:whitespace-normal xl:whitespace-nowrap">Lớp giao</th>
                  <th className="w-[9%] py-3 px-2 lg:whitespace-normal xl:whitespace-nowrap">Câu / Phút</th>
                  <th className="w-[8%] py-3 px-2 lg:whitespace-normal xl:whitespace-nowrap">Tổng điểm</th>
                  <th className="w-[6%] py-3 px-2 text-center lg:whitespace-normal xl:whitespace-nowrap">Lượt làm</th>
                  <th className="w-[9%] py-3 px-2 text-center lg:whitespace-normal xl:whitespace-nowrap">Trạng thái</th>
                  <th className="w-[22%] py-3 pl-2 pr-4 text-center whitespace-nowrap sm:pr-5">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedExams.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center">
                      <div className="flex flex-col items-center gap-3 text-slate-500">
                        <p className="text-sm">
                          {props.closing72hFilter
                            ? "Không có bài kiểm tra nào sắp đóng trong 72 giờ tới."
                            : hasActiveFilter
                            ? "Không tìm thấy bài kiểm tra nào khớp với bộ lọc hiện tại."
                            : "Chưa có bài kiểm tra nào."}
                        </p>
                        {hasActiveFilter && (
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Đặt lại bộ lọc</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  displayedExams.map((e, idx) => (
                    <StaggerRow
                      key={e.id}
                      index={idx}
                      className="transition-colors duration-150 hover:bg-blue-50/40"
                    >
                      <td className="py-3 pl-4 pr-2 sm:pl-5 overflow-hidden">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {e.coverImageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={e.coverImageUrl}
                              alt={`Ảnh bìa: ${e.title}`}
                              loading="lazy"
                              decoding="async"
                              className="hidden h-9 w-16 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover sm:block"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <RouteActionLink
                              href={`/teacher/exams/${e.id}/edit`}
                              title={e.title}
                              label={e.title}
                              pendingLabel="Đang mở bài..."
                              className="inline-flex max-w-full items-start gap-1.5 break-words [overflow-wrap:anywhere] whitespace-normal font-semibold leading-snug text-slate-900 transition-colors hover:text-blue-700 hover:underline"
                            />
                            <div
                              title={`${e.subject} · Mã: ${e.shareCode}${
                                e.closeAt
                                  ? ` · Đóng: ${new Date(e.closeAt).toLocaleString(
                                      "vi-VN",
                                      { timeZone: "Asia/Ho_Chi_Minh" }
                                    )}`
                                  : ""
                              }`}
                              className="mt-0.5 break-words [overflow-wrap:anywhere] whitespace-normal text-xs leading-snug text-slate-500"
                            >
                              {e.subject} · Mã:{" "}
                              <code className="font-mono">{e.shareCode}</code>
                              {e.closeAt && (
                                <>
                                  {" "}
                                  · Đóng:{" "}
                                  <span className="font-medium text-amber-700">
                                    {new Date(e.closeAt).toLocaleString("vi-VN", {
                                      timeZone: "Asia/Ho_Chi_Minh",
                                    })}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2 text-xs whitespace-nowrap">
                        {renderModeBadge(e.revealMode)}
                      </td>
                      <td
                        className="py-3 px-2 truncate text-xs text-slate-600 overflow-hidden"
                        title={e.allowedClassCodes.join(", ")}
                      >
                        {e.allowedClassCodes.length > 0
                          ? e.allowedClassCodes.join(", ")
                          : "Chưa chọn"}
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-700 tabular-nums lg:whitespace-normal xl:whitespace-nowrap">
                        {e.questionCount} câu / {e.durationMinutes}p
                      </td>
                      <td className="py-3 px-2 text-xs font-bold text-blue-700 tabular-nums lg:whitespace-normal xl:whitespace-nowrap">
                        {e.totalPoints ?? 10}đ
                        {e.sectionCount && e.sectionCount > 1 ? (
                          <span className="ml-1 font-normal text-slate-500">
                            ({e.sectionCount} phần)
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 px-2 text-center text-xs font-semibold tabular-nums whitespace-nowrap">
                        <div>{e.attemptCount}</div>
                        {(e.testAttemptCount ?? 0) > 0 && (
                          <div
                            title={`Có thêm ${e.testAttemptCount} lượt làm từ tài khoản Test (đã tách khỏi số liệu thật)`}
                            className="mt-0.5 inline-block rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                          >
                            +{e.testAttemptCount} test
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2 text-center text-xs font-semibold whitespace-nowrap">
                        {renderStatusBadge(e.status)}
                      </td>
                      <td className="py-3 pl-2 pr-4 text-center sm:pr-5">
                        <div className="flex flex-wrap xl:flex-nowrap items-center justify-center gap-1.5">
                          {e.status === "DRAFT" && e.canEdit !== false && (
                            <button
                              type="button"
                              onClick={() => setPublishTarget(e)}
                              title="Chuyển bài nháp thành bài làm cho sinh viên"
                              data-testid={`publish-draft-exam-${e.shareCode}`}
                              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white shadow-2xs transition-all duration-150 hover:bg-emerald-700 active:scale-[0.97]"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Xuất bản</span>
                            </button>
                          )}
                          {e.sourceFileKey && (
                            <a
                              href={`/api/files/${e.id}`}
                              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-all duration-150 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.97]"
                              title="Tải lại file tài liệu gốc"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>File gốc</span>
                            </a>
                          )}
                          <RouteActionLink
                            href={`/teacher/exams/${e.id}/edit`}
                            icon={<Edit className="h-3.5 w-3.5" />}
                            label="Sửa"
                            pendingLabel="Đang mở..."
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-all duration-150 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 active:scale-[0.97]"
                          />
                          <RouteActionLink
                            href={`/teacher/exams/${e.id}/results`}
                            icon={<BarChart3 className="h-3.5 w-3.5" />}
                            label="Kết quả"
                            pendingLabel="Đang mở..."
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 transition-all duration-150 hover:border-blue-300 hover:bg-blue-100 active:scale-[0.97]"
                          />
                          {e.canDelete && (
                            <button
                              type="button"
                              onClick={() => setTrashTarget(e)}
                              title={`Chuyển "${e.title}" vào thùng rác`}
                              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-red-600 transition-all duration-150 hover:border-red-200 hover:bg-red-50 hover:text-red-700 active:scale-[0.97]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </StaggerRow>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[760px] lg:min-w-0 lg:table-fixed text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="w-[27%] py-3 pl-4 pr-2 sm:pl-5">Tên bài</th>
                  <th className="w-[13%] py-3 px-2 text-center">Trạng thái cũ</th>
                  <th className="w-[11%] py-3 px-2 text-center">Lượt giữ lại</th>
                  <th className="w-[14%] py-3 px-2">Ngày xóa</th>
                  <th className="w-[14%] py-3 px-2">Xóa vĩnh viễn vào</th>
                  <th className="w-[21%] py-3 pl-2 pr-4 text-center sm:pr-5">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedExams.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center">
                      <div className="flex flex-col items-center gap-3 text-slate-500">
                        <p className="text-sm">
                          {hasActiveFilter
                            ? "Không tìm thấy bài nào trong thùng rác khớp từ khóa."
                            : "Thùng rác trống. Không có bài kiểm tra nào đang chờ xóa."}
                        </p>
                        {hasActiveFilter && (
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Đặt lại bộ lọc</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  displayedExams.map((e, idx) => {
                    const isBusy = busyExamId === e.id;
                    return (
                      <StaggerRow
                        key={e.id}
                        index={idx}
                        className="transition-colors duration-150 hover:bg-red-50/30"
                      >
                        <td className="py-3 pl-4 pr-2 sm:pl-5 overflow-hidden" title={e.title}>
                          <div className="break-words [overflow-wrap:anywhere] font-semibold leading-snug text-slate-900">
                            {e.title}
                          </div>
                          <div className="mt-0.5 break-words [overflow-wrap:anywhere] text-xs leading-snug text-slate-500">
                            {e.subject} · Mã: <code className="font-mono">{e.shareCode}</code>
                            {e.allowedClassCodes.length > 0 && (
                              <span> · Lớp: {e.allowedClassCodes.join(", ")}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-center text-xs font-semibold">
                          {renderStatusBadge(e.status)}
                        </td>
                        <td className="py-3 px-2 text-center text-xs font-semibold text-slate-700 tabular-nums">
                          {e.attemptCount} lượt
                        </td>
                        <td className="py-3 px-2 text-xs text-slate-600 tabular-nums">
                          {e.deletedAt
                            ? new Date(e.deletedAt).toLocaleString("vi-VN", {
                                timeZone: "Asia/Ho_Chi_Minh",
                              })
                            : "—"}
                        </td>
                        <td className="py-3 px-2 text-xs font-medium text-red-700 tabular-nums">
                          {e.scheduledPurgeAt
                            ? new Date(e.scheduledPurgeAt).toLocaleDateString(
                                "vi-VN",
                                { timeZone: "Asia/Ho_Chi_Minh" }
                              )
                            : "—"}
                        </td>
                        <td className="py-3 pl-2 pr-4 text-center sm:pr-5">
                          <div className="flex flex-wrap xl:flex-nowrap items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRestoreFromTrash(e)}
                              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 transition-all duration-150 hover:bg-emerald-100 active:scale-[0.97] disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                              <span>Khôi phục</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setPurgeTarget(e)}
                              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 transition-all duration-150 hover:border-red-600 hover:bg-red-600 hover:text-white active:scale-[0.97] disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa vĩnh viễn</span>
                            </button>
                          </div>
                        </td>
                      </StaggerRow>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <PaginationBar
            page={props.page}
            totalPages={props.totalPages}
            totalItems={props.totalCount}
            pageSize={props.pageSize}
            itemLabel={isTrashTab ? "bài trong thùng rác" : "bài kiểm tra"}
            onPageChange={(nextPage) => navigateExams(nextPage)}
          />
        </div>
      </div>

      {/* Hộp xác nhận chuyển bài nháp thành bài làm */}
      <AnimatedModal
        open={Boolean(publishTarget)}
        onClose={() => !busyExamId && setPublishTarget(null)}
        maxWidthClass="max-w-md"
      >
        {publishTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Send className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Xuất bản bài nháp thành bài làm?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Bài{" "}
                  <strong className="text-slate-900">
                    &quot;{publishTarget.title}&quot;
                  </strong>{" "}
                  ({publishTarget.questionCount} câu) sẽ chuyển sang trạng thái{" "}
                  <strong>Đã xuất bản</strong> để sinh viên trong lớp làm bài ngay.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div>
                • Lớp được giao:{" "}
                <strong>
                  {publishTarget.allowedClassCodes.length > 0
                    ? publishTarget.allowedClassCodes.join(", ")
                    : "Chưa gán lớp"}
                </strong>
              </div>
              {publishTarget.hasAudience === false && (
                <div className="font-semibold text-amber-800">
                  • Lưu ý: Bài này chưa gán lớp hoặc sinh viên nào. Hãy bấm &quot;Sửa&quot; để chọn lớp trước nếu cần.
                </div>
              )}
              <div>
                • Sau khi xuất bản, bạn vẫn có thể chỉnh sửa thông tin cơ bản hoặc đóng bài bất kỳ lúc nào.
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={() => setPublishTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={handleConfirmPublishExam}
                data-testid="confirm-publish-draft-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busyExamId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Chuyển thành bài làm</span>
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>

      {/* Hộp xác nhận chuyển vào thùng rác 30 ngày */}
      <AnimatedModal
        open={Boolean(trashTarget)}
        onClose={() => !busyExamId && setTrashTarget(null)}
        maxWidthClass="max-w-md"
      >
        {trashTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Chuyển bài kiểm tra vào thùng rác?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Bài{" "}
                  <strong className="text-slate-900">
                    &quot;{trashTarget.title}&quot;
                  </strong>{" "}
                  sẽ được chuyển vào <strong>Thùng rác</strong> và giữ trong{" "}
                  <strong>30 ngày</strong> trước khi tự động xóa vĩnh viễn.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div>• Sinh viên sẽ không còn nhìn thấy hay làm tiếp bài này ngay lập tức.</div>
              <div>
                • Toàn bộ{" "}
                <strong>{trashTarget.attemptCount} lượt làm &amp; điểm số đã nộp</strong>{" "}
                vẫn được bảo toàn cho tới khi bài bị xóa vĩnh viễn.
              </div>
              <div>• Bạn có thể khôi phục nguyên trạng bất cứ lúc nào trong 30 ngày.</div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={() => setTrashTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={handleConfirmMoveToTrash}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {busyExamId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Chuyển vào thùng rác
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>

      {/* Hộp xác nhận xóa vĩnh viễn khỏi thùng rác */}
      <AnimatedModal
        open={Boolean(purgeTarget)}
        onClose={() => !busyExamId && setPurgeTarget(null)}
        maxWidthClass="max-w-md"
      >
        {purgeTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Xóa vĩnh viễn bài kiểm tra?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Hành động này sẽ xóa hoàn toàn{" "}
                  <strong className="text-slate-900">
                    &quot;{purgeTarget.title}&quot;
                  </strong>
                  , câu hỏi và{" "}
                  <strong>{purgeTarget.attemptCount} lượt làm bài liên quan</strong>{" "}
                  khỏi hệ thống. <strong>Không thể khôi phục lại!</strong>
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={() => setPurgeTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={handleConfirmPermanentDelete}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {busyExamId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Xác nhận xóa vĩnh viễn
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>
    </PageFadeIn>
  );
}
