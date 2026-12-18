"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Crown,
  Filter,
  Pause,
  Play,
  RefreshCw,
  Search,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type {
  AdminPresenceSnapshot,
  AdminPresenceUserItem,
  PresenceRoleFilter,
  PresenceStatusFilter,
} from "@/lib/presence";
import { maskDisplayName, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";

const AUTO_REFRESH_INTERVAL_MS = 10 * 1000;

const VN_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const VN_CLOCK_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const ROLE_LABELS: Record<AdminPresenceUserItem["role"], string> = {
  STUDENT: "Sinh viên",
  TEACHER: "Giảng viên",
  ADMIN: "Quản trị",
};

function formatVnDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return VN_DATE_TIME_FORMATTER.format(d);
}

function formatVnClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--:--";
  return VN_CLOCK_FORMATTER.format(d);
}

function formatRelativeTime(iso: string | null, nowMs: number): string {
  if (!iso) return "Chưa từng đăng nhập";
  const activeMs = new Date(iso).getTime();
  if (Number.isNaN(activeMs)) return "Không rõ";
  const diffSec = Math.max(0, Math.floor((nowMs - activeMs) / 1000));
  if (diffSec < 15) return "Vừa xong";
  if (diffSec < 60) return `${diffSec} giây trước`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} ngày trước`;
}

export function AdminOnlineClient({
  initialData,
  initialError = "",
  initialRole = "STUDENT",
  initialStatus = "all",
  initialClassId = "",
  initialQuery = "",
}: {
  initialData: AdminPresenceSnapshot;
  initialError?: string;
  initialRole?: PresenceRoleFilter;
  initialStatus?: PresenceStatusFilter;
  initialClassId?: string;
  initialQuery?: string;
}) {
  const { masked } = useAdminPiiMask();
  const [data, setData] = useState<AdminPresenceSnapshot>(initialData);
  const [role, setRole] = useState<PresenceRoleFilter>(initialRole);
  const [status, setStatus] = useState<PresenceStatusFilter>(initialStatus);
  const [classId, setClassId] = useState(initialClassId);
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [page, setPage] = useState<number>(initialData.summary.page || 1);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialError);
  const [tickNow, setTickNow] = useState(() =>
    new Date(initialData.summary.serverTime).getTime()
  );

  const abortRef = useRef<AbortController | null>(null);
  const isFirstMountRef = useRef(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedQuery((prev) => {
        if (prev !== next) {
          setPage(1);
        }
        return next;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setTickNow(Date.now());
    const ticker = window.setInterval(() => {
      setTickNow(Date.now());
    }, 15_000);
    return () => window.clearInterval(ticker);
  }, []);

  const fetchSnapshot = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;
      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 12_000);

      if (!opts?.silent) {
        setIsRefreshing(true);
      }
      setErrorMsg("");

      try {
        const params = new URLSearchParams({
          role,
          status,
          page: String(page),
          pageSize: String(data.summary.pageSize || 25),
        });
        if (classId) params.set("classId", classId);
        if (debouncedQuery) params.set("q", debouncedQuery);

        const res = await fetch(`/api/admin/online?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => null);
          throw new Error(
            payload?.error || "Không thể tải trạng thái trực tuyến."
          );
        }
        const json = (await res.json()) as AdminPresenceSnapshot;
        setData(json);
        setTickNow(Date.now());
      } catch (err) {
        if (timedOut) {
          setErrorMsg(
            "Máy chủ phản hồi chậm quá 12 giây. Bấm “Làm mới ngay” để tải lại."
          );
          return;
        }
        if ((err as { name?: string })?.name === "AbortError") return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối khi cập nhật danh sách."
        );
      } finally {
        window.clearTimeout(timeoutId);
        if (abortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [role, status, classId, debouncedQuery, page, data.summary.pageSize]
  );

  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      if (initialError) {
        void fetchSnapshot();
      }
      return;
    }
    void fetchSnapshot();
  }, [fetchSnapshot, initialError]);

  useEffect(() => {
    if (!autoRefresh) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchSnapshot({ silent: true });
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchSnapshot({ silent: true });
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [autoRefresh, fetchSnapshot]);

  const roleScopeLabel = useMemo(() => {
    if (role === "STUDENT") return "sinh viên";
    if (role === "TEACHER") return "giảng viên";
    if (role === "ADMIN") return "quản trị viên";
    return "tài khoản";
  }, [role]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            Chỉ Quản trị viên xem được
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Theo dõi Online / Offline
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tự động cập nhật mỗi 10 giây · Sinh viên đóng web hoặc mất mạng quá{" "}
            <strong className="text-slate-900">
              {Math.round(data.summary.onlineWindowSeconds / 60)} phút
            </strong>{" "}
            sẽ tự chuyển sang Offline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <AdminPiiMaskToggle />
          <span className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600">
            Cập nhật lúc{" "}
            <strong className="font-mono text-slate-900">
              {formatVnClock(data.summary.serverTime)}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all active:scale-[0.97] ${
              autoRefresh
                ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            {autoRefresh ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Tự cập nhật: Bật
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Tự cập nhật: Tắt
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => void fetchSnapshot()}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-all hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            />
            Làm mới ngay
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">
              Đang online ({roleScopeLabel})
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Wifi className="h-4.5 w-4.5" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="h-3 w-3 rounded-full bg-emerald-500" />
            <span className="text-3xl font-bold text-slate-900">
              {data.summary.onlineCount}
            </span>
            {role !== "STUDENT" && (
              <span className="text-xs text-slate-500">
                ({data.summary.studentOnlineCount} sinh viên)
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">
              Đang offline ({roleScopeLabel})
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <WifiOff className="h-4.5 w-4.5" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="h-3 w-3 rounded-full bg-slate-400" />
            <span className="text-3xl font-bold text-slate-900">
              {data.summary.offlineCount}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">
              Hiển thị / Tổng {roleScopeLabel}
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Users className="h-4.5 w-4.5" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">
              {data.summary.filteredCount}
            </span>
            <span className="text-sm text-slate-500">
              / {data.summary.totalCount} tài khoản
            </span>
          </div>
          {role === "STUDENT" &&
            typeof data.summary.activeCount === "number" && (
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                {data.summary.activeCount} TK đã mở
                {(data.summary.pendingCount ?? 0) > 0
                  ? ` · ${data.summary.pendingCount} chờ duyệt`
                  : ""}
                {(data.summary.lockedCount ?? 0) > 0
                  ? ` · ${data.summary.lockedCount} khóa`
                  : ""}
                {(data.summary.testCount ?? 0) > 0
                  ? ` · ${data.summary.testCount} TK test ẩn`
                  : ""}
              </p>
            )}
          <p className="mt-0.5 text-[11px] text-slate-500">
            {data.summary.everActiveCount} từng truy cập ·{" "}
            {data.summary.neverActiveCount} chưa từng đăng nhập
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setStatus("all");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                status === "all"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Tất cả ({data.summary.totalCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setStatus("online");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                status === "online"
                  ? "bg-emerald-600 text-white"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  status === "online" ? "bg-white" : "bg-emerald-500"
                }`}
              />
              Đang online ({data.summary.onlineCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setStatus("offline");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                status === "offline"
                  ? "bg-slate-700 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  status === "offline" ? "bg-white" : "bg-slate-400"
                }`}
              />
              Offline ({data.summary.offlineCount})
            </button>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative min-w-[230px] flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm tên, MSSV, lớp..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Filter className="hidden h-4 w-4 text-slate-400 sm:block" />
              <AnimatedSelect<PresenceRoleFilter>
                ariaLabel="Lọc theo vai trò"
                size="md"
                value={role}
                onChange={(v) => {
                  setPage(1);
                  setRole(v);
                }}
                className="min-w-[140px]"
                options={[
                  { value: "STUDENT", label: "Sinh viên" },
                  { value: "ALL", label: "Tất cả vai trò" },
                  { value: "TEACHER", label: "Giảng viên" },
                  { value: "ADMIN", label: "Quản trị viên" },
                ]}
              />

              <AnimatedSelect
                ariaLabel="Lọc theo lớp"
                size="md"
                value={classId}
                onChange={(v) => {
                  setPage(1);
                  setClassId(v);
                }}
                className="max-w-[210px] min-w-[145px]"
                options={[
                  { value: "", label: "Tất cả lớp" },
                  ...data.classes.map((cls) => ({
                    value: cls.id,
                    label: `${cls.code} — ${cls.name}`,
                  })),
                ]}
              />
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{errorMsg}</span>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void fetchSnapshot()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>Thử tải lại</span>
          </button>
        </div>
      )}

      {/* Empty state */}
      {data.users.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-800">
            Không có tài khoản nào khớp bộ lọc hiện tại
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Thử đổi trạng thái Online/Offline, chọn tất cả lớp hoặc xóa từ khóa tìm kiếm.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3.5">Trạng thái</th>
                    <th className="px-4 py-3.5">Tài khoản</th>
                    <th className="px-4 py-3.5">Lớp học</th>
                    <th className="px-4 py-3.5">Đang ở trang / Trang gần nhất</th>
                    <th className="px-4 py-3.5">Hoạt động cuối</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.users.map((item) => (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        item.isOnline
                          ? "bg-emerald-50/40 hover:bg-emerald-50/70"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {item.isOnline ? (
                          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                            <span className="relative flex h-2.5 w-2.5">
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                            </span>
                            Đang online
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                            Offline
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {masked ? maskDisplayName(item.fullName) : item.fullName}
                          </span>
                          {item.isPremium && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              <Crown className="h-3 w-3" />
                              Premium
                            </span>
                          )}
                          {role === "ALL" && (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                              {ROLE_LABELS[item.role]}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-slate-500">
                          {masked ? maskStudentCode(item.username) : item.username}
                          {item.status !== "ACTIVE" && (
                            <span className="ml-2 font-sans text-amber-700">
                              (
                              {item.status === "PENDING"
                                ? "Chờ duyệt"
                                : "Đã khóa"}
                              )
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        {item.classes.length === 0 ? (
                          <span className="text-xs text-slate-400">
                            Chưa có lớp
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {item.classes.map((cls) => (
                              <span
                                key={cls.id}
                                title={cls.name}
                                className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700"
                              >
                                {cls.code}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-800">
                          {item.pageLabel}
                        </div>
                        {item.lastActivePath && (
                          <div className="mt-0.5 font-mono text-xs text-slate-500">
                            {item.lastActivePath}
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div
                          className={`font-medium ${
                            item.isOnline ? "text-emerald-700" : "text-slate-700"
                          }`}
                        >
                          {formatRelativeTime(item.lastActiveAt, tickNow)}
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-slate-500">
                          {formatVnDateTime(item.lastActiveAt)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {data.users.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl border p-4 shadow-sm ${
                  item.isOnline
                    ? "border-emerald-200 bg-white"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">
                        {masked ? maskDisplayName(item.fullName) : item.fullName}
                      </span>
                      {item.isPremium && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          <Crown className="h-3 w-3" />
                          Premium
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">
                      {masked ? maskStudentCode(item.username) : item.username}
                      {role === "ALL" ? ` · ${ROLE_LABELS[item.role]}` : ""}
                    </p>
                  </div>

                  {item.isOnline ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Online
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                      <span className="h-2 w-2 rounded-full bg-slate-400" />
                      Offline
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-1">
                  {item.classes.length === 0 ? (
                    <span className="text-xs text-slate-400">Chưa có lớp</span>
                  ) : (
                    item.classes.map((cls) => (
                      <span
                        key={cls.id}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700"
                      >
                        {cls.code}
                      </span>
                    ))
                  )}
                </div>

                <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <div className="text-slate-500">
                    {item.isOnline ? "Đang ở trang:" : "Trang gần nhất:"}
                  </div>
                  <div className="mt-0.5 font-medium text-slate-800">
                    {item.pageLabel}
                  </div>
                  {item.lastActivePath && (
                    <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {item.lastActivePath}
                    </div>
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
                  <span
                    className={
                      item.isOnline ? "font-semibold text-emerald-700" : ""
                    }
                  >
                    {formatRelativeTime(item.lastActiveAt, tickNow)}
                  </span>
                  <span className="font-mono">
                    {formatVnDateTime(item.lastActiveAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <PaginationBar
            page={data.summary.page || page}
            totalPages={data.summary.totalPages || 1}
            totalItems={data.summary.filteredCount}
            pageSize={data.summary.pageSize || 25}
            itemLabel="tài khoản"
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        </>
      )}
    </div>
  );
}
