"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Mail,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  detectEmailDomainTypo,
  formatGoogleFormErrorVi,
  replaceMssvLabel,
} from "@/lib/google-form-helpers";
import {
  maskDisplayName,
  maskEmail,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";

interface GoogleFormLogRow {
  id: string;
  sheetRow: number | null;
  username: string | null;
  fullName: string | null;
  email: string | null;
  major: string | null;
  classesRaw: string | null;
  outcome: string;
  sheetStatus: string;
  reason: string | null;
  emailSent: boolean;
  ipAddress: string | null;
  createdAt: string;
  currentUserEmail?: string | null;
  effectiveEmail?: string | null;
  emailChangedSinceFailure?: boolean;
  hasPermanentEmailFailure?: boolean;
  permanentFailureAt?: string | null;
  canResend?: boolean;
}

type LogFilterKey = "all" | "email_failed" | "errors" | "review" | "created";

function resolveLogBadge(log: GoogleFormLogRow): { label: string; cls: string } {
  if (log.outcome === "CREATED") {
    if (log.emailSent) {
      return {
        label: "Đã tạo · Đã gửi email",
        cls: "bg-emerald-100 text-emerald-800",
      };
    }
    if ((log.sheetStatus || "").startsWith("Đã đăng nhập")) {
      return {
        label: "Đã tạo · Đã tự đổi MK",
        cls: "bg-sky-100 text-sky-800",
      };
    }
    if (log.hasPermanentEmailFailure) {
      return {
        label: "Gmail sai/chưa tồn tại (dừng gửi)",
        cls: "bg-slate-200 text-slate-900 border border-slate-300",
      };
    }
    if ((log.sheetStatus || "").includes("chờ hạn mức")) {
      return {
        label: "Chờ hạn mức Gmail",
        cls: "bg-rose-100 text-rose-800 border border-rose-200",
      };
    }
    if ((log.sheetStatus || "").includes("chờ xếp hàng")) {
      return {
        label: "Chờ xếp hàng gửi",
        cls: "bg-amber-100 text-amber-900 border border-amber-200",
      };
    }
    return {
      label: "Đã tạo · Chưa gửi email",
      cls: "bg-rose-100 text-rose-800 border border-rose-200",
    };
  }

  switch (log.outcome) {
    case "EXISTS":
      return { label: "Đã tồn tại", cls: "bg-slate-100 text-slate-700" };
    case "NEEDS_ADMIN_REVIEW":
      return {
        label: "Cần Admin kiểm tra",
        cls: "bg-amber-100 text-amber-900",
      };
    case "PENDING_ADMIN":
      return {
        label: "Chờ Admin duyệt (>2 MSV)",
        cls: "bg-amber-100 text-amber-900",
      };
    case "REJECTED":
      return { label: "Bị chặn / Sai dữ liệu", cls: "bg-red-100 text-red-800" };
    case "RATE_LIMITED":
      return {
        label: "Vượt giới hạn tốc độ",
        cls: "bg-rose-100 text-rose-800",
      };
    case "PAUSED":
      return { label: "Đang tạm dừng", cls: "bg-slate-200 text-slate-700" };
    default:
      return { label: log.outcome, cls: "bg-slate-100 text-slate-700" };
  }
}

export function GoogleFormProtectionPanel(props: {
  initialEnabled: boolean;
  initialPausedAt: string | null;
  initialPauseReason: string | null;
}) {
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask();
  const [enabled, setEnabled] = useState(props.initialEnabled);
  const [pausedAt, setPausedAt] = useState(props.initialPausedAt);
  const [pauseReason, setPauseReason] = useState(props.initialPauseReason);
  const [stats24h, setStats24h] = useState({
    created: 0,
    emailFailed: 0,
    errors: 0,
    rejected: 0,
    review: 0,
  });
  const [statsTotal, setStatsTotal] = useState({
    total: 0,
    emailFailed: 0,
    review: 0,
    rejected: 0,
  });
  const [logs, setLogs] = useState<GoogleFormLogRow[]>([]);
  const [filter, setFilter] = useState<LogFilterKey>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setPage(1);
      setDebouncedQ(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadLogs = useCallback(
    async (activeFilter: LogFilterKey, targetPage: number, query: string) => {
      setLoading(true);
      try {
        const sp = new URLSearchParams({
          filter: activeFilter,
          page: String(targetPage),
          pageSize: String(pageSize),
        });
        if (query) sp.set("q", query);
        const res = await fetch(
          `/api/admin/google-form-logs?${sp.toString()}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.protection) {
          setEnabled(Boolean(data.protection.enabled));
          setPausedAt(data.protection.pausedAt ?? null);
          setPauseReason(data.protection.pauseReason ?? null);
        }
        if (data.stats24h) {
          setStats24h(data.stats24h);
        }
        if (data.statsTotal) {
          setStatsTotal(data.statsTotal);
        }
        if (data.pagination) {
          setPage(data.pagination.page || 1);
          setTotalCount(data.pagination.totalCount || 0);
          setTotalPages(data.pagination.totalPages || 1);
        }
        if (Array.isArray(data.logs)) {
          setLogs(data.logs);
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời
      } finally {
        setLoading(false);
      }
    },
    [pageSize]
  );

  useEffect(() => {
    void loadLogs(filter, page, debouncedQ);
  }, [filter, page, debouncedQ, loadLogs]);

  async function handleToggleProtection() {
    if (toggling) return;
    const nextEnabled = !enabled;
    setToggling(true);
    try {
      const res = await fetch("/api/settings/app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ googleFormAutoCreateEnabled: nextEnabled }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể cập nhật trạng thái Google Form.",
          "err"
        );
        return;
      }
      setEnabled(nextEnabled);
      if (nextEnabled) {
        setPausedAt(null);
        setPauseReason(null);
        showToast("Đã bật lại tự động tạo tài khoản từ Google Form!", "ok");
      } else {
        setPausedAt(new Date().toISOString());
        setPauseReason("Quản trị viên tạm dừng thủ công");
        showToast("Đã tạm dừng tự động tạo tài khoản từ Google Form.", "ok");
      }
      await loadLogs(filter, page, debouncedQ);
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setToggling(false);
    }
  }

  async function handleResendRowEmail(log: GoogleFormLogRow) {
    if (!log.username || resendingId) return;
    setResendingId(log.id);
    try {
      const res = await fetch("/api/admin/google-form-logs/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          logId: log.id,
          username: log.username,
          email: log.email || undefined,
          sheetRow: log.sheetRow || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Chưa gửi lại được email cho sinh viên này.",
          "err"
        );
        await loadLogs(filter, page, debouncedQ);
        return;
      }
      showToast(
        data?.message || `Đã gửi lại Gmail cho ${log.username}.`,
        "ok"
      );
      await loadLogs(filter, page, debouncedQ);
    } catch {
      showToast("Lỗi kết nối máy chủ khi gửi lại Gmail.", "err");
    } finally {
      setResendingId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            {enabled ? (
              <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-rose-700 shrink-0" />
            )}
            <h2 className="text-lg font-bold text-slate-900">
              Bảo vệ Google Form tự động tạo tài khoản
            </h2>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                enabled
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-rose-100 text-rose-800"
              }`}
            >
              {enabled ? "ĐANG BẬT TỰ ĐỘNG" : "ĐANG TẠM DỪNG"}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Kiểm tra MSV (8–12 số), Gmail (@gmail.com / @st.fbu.edu.vn), ngành &amp; lớp miễn phí; chặn link/mã độc; khóa trùng từng dòng Sheet; hỗ trợ tìm số dòng, phân trang và gửi lại Gmail cho các dòng chưa nhận mật khẩu.
          </p>
          {!enabled && (
            <div className="mt-2 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
              <span>
                <strong>Lý do tạm dừng:</strong>{" "}
                {pauseReason || "Đang tạm dừng tạo tự động"}
                {pausedAt && (
                  <span className="ml-1.5 text-rose-700">
                    (lúc{" "}
                    {new Date(pausedAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                    )
                  </span>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AdminPiiMaskToggle />
          <button
            type="button"
            disabled={toggling}
            onClick={() => void handleToggleProtection()}
            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-[0.97] disabled:opacity-60 ${
              enabled
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {toggling ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : enabled ? (
              <PauseCircle className="h-4 w-4" />
            ) : (
              <PlayCircle className="h-4 w-4" />
            )}
            <span>
              {enabled ? "Tạm dừng tạo tự động" : "Bật lại tạo tự động"}
            </span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadLogs(filter, page, debouncedQ)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Làm mới
          </button>
        </div>
      </div>

      {/* 4 thẻ thống kê tách rõ chưa gửi được email */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs">
          <div className="text-slate-600">Tạo &amp; gửi email OK (24 giờ)</div>
          <div className="mt-1 text-xl font-extrabold text-emerald-700">
            {stats24h.created}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Tổng bản ghi đã lưu: {statsTotal.total.toLocaleString("vi-VN")}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setPage(1);
            setFilter("email_failed");
          }}
          className={`text-left rounded-xl border px-4 py-3 text-xs transition ${
            statsTotal.emailFailed > 0
              ? "border-rose-300 bg-rose-50/80 hover:bg-rose-100/70"
              : "border-slate-200 bg-slate-50/70"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-slate-700 font-semibold">
            <span>Chưa gửi được email</span>
            {statsTotal.emailFailed > 0 && (
              <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse" />
            )}
          </div>
          <div
            className={`mt-1 text-xl font-extrabold ${
              statsTotal.emailFailed > 0 ? "text-rose-700" : "text-slate-700"
            }`}
          >
            {statsTotal.emailFailed}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            24 giờ qua: {stats24h.emailFailed} · Bấm để lọc &amp; gửi lại
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setPage(1);
            setFilter("review");
          }}
          className="text-left rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs transition hover:bg-amber-100/60"
        >
          <div className="text-slate-600">Cần Admin kiểm tra / duyệt</div>
          <div className="mt-1 text-xl font-extrabold text-amber-800">
            {statsTotal.review}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            24 giờ qua: {stats24h.review} · Bấm để đối soát
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setPage(1);
            setFilter("errors");
          }}
          className="text-left rounded-xl border border-red-200 bg-red-50/60 px-4 py-3 text-xs transition hover:bg-red-100/60"
        >
          <div className="text-slate-600">Bị chặn / Lỗi (24 giờ)</div>
          <div className="mt-1 text-xl font-extrabold text-red-700">
            {stats24h.errors}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            Bị chặn toàn bộ: {statsTotal.rejected} · Lỗi mail: {statsTotal.emailFailed}
          </div>
        </button>
      </div>

      {/* Bộ lọc + Tìm kiếm theo số dòng / khoảng dòng */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "all", label: "Tất cả" },
              {
                key: "email_failed",
                label: `Chưa gửi email (${statsTotal.emailFailed})`,
              },
              {
                key: "review",
                label: `Cần kiểm tra (${statsTotal.review})`,
              },
              { key: "errors", label: "Lỗi / Bị chặn" },
              { key: "created", label: "Đã tạo" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setPage(1);
                setFilter(tab.key);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                filter === tab.key
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm dòng (VD: 602, 560-654), MSV, Gmail..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-8 pr-8 text-xs outline-none focus:border-blue-600"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              aria-label="Xóa từ khóa"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-3 py-2.5 whitespace-nowrap">Thời gian</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Dòng / MSV</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Họ tên / Gmail</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Kết quả</th>
              <th className="px-3 py-2.5">Chi tiết</th>
              <th className="px-3 py-2.5 text-center whitespace-nowrap">Xử lý</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                  Đang tải nhật ký Google Form...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                  Không có bản ghi nào khớp bộ lọc hoặc số dòng này.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const badge = resolveLogBadge(log);
                const typoInfo = detectEmailDomainTypo(log.email);
                const displayUsername = log.username
                  ? masked
                    ? maskStudentCode(log.username)
                    : log.username
                  : "—";
                const displayEmail = log.email
                  ? masked
                    ? maskEmail(log.email)
                    : log.email
                  : "—";
                const displayFullName = log.fullName
                  ? masked
                    ? maskDisplayName(log.fullName)
                    : log.fullName
                  : "—";
                const friendlyDetail = formatGoogleFormErrorVi(
                  log.reason,
                  log.sheetStatus
                );
                const displayDetail = masked
                  ? maskPiiInText(friendlyDetail)
                  : friendlyDetail;
                const canResend =
                  typeof log.canResend === "boolean"
                    ? log.canResend
                    : log.outcome === "CREATED" &&
                      !log.emailSent &&
                      !log.hasPermanentEmailFailure &&
                      !(log.sheetStatus || "").startsWith("Đã đăng nhập") &&
                      Boolean(log.username);
                const needsReviewLink =
                  log.outcome === "NEEDS_ADMIN_REVIEW" ||
                  log.outcome === "PENDING_ADMIN" ||
                  log.outcome === "REJECTED" ||
                  Boolean(log.hasPermanentEmailFailure);
                const rawTooltip = replaceMssvLabel(log.reason || log.sheetStatus);

                return (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-500">
                      {new Date(log.createdAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="font-mono font-semibold text-slate-900">
                        {displayUsername}
                      </div>
                      {log.sheetRow && (
                        <div className="text-[11px] font-medium text-slate-500">
                          Dòng #{log.sheetRow}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-800 whitespace-nowrap">
                        {displayFullName}
                      </div>
                      <div className="text-[11px] text-slate-500 whitespace-nowrap">
                        {displayEmail}
                      </div>
                      {typoInfo && (
                        <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>
                            Nghi sai miền @{typoInfo.typoDomain} (ý là @{typoInfo.suggestedDomain}?)
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {log.hasPermanentEmailFailure && log.permanentFailureAt && (
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          Phát hiện:{" "}
                          {new Date(log.permanentFailureAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}
                        </div>
                      )}
                      {log.emailChangedSinceFailure && log.effectiveEmail && (
                        <div className="mt-0.5 text-[10px] font-semibold text-emerald-700">
                          Đã đổi sang Gmail mới
                        </div>
                      )}
                    </td>
                    <td
                      className="px-3 py-2.5 text-slate-700 min-w-[200px]"
                      title={masked ? undefined : rawTooltip}
                    >
                      <div className="break-words leading-relaxed">
                        {displayDetail}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      {canResend ? (
                        <button
                          type="button"
                          disabled={resendingId !== null}
                          onClick={() => void handleResendRowEmail(log)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-blue-800 disabled:opacity-50"
                        >
                          {resendingId === log.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Send className="h-3 w-3" />
                          )}
                          <span>Gửi lại email</span>
                        </button>
                      ) : log.hasPermanentEmailFailure && log.username ? (
                        <div className="flex flex-col items-center gap-1">
                          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Đã khóa gửi lại
                          </span>
                          <Link
                            href={`/admin/users?q=${encodeURIComponent(log.username)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <span>Sửa Gmail</span>
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                      ) : needsReviewLink && (log.username || log.email) ? (
                        <Link
                          href={`/admin/users?q=${encodeURIComponent(
                            log.username || log.email || ""
                          )}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          <span>Kiểm tra TK</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Mail className="h-3 w-3" />
                          <span>—</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="space-y-2.5 md:hidden">
        {loading && logs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
            Đang tải nhật ký Google Form...
          </div>
        ) : logs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
            Không có bản ghi nào khớp bộ lọc hoặc số dòng này.
          </div>
        ) : (
          logs.map((log) => {
            const badge = resolveLogBadge(log);
            const typoInfo = detectEmailDomainTypo(log.email);
            const displayUsername = log.username
              ? masked
                ? maskStudentCode(log.username)
                : log.username
              : "—";
            const displayEmail = log.email
              ? masked
                ? maskEmail(log.email)
                : log.email
              : "—";
            const displayFullName = log.fullName
              ? masked
                ? maskDisplayName(log.fullName)
                : log.fullName
              : "—";
            const friendlyDetail = formatGoogleFormErrorVi(
              log.reason,
              log.sheetStatus
            );
            const displayDetail = masked
              ? maskPiiInText(friendlyDetail)
              : friendlyDetail;
            const canResend =
              typeof log.canResend === "boolean"
                ? log.canResend
                : log.outcome === "CREATED" &&
                  !log.emailSent &&
                  !log.hasPermanentEmailFailure &&
                  !(log.sheetStatus || "").startsWith("Đã đăng nhập") &&
                  Boolean(log.username);

            return (
              <div
                key={log.id}
                className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900">
                      {displayUsername}
                      {log.sheetRow ? ` · Dòng #${log.sheetRow}` : ""}
                    </div>
                    <div className="font-medium text-slate-800 break-words">
                      {displayFullName}
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                </div>
                {log.email && (
                  <div className="text-[11px] text-slate-500 break-all">
                    {displayEmail}
                  </div>
                )}
                {typoInfo && (
                  <div className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                    Nghi sai miền @{typoInfo.typoDomain}
                  </div>
                )}
                <div className="text-[11px] text-slate-500">
                  {new Date(log.createdAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </div>
                <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-700 break-words">
                  {displayDetail}
                </div>
                {log.hasPermanentEmailFailure && log.permanentFailureAt && (
                  <div className="text-[11px] font-semibold text-slate-600">
                    Phát hiện lỗi vĩnh viễn:{" "}
                    {new Date(log.permanentFailureAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </div>
                )}
                {canResend ? (
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={resendingId !== null}
                      onClick={() => void handleResendRowEmail(log)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-bold text-white"
                    >
                      {resendingId === log.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Send className="h-3 w-3" />
                      )}
                      <span>Gửi lại email</span>
                    </button>
                  </div>
                ) : log.hasPermanentEmailFailure && log.username ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
                      Đã khóa gửi lại (sửa Gmail trước)
                    </span>
                    <Link
                      href={`/admin/users?q=${encodeURIComponent(log.username)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                    >
                      <span>Sửa Gmail</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <PaginationBar
        page={page}
        totalPages={totalPages}
        totalItems={totalCount}
        pageSize={pageSize}
        itemLabel="dòng Google Form"
        onPageChange={(nextPage) => setPage(nextPage)}
      />
    </section>
  );
}
