"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  MailWarning,
  Play,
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
  priority: "HIGH" | "LOW";
  toEmail: string;
  currentUserEmail?: string | null;
  emailChangedSinceFailure?: boolean;
  hasPermanentEmailFailure?: boolean;
  permanentFailureAt?: string | null;
  alreadySentCredentials?: boolean;
  subject: string;
  status: string;
  errorDetail: string | null;
  retryCount: number;
  nextRetryAt: string | null;
  createdAt: string;
  username: string | null;
  fullName: string | null;
  userRole: string | null;
  canResendGoogleFormCredentials: boolean;
}

type EmailFilterKey =
  | "unsent"
  | "queued"
  | "quota"
  | "permanent"
  | "sent"
  | "all";

const EVENT_TYPE_LABELS: Record<string, string> = {
  ADMIN_ACCOUNT_CREATED: "Tạo tài khoản",
  GOOGLE_FORM_RESEND_CREDENTIALS: "Gửi lại Google Form",
  GOOGLE_FORM_RECOVERY_402: "Khôi phục Google Form",
  ACCOUNT_APPROVED: "Duyệt tài khoản",
  ACCOUNT_LOCKED: "Khóa tài khoản",
  ACCOUNT_UNLOCKED: "Mở khóa tài khoản",
  PREMIUM_GRANTED: "Tặng Premium",
  ACCOUNT_DELETED_TRASH: "Xóa tài khoản (thùng rác)",
  ACCOUNT_RESTORED: "Khôi phục tài khoản",
  ACCOUNT_PURGED: "Tự xóa vĩnh viễn (sau 30 ngày)",
  TEACHER_STUDENT_LIFECYCLE: "Thông báo GV trạng thái SV",
  PASSWORD_RESET_TEMP: "Đặt lại mật khẩu",
  ORDER_CREATED: "Tạo đơn",
  ORDER_CONFIRMED: "Xác nhận đơn",
  REGISTRATION_PENDING: "Đã nhận đăng ký",
  PAYMENT_PENDING_APPROVAL: "Chờ duyệt thanh toán",
  ENROLLMENT_APPROVED: "Duyệt vào lớp",
  APPROVAL_REJECTED: "Từ chối yêu cầu",
  NEW_EXAM: "Bài kiểm tra mới",
  ONE_ATTEMPT_LEFT: "Còn 1 lượt làm bài",
  EXPIRING_3_DAYS: "Sắp hết hạn đợt",
  ADMIN_NOTICE: "Thông báo Admin",
  PROMO_TOEIC: "Quảng bá lớp TOEIC",
  SYSTEM_TEST: "Thư kiểm tra",
};

function resolveStatusBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case "SENT":
      return { label: "Đã gửi", cls: "bg-emerald-100 text-emerald-800" };
    case "QUEUED":
      return {
        label: "Chờ gửi (hàng đợi)",
        cls: "bg-sky-100 text-sky-900 border border-sky-200",
      };
    case "QUOTA_EXCEEDED":
      return {
        label: "Chạm hạn mức Gmail",
        cls: "bg-rose-100 text-rose-800 border border-rose-200",
      };
    case "PERMANENT_FAILURE":
      return {
        label: "Gmail sai/chưa tồn tại (dừng gửi)",
        cls: "bg-slate-200 text-slate-900 border border-slate-300",
      };
    case "SKIPPED":
      return {
        label: "Tạm bỏ qua",
        cls: "bg-amber-100 text-amber-900 border border-amber-200",
      };
    case "SENDING":
      return { label: "Đang gửi", cls: "bg-indigo-100 text-indigo-800" };
    default:
      return {
        label: "Lỗi tạm thời",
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
  const [senderEmail, setSenderEmail] = useState<string | null>(null);
  const [stats, setStats] = useState({
    sent1m: 0,
    sent1h: 0,
    sent24h: 0,
    dailyLimit: 400,
    hourlyLimit: 60,
    perMinuteLimit: 8,
    pendingHighCount: 0,
    warningLevel: "ok" as "ok" | "warn" | "critical" | "blocked",
    budgetReason: null as string | null,
    queuedTotal: 0,
    quota24h: 0,
    failed24h: 0,
    failedTotal: 0,
    permanentFailTotal: 0,
    unsentTotal: 0,
    quotaTotal: 0,
    latestQuotaAt: null as string | null,
  });
  const [logs, setLogs] = useState<EmailLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [draining, setDraining] = useState(false);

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
        if (typeof data.senderEmail === "string" || data.senderEmail === null) {
          setSenderEmail(data.senderEmail);
        }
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

  async function handleDrainQueue() {
    if (draining) return;
    setDraining(true);
    try {
      const res = await fetch("/api/admin/email-logs", {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể xử lý hàng đợi lúc này.", "err");
        return;
      }
      showToast(data?.message || "Đã xử lý đợt thư chờ.", "ok");
      await loadLogs(filter, page, debouncedQ);
    } catch {
      showToast("Lỗi kết nối máy chủ khi xử lý hàng đợi.", "err");
    } finally {
      setDraining(false);
    }
  }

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

  const dailyPct = Math.min(
    100,
    Math.round((stats.sent24h / Math.max(1, stats.dailyLimit)) * 100)
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <MailWarning className="h-5 w-5 text-rose-700 shrink-0" />
            <h2 className="text-lg font-bold text-slate-900">
              Hàng đợi email &amp; cảnh báo hạn mức Gmail
            </h2>
            {stats.unsentTotal > 0 && (
              <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                {stats.unsentTotal} cần kiểm tra
              </span>
            )}
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Ưu tiên gửi thư <strong>Giao dịch</strong> (tài khoản, mật khẩu, duyệt lớp, đơn hàng) trước thư <strong>Thông báo</strong> (bài mới, nhắc lượt, nhắc hạn). Hệ thống tự giãn nhịp gửi, dừng gửi địa chỉ lỗi vĩnh viễn và <strong>không bao giờ lưu hay hiển thị mật khẩu tạm</strong> trong nhật ký.
            {senderEmail ? (
              <>
                {" "}
                Địa chỉ gửi thống nhất: <strong className="font-mono text-slate-800">{senderEmail}</strong>.
              </>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AdminPiiMaskToggle />
          <button
            type="button"
            disabled={draining || stats.warningLevel === "blocked"}
            onClick={() => void handleDrainQueue()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {draining ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Xử lý hàng đợi (ưu tiên giao dịch, 5 thư)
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

      {(stats.warningLevel !== "ok" || (stats.quota24h > 0 && stats.latestQuotaAt)) && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
            stats.warningLevel === "blocked" || stats.warningLevel === "critical" || stats.quota24h > 0
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-amber-200 bg-amber-50 text-amber-950"
          }`}
        >
          <AlertTriangle
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              stats.warningLevel === "warn" && stats.quota24h === 0
                ? "text-amber-700"
                : "text-rose-700"
            }`}
          />
          <span>
            <strong>Cảnh báo hạn mức Gmail:</strong>{" "}
            {stats.budgetReason ||
              `Trong 24 giờ qua có ${stats.quota24h} thư chưa gửi được do Gmail chạm giới hạn gửi.`}
            {stats.latestQuotaAt
              ? ` (Lỗi hạn mức gần nhất lúc ${new Date(
                  stats.latestQuotaAt
                ).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}).`
              : ""}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs">
          <div className="flex items-center justify-between text-slate-600">
            <span>Đã gửi (24 giờ)</span>
            <span className="font-mono text-[11px] font-semibold">
              {dailyPct}%
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xl font-extrabold text-emerald-700">
            <span>{stats.sent24h}</span>
            <span className="text-xs font-semibold text-slate-500">
              / {stats.dailyLimit} thư
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
            <div
              className={`h-full transition-all ${
                stats.warningLevel === "blocked" || stats.warningLevel === "critical"
                  ? "bg-rose-600"
                  : stats.warningLevel === "warn"
                  ? "bg-amber-500"
                  : "bg-emerald-600"
              }`}
              style={{ width: `${dailyPct}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            1 giờ: {stats.sent1h}/{stats.hourlyLimit} · 1 phút: {stats.sent1m}/{stats.perMinuteLimit}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setPage(1);
            setFilter("queued");
          }}
          className="text-left rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3 text-xs transition hover:bg-sky-100/60"
        >
          <div className="font-semibold text-slate-700">Đang chờ gửi</div>
          <div className="mt-1 text-xl font-extrabold text-sky-800">
            {stats.queuedTotal}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Giao dịch ưu tiên chờ: {stats.pendingHighCount}
          </div>
        </button>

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
            setFilter("permanent");
          }}
          className="text-left rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs transition hover:bg-amber-100/60"
        >
          <div className="font-semibold text-slate-700">
            Lỗi tạm / Vĩnh viễn
          </div>
          <div className="mt-1 text-xl font-extrabold text-amber-800">
            {stats.failed24h}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Tổng lỗi cũ: {stats.failedTotal ?? 0} · Dừng vĩnh viễn: {stats.permanentFailTotal}
          </div>
        </button>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "unsent", label: `Cần xử lý (${stats.unsentTotal})` },
              { key: "queued", label: `Chờ gửi (${stats.queuedTotal})` },
              { key: "quota", label: `Hạn mức (${stats.quotaTotal})` },
              { key: "permanent", label: `Lỗi vĩnh viễn (${stats.permanentFailTotal})` },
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
            placeholder="Tìm Gmail, MSV, tiêu đề, lỗi..."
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
              <th className="px-3 py-2.5 whitespace-nowrap">Loại / Ưu tiên</th>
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
                      <div className="flex flex-col items-start gap-0.5">
                        <div className="font-mono font-semibold text-slate-900">
                          {displayUser}
                          {displayName ? (
                            <span className="ml-1 font-sans font-normal text-slate-600">
                              {" "}· {displayName}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-500 whitespace-nowrap">
                          {displayEmail}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                      <div className="flex flex-col items-start gap-1">
                        <div>{EVENT_TYPE_LABELS[row.eventType] || row.eventType}</div>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            row.priority === "HIGH"
                              ? "bg-indigo-50 text-indigo-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {" "}
                          {row.priority === "HIGH" ? "Giao dịch (ưu tiên)" : "Thông báo"}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {row.status === "PERMANENT_FAILURE" && row.permanentFailureAt && (
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          Phát hiện:{" "}
                          {new Date(row.permanentFailureAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}
                        </div>
                      )}
                      {row.emailChangedSinceFailure && row.currentUserEmail && (
                        <div className="mt-0.5 text-[10px] font-semibold text-emerald-700">
                          Đã cập nhật Gmail mới
                        </div>
                      )}
                      {row.retryCount > 0 && row.status !== "SENT" && row.status !== "PERMANENT_FAILURE" && (
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          Đã thử: {row.retryCount} lần
                          {row.nextRetryAt
                            ? ` · Thử lại sau ${new Date(row.nextRetryAt).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })}`
                            : ""}
                        </div>
                      )}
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
                      ) : row.alreadySentCredentials && row.status !== "SENT" ? (
                        <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">
                          Đã gửi bù
                        </span>
                      ) : row.hasPermanentEmailFailure && !row.emailChangedSinceFailure ? (
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
                          Sửa Gmail trước
                        </span>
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
