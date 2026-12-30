"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialOrderStatus, SupportMessageStatus, SupportTopic } from "@prisma/client";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  Headset,
  Loader2,
  MessageSquare,
  Receipt,
  Send,
  ShoppingBag,
  StickyNote,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  formatClassDisplayName,
  formatMaterialPriceVnd,
  MATERIAL_ORDER_STATUS_META,
} from "@/lib/class-materials";
import { resolveZaloChatHref } from "@/lib/cskh";
import {
  dispatchNotificationSummary,
  type LiveWorkCounts,
} from "@/lib/notification-sync";
import {
  maskContact,
  maskDisplayName,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { AnimatedSelect } from "./AnimatedSelect";
import { BillPreviewModal, type BillPreviewTarget } from "./BillPreviewModal";
import { BuyerContactBadges } from "./BuyerContactBadges";
import { PaginationBar } from "./PaginationBar";
import {
  FeedbackItemRow,
  FeedbackManageClient,
} from "./FeedbackManageClient";
import { useToast } from "./ToastProvider";

export interface AdminMaterialOrderRow {
  id: string;
  orderCode: string;
  orderType?: string;
  classId: string;
  classCode: string;
  className: string;
  extraClassId?: string | null;
  extraClassCode?: string | null;
  extraClassName?: string | null;
  buyerName: string;
  buyerContact: string;
  studentCode: string | null;
  note: string | null;
  amountVnd: number | null;
  paymentConfirmed: boolean;
  hasBill?: boolean;
  billUrl?: string | null;
  enrolledAt: string | null;
  status: MaterialOrderStatus;
  approvalStatus?: "PENDING" | "APPROVED" | "REJECTED";
  rejectionReason?: string | null;
  createdAt: string;
  matchedStudent: {
    id: string;
    username: string;
    fullName: string;
    status: string;
    alreadyInClass: boolean;
  } | null;
  attachedStaffAccount?: {
    username: string;
    fullName: string;
    role: string;
  } | null;
}

export interface AdminSupportTicketRow {
  id: string;
  ticketCode: string;
  topic: SupportTopic;
  senderName: string;
  senderContact: string;
  studentCode: string | null;
  message: string;
  channel: string;
  status: SupportMessageStatus;
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
  classInfo: { id: string; code: string; name: string } | null;
  replierName: string | null;
}

const TOPIC_META: Record<SupportTopic, { label: string; cls: string }> = {
  CLASS_PURCHASE: {
    label: "Mua lớp / Tài liệu",
    cls: "bg-amber-100 text-amber-900",
  },
  ACCOUNT_HELP: {
    label: "Hỗ trợ TK / Lớp",
    cls: "bg-blue-100 text-blue-800",
  },
  GENERAL: {
    label: "CSKH khác",
    cls: "bg-slate-100 text-slate-700",
  },
};

const SUPPORT_STATUS_META: Record<
  SupportMessageStatus,
  { label: string; cls: string }
> = {
  NEW: { label: "Mới", cls: "bg-rose-100 text-rose-800" },
  REPLIED: { label: "Đã phản hồi", cls: "bg-blue-100 text-blue-800" },
  RESOLVED: { label: "Đã xử lý xong", cls: "bg-emerald-100 text-emerald-800" },
};

export function AdminSupportHubClient({
  initialOrders,
  initialTickets,
  initialReports,
  exactCounts,
  classes,
  zaloPhone,
  initialTab,
  initialFeedbackStatus = "",
  initialSearch = "",
  highlightOrderCode = "",
  highlightTicketCode = "",
  highlightReportId = null,
}: {
  initialOrders: AdminMaterialOrderRow[];
  initialTickets: AdminSupportTicketRow[];
  initialReports: FeedbackItemRow[];
  exactCounts?: {
    pendingOrders: number;
    newTickets: number;
    newReports: number;
  };
  classes: Array<{ id: string; code: string; name: string }>;
  zaloPhone: string;
  initialTab?: "orders" | "tickets" | "feedback";
  initialFeedbackStatus?: string;
  initialSearch?: string;
  highlightOrderCode?: string;
  highlightTicketCode?: string;
  highlightReportId?: string | null;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask();

  const isPendingApprovalOrder = (o: AdminMaterialOrderRow) =>
    o.approvalStatus === "PENDING" &&
    (o.status === "PENDING" || o.status === "CONFIRMED") &&
    !(
      o.orderType !== "EXTRA_ATTEMPTS" &&
      Boolean(o.matchedStudent?.alreadyInClass)
    );

  const initialPendingOrdersCount = initialOrders.filter(
    isPendingApprovalOrder
  ).length;
  const initialNewTicketsCount = initialTickets.filter(
    (t) => t.status === "NEW"
  ).length;
  const initialNewReportsCount = initialReports.filter(
    (r) => r.status === "NEW"
  ).length;
  const serverPendingOrdersCount =
    exactCounts?.pendingOrders ?? initialPendingOrdersCount;
  const serverNewTicketsCount =
    exactCounts?.newTickets ?? initialNewTicketsCount;
  const serverNewReportsCount =
    exactCounts?.newReports ?? initialNewReportsCount;

  const [syncedExactKey, setSyncedExactKey] = useState(
    `${serverPendingOrdersCount}:${serverNewTicketsCount}:${serverNewReportsCount}`
  );
  const [liveCounts, setLiveCounts] = useState({
    pendingOrders: serverPendingOrdersCount,
    newSupport: serverNewTicketsCount,
    newFeedback: serverNewReportsCount,
  });
  const nextExactKey = `${serverPendingOrdersCount}:${serverNewTicketsCount}:${serverNewReportsCount}`;
  if (syncedExactKey !== nextExactKey) {
    setSyncedExactKey(nextExactKey);
    setLiveCounts({
      pendingOrders: serverPendingOrdersCount,
      newSupport: serverNewTicketsCount,
      newFeedback: serverNewReportsCount,
    });
  }

  useEffect(() => {
    const onNotifUpdated = (event: Event) => {
      const wc = (
        event as CustomEvent<{ workCounts?: Partial<LiveWorkCounts> }>
      )?.detail?.workCounts;
      if (!wc) return;
      setLiveCounts((prev) => ({
        pendingOrders:
          typeof wc.pendingOrders === "number"
            ? wc.pendingOrders
            : prev.pendingOrders,
        newSupport:
          typeof wc.newSupport === "number" ? wc.newSupport : prev.newSupport,
        newFeedback:
          typeof wc.newFeedback === "number"
            ? wc.newFeedback
            : prev.newFeedback,
      }));
    };
    window.addEventListener("fbu-notifications-updated", onNotifUpdated);
    return () => {
      window.removeEventListener("fbu-notifications-updated", onNotifUpdated);
    };
  }, []);

  const [syncedInitialTab, setSyncedInitialTab] = useState(initialTab);
  const [activeTab, setActiveTab] = useState<"orders" | "tickets" | "feedback">(
    initialTab
      ? initialTab
      : serverPendingOrdersCount > 0
      ? "orders"
      : serverNewTicketsCount > 0
      ? "tickets"
      : serverNewReportsCount > 0
      ? "feedback"
      : "orders"
  );
  if (syncedInitialTab !== initialTab) {
    setSyncedInitialTab(initialTab);
    if (initialTab) setActiveTab(initialTab);
  }

  // Orders state
  const [syncedOrdersProp, setSyncedOrdersProp] = useState(initialOrders);
  const [orders, setOrders] = useState<AdminMaterialOrderRow[]>(initialOrders);
  if (syncedOrdersProp !== initialOrders) {
    setSyncedOrdersProp(initialOrders);
    setOrders(initialOrders);
  }
  const normalizedHighlightOrderCode = highlightOrderCode.trim().toUpperCase();
  const normalizedHighlightTicketCode = highlightTicketCode.trim().toUpperCase();
  const [orderSearch, setOrderSearch] = useState(
    highlightOrderCode || (initialTab === "orders" ? initialSearch : "")
  );
  const [orderClassFilter, setOrderClassFilter] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [orderPage, setOrderPage] = useState(1);
  const [previewBill, setPreviewBill] = useState<BillPreviewTarget | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [contactDrafts, setContactDrafts] = useState<
    Record<string, { phone: string; email: string }>
  >({});

  // Tickets state
  const [syncedTicketsProp, setSyncedTicketsProp] = useState(initialTickets);
  const [tickets, setTickets] = useState<AdminSupportTicketRow[]>(initialTickets);
  if (syncedTicketsProp !== initialTickets) {
    setSyncedTicketsProp(initialTickets);
    setTickets(initialTickets);
  }
  const [ticketSearch, setTicketSearch] = useState(
    highlightTicketCode || (initialTab === "tickets" ? initialSearch : "")
  );
  const [ticketStatusFilter, setTicketStatusFilter] = useState("");
  const [ticketPage, setTicketPage] = useState(1);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);

  const HUB_PAGE_SIZE = 20;

  const pendingOrdersCount = liveCounts.pendingOrders;
  const newTicketsCount = liveCounts.newSupport;
  const newReportsCount = liveCounts.newFeedback;

  const zaloDigits = resolveZaloChatHref(zaloPhone).digits;

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (
        orderClassFilter &&
        o.classId !== orderClassFilter &&
        o.extraClassId !== orderClassFilter
      ) {
        return false;
      }
      if (orderStatusFilter && o.status !== orderStatusFilter) return false;
      if (q) {
        const hay = `${o.orderCode} ${o.buyerName} ${o.studentCode || ""} ${o.classCode} ${o.extraClassCode || ""} ${o.buyerContact}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, orderClassFilter, orderStatusFilter, orderSearch]);

  const filteredTickets = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return tickets.filter((t) => {
      if (ticketStatusFilter && t.status !== ticketStatusFilter) return false;
      if (q) {
        const hay = `${t.ticketCode} ${t.senderName} ${t.studentCode || ""} ${t.senderContact} ${t.classInfo?.code || ""} ${t.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, ticketStatusFilter, ticketSearch]);

  useEffect(() => {
    if (activeTab === "orders" && normalizedHighlightOrderCode) {
      const timer = window.setTimeout(() => {
        document
          .getElementById(`admin-order-${normalizedHighlightOrderCode}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
      return () => window.clearTimeout(timer);
    }
    if (activeTab === "tickets" && normalizedHighlightTicketCode) {
      const timer = window.setTimeout(() => {
        document
          .getElementById(`admin-ticket-${normalizedHighlightTicketCode}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
      return () => window.clearTimeout(timer);
    }
  }, [activeTab, normalizedHighlightOrderCode, normalizedHighlightTicketCode]);

  const orderTotalPages = Math.max(
    1,
    Math.ceil(filteredOrders.length / HUB_PAGE_SIZE)
  );
  const safeOrderPage = Math.min(orderPage, orderTotalPages);
  const visibleOrders = filteredOrders.slice(
    (safeOrderPage - 1) * HUB_PAGE_SIZE,
    safeOrderPage * HUB_PAGE_SIZE
  );

  const ticketTotalPages = Math.max(
    1,
    Math.ceil(filteredTickets.length / HUB_PAGE_SIZE)
  );
  const safeTicketPage = Math.min(ticketPage, ticketTotalPages);
  const visibleTickets = filteredTickets.slice(
    (safeTicketPage - 1) * HUB_PAGE_SIZE,
    safeTicketPage * HUB_PAGE_SIZE
  );

  async function handleOrderAction(
    order: AdminMaterialOrderRow,
    action: "approve_and_enroll" | "confirm" | "cancel"
  ) {
    if (busyOrderId) return;
    setBusyOrderId(order.id);
    try {
      const res = await fetch(
        `/api/teacher/classes/${order.classId}/material-orders`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: order.id, action }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể xử lý đơn mua lớp.", "err");
        return;
      }

      setOrders((prev) =>
        prev.map((row) => {
          if (row.id === order.id) {
            return {
              ...row,
              status: data.order.status,
              approvalStatus: data.order.approvalStatus ?? row.approvalStatus,
              rejectionReason:
                data.order.rejectionReason !== undefined
                  ? data.order.rejectionReason
                  : row.rejectionReason,
              paymentConfirmed: Boolean(data.order.paymentConfirmed),
              enrolledAt: data.order.enrolledAt ?? row.enrolledAt,
              matchedStudent: data.enrolledStudent
                ? {
                    id: data.enrolledStudent.id,
                    username: data.enrolledStudent.username,
                    fullName: data.enrolledStudent.fullName,
                    status: "ACTIVE",
                    alreadyInClass: true,
                  }
                : row.matchedStudent,
            };
          }
          if (
            data.enrolledStudent &&
            row.matchedStudent &&
            row.classId === order.classId &&
            (row.extraClassId ?? null) === (order.extraClassId ?? null) &&
            row.matchedStudent.id === data.enrolledStudent.id &&
            !row.matchedStudent.alreadyInClass
          ) {
            return {
              ...row,
              matchedStudent: {
                ...row.matchedStudent,
                alreadyInClass: true,
              },
            };
          }
          return row;
        })
      );
      if (data?.bellSummary) {
        dispatchNotificationSummary(data.bellSummary);
      } else if (isPendingApprovalOrder(order)) {
        setLiveCounts((prev) => ({
          ...prev,
          pendingOrders: Math.max(0, prev.pendingOrders - 1),
        }));
      }
      showToast(data.message || "Đã cập nhật đơn mua lớp.", "ok");
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setBusyOrderId(null);
    }
  }


  async function handleUpdateBuyerContact(order: AdminMaterialOrderRow) {
    if (busyOrderId) return;
    const draft = contactDrafts[order.id] ?? { phone: "", email: "" };
    if (!draft.phone.trim() && !draft.email.trim()) {
      showToast("Nhập số điện thoại hoặc Gmail của khách trước đã.", "err");
      return;
    }
    setBusyOrderId(order.id);
    try {
      const res = await fetch(
        `/api/teacher/classes/${order.classId}/material-orders`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: order.id,
            action: "update_buyer_contact",
            buyerPhone: draft.phone.trim() || null,
            buyerEmail: draft.email.trim() || null,
          }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không bổ sung được liên hệ khách.", "err");
        return;
      }
      setOrders((prev) =>
        prev.map((row) =>
          row.id === order.id
            ? {
                ...row,
                buyerContact: data.order.buyerContact,
                attachedStaffAccount: null,
              }
            : row
        )
      );
      showToast(data.message || "Đã bổ sung liên hệ khách.", "ok");
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleUpdateTicket(
    ticket: AdminSupportTicketRow,
    status: SupportMessageStatus
  ) {
    if (busyTicketId) return;
    setBusyTicketId(ticket.id);
    try {
      const reply = (replyDrafts[ticket.id] ?? ticket.adminReply ?? "").trim();
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: ticket.id,
          status,
          adminReply: reply || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể cập nhật tin nhắn CSKH.", "err");
        return;
      }

      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                status: data.ticket.status,
                adminReply: data.ticket.adminReply,
                repliedAt: data.ticket.repliedAt,
              }
            : t
        )
      );
      if (data?.bellSummary) {
        dispatchNotificationSummary(data.bellSummary);
      } else if (ticket.status === "NEW" && data.ticket.status !== "NEW") {
        setLiveCounts((prev) => ({
          ...prev,
          newSupport: Math.max(0, prev.newSupport - 1),
        }));
      } else if (ticket.status !== "NEW" && data.ticket.status === "NEW") {
        setLiveCounts((prev) => ({
          ...prev,
          newSupport: prev.newSupport + 1,
        }));
      }
      showToast(data.message || "Đã cập nhật tin nhắn CSKH.", "ok");
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setBusyTicketId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Thanh chuyển 3 mục tập trung + nút che thông tin cá nhân */}
      <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs lg:flex-row lg:items-center">
        <div className="grid flex-1 grid-cols-1 gap-1.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            className={`inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              activeTab === "orders"
                ? "bg-amber-600 text-white shadow-xs"
                : "bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <ShoppingBag className="h-4 w-4 shrink-0" />
            <span className="truncate">Đơn mua lớp &amp; Duyệt vào lớp</span>
            {pendingOrdersCount > 0 && (
              <span
                className={`inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                  activeTab === "orders"
                    ? "bg-white/25 text-white"
                    : "fbu-count-badge"
                }`}
              >
                {pendingOrdersCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("tickets")}
            className={`inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              activeTab === "tickets"
                ? "bg-blue-700 text-white shadow-xs"
                : "bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Headset className="h-4 w-4 shrink-0" />
            <span className="truncate">Tin nhắn CSKH</span>
            {newTicketsCount > 0 && (
              <span
                className={`inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                  activeTab === "tickets"
                    ? "bg-white/25 text-white"
                    : "fbu-count-badge"
                }`}
              >
                {newTicketsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("feedback")}
            className={`inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              activeTab === "feedback"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <MessageSquare className="h-4 w-4 shrink-0" />
            <span className="truncate">Góp ý &amp; Báo lỗi câu hỏi</span>
            {newReportsCount > 0 && (
              <span
                className={`inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                  activeTab === "feedback"
                    ? "bg-white/25 text-white"
                    : "fbu-count-badge"
                }`}
              >
                {newReportsCount}
              </span>
            )}
          </button>
        </div>

        <span
          aria-hidden="true"
          className="hidden h-7 w-px shrink-0 bg-slate-200 lg:block"
        />

        <AdminPiiMaskToggle className="min-h-[40px] w-full justify-center px-3.5 py-2 lg:w-auto lg:shrink-0" />
      </div>

      {/* TAB 1: ĐƠN MUA LỚP & DUYỆT TỰ ĐỘNG VÀO LỚP */}
      {activeTab === "orders" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <AnimatedSelect
                ariaLabel="Lọc đơn theo lớp học phần"
                size="sm"
                value={orderClassFilter}
                onChange={(v) => {
                  setOrderClassFilter(v);
                  setOrderPage(1);
                }}
                className="min-w-[175px] max-w-full"
                options={[
                  { value: "", label: "Tất cả lớp học phần" },
                  ...classes.map((c) => ({
                    value: c.id,
                    label: `${c.code} — ${c.name}`,
                  })),
                ]}
              />

              <AnimatedSelect
                ariaLabel="Lọc đơn theo trạng thái"
                size="sm"
                value={orderStatusFilter}
                onChange={(v) => {
                  setOrderStatusFilter(v);
                  setOrderPage(1);
                }}
                className="min-w-[175px]"
                options={[
                  { value: "", label: "Tất cả trạng thái" },
                  { value: "PENDING", label: "Chờ xác nhận" },
                  { value: "CONFIRMED", label: "Đã xác nhận / Đã gửi" },
                  { value: "CANCELLED", label: "Đã hủy" },
                ]}
              />
              <input
                type="text"
                data-testid="admin-orders-search-input"
                value={orderSearch}
                onChange={(e) => {
                  setOrderSearch(e.target.value);
                  setOrderPage(1);
                }}
                placeholder="Tìm mã đơn, MSV, tên, lớp..."
                className="min-h-[36px] w-full sm:w-56 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600"
              />
            </div>

            <span className="text-xs text-slate-500">
              Zalo CSKH:{" "}
              <strong className="font-mono text-blue-700">{zaloDigits}</strong>
            </span>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Chưa có đơn mua lớp hoặc tài liệu nào.
            </div>
          ) : (
            <div className="space-y-3">
              {visibleOrders.map((order) => {
                const stMeta = MATERIAL_ORDER_STATUS_META[order.status];
                const busy = busyOrderId === order.id;
                const hasStaffAttachment = Boolean(order.attachedStaffAccount);
                const isApprovedOrEnrolled =
                  order.status === "CONFIRMED" &&
                  order.approvalStatus !== "PENDING" &&
                  order.approvalStatus !== "REJECTED" &&
                  (order.approvalStatus === "APPROVED" ||
                    Boolean(order.enrolledAt) ||
                    (order.orderType !== "EXTRA_ATTEMPTS" &&
                      Boolean(order.matchedStudent?.alreadyInClass)));
                const isEnrolledNonExtra =
                  order.orderType !== "EXTRA_ATTEMPTS" &&
                  Boolean(order.matchedStudent?.alreadyInClass);
                const canApproveOrder =
                  !isApprovedOrEnrolled &&
                  !isEnrolledNonExtra &&
                  order.status !== "CANCELLED" &&
                  order.approvalStatus !== "REJECTED" &&
                  (order.status === "PENDING" ||
                    (order.status === "CONFIRMED" &&
                      order.approvalStatus === "PENDING"));
                const showGrantAccountBtn =
                  order.status === "CONFIRMED" &&
                  order.approvalStatus !== "PENDING" &&
                  order.approvalStatus !== "REJECTED" &&
                  Boolean(order.enrolledAt) &&
                  !order.studentCode &&
                  !order.attachedStaffAccount;
                const showConfirmOnlyBtn =
                  order.status === "PENDING" && canApproveOrder;
                const showCancelBtn = order.status === "PENDING";
                const hasActions =
                  canApproveOrder ||
                  showGrantAccountBtn ||
                  showConfirmOnlyBtn ||
                  showCancelBtn;
                const showContactForm =
                  !order.matchedStudent && order.status !== "CANCELLED";
                const hasFooterDetails =
                  Boolean(order.rejectionReason) ||
                  Boolean(order.note) ||
                  showContactForm;
                const fullClassName = `${formatClassDisplayName(
                  order.className,
                  order.classCode
                )}${
                  order.extraClassName
                    ? ` + ${formatClassDisplayName(
                        order.extraClassName,
                        order.extraClassCode
                      )}`
                    : ""
                }`;
                const createdAtLabel = new Date(
                  order.createdAt
                ).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                });
                const isFreePrice = order.amountVnd === 0;
                const isPaidPrice =
                  typeof order.amountVnd === "number" && order.amountVnd > 0;

                return (
                  <div
                    key={order.id}
                    id={`admin-order-${order.orderCode.toUpperCase()}`}
                    data-order-code={order.orderCode.toUpperCase()}
                    className={`overflow-hidden rounded-2xl border bg-white shadow-xs scroll-mt-24 ${
                      normalizedHighlightOrderCode &&
                      order.orderCode.toUpperCase() === normalizedHighlightOrderCode
                        ? "fbu-notif-highlight border-blue-400"
                        : "border-slate-200"
                    }`}
                  >
                    {/* Dải tiêu đề: mã đơn & lớp bên trái · học phí, trạng thái & thời gian bên phải */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="whitespace-nowrap font-mono text-[13px] font-extrabold tracking-wide text-blue-700">
                          {order.orderCode}
                        </span>
                        <span className="whitespace-nowrap rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-800">
                          {order.classCode}
                          {order.extraClassCode ? ` + ${order.extraClassCode}` : ""}
                        </span>
                        <span
                          title={fullClassName}
                          className="max-w-[260px] truncate text-xs font-medium text-slate-600"
                        >
                          {fullClassName}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                        <span
                          className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                            isPaidPrice
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : isFreePrice
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          {formatMaterialPriceVnd(order.amountVnd)}
                        </span>
                        <span
                          className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            hasStaffAttachment
                              ? "border-rose-300 bg-rose-50 text-rose-800"
                              : stMeta.badgeCls
                          }`}
                        >
                          {hasStaffAttachment
                            ? order.paymentConfirmed && (order.amountVnd ?? 0) > 0
                              ? "Đã thanh toán — Cần chủ web xử lý thủ công"
                              : "Cần chủ web xử lý thủ công"
                            : stMeta.label}
                        </span>
                        {order.approvalStatus === "REJECTED" && (
                          <span className="whitespace-nowrap rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                            {order.paymentConfirmed && (order.amountVnd ?? 0) > 0
                              ? "Từ chối mở lớp — Giữ đơn hoàn/đổi"
                              : "Đã từ chối"}
                          </span>
                        )}
                        {order.paymentConfirmed &&
                          (order.amountVnd ?? 0) > 0 &&
                          order.status !== "CANCELLED" &&
                          order.approvalStatus !== "REJECTED" && (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              Đã báo chuyển khoản
                            </span>
                          )}
                        {order.hasBill && order.billUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewBill({
                                orderCode: order.orderCode,
                                buyerName: masked
                                  ? maskDisplayName(order.buyerName)
                                  : order.buyerName,
                                billUrl: order.billUrl!,
                              })
                            }
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
                          >
                            <Receipt className="h-3 w-3 shrink-0" />
                            <span>Xem ảnh bill</span>
                          </button>
                        )}
                        {isApprovedOrEnrolled && !hasStaffAttachment && (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                            <UserCheck className="h-3 w-3 shrink-0" />
                            Đã duyệt vào lớp
                          </span>
                        )}
                        {hasStaffAttachment && (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                            Chưa tạo ghi danh SV
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium tabular-nums text-slate-500 lg:ml-1 lg:border-l lg:border-slate-200 lg:pl-2.5">
                          <Clock className="h-3 w-3 shrink-0 text-slate-400" />
                          {createdAtLabel}
                        </span>
                      </div>
                    </div>

                    {/* Nội dung chia 2 cột cân đối: Người đặt & liên hệ | Tài khoản hệ thống */}
                    <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2 md:gap-0 md:divide-x md:divide-slate-100">
                      <div className="min-w-0 space-y-2 md:pr-5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Thông tin người đặt
                        </div>
                        <BuyerContactBadges
                          buyerName={order.buyerName}
                          buyerContact={order.buyerContact}
                          studentCode={order.studentCode}
                          maskPii={masked}
                          layout="stacked"
                        />
                      </div>

                      <div className="min-w-0 space-y-2 border-t border-slate-100 pt-3 md:border-t-0 md:pt-0 md:pl-5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Tài khoản đối chiếu
                        </div>

                        {order.matchedStudent ? (
                          <div className="space-y-2 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-bold text-slate-900">
                                <GraduationCap className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                                <span className="truncate">
                                  {masked
                                    ? maskDisplayName(order.matchedStudent.fullName)
                                    : order.matchedStudent.fullName}
                                </span>
                              </span>
                              <span className="shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                {masked
                                  ? maskStudentCode(order.matchedStudent.username)
                                  : order.matchedStudent.username}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                  order.matchedStudent.status === "ACTIVE"
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : order.matchedStudent.status === "PENDING"
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : "border-rose-200 bg-rose-50 text-rose-800"
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    order.matchedStudent.status === "ACTIVE"
                                      ? "bg-emerald-500"
                                      : order.matchedStudent.status === "PENDING"
                                      ? "bg-amber-500"
                                      : "bg-rose-500"
                                  }`}
                                />
                                Trạng thái TK:{" "}
                                {order.matchedStudent.status === "ACTIVE"
                                  ? "Hoạt động"
                                  : order.matchedStudent.status === "PENDING"
                                  ? "Chờ duyệt"
                                  : "Đã khóa"}
                              </span>

                              <span
                                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                  order.matchedStudent.alreadyInClass
                                    ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                                    : "border-slate-200 bg-slate-50 text-slate-600"
                                }`}
                              >
                                {order.matchedStudent.alreadyInClass ? (
                                  <CheckCircle2 className="h-3 w-3 shrink-0 text-indigo-600" />
                                ) : null}
                                {order.matchedStudent.alreadyInClass
                                  ? "Đã ở trong lớp"
                                  : "Chưa vào lớp này"}
                              </span>
                            </div>
                          </div>
                        ) : order.attachedStaffAccount ? (
                          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-rose-800">
                            Cần chủ web xử lý thủ công: đơn đang gắn nhầm tài khoản{" "}
                            {order.attachedStaffAccount.role === "TEACHER"
                              ? "giảng viên"
                              : "quản trị"}{" "}
                            {masked
                              ? maskDisplayName(order.attachedStaffAccount.fullName)
                              : order.attachedStaffAccount.fullName}{" "}
                            (
                            {masked
                              ? maskStudentCode(order.attachedStaffAccount.username)
                              : order.attachedStaffAccount.username}
                            ), chưa tạo ghi danh sinh viên. Không tự sửa/hủy đơn; vui lòng đối chiếu SĐT/Gmail thật của khách để xử lý thủ công.
                          </div>
                        ) : (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                            {order.studentCode
                              ? `Chưa tìm thấy tài khoản sinh viên có MSV ${
                                  masked
                                    ? maskStudentCode(order.studentCode)
                                    : order.studentCode
                                } trên web.`
                              : order.status === "CONFIRMED"
                              ? "Đơn đã xác nhận thanh toán nhưng khách chưa có tài khoản. Bấm “Cấp tài khoản cho khách” để hệ thống tự tạo tài khoản từ SĐT/Gmail và gửi mật khẩu tạm."
                              : "Khách chưa có tài khoản (khi bấm duyệt, hệ thống tự tạo tài khoản từ SĐT/Gmail của khách và gửi mật khẩu tạm)."}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Lý do từ chối / Ghi chú / Bổ sung liên hệ khách */}
                    {hasFooterDetails && (
                      <div className="space-y-2 border-t border-slate-100 bg-slate-50/40 px-4 py-2.5">
                        {order.rejectionReason && (
                          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                            <span>
                              Lý do từ chối:{" "}
                              {masked
                                ? maskPiiInText(order.rejectionReason)
                                : order.rejectionReason}
                            </span>
                          </div>
                        )}

                        {order.note && (
                          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                            <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>
                              Ghi chú:{" "}
                              {masked ? maskPiiInText(order.note) : order.note}
                            </span>
                          </div>
                        )}

                        {showContactForm && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <input
                              value={contactDrafts[order.id]?.phone ?? ""}
                              onChange={(e) =>
                                setContactDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: {
                                    phone: e.target.value,
                                    email: prev[order.id]?.email ?? "",
                                  },
                                }))
                              }
                              placeholder="SĐT khách (10 số)"
                              inputMode="tel"
                              className="min-w-[150px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-amber-500"
                            />
                            <input
                              value={contactDrafts[order.id]?.email ?? ""}
                              onChange={(e) =>
                                setContactDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: {
                                    phone: prev[order.id]?.phone ?? "",
                                    email: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Gmail khách"
                              inputMode="email"
                              className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-amber-500"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleUpdateBuyerContact(order)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : null}
                              <span>Bổ sung liên hệ khách</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Thanh nút xử lý — chỉ hiện khi đơn còn thao tác */}
                    {hasActions && (
                      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-white px-4 py-3">
                        {showCancelBtn && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleOrderAction(order, "cancel")
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Hủy</span>
                          </button>
                        )}
                        {showConfirmOnlyBtn && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleOrderAction(order, "confirm")
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Chỉ xác nhận</span>
                          </button>
                        )}
                        {showGrantAccountBtn && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleOrderAction(order, "approve_and_enroll")
                            }
                            title="Đơn đã xác nhận thanh toán nhưng chưa có tài khoản: hệ thống tự tạo tài khoản từ SĐT/Gmail của khách, mở lớp và gửi mật khẩu tạm qua Gmail"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-amber-700 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
                            )}
                            <span>Cấp tài khoản cho khách</span>
                          </button>
                        )}
                        {canApproveOrder && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleOrderAction(order, "approve_and_enroll")
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
                            )}
                            <span>Xác nhận CK &amp; Duyệt vào lớp</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <PaginationBar
                page={safeOrderPage}
                totalPages={orderTotalPages}
                totalItems={filteredOrders.length}
                pageSize={HUB_PAGE_SIZE}
                itemLabel="đơn hàng"
                onPageChange={(next) => {
                  setOrderPage(next);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            </div>
          )}
        </section>
      )}

      {/* TAB 2: TIN NHẮN CSKH */}
      {activeTab === "tickets" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <AnimatedSelect
              ariaLabel="Lọc tin nhắn CSKH theo trạng thái"
              size="sm"
              value={ticketStatusFilter}
              onChange={(v) => {
                setTicketStatusFilter(v);
                setTicketPage(1);
              }}
              className="min-w-[175px]"
              options={[
                { value: "", label: "Tất cả trạng thái" },
                { value: "NEW", label: "Mới" },
                { value: "REPLIED", label: "Đã phản hồi" },
                { value: "RESOLVED", label: "Đã xử lý xong" },
              ]}
            />
            <input
              type="text"
              data-testid="admin-tickets-search-input"
              value={ticketSearch}
              onChange={(e) => {
                setTicketSearch(e.target.value);
                setTicketPage(1);
              }}
              placeholder="Tìm mã phiếu CSKH, tên, MSV..."
              className="min-h-[36px] w-full sm:w-64 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600"
            />
          </div>

          {filteredTickets.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 space-y-1.5">
              <p className="font-semibold text-slate-800">
                Chưa có tin nhắn nào gửi qua form CSKH trực tiếp trên web.
              </p>
              <p className="text-xs text-slate-500">
                Tin nhắn khách gửi từ nút <strong>CSKH → Nhắn tin ngay</strong> trên trang chủ sẽ xuất hiện tại đây (khách bấm mở trực tiếp Messenger/Zalo cá nhân sẽ nhắn ngoài nền tảng đó).
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleTickets.map((t) => {
                const topicMeta = TOPIC_META[t.topic];
                const stMeta = SUPPORT_STATUS_META[t.status];
                const busy = busyTicketId === t.id;
                const draftReply = replyDrafts[t.id] ?? t.adminReply ?? "";

                return (
                  <div
                    key={t.id}
                    id={`admin-ticket-${t.ticketCode.toUpperCase()}`}
                    data-ticket-code={t.ticketCode.toUpperCase()}
                    className={`rounded-2xl border bg-white p-4 shadow-xs space-y-3 scroll-mt-24 ${
                      normalizedHighlightTicketCode &&
                      t.ticketCode.toUpperCase() === normalizedHighlightTicketCode
                        ? "fbu-notif-highlight border-blue-400"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-blue-700">
                          {t.ticketCode}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-bold ${topicMeta.cls}`}
                        >
                          {topicMeta.label}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-bold ${stMeta.cls}`}
                        >
                          {stMeta.label}
                        </span>
                        {t.classInfo && (
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono font-bold text-blue-800 border border-blue-200">
                            {t.classInfo.code}
                          </span>
                        )}
                      </div>
                      <span className="text-slate-400">
                        {new Date(t.createdAt).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}
                      </span>
                    </div>

                    <div className="text-xs text-slate-700">
                      Người gửi:{" "}
                      <strong className="text-slate-900">
                        {masked ? maskDisplayName(t.senderName) : t.senderName}
                      </strong>
                      {t.studentCode && (
                        <span className="ml-1 font-mono text-slate-600">
                          ({masked ? maskStudentCode(t.studentCode) : t.studentCode})
                        </span>
                      )}{" "}
                      · Liên hệ:{" "}
                      <strong className="text-slate-900">
                        {masked ? maskContact(t.senderContact) : t.senderContact}
                      </strong>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 whitespace-pre-line">
                      {masked ? maskPiiInText(t.message) : t.message}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={draftReply}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [t.id]: e.target.value,
                          }))
                        }
                        placeholder="Ghi chú xử lý / nội dung đã phản hồi cho khách..."
                        className="min-w-[220px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUpdateTicket(t, "REPLIED")}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Đã phản hồi</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUpdateTicket(t, "RESOLVED")}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Xử lý xong</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              <PaginationBar
                page={safeTicketPage}
                totalPages={ticketTotalPages}
                totalItems={filteredTickets.length}
                pageSize={HUB_PAGE_SIZE}
                itemLabel="tin nhắn CSKH"
                onPageChange={(next) => {
                  setTicketPage(next);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            </div>
          )}
        </section>
      )}

      {/* TAB 3: GÓP Ý & BÁO LỖI CÂU HỎI HIỆN CÓ */}
      {activeTab === "feedback" && (
        <FeedbackManageClient
          initialReports={initialReports}
          canModerate={true}
          highlightReportId={highlightReportId}
          initialStatusFilter={highlightReportId ? "" : initialFeedbackStatus}
          initialSearch={initialTab === "feedback" ? initialSearch : ""}
          hideMaskToggle={true}
        />
      )}

      <BillPreviewModal
        target={previewBill}
        onClose={() => setPreviewBill(null)}
      />
    </div>
  );
}
