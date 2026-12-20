"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  MailWarning,
  RefreshCw,
  Search,
  Send,
  X,
} from "lucide-react";
import { formatGoogleFormErrorVi } from "@/lib/google-form-helpers";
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

interface EmailLogRow {
  id: string;
  eventType: string;
  toEmail: string;
  subject: string;
  status: string;
  errorDetail: string | null;
  createdAt: string;
  username: string | null;
  fullName: string | null;
  userRole: string | null;
  canResendGoogleFormCredentials: boolean;
}

type EmailFilterKey = "unsent" | "quota" | "sent" | "all";

const EVENT_TYPE_LABELS: Record<string, string> = {
  ADMIN_ACCOUNT_CREATED: "Tạo tài khoản",
  GOOGLE_FORM_RESEND_CREDENTIALS: "Gửi lại Google Form",
  GOOGLE_FORM_RECOVERY_402: "Khôi phục Google Form",
  ACCOUNT_APPROVED: "Duyệt tài khoản",
  PASSWORD_RESET_TEMP: "Đặt lại mật khẩu",
  ORDER_CREATED: "Tạo đơn",
  ORDER_CONFIRMED: "Xác nhận đơn",
  NEW_EXAM: "Bài kiểm tra mới",
  ONE_ATTEMPT_LEFT: "Còn 1 lượt làm bài",
  EXPIRING_3_DAYS: "Sắp hết hạn đợt",
  ADMIN_NOTICE: "Thông báo Admin",
  SYSTEM_TEST: "Thư kiểm tra",
};

function resolveStatusBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case "SENT":
      return { label: "Đã gửi", cls: "bg-emerald-100 text-emerald-800" };
    case "QUOTA_EXCEEDED":
      return {
        label: "Chạm hạn mức Gmail",
        cls: "bg-rose-100 text-rose-800 border border-rose-200",
      };
    case "SKIPPED":
      return {
        label: "Chờ gửi / Tạm bỏ qua",
        cls: "bg-amber-100 text-amber-900 border border-amber-200",
      };
    case "SENDING":
      return { label: "Đang gửi", cls: "bg-sky-100 text-sky-800" };
    default:
      return {
        label: "Chưa gửi (lỗi)",
        cls: "bg-red-100 text-red-800 border border-red-200",
      };
  }
}

export function EmailDeliveryQueuePanel() {
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask();
  const [filter, setFilter] = useState<EmailFilterKey>("unsent");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState({
    sent24h: 0,
    quota24h: 0,
    failed24h: 0,
    unsentTotal: 0,
    quotaTotal: 0,
    latestQuotaAt: null as string | null,
  });
  const [logs, setLogs] = useState<EmailLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [resendingId, setResendingId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setPage(1);
      setDebouncedQ(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadLogs = useCallback(
    async (activeFilter: EmailFilterKey, targetPage: number, query: string) => {
      setLoading(true);
      try {
        const sp = new URLSearchParams({
          filter: activeFilter,
          page: String(targetPage),
          pageSize: String(pageSize),
        });
        if (query) sp.set("q", query);
        const res = await fetch(`/api/admin/email-logs?${sp.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.stats) setStats(data.stats);
        if (data.pagination) {
          setPage(data.pagination.page || 1);
          setTotalCount(data.pagination.totalCount || 0);
          setTotalPages(data.pagination.totalPages || 1);
        }
        if (Array.isArray(data.logs)) setLogs(data.logs);
      } catch {
        // Bỏ qua lỗi mạng tạm thời
      } finally {
        setLoading(false);
      }
    },
    [pageSize]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLogs(filter, page, debouncedQ);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [filter, page, debouncedQ, loadLogs]);

  async function handleResend(row: EmailLogRow) {
    if (!row.username || resendingId) return;
    setResendingId(row.id);
    try {
      const res = await fetch("/api/admin/google-form-logs/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: row.username,
          email: row.toEmail || undefined,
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
        data?.message || `Đã gửi lại Gmail cho ${row.username}.`,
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
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <MailWarning className="h-5 w-5 text-rose-700 shrink-0" />
            <h2 className="text-lg font-bold text-slate-900">
              Danh sách email chưa gửi &amp; cần gửi lại
            </h2>
            {stats.unsentTotal > 0 && (
              <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                {stats.unsentTotal} cần kiểm tra
              </span>
            )}
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Theo dõi toàn bộ thư gửi qua Gmail (tạo tài khoản, Google Form, quên mật khẩu, duyệt tài khoản, đơn hàng, thông báo đề mới). Khi Gmail báo giới hạn gửi trong ngày, hệ thống ghi trạng thái <strong>Chạm hạn mức Gmail</strong> và không báo thành công giả.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AdminPiiMaskToggle />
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

      {stats.quota24h > 0 && stats.latestQuotaAt && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
          <span>
            <strong>Cảnh báo hạn mức Gmail:</strong> Trong 24 giờ qua có{" "}
            <strong>{stats.quota24h}</strong> thư chưa gửi được do Gmail chạm
            giới hạn gửi trong ngày (gần nhất lúc{" "}
            {new Date(stats.latestQuotaAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })}
            ). Vui lòng chờ mở lại hạn mức rồi gửi lại theo từng đợt nhỏ.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs">
          <div className="text-slate-600">Đã gửi (24 giờ)</div>
          <div className="mt-1 text-xl font-extrabold text-emerald-700">
            {stats.sent24h}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setPage(1);
            setFilter("quota");
          }}
          className={`text-left rounded-xl border px-4 py-3 text-xs transition ${
            stats.quotaTotal > 0
              ? "border-rose-300 bg-rose-50/80 hover:bg-rose-100/70"
              : "border-slate-200 bg-slate-50/70"
          }`}
        >
          <div className="font-semibold text-slate-700">Chạm hạn mức Gmail</div>
          <div
            className={`mt-1 text-xl font-extrabold ${
              stats.quotaTotal > 0 ? "text-rose-700" : "text-slate-700"
            }`}
          >
            {stats.quotaTotal}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            24 giờ qua: {stats.quota24h}
          </div>
        </button>
        <button
          type="button"
          onClick={() => {
            setPage(1);
            setFilter("unsent");
          }}
          className="text-left rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs transition hover:bg-amber-100/60"
        >
          <div className="font-semibold text-slate-700">
            Tổng chưa gửi / chờ gửi
          </div>
          <div className="mt-1 text-xl font-extrabold text-amber-800">
            {stats.unsentTotal}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Lỗi/chờ 24 giờ: {stats.failed24h}
          </div>
        </button>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              {
                key: "unsent",
                label: `Cần gửi lại (${stats.unsentTotal})`,
              },
              { key: "quota", label: `Chạm hạn mức (${stats.quotaTotal})` },
              { key: "sent", label: "Đã gửi" },
              { key: "all", label: "Tất cả" },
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

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm Gmail, MSSV, tiêu đề, lỗi..."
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

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-3 py-2.5 whitespace-nowrap">Thời gian</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Người nhận</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Loại thư</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Trạng thái</th>
              <th className="px-3 py-2.5">Chi tiết</th>
              <th className="px-3 py-2.5 text-center whitespace-nowrap">
                Xử lý
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                  Đang tải danh sách email...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                  Không có email nào khớp bộ lọc hiện tại.
                </td>
              </tr>
            ) : (
              logs.map((row) => {
                const badge = resolveStatusBadge(row.status);
                const displayEmail = masked
                  ? maskEmail(row.toEmail)
                  : row.toEmail;
                const displayUser = row.username
                  ? masked
                    ? maskStudentCode(row.username)
                    : row.username
                  : "—";
                const displayName = row.fullName
                  ? masked
                    ? maskDisplayName(row.fullName)
                    : row.fullName
                  : "";
                const rawDetail = row.errorDetail
                  ? formatGoogleFormErrorVi(row.errorDetail)
                  : row.subject;
                const displayDetail = masked
                  ? maskPiiInText(rawDetail)
                  : rawDetail;

                return (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-500">
                      {new Date(row.createdAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono font-semibold text-slate-900">
                        {displayUser}
                        {displayName ? (
                          <span className="ml-1 font-sans font-normal text-slate-600">
                            · {displayName}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-slate-500 break-all">
                        {displayEmail}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                      {EVENT_TYPE_LABELS[row.eventType] || row.eventType}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="min-w-[200px] px-3 py-2.5 text-slate-700 break-words leading-relaxed">
                      {displayDetail}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-center">
                      {row.canResendGoogleFormCredentials && row.username ? (
                        <button
                          type="button"
                          disabled={resendingId !== null}
                          onClick={() => void handleResend(row)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-blue-800 disabled:opacity-50"
                        >
                          {resendingId === row.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Send className="h-3 w-3" />
                          )}
                          <span>Gửi lại</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <PaginationBar
        page={page}
        totalPages={totalPages}
        totalItems={totalCount}
        pageSize={pageSize}
        itemLabel="bản ghi email"
        onPageChange={(nextPage) => setPage(nextPage)}
      />
    </section>
  );
}
