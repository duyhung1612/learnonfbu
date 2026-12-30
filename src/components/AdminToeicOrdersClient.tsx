"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  Pencil,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import {
  EMAIL_STATUS_META,
  SEPAY_INBOX_STATUS_META,
  TOEIC_STATUS_META,
} from "@/lib/toeic-order-shared";
import {
  maskDisplayName,
  maskEmail,
  maskPhone,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { dispatchNotificationSummary } from "@/lib/notification-sync";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";

interface ToeicOrderRow {
  id: string;
  orderId: string;
  orderCode: string;
  orderStatus: string;
  approvalStatus: string;
  paymentConfirmed: boolean;
  expectedAmountVnd: number | null;
  sheetRow: number | null;
  formSubmittedAt: string | null;
  fullName: string;
  studentCode: string;
  email: string;
  phone: string | null;
  major: string;
  studentClassName: string | null;
  registrationConfirmed?: boolean;
  billUrls?: string[];
  toeicStatus: string;
  accountAction: string | null;
  matchedTxId: string | null;
  matchedBankRef: string | null;
  paidAmountVnd: number | null;
  paidAt: string | null;
  enrolledAt: string | null;
  paymentEmailStatus: string | null;
  paymentEmailSentAt: string | null;
  paymentEmailError: string | null;
  resultEmailStatus: string | null;
  resultEmailSentAt: string | null;
  resultEmailError: string | null;
  lastError: string | null;
  rawSheetStatus: string | null;
  formResubmitCount: number;
  linkedUsername: string | null;
  linkedUserStatus: string | null;
  canResetAndResendCredentials: boolean;
  createdAt: string;
}

interface InboxTxRow {
  id: string;
  gatewayTxId: string;
  bankReferenceCode: string | null;
  transferAmount: number;
  orderCodeToken: string | null;
  studentCodeHint: string | null;
  transferContent: string | null;
  transactionDate: string | null;
  gateway: string | null;
  status: string;
  matchedOrderCode: string | null;
  note: string | null;
  reconciledAt: string | null;
  createdAt: string;
}

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    });
  } catch {
    return iso;
  }
}

export function AdminToeicOrdersClient({
  initialQuery = "",
  highlightOrderCode = "",
}: {
  initialQuery?: string;
  highlightOrderCode?: string;
} = {}) {
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask({ defaultMasked: true });
  const normalizedHighlightOrder = highlightOrderCode.trim().toUpperCase();

  const [tab, setTab] = useState<"orders" | "inbox">("orders");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [debouncedQ, setDebouncedQ] = useState(initialQuery.trim());
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [stats, setStats] = useState({
    totalOrders: 0,
    waitingPayment: 0,
    enrolledTotal: 0,
    errorsCount: 0,
    emailFailedCount: 0,
    unmatchedInboxCount: 0,
  });
  const [orders, setOrders] = useState<ToeicOrderRow[]>([]);
  const [inbox, setInbox] = useState<InboxTxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editingEmailOrderId, setEditingEmailOrderId] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => {
      setPage(1);
      setDebouncedQ(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const sp = new URLSearchParams({
        status: statusFilter,
        page: String(page),
        pageSize: "25",
      });
      if (debouncedQ) sp.set("q", debouncedQ);
      const res = await fetch(`/api/admin/toeic-orders?${sp.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không tải được danh sách đơn TOEIC.", "err");
        return;
      }
      if (data.stats) setStats(data.stats);
      if (Array.isArray(data.orders)) setOrders(data.orders);
      if (Array.isArray(data.inbox)) setInbox(data.inbox);
      if (data.pagination) {
        setPage(data.pagination.page || 1);
        setTotalPages(data.pagination.totalPages || 1);
        setTotalCount(data.pagination.totalCount || 0);
      }
    } catch {
      showToast("Lỗi kết nối máy chủ khi tải đơn TOEIC.", "err");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page, debouncedQ, showToast]);

  useEffect(() => {
    let cancelled = false;
    const sp = new URLSearchParams({
      status: statusFilter,
      page: String(page),
      pageSize: "25",
    });
    if (debouncedQ) sp.set("q", debouncedQ);
    fetch(`/api/admin/toeic-orders?${sp.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          showToast(data?.error || "Không tải được danh sách đơn TOEIC.", "err");
          return;
        }
        if (data.stats) setStats(data.stats);
        if (Array.isArray(data.orders)) setOrders(data.orders);
        if (Array.isArray(data.inbox)) setInbox(data.inbox);
        if (data.pagination) {
          setPage(data.pagination.page || 1);
          setTotalPages(data.pagination.totalPages || 1);
          setTotalCount(data.pagination.totalCount || 0);
        }
      })
      .catch(() => {
        if (!cancelled) showToast("Lỗi kết nối máy chủ khi tải đơn TOEIC.", "err");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statusFilter, page, debouncedQ, showToast]);

  async function handleManualApprove(order: ToeicOrderRow) {
    if (busyKey) return;
    const confirmed = window.confirm(
      `Xác nhận duyệt tay 1 chạm đơn TOEIC ${order.orderCode}?\nChỉ bấm khi bạn đã kiểm tra tiền vào 30.000đ trên sao kê ngân hàng/SePay.`
    );
    if (!confirmed) return;

    setBusyKey(`approve:${order.id}`);
    try {
      const res = await fetch("/api/admin/toeic-orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_manual",
          orderId: order.orderId,
          manualNote: "Admin duyệt tay 1 chạm từ trang Đơn TOEIC",
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không duyệt tay được đơn TOEIC.", "err");
        return;
      }
      showToast(data?.message || "Đã duyệt tay đơn TOEIC thành công.", "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await loadData();
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResendEmail(
    order: ToeicOrderRow,
    kind: "payment" | "result"
  ) {
    if (busyKey) return;
    setBusyKey(`resend:${kind}:${order.id}`);
    try {
      const res = await fetch("/api/admin/toeic-orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "resend_email",
          orderId: order.orderId,
          kind,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Gửi lại Gmail thất bại.", "err");
        await loadData();
        return;
      }
      showToast(data?.message || "Đã gửi lại Gmail.", "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await loadData();
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveEmail(order: ToeicOrderRow) {
    if (busyKey) return;
    setBusyKey(`email:${order.id}`);
    try {
      const res = await fetch("/api/admin/toeic-orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_email",
          orderId: order.orderId,
          newEmail: emailDraft.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không cập nhật được Gmail.", "err");
        return;
      }
      showToast(data?.message || "Đã cập nhật Gmail.", "ok");
      dispatchNotificationSummary(data?.bellSummary);
      setEditingEmailOrderId(null);
      setEmailDraft("");
      await loadData();
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDismissInbox(tx: InboxTxRow) {
    if (busyKey) return;
    setBusyKey(`dismiss:${tx.id}`);
    try {
      const res = await fetch("/api/admin/toeic-orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "dismiss_inbox_tx",
          inboxId: tx.id,
          note: "Admin xác nhận bỏ qua / đã xử lý ngoài.",
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không cập nhật được giao dịch.", "err");
        return;
      }
      showToast(data?.message || "Đã đánh dấu bỏ qua.", "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await loadData();
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/feedback?tab=orders"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại Đơn mua lớp thường</span>
          </Link>
          <Link
            href="/tra-cuu-don"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Trang tra cứu đơn công khai</span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <AdminPiiMaskToggle className="min-h-[38px] px-3 py-1.5" />
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Thẻ tổng quan */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500">Tổng đơn TOEIC</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {stats.totalOrders}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-2xs">
          <div className="text-[11px] font-semibold text-amber-800">Chờ thanh toán</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-amber-900">
            {stats.waitingPayment}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-2xs">
          <div className="text-[11px] font-semibold text-emerald-800">Đã vào lớp</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-900">
            {stats.enrolledTotal}
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-2xs">
          <div className="text-[11px] font-semibold text-rose-800">Lỗi / Cần đối soát</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-rose-900">
            {stats.errorsCount}
          </div>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-2xs col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold text-indigo-800">
            GD SePay chưa khớp
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-indigo-900">
            {stats.unmatchedInboxCount}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setTab("orders")}
          className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === "orders"
              ? "bg-blue-700 text-white shadow-xs"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Danh sách đơn TOEIC (30.000đ)</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("inbox")}
          className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === "inbox"
              ? "bg-amber-600 text-white shadow-xs"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          <span>Giao dịch SePay chưa khớp / đến sớm</span>
          {stats.unmatchedInboxCount > 0 && (
            <span className="rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-extrabold">
              {stats.unmatchedInboxCount}
            </span>
          )}
        </button>
      </div>

      {tab === "orders" && (
        <section className="space-y-4">
          <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm mã đơn FBUT, MSV, Gmail, mã GD SePay..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: "ALL", label: "Tất cả" },
                { key: "WAITING_PAYMENT", label: "Chờ TT" },
                { key: "ENROLLED", label: "Đã vào lớp" },
                { key: "ERRORS", label: "Lỗi / Gmail / Sai tiền" },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(item.key);
                    setPage(1);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    statusFilter === item.key
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
              <span>Đang tải đơn TOEIC...</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Chưa có đơn TOEIC nào khớp bộ lọc.
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => {
                const st = TOEIC_STATUS_META[ord.toeicStatus] ?? {
                  label: ord.toeicStatus,
                  shortLabel: ord.toeicStatus,
                  badgeCls: "border-slate-300 bg-slate-100 text-slate-700",
                };
                const payMailMeta = ord.paymentEmailStatus
                  ? EMAIL_STATUS_META[ord.paymentEmailStatus] ?? {
                      label: ord.paymentEmailStatus,
                      badgeCls: "border-slate-200 bg-slate-100 text-slate-700",
                    }
                  : null;
                const resMailMeta = ord.resultEmailStatus
                  ? EMAIL_STATUS_META[ord.resultEmailStatus] ?? {
                      label: ord.resultEmailStatus,
                      badgeCls: "border-slate-200 bg-slate-100 text-slate-700",
                    }
                  : null;
                const canApproveManual =
                  ord.orderStatus !== "CANCELLED" &&
                  ord.toeicStatus !== "ENROLLED_NEW_ACCOUNT" &&
                  ord.toeicStatus !== "ENROLLED_EXISTING_ACCOUNT" &&
                  ord.toeicStatus !== "ALREADY_ENROLLED_COMPLETED" &&
                  ord.toeicStatus !== "EMAIL_FAILED";
                const isEditingEmail = editingEmailOrderId === ord.id;

                return (
                  <article
                    key={ord.id}
                    id={`toeic-order-${ord.orderCode.toUpperCase()}`}
                    className={`overflow-hidden rounded-2xl border bg-white shadow-2xs scroll-mt-24 ${
                      normalizedHighlightOrder &&
                      ord.orderCode.toUpperCase() === normalizedHighlightOrder
                        ? "fbu-notif-highlight border-blue-400"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-blue-700">
                          {ord.orderCode}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${st.badgeCls}`}
                        >
                          {st.label}
                        </span>
                        {ord.formResubmitCount > 0 && (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Gửi lại Form: {ord.formResubmitCount} lần
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        <span>
                          Điền Form:{" "}
                          <strong className="text-slate-700">
                            {ord.formSubmittedAt || fmtTime(ord.createdAt)}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-slate-100">
                      {/* Cột 1: Sinh viên (mặc định che thông tin) */}
                      <div className="space-y-1.5 text-xs lg:pr-4">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Sinh viên
                        </div>
                        <div className="font-bold text-slate-900">
                          {masked ? maskDisplayName(ord.fullName) : ord.fullName}
                        </div>
                        <div className="text-slate-700">
                          MSV:{" "}
                          <span className="font-mono font-bold">
                            {masked
                              ? maskStudentCode(ord.studentCode)
                              : ord.studentCode}
                          </span>
                        </div>
                        <div className="text-slate-700 break-all">
                          Gmail:{" "}
                          <span className="font-semibold text-blue-800">
                            {masked ? maskEmail(ord.email) : ord.email}
                          </span>
                        </div>
                        {ord.phone && (
                          <div className="text-slate-700">
                            SĐT:{" "}
                            <span className="font-mono">
                              {masked ? maskPhone(ord.phone) : ord.phone}
                            </span>
                          </div>
                        )}
                        <div className="text-slate-600">
                          Ngành/Lớp: {ord.major}
                          {ord.studentClassName ? ` · ${ord.studentClassName}` : ""}
                        </div>
                      </div>

                      {/* Cột 2: Thanh toán & SePay */}
                      <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs lg:border-t-0 lg:pt-0 lg:px-4">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Thanh toán &amp; SePay
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500">Học phí:</span>
                          <strong className="tabular-nums text-slate-900">
                            {typeof ord.expectedAmountVnd === "number"
                              ? `${ord.expectedAmountVnd.toLocaleString("vi-VN")}đ`
                              : "30.000đ"}
                          </strong>
                          {ord.paymentConfirmed ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              Đã xác nhận tiền
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Chưa xác nhận
                            </span>
                          )}
                        </div>
                        <div className="text-slate-700 break-all">
                          Mã GD SePay:{" "}
                          <span className="font-mono font-semibold">
                            {ord.matchedTxId || "—"}
                          </span>
                        </div>
                        {ord.matchedBankRef && (
                          <div className="text-slate-700 break-all">
                            Mã tham chiếu NH:{" "}
                            <span className="font-mono">{ord.matchedBankRef}</span>
                          </div>
                        )}
                        {ord.paidAmountVnd !== null && (
                          <div className="text-slate-700">
                            Số tiền nhận:{" "}
                            <strong
                              className={
                                ord.paidAmountVnd === 30000
                                  ? "text-emerald-700"
                                  : "text-red-700"
                              }
                            >
                              {ord.paidAmountVnd.toLocaleString("vi-VN")}đ
                            </strong>
                            {ord.paidAt ? ` (${fmtTime(ord.paidAt)})` : ""}
                          </div>
                        )}
                        <div className="text-slate-700">
                          Thời gian vào lớp:{" "}
                          <strong className="text-slate-900">
                            {fmtTime(ord.enrolledAt)}
                          </strong>
                        </div>
                        <div className="pt-0.5 space-y-1">
                          <div className="text-slate-500">
                            Ảnh bill từ Form{" "}
                            <span className="text-[10px] text-slate-400">
                              (chỉ đối soát — không tự duyệt)
                            </span>
                            :
                          </div>
                          {ord.billUrls && ord.billUrls.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {ord.billUrls.map((url, idx) => (
                                <a
                                  key={url}
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
                                >
                                  <span>
                                    {ord.billUrls!.length === 1
                                      ? "Xem ảnh bill"
                                      : `Xem ảnh bill #${idx + 1}`}
                                  </span>
                                  <span aria-hidden="true">↗</span>
                                </a>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">Không đính kèm</span>
                          )}
                        </div>
                      </div>

                      {/* Cột 3: Trạng thái gửi Gmail & thao tác dự phòng */}
                      <div className="space-y-2 border-t border-slate-100 pt-3 text-xs lg:border-t-0 lg:pt-0 lg:pl-4">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Trạng thái gửi Gmail
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-slate-500">Thư QR/TT:</span>
                          {payMailMeta ? (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${payMailMeta.badgeCls}`}
                            >
                              {payMailMeta.label}
                            </span>
                          ) : (
                            <span className="text-slate-400">Chưa gửi</span>
                          )}
                        </div>
                        {ord.paymentEmailError && (
                          <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                            Lỗi thư TT: {ord.paymentEmailError}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-slate-500">Thư vào lớp:</span>
                          {resMailMeta ? (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${resMailMeta.badgeCls}`}
                            >
                              {resMailMeta.label}
                            </span>
                          ) : (
                            <span className="text-slate-400">Chưa gửi</span>
                          )}
                        </div>
                        {ord.resultEmailError && (
                          <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                            Lỗi thư vào lớp: {ord.resultEmailError}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {canApproveManual && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleManualApprove(ord)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                            >
                              {busyKey === `approve:${ord.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <UserCheck className="h-3 w-3" />
                              )}
                              <span>Duyệt tay 1 chạm</span>
                            </button>
                          )}

                          {ord.toeicStatus === "WAITING_PAYMENT" && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleResendEmail(ord, "payment")}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-blue-800 hover:bg-blue-100 disabled:opacity-60"
                            >
                              <Send className="h-3 w-3" />
                              <span>Gửi lại thư QR</span>
                            </button>
                          )}

                          {ord.linkedUsername && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleResendEmail(ord, "result")}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-60"
                            >
                              <Mail className="h-3 w-3" />
                              <span>
                                {ord.canResetAndResendCredentials
                                  ? "Cấp MK mới & gửi Gmail"
                                  : "Gửi lại thư vào lớp"}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setEditingEmailOrderId(isEditingEmail ? null : ord.id);
                              setEmailDraft(ord.email);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Sửa Gmail</span>
                          </button>
                        </div>

                        {isEditingEmail && (
                          <div className="flex items-center gap-1.5 pt-1">
                            <input
                              type="email"
                              value={emailDraft}
                              onChange={(e) => setEmailDraft(e.target.value)}
                              placeholder="Gmail mới..."
                              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] outline-none focus:border-blue-600"
                            />
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleSaveEmail(ord)}
                              className="rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800 disabled:opacity-60"
                            >
                              Lưu
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingEmailOrderId(null)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {ord.lastError && (
                      <div className="border-t border-amber-200 bg-amber-50/80 px-4 py-2 text-[11px] font-medium text-amber-950">
                        Ghi chú / Lỗi đối soát: {ord.lastError}
                      </div>
                    )}
                  </article>
                );
              })}

              <PaginationBar
                page={page}
                totalPages={totalPages}
                totalItems={totalCount}
                pageSize={25}
                itemLabel="đơn TOEIC"
                onPageChange={(nextPage) => setPage(nextPage)}
              />
            </div>
          )}
        </section>
      )}

      {tab === "inbox" && (
        <section className="space-y-3">
          {inbox.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Chưa có giao dịch SePay nào trong sổ đối soát.
            </div>
          ) : (
            inbox.map((tx) => {
              const st = SEPAY_INBOX_STATUS_META[tx.status] ?? {
                label: tx.status,
                badgeCls: "border-slate-300 bg-slate-100 text-slate-700",
              };
              const isResolved =
                tx.status === "MATCHED_TOEIC" ||
                tx.status === "MATCHED_REGULAR" ||
                tx.status === "IGNORED_MANUAL";
              return (
                <div
                  key={tx.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {tx.gatewayTxId}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${st.badgeCls}`}
                      >
                        {st.label}
                      </span>
                      <span
                        className={`font-bold tabular-nums ${
                          tx.transferAmount === 30000
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }`}
                      >
                        {tx.transferAmount.toLocaleString("vi-VN")}đ
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {tx.transactionDate || fmtTime(tx.createdAt)}
                    </span>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-2 text-slate-700">
                    <div>
                      Mã đơn tìm được:{" "}
                      <strong className="font-mono">
                        {tx.orderCodeToken || tx.matchedOrderCode || "—"}
                      </strong>
                    </div>
                    <div>
                      Gợi ý MSV:{" "}
                      <strong className="font-mono">
                        {tx.studentCodeHint
                          ? masked
                            ? maskStudentCode(tx.studentCodeHint)
                            : tx.studentCodeHint
                          : "—"}
                      </strong>
                    </div>
                    <div className="sm:col-span-2 break-words">
                      Nội dung CK: {tx.transferContent || "—"}
                    </div>
                    {tx.bankReferenceCode && (
                      <div className="sm:col-span-2 font-mono text-[11px] text-slate-500">
                        Ref NH: {tx.bankReferenceCode}
                      </div>
                    )}
                    {tx.note && (
                      <div className="sm:col-span-2 text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        {tx.note}
                      </div>
                    )}
                  </div>
                  {!isResolved && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleDismissInbox(tx)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Đánh dấu đã kiểm tra / bỏ qua
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
