"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bell,
  BookOpenCheck,
  Check,
  CheckCheck,
  CheckCircle2,
  Coins,
  Crown,
  ExternalLink,
  KeyRound,
  Lock,
  Megaphone,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  NOTIFICATION_CATEGORY_LABELS,
  type NotificationCategoryKey,
} from "@/lib/notification-links";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";

export interface ArchiveNotificationRow {
  id: string;
  announcementId?: string;
  source: "PERSONAL" | "ANNOUNCEMENT";
  type: string;
  category: Exclude<NotificationCategoryKey, "ALL">;
  title: string;
  message: string;
  note: string | null;
  amountCoins: number | null;
  targetUrl: string | null;
  ctaLabel?: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  canDelete: boolean;
  priority?: "NORMAL" | "IMPORTANT" | "URGENT";
  requireAck?: boolean;
  ackedAt?: string | null;
}

const PAGE_SIZE = 20;

// Ghi nhớ tức thì trạng thái đã đọc / đã xóa trong phiên hiện tại để khi bấm nút Back
// trình duyệt (Next.js Router Cache) quay lại /notifications không bị hiển thị trạng thái cũ (0 API thừa).
const sessionReadAtById = new Map<string, string>();
const sessionDeletedIdSet = new Set<string>();
let sessionReadAllAtIso: string | null = null;

function formatDateTimeVi(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function getCategoryVisual(
  category: Exclude<NotificationCategoryKey, "ALL">
) {
  switch (category) {
    case "REGISTER_PENDING":
      return {
        icon: <UserPlus className="h-4 w-4" />,
        box: "border-amber-200 bg-amber-50 text-amber-700",
        pill: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "LOCK_LIFECYCLE":
      return {
        icon: <ShieldAlert className="h-4 w-4" />,
        box: "border-rose-200 bg-rose-50 text-rose-600",
        pill: "border-rose-200 bg-rose-50 text-rose-700",
      };
    case "PASSWORD_RESET":
      return {
        icon: <KeyRound className="h-4 w-4" />,
        box: "border-blue-200 bg-blue-50 text-blue-700",
        pill: "border-blue-200 bg-blue-50 text-blue-800",
      };
    case "LEARNING_RESOURCE":
      return {
        icon: <BookOpenCheck className="h-4 w-4" />,
        box: "border-amber-200 bg-amber-50 text-amber-700",
        pill: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "FEEDBACK_CSKH":
      return {
        icon: <MessageSquare className="h-4 w-4" />,
        box: "border-indigo-200 bg-indigo-50 text-indigo-700",
        pill: "border-indigo-200 bg-indigo-50 text-indigo-800",
      };
    case "ORDER_CLASS":
      return {
        icon: <ShoppingBag className="h-4 w-4" />,
        box: "border-emerald-200 bg-emerald-50 text-emerald-700",
        pill: "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
    case "PREMIUM_COINS":
      return {
        icon: <Crown className="h-4 w-4" />,
        box: "border-amber-200 bg-amber-50 text-amber-600",
        pill: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "ANNOUNCEMENT":
      return {
        icon: <Megaphone className="h-4 w-4" />,
        box: "border-blue-200 bg-blue-50 text-blue-700",
        pill: "border-blue-200 bg-blue-50 text-blue-800",
      };
    default:
      return {
        icon: <Bell className="h-4 w-4" />,
        box: "border-slate-200 bg-slate-50 text-slate-700",
        pill: "border-slate-200 bg-slate-100 text-slate-700",
      };
  }
}

export function AllNotificationsClient({
  initialItems,
}: {
  initialItems: ArchiveNotificationRow[];
  userRole: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [localReadAt, setLocalReadAt] = useState<Record<string, string>>(() =>
    Object.fromEntries(sessionReadAtById.entries())
  );
  const [localDeletedIds, setLocalDeletedIds] = useState<string[]>(() =>
    Array.from(sessionDeletedIdSet)
  );
  const [localReadAllAt, setLocalReadAllAt] = useState<string | null>(
    () => sessionReadAllAtIso
  );

  const items = useMemo<ArchiveNotificationRow[]>(() => {
    const deletedSet = new Set(localDeletedIds);
    const readAllCutoff = localReadAllAt
      ? new Date(localReadAllAt).getTime()
      : 0;
    return initialItems
      .filter((row) => !deletedSet.has(row.id))
      .map((row) => {
        if (row.isRead) return row;
        const readIso = localReadAt[row.id];
        if (readIso) {
          return {
            ...row,
            isRead: true,
            readAt: row.readAt || readIso,
            ackedAt:
              row.source === "ANNOUNCEMENT" && row.requireAck
                ? row.ackedAt || readIso
                : row.ackedAt,
          };
        }
        if (
          localReadAllAt &&
          row.source === "PERSONAL" &&
          new Date(row.createdAt).getTime() <= readAllCutoff
        ) {
          return { ...row, isRead: true, readAt: row.readAt || localReadAllAt };
        }
        return row;
      });
  }, [initialItems, localDeletedIds, localReadAllAt, localReadAt]);

  useEffect(() => {
    const onDismissed = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>)?.detail?.id;
      if (!id) return;
      const nowIso = new Date().toISOString();
      sessionReadAtById.set(id, nowIso);
      setLocalReadAt((prev) => (prev[id] ? prev : { ...prev, [id]: nowIso }));
    };
    const onReadAll = () => {
      const nowIso = new Date().toISOString();
      sessionReadAllAtIso = nowIso;
      setLocalReadAllAt(nowIso);
    };
    window.addEventListener("fbu-notification-dismissed", onDismissed);
    window.addEventListener("fbu-notification-read-all", onReadAll);
    return () => {
      window.removeEventListener("fbu-notification-dismissed", onDismissed);
      window.removeEventListener("fbu-notification-read-all", onReadAll);
    };
  }, []);
  const [search, setSearch] = useState("");
  const [readFilter, setReadFilter] = useState<"ALL" | "UNREAD" | "READ">("ALL");
  const [categoryFilter, setCategoryFilter] =
    useState<NotificationCategoryKey>("ALL");
  const [sortOrder, setSortOrder] = useState<"NEWEST" | "OLDEST">("NEWEST");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<ArchiveNotificationRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const unreadPersonalCount = useMemo(
    () => items.filter((i) => i.source === "PERSONAL" && !i.isRead).length,
    [items]
  );
  const totalUnreadCount = useMemo(
    () => items.filter((i) => !i.isRead).length,
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (readFilter === "UNREAD" && item.isRead) return false;
      if (readFilter === "READ" && !item.isRead) return false;
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.message} ${item.note || ""} ${
          NOTIFICATION_CATEGORY_LABELS[item.category]
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const diff =
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return sortOrder === "NEWEST" ? diff : -diff;
    });
  }, [categoryFilter, items, readFilter, search, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const markItemRead = async (item: ArchiveNotificationRow) => {
    if (item.isRead) return;
    const nowIso = new Date().toISOString();

    if (item.source === "PERSONAL") {
      sessionReadAtById.set(item.id, nowIso);
      setLocalReadAt((prev) => ({ ...prev, [item.id]: nowIso }));
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-notification-dismissed", {
            detail: { id: item.id },
          })
        );
      }
      await fetch(`/api/notifications/${encodeURIComponent(item.id)}/dismiss`, {
        method: "PATCH",
        credentials: "same-origin",
        keepalive: true,
      }).catch(() => null);
      return;
    }

    if (item.announcementId) {
      sessionReadAtById.set(item.id, nowIso);
      setLocalReadAt((prev) => ({ ...prev, [item.id]: nowIso }));
      await fetch(
        `/api/announcements/${encodeURIComponent(item.announcementId)}/read`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          keepalive: true,
          body: JSON.stringify({ ack: Boolean(item.requireAck) }),
        }
      ).catch(() => null);
    }
  };

  async function handleOpenDetail(item: ArchiveNotificationRow) {
    setBusyId(item.id);
    try {
      await markItemRead(item);
      if (item.targetUrl) {
        if (/^https?:\/\//i.test(item.targetUrl)) {
          window.open(item.targetUrl, "_blank", "noopener,noreferrer");
        } else {
          router.push(item.targetUrl);
        }
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadPersonalCount === 0) return;
    setMarkingAll(true);
    const nowIso = new Date().toISOString();
    try {
      const res = await fetch("/api/notifications/read-all", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!res.ok) {
        showToast("Không thể đánh dấu đã đọc lúc này.", "err");
        return;
      }
      sessionReadAllAtIso = nowIso;
      setLocalReadAllAt(nowIso);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fbu-notification-read-all"));
      }
      showToast(
        "Đã đánh dấu toàn bộ thông báo là đã đọc (không xóa thông báo nào).",
        "ok"
      );
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteItem || deleting) return;
    setDeleting(true);
    const target = confirmDeleteItem;
    try {
      const res = await fetch(
        `/api/notifications/${encodeURIComponent(target.id)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data?.error || "Không thể xóa thông báo.", "err");
        return;
      }
      sessionDeletedIdSet.add(target.id);
      setLocalDeletedIds((prev) =>
        prev.includes(target.id) ? prev : [...prev, target.id]
      );
      if (!target.isRead && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-notification-dismissed", {
            detail: { id: target.id },
          })
        );
      }
      setConfirmDeleteItem(null);
      showToast("Đã xóa thông báo khỏi danh sách.", "ok");
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa thông báo.", "err");
    } finally {
      setDeleting(false);
    }
  }

  const hasFilters =
    search.trim() !== "" ||
    readFilter !== "ALL" ||
    categoryFilter !== "ALL" ||
    sortOrder !== "NEWEST";

  return (
    <div data-testid="all-notifications-page" className="space-y-4 sm:space-y-5">
      {/* Đầu trang */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
              <Bell className="h-6 w-6 shrink-0 text-blue-700" />
              <span>Tất cả thông báo</span>
            </h1>
            <span
              data-testid="all-notifications-total-badge"
              className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums"
            >
              {items.length} thông báo
            </span>
            {totalUnreadCount > 0 && (
              <span
                data-testid="all-notifications-unread-badge"
                className="fbu-count-badge rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums"
              >
                {totalUnreadCount} chưa đọc
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 sm:text-sm">
            Lưu đầy đủ thông báo mới &amp; cũ của tài khoản. Bấm <strong>Xem chi tiết</strong> chỉ đánh dấu đã đọc — thông báo vẫn được lưu tại đây cho đến khi bạn tự bấm nút <strong>Xóa</strong>.
          </p>
        </div>

        {unreadPersonalCount > 0 && (
          <button
            type="button"
            disabled={markingAll}
            data-testid="notifications-mark-all-read-btn"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800 transition hover:bg-blue-100 disabled:opacity-60"
          >
            <CheckCheck className="h-4 w-4 shrink-0" />
            <span>
              {markingAll
                ? "Đang cập nhật..."
                : `Đánh dấu đã đọc hết (${unreadPersonalCount})`}
            </span>
          </button>
        )}
      </div>

      {/* Bộ lọc & Tìm kiếm (0 API call khi lọc trên kho đã tải) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              data-testid="notifications-search-input"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tên, MSV, mã đơn, mã phiếu CSKH, tên lớp..."
              className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 sm:text-sm"
            />
            {search && (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {(
              [
                { value: "ALL" as const, label: "Tất cả" },
                { value: "UNREAD" as const, label: "Chưa đọc" },
                { value: "READ" as const, label: "Đã đọc" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                data-testid={`notifications-filter-read-${opt.value}`}
                onClick={() => {
                  setReadFilter(opt.value);
                  setPage(1);
                }}
                className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  readFilter === opt.value
                    ? "border-blue-700 bg-blue-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lọc theo loại thông báo"
              data-testid="notifications-category-select"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as NotificationCategoryKey);
                setPage(1);
              }}
              className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
            >
              {(
                Object.keys(
                  NOTIFICATION_CATEGORY_LABELS
                ) as NotificationCategoryKey[]
              ).map((key) => (
                <option key={key} value={key}>
                  {NOTIFICATION_CATEGORY_LABELS[key]}
                </option>
              ))}
            </select>

            <select
              aria-label="Sắp xếp theo thời gian"
              data-testid="notifications-sort-select"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as "NEWEST" | "OLDEST");
                setPage(1);
              }}
              className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
            >
              <option value="NEWEST">Mới nhất trước</option>
              <option value="OLDEST">Cũ nhất trước</option>
            </select>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setReadFilter("ALL");
                setCategoryFilter("ALL");
                setSortOrder("NEWEST");
                setPage(1);
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>
      </section>

      {/* Danh sách thông báo */}
      {paged.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
          <p className="text-sm font-bold text-slate-700">
            {items.length === 0
              ? "Tài khoản của bạn chưa có thông báo nào."
              : "Không tìm thấy thông báo nào phù hợp với bộ lọc."}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {paged.map((item) => {
            const vis = getCategoryVisual(item.category);
            return (
              <article
                key={item.id}
                data-testid={`archive-notif-${item.id}`}
                data-notif-read={item.isRead ? "true" : "false"}
                className={`rounded-2xl border p-3.5 sm:p-4 transition shadow-2xs ${
                  item.isRead
                    ? "border-slate-200 bg-white"
                    : "border-blue-300 bg-blue-50/35 ring-1 ring-blue-100"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${vis.box}`}
                  >
                    {vis.icon}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${vis.pill}`}
                      >
                        {NOTIFICATION_CATEGORY_LABELS[item.category]}
                      </span>
                      {!item.isRead ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-700 px-2 py-0.5 text-[10.5px] font-bold text-white">
                          <span className="h-1.5 w-1.5 rounded-full bg-white" />
                          Chưa đọc
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                          <Check className="h-3 w-3 text-emerald-600" />
                          Đã đọc
                        </span>
                      )}
                      {typeof item.amountCoins === "number" &&
                        item.amountCoins > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                            <Coins className="h-3 w-3 text-amber-600" />+
                            {item.amountCoins.toLocaleString("vi-VN")} Xu
                          </span>
                        )}
                      <span className="ml-auto text-[11px] text-slate-500">
                        {formatDateTimeVi(item.createdAt)}
                      </span>
                    </div>

                    <h2
                      className={`text-sm leading-snug break-words ${
                        item.isRead
                          ? "font-bold text-slate-800"
                          : "font-extrabold text-slate-950"
                      }`}
                    >
                      {item.title}
                    </h2>

                    <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-line break-words sm:text-[13px]">
                      {item.message}
                    </p>

                    {item.note && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 whitespace-pre-line break-words">
                        {item.note}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.targetUrl && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            data-testid={`archive-notif-open-${item.id}`}
                            onClick={() => void handleOpenDetail(item)}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-blue-800 active:scale-[0.98] disabled:opacity-60"
                          >
                            <span>{item.ctaLabel || "Xem chi tiết"}</span>
                            {/^https?:\/\//i.test(item.targetUrl) ? (
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                            )}
                          </button>
                        )}

                        {!item.isRead && (
                          <button
                            type="button"
                            data-testid={`archive-notif-mark-read-${item.id}`}
                            onClick={() => void markItemRead(item)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Đánh dấu đã đọc</span>
                          </button>
                        )}
                      </div>

                      {item.canDelete && (
                        <button
                          type="button"
                          data-testid={`archive-notif-delete-${item.id}`}
                          onClick={() => setConfirmDeleteItem(item)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <PaginationBar
          page={safePage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          itemLabel="thông báo"
          onPageChange={setPage}
        />
      )}

      {/* Hộp xác nhận xóa thông báo riêng biệt */}
      {confirmDeleteItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa thông báo"
          data-testid="notif-delete-confirm-modal"
          onClick={() => !deleting && setConfirmDeleteItem(null)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                <Lock className="h-5 w-5" />
              </span>
              <div className="min-w-0 space-y-1">
                <h3 className="text-base font-extrabold text-slate-900">
                  Xóa thông báo này?
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Thông báo <strong>“{confirmDeleteItem.title}”</strong> sẽ bị xóa khỏi danh sách thông báo của tài khoản bạn và không thể khôi phục.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteItem(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                data-testid="notif-delete-confirm-btn"
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deleting ? "Đang xóa..." : "Xác nhận xóa"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
