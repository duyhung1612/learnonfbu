"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bell,
  BookOpenCheck,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Coins,
  Crown,
  ExternalLink,
  Headphones,
  KeyRound,
  Lock,
  Megaphone,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  NOTIFICATION_CATEGORY_LABELS,
  type NotificationCategoryKey,
} from "@/lib/notification-links";
import type {
  BellActionItem,
  UnifiedNavBadgeSummary,
} from "@/lib/bell-notifications";
import type {
  PendingWorkDetailItem,
  PendingWorkItemKind,
} from "@/lib/all-notifications-server";
import { dispatchAnnouncementRead } from "@/lib/notification-sync";
import { useAnnouncementBadges } from "./AnnouncementCenter";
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
  countedInBell: boolean;
  syncBadgeMode: "STANDARD" | "PENDING_WORK" | "LOG_ONLY";
  feedbackReportId?: string;
}

const HISTORY_PAGE_SIZE = 20;
const WORK_PAGE_SIZE = 10;

interface UserSessionNotifState {
  readAtById: Map<string, string>;
  deletedIds: Set<string>;
  seenFeedbackReportIds: Set<string>;
  readAllAtIso: string | null;
}

// Ghi nhớ tức thì trạng thái đã đọc / đã xóa theo từng userId trong phiên hiện tại
// để khi bấm Back trình duyệt (Next.js Router Cache) quay lại /notifications không bị hiển thị trạng thái cũ (0 API thừa).
const sessionStateByUser = new Map<string, UserSessionNotifState>();

function getUserSessionState(userId: string): UserSessionNotifState {
  let state = sessionStateByUser.get(userId);
  if (!state) {
    state = {
      readAtById: new Map<string, string>(),
      deletedIds: new Set<string>(),
      seenFeedbackReportIds: new Set<string>(),
      readAllAtIso: null,
    };
    sessionStateByUser.set(userId, state);
  }
  return state;
}

const PENDING_WORK_KIND_LABELS: Record<PendingWorkItemKind, string> = {
  PENDING_ORDERS: "Đơn vào lớp",
  PENDING_ENROLLMENTS: "Yêu cầu vào lớp",
  PENDING_USERS: "Tài khoản chờ duyệt",
  NEW_FEEDBACK: "Góp ý & báo lỗi",
  NEW_SUPPORT: "CSKH mới",
  PENDING_PASSWORD_RESETS: "Quên mật khẩu",
  TOEIC_ISSUES: "Đơn TOEIC",
  STUDENT_PENDING_ENROLLMENTS: "Yêu cầu vào lớp",
  DUE_REVIEW: "Câu cần ôn tập",
  FEEDBACK_REPLY: "Phản hồi góp ý",
  PROFILE_CHECK: "Xác nhận hồ sơ",
};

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

function getPendingWorkVisual(kind: PendingWorkItemKind) {
  switch (kind) {
    case "PENDING_ORDERS":
      return {
        icon: <ShoppingBag className="h-4 w-4" />,
        box: "border-amber-200 bg-amber-50 text-amber-700",
        pill: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "PENDING_ENROLLMENTS":
    case "STUDENT_PENDING_ENROLLMENTS":
      return {
        icon: <UserPlus className="h-4 w-4" />,
        box: "border-indigo-200 bg-indigo-50 text-indigo-700",
        pill: "border-indigo-200 bg-indigo-50 text-indigo-800",
      };
    case "PENDING_USERS":
      return {
        icon: <Users className="h-4 w-4" />,
        box: "border-amber-200 bg-amber-50 text-amber-700",
        pill: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "NEW_FEEDBACK":
    case "FEEDBACK_REPLY":
      return {
        icon: <MessageSquare className="h-4 w-4" />,
        box: "border-rose-200 bg-rose-50 text-rose-600",
        pill: "border-rose-200 bg-rose-50 text-rose-700",
      };
    case "NEW_SUPPORT":
      return {
        icon: <Headphones className="h-4 w-4" />,
        box: "border-blue-200 bg-blue-50 text-blue-700",
        pill: "border-blue-200 bg-blue-50 text-blue-800",
      };
    case "PENDING_PASSWORD_RESETS":
      return {
        icon: <KeyRound className="h-4 w-4" />,
        box: "border-rose-200 bg-rose-50 text-rose-600",
        pill: "border-rose-200 bg-rose-50 text-rose-700",
      };
    case "TOEIC_ISSUES":
      return {
        icon: <Clock className="h-4 w-4" />,
        box: "border-rose-200 bg-rose-50 text-rose-600",
        pill: "border-rose-200 bg-rose-50 text-rose-700",
      };
    case "DUE_REVIEW":
      return {
        icon: <RotateCcw className="h-4 w-4" />,
        box: "border-indigo-200 bg-indigo-50 text-indigo-700",
        pill: "border-indigo-200 bg-indigo-50 text-indigo-800",
      };
    case "PROFILE_CHECK":
      return {
        icon: <ShieldCheck className="h-4 w-4" />,
        box: "border-blue-200 bg-blue-50 text-blue-700",
        pill: "border-blue-200 bg-blue-50 text-blue-800",
      };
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
  userId,
  initialItems,
  initialPendingWork,
  initialBellActionItems,
  initialBadges,
}: {
  userId: string;
  initialItems: ArchiveNotificationRow[];
  initialPendingWork: PendingWorkDetailItem[];
  initialBellActionItems: BellActionItem[];
  initialBadges: UnifiedNavBadgeSummary;
  userRole: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const liveBadges = useAnnouncementBadges();
  const badges = liveBadges ?? initialBadges;

  const userSession = getUserSessionState(userId);
  const [syncedUserId, setSyncedUserId] = useState(userId);
  const [localReadAt, setLocalReadAt] = useState<Record<string, string>>(() =>
    Object.fromEntries(userSession.readAtById.entries())
  );
  const [localDeletedIds, setLocalDeletedIds] = useState<string[]>(() =>
    Array.from(userSession.deletedIds)
  );
  const [localSeenFeedbackIds, setLocalSeenFeedbackIds] = useState<string[]>(
    () => Array.from(userSession.seenFeedbackReportIds)
  );
  const [localReadAllAt, setLocalReadAllAt] = useState<string | null>(
    () => userSession.readAllAtIso
  );

  if (syncedUserId !== userId) {
    setSyncedUserId(userId);
    const nextSession = getUserSessionState(userId);
    setLocalReadAt(Object.fromEntries(nextSession.readAtById.entries()));
    setLocalDeletedIds(Array.from(nextSession.deletedIds));
    setLocalSeenFeedbackIds(Array.from(nextSession.seenFeedbackReportIds));
    setLocalReadAllAt(nextSession.readAllAtIso);
  }

  const seenFeedbackSet = useMemo(
    () => new Set(localSeenFeedbackIds),
    [localSeenFeedbackIds]
  );

  const pendingWorkItems = useMemo<PendingWorkDetailItem[]>(() => {
    return initialPendingWork.filter((w) => {
      if (w.kind === "FEEDBACK_REPLY" && w.feedbackReportId) {
        return !seenFeedbackSet.has(w.feedbackReportId);
      }
      if (w.kind === "PROFILE_CHECK" && badges.profileCheckBadge === 0) {
        return false;
      }
      return true;
    });
  }, [initialPendingWork, seenFeedbackSet, badges.profileCheckBadge]);

  const items = useMemo<ArchiveNotificationRow[]>(() => {
    const deletedSet = new Set(localDeletedIds);
    const readAllCutoff = localReadAllAt
      ? new Date(localReadAllAt).getTime()
      : 0;
    return initialItems
      .filter((row) => !deletedSet.has(row.id))
      .map((row) => {
        if (
          row.feedbackReportId &&
          seenFeedbackSet.has(row.feedbackReportId)
        ) {
          return {
            ...row,
            isRead: true,
            syncBadgeMode: "STANDARD" as const,
            countedInBell: false,
          };
        }
        if (row.isRead) return row;
        const readIso = localReadAt[row.id];
        if (readIso) {
          return {
            ...row,
            isRead: true,
            countedInBell: false,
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
          row.syncBadgeMode === "STANDARD" &&
          new Date(row.createdAt).getTime() <= readAllCutoff
        ) {
          return {
            ...row,
            isRead: true,
            countedInBell: false,
            readAt: row.readAt || localReadAllAt,
          };
        }
        return row;
      });
  }, [
    initialItems,
    localDeletedIds,
    localReadAllAt,
    localReadAt,
    seenFeedbackSet,
  ]);

  useEffect(() => {
    const session = getUserSessionState(userId);
    const onDismissed = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>)?.detail?.id;
      if (!id) return;
      const nowIso = new Date().toISOString();
      session.readAtById.set(id, nowIso);
      setLocalReadAt((prev) => (prev[id] ? prev : { ...prev, [id]: nowIso }));
    };
    const onReadAll = () => {
      const nowIso = new Date().toISOString();
      session.readAllAtIso = nowIso;
      setLocalReadAllAt(nowIso);
    };
    const onAnnouncementRead = (event: Event) => {
      const detail = (
        event as CustomEvent<{ id?: string; readAt?: string | null }>
      )?.detail;
      if (!detail?.id) return;
      const rowId = `ann:${detail.id}`;
      const nowIso = detail.readAt || new Date().toISOString();
      session.readAtById.set(rowId, nowIso);
      setLocalReadAt((prev) =>
        prev[rowId] ? prev : { ...prev, [rowId]: nowIso }
      );
    };
    window.addEventListener("fbu-notification-dismissed", onDismissed);
    window.addEventListener("fbu-notification-read-all", onReadAll);
    window.addEventListener("fbu-announcement-read", onAnnouncementRead);
    return () => {
      window.removeEventListener("fbu-notification-dismissed", onDismissed);
      window.removeEventListener("fbu-notification-read-all", onReadAll);
      window.removeEventListener("fbu-announcement-read", onAnnouncementRead);
    };
  }, [userId]);

  const [viewMode, setViewMode] = useState<"ALL" | "WORK" | "HISTORY">("ALL");
  const [search, setSearch] = useState("");
  const [workKindFilter, setWorkKindFilter] = useState<
    "ALL" | PendingWorkItemKind
  >("ALL");
  const [workPage, setWorkPage] = useState(1);

  const [readFilter, setReadFilter] = useState<"ALL" | "UNREAD" | "READ">(
    "ALL"
  );
  const [categoryFilter, setCategoryFilter] =
    useState<NotificationCategoryKey>("ALL");
  const [sortOrder, setSortOrder] = useState<"NEWEST" | "OLDEST">("NEWEST");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<ArchiveNotificationRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Số đếm thống nhất tuyệt đối với Chuông & Badge menu
  const unifiedTotal = badges.bellTotal;
  const pendingWorkTotal = badges.pendingWorkTotal;
  const unreadHistoryTotal = badges.unreadHistoryTotal;
  const unreadPersonalForMarkAll = badges.unreadUserNotificationCount;

  const workKindSummary = useMemo(() => {
    const map = new Map<PendingWorkItemKind, number>();
    for (const item of pendingWorkItems) {
      map.set(item.kind, (map.get(item.kind) ?? 0) + item.weight);
    }
    return Array.from(map.entries()).map(([kind, count]) => ({
      kind,
      label: PENDING_WORK_KIND_LABELS[kind],
      count,
    }));
  }, [pendingWorkItems]);

  const loadedPendingWorkWeight = useMemo(
    () => pendingWorkItems.reduce((sum, item) => sum + item.weight, 0),
    [pendingWorkItems]
  );

  const filteredPendingWork = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pendingWorkItems.filter((item) => {
      if (workKindFilter !== "ALL" && item.kind !== workKindFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.description} ${item.meta || ""} ${
          PENDING_WORK_KIND_LABELS[item.kind]
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pendingWorkItems, workKindFilter, search]);

  const workTotalPages = Math.max(
    1,
    Math.ceil(filteredPendingWork.length / WORK_PAGE_SIZE)
  );
  const safeWorkPage = Math.min(workPage, workTotalPages);
  const pagedPendingWork = filteredPendingWork.slice(
    (safeWorkPage - 1) * WORK_PAGE_SIZE,
    safeWorkPage * WORK_PAGE_SIZE
  );

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      const isCountedUnread =
        item.syncBadgeMode === "STANDARD" && !item.isRead;
      if (readFilter === "UNREAD" && !isCountedUnread) return false;
      if (readFilter === "READ" && isCountedUnread) return false;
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

  const totalPages = Math.max(
    1,
    Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE)
  );
  const safePage = Math.min(page, totalPages);
  const pagedHistory = filteredHistory.slice(
    (safePage - 1) * HISTORY_PAGE_SIZE,
    safePage * HISTORY_PAGE_SIZE
  );

  const markFeedbackReplySeen = async (reportId: string) => {
    if (!reportId || seenFeedbackSet.has(reportId)) return;
    const session = getUserSessionState(userId);
    session.seenFeedbackReportIds.add(reportId);
    setLocalSeenFeedbackIds((prev) =>
      prev.includes(reportId) ? prev : [...prev, reportId]
    );

    const optimisticNext = Math.max(0, badges.myFeedbackBadge - 1);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("fbu-notifications-updated", {
          detail: {
            issuedAt: Date.now(),
            unreadFeedbackReplyCount: optimisticNext,
          },
        })
      );
    }

    try {
      const res = await fetch(
        `/api/feedback/${encodeURIComponent(reportId)}/seen`,
        {
          method: "POST",
          credentials: "same-origin",
          keepalive: true,
        }
      );
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          unreadFeedbackReplyCount?: number;
        };
        if (
          typeof data.unreadFeedbackReplyCount === "number" &&
          typeof window !== "undefined"
        ) {
          window.dispatchEvent(
            new CustomEvent("fbu-notifications-updated", {
              detail: {
                issuedAt: Date.now(),
                unreadFeedbackReplyCount: data.unreadFeedbackReplyCount,
              },
            })
          );
        }
      }
    } catch {
      // Giữ trạng thái lạc quan, server sẽ đồng bộ ở lần tải tiếp theo
    }
  };

  const markItemRead = async (item: ArchiveNotificationRow) => {
    if (
      item.feedbackReportId &&
      item.syncBadgeMode === "PENDING_WORK"
    ) {
      await markFeedbackReplySeen(item.feedbackReportId);
      return;
    }
    if (item.isRead) return;
    const nowIso = new Date().toISOString();
    const session = getUserSessionState(userId);

    if (item.source === "PERSONAL") {
      session.readAtById.set(item.id, nowIso);
      setLocalReadAt((prev) => ({ ...prev, [item.id]: nowIso }));
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-notification-dismissed", {
            detail: { id: item.id, countedInBell: item.countedInBell },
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
      const ack = Boolean(item.requireAck);
      session.readAtById.set(item.id, nowIso);
      setLocalReadAt((prev) => ({ ...prev, [item.id]: nowIso }));
      dispatchAnnouncementRead({
        id: item.announcementId,
        readAt: nowIso,
        ackedAt: ack ? nowIso : null,
        ack,
      });
      await fetch(
        `/api/announcements/${encodeURIComponent(item.announcementId)}/read`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          keepalive: true,
          body: JSON.stringify({ ack }),
        }
      ).catch(() => null);
    }
  };

  async function handleOpenPendingWork(item: PendingWorkDetailItem) {
    setBusyId(item.id);
    try {
      if (item.kind === "FEEDBACK_REPLY" && item.feedbackReportId) {
        await markFeedbackReplySeen(item.feedbackReportId);
      }
      router.push(item.targetUrl);
    } finally {
      setBusyId(null);
    }
  }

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
    if (markingAll || unreadPersonalForMarkAll === 0) return;
    setMarkingAll(true);
    const nowIso = new Date().toISOString();
    const session = getUserSessionState(userId);
    try {
      const res = await fetch("/api/notifications/read-all", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!res.ok) {
        showToast("Không thể đánh dấu đã đọc lúc này.", "err");
        return;
      }
      session.readAllAtIso = nowIso;
      setLocalReadAllAt(nowIso);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fbu-notification-read-all"));
      }
      showToast(
        "Đã đánh dấu toàn bộ thông báo cá nhân là đã đọc (không xóa thông báo nào).",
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
    const session = getUserSessionState(userId);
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
      const data = (await res.json().catch(() => ({}))) as {
        countedInBell?: boolean;
      };
      session.deletedIds.add(target.id);
      setLocalDeletedIds((prev) =>
        prev.includes(target.id) ? prev : [...prev, target.id]
      );
      const shouldDecrementBell =
        typeof data.countedInBell === "boolean"
          ? data.countedInBell
          : target.countedInBell && !target.isRead;
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-notification-dismissed", {
            detail: { id: target.id, countedInBell: shouldDecrementBell },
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
    workKindFilter !== "ALL" ||
    readFilter !== "ALL" ||
    categoryFilter !== "ALL" ||
    sortOrder !== "NEWEST";

  const showWorkSection =
    (viewMode === "ALL" || viewMode === "WORK") &&
    (pendingWorkItems.length > 0 || pendingWorkTotal > 0 || viewMode === "WORK");
  const showHistorySection = viewMode === "ALL" || viewMode === "HISTORY";

  return (
    <div data-testid="all-notifications-page" className="space-y-4 sm:space-y-5">
      {/* Đầu trang — Số đếm đồng bộ 100% với Chuông & Badge menu */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
              <Bell className="h-6 w-6 shrink-0 text-blue-700" />
              <span>Tất cả thông báo</span>
            </h1>
            <span
              data-testid="all-notifications-unread-badge"
              data-badge-total={unifiedTotal}
              className={
                unifiedTotal > 0
                  ? "fbu-count-badge rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums"
                  : "rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 tabular-nums"
              }
            >
              {unifiedTotal > 0
                ? `${unifiedTotal} chưa đọc / cần xử lý`
                : "0 chưa đọc"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span
              data-testid="all-notifications-pending-work-badge"
              data-count={pendingWorkTotal}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-bold text-amber-800 tabular-nums"
            >
              <ClipboardList className="h-3.5 w-3.5 shrink-0" />
              <span>{pendingWorkTotal} việc cần xử lý</span>
            </span>
            <span
              data-testid="all-notifications-history-unread-badge"
              data-count={unreadHistoryTotal}
              className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-bold text-blue-800 tabular-nums"
            >
              <span>{unreadHistoryTotal} tin chưa đọc</span>
            </span>
            <span
              data-testid="all-notifications-total-badge"
              data-count={items.length}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-semibold text-slate-700 tabular-nums"
            >
              <span>{items.length} lịch sử thông báo</span>
            </span>
          </div>

          <p className="text-xs text-slate-600 sm:text-sm">
            Gộp đồng bộ <strong>Việc cần xử lý</strong> và{" "}
            <strong>Lịch sử thông báo</strong> cùng một nguồn đếm với biểu tượng
            chuông. Bấm <strong>Xem chi tiết</strong> sẽ mở đúng mục và chỉ đánh
            dấu đã đọc — thông báo vẫn được lưu tại đây cho đến khi bạn tự xóa.
          </p>
        </div>

        {unreadPersonalForMarkAll > 0 && (
          <button
            type="button"
            disabled={markingAll}
            data-testid="notifications-mark-all-read-btn"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex min-h-[38px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800 transition hover:bg-blue-100 disabled:opacity-60 sm:w-auto"
          >
            <CheckCheck className="h-4 w-4 shrink-0" />
            <span>
              {markingAll
                ? "Đang cập nhật..."
                : `Đánh dấu đã đọc hết tin (${unreadPersonalForMarkAll})`}
            </span>
          </button>
        )}
      </div>

      {/* Thanh chuyển khu vực + Tìm kiếm chung (0 API call khi lọc) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              {
                key: "ALL" as const,
                label: "Tất cả",
                count: unifiedTotal,
              },
              {
                key: "WORK" as const,
                label: "Việc cần xử lý",
                count: pendingWorkTotal,
              },
              {
                key: "HISTORY" as const,
                label: "Lịch sử thông báo",
                count: items.length,
              },
            ] as const
          ).map((tab) => {
            const active = viewMode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-testid={`notifications-view-tab-${tab.key}`}
                onClick={() => setViewMode(tab.key)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "border-blue-700 bg-blue-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none tabular-nums ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-slate-700 border border-slate-200"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              data-testid="notifications-search-input"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setWorkPage(1);
                setPage(1);
              }}
              placeholder="Tìm theo tên, MSV, mã đơn, mã phiếu CSKH, tên lớp, tiêu đề..."
              className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 sm:text-sm"
            />
            {search && (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => {
                  setSearch("");
                  setWorkPage(1);
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setWorkKindFilter("ALL");
                setReadFilter("ALL");
                setCategoryFilter("ALL");
                setSortOrder("NEWEST");
                setWorkPage(1);
                setPage(1);
              }}
              className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>
      </section>

      {/* MỤC 1: VIỆC CẦN XỬ LÝ */}
      {showWorkSection && (
        <section
          data-testid="notifications-pending-work-section"
          className="rounded-2xl border border-amber-200/90 bg-white p-3.5 shadow-xs sm:p-4 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <ClipboardList className="h-5 w-5 shrink-0 text-amber-600" />
                <span>Việc cần xử lý</span>
              </h2>
              <span
                data-testid="pending-work-section-count"
                data-count={pendingWorkTotal}
                className="fbu-count-badge rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums"
              >
                {pendingWorkTotal} mục
              </span>
            </div>

            {initialBellActionItems.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {initialBellActionItems.slice(0, 4).map((act) => (
                  <Link
                    key={act.id}
                    href={act.href}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 transition hover:border-blue-300 hover:bg-blue-50"
                  >
                    <span>Mở {PENDING_WORK_KIND_LABELS[act.kind]}</span>
                    <ArrowRight className="h-3 w-3 shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Bộ lọc nhanh theo nhóm việc cần xử lý */}
          {workKindSummary.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="work-filter-ALL"
                onClick={() => {
                  setWorkKindFilter("ALL");
                  setWorkPage(1);
                }}
                className={`min-h-[32px] rounded-xl border px-2.5 py-1 text-xs font-bold transition ${
                  workKindFilter === "ALL"
                    ? "border-amber-600 bg-amber-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                Tất cả ({pendingWorkTotal})
              </button>
              {workKindSummary.map((entry) => (
                <button
                  key={entry.kind}
                  type="button"
                  data-testid={`work-filter-${entry.kind}`}
                  onClick={() => {
                    setWorkKindFilter(entry.kind);
                    setWorkPage(1);
                  }}
                  className={`min-h-[32px] rounded-xl border px-2.5 py-1 text-xs font-bold transition ${
                    workKindFilter === entry.kind
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {entry.label} ({entry.count})
                </button>
              ))}
            </div>
          )}

          {pendingWorkTotal > loadedPendingWorkWeight &&
            loadedPendingWorkWeight > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                Đang hiển thị <strong>{loadedPendingWorkWeight}</strong> /{" "}
                <strong>{pendingWorkTotal}</strong> mục mới nhất. Các mục cũ hơn
                xem trực tiếp trong từng trang quản lý tương ứng.
              </div>
            )}

          {pagedPendingWork.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center space-y-1.5">
              <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-500" />
              <p className="text-xs font-bold text-slate-700 sm:text-sm">
                {pendingWorkItems.length === 0
                  ? "Hiện không có việc nào đang chờ xử lý."
                  : "Không có việc cần xử lý nào khớp với bộ lọc hiện tại."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pagedPendingWork.map((item) => {
                const vis = getPendingWorkVisual(item.kind);
                return (
                  <article
                    key={item.id}
                    data-testid={`pending-work-item-${item.id}`}
                    data-work-kind={item.kind}
                    className="rounded-2xl border border-amber-200/80 bg-amber-50/30 p-3 sm:p-3.5 transition hover:border-amber-300"
                  >
                    <div className="flex items-start gap-2.5 sm:gap-3">
                      <span
                        className={`mt-0.5 inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border ${vis.box}`}
                      >
                        {vis.icon}
                      </span>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${vis.pill}`}
                          >
                            {PENDING_WORK_KIND_LABELS[item.kind]}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2 py-0.5 text-[10.5px] font-bold text-white">
                            {item.kind === "FEEDBACK_REPLY"
                              ? "Phản hồi mới"
                              : item.kind === "DUE_REVIEW"
                              ? `${item.weight} câu đến hạn`
                              : "Chờ xử lý"}
                          </span>
                          <span className="ml-auto text-[11px] text-slate-500">
                            {formatDateTimeVi(item.createdAt)}
                          </span>
                        </div>

                        <h3 className="text-sm font-extrabold leading-snug text-slate-950 break-words">
                          {item.title}
                        </h3>

                        <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-line break-words sm:text-[13px]">
                          {item.description}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              data-testid={`pending-work-open-${item.id}`}
                              onClick={() => void handleOpenPendingWork(item)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-blue-800 active:scale-[0.98] disabled:opacity-60"
                            >
                              <span>{item.ctaLabel || "Xem chi tiết"}</span>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                            </button>

                            {item.kind === "FEEDBACK_REPLY" &&
                              item.feedbackReportId && (
                                <button
                                  type="button"
                                  data-testid={`pending-work-mark-read-${item.id}`}
                                  onClick={() =>
                                    void markFeedbackReplySeen(
                                      item.feedbackReportId!
                                    )
                                  }
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  <span>Đánh dấu đã đọc</span>
                                </button>
                              )}
                          </div>

                          {item.meta && (
                            <span className="text-[11px] font-semibold text-slate-500 break-words">
                              {item.meta}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {workTotalPages > 1 && (
            <PaginationBar
              page={safeWorkPage}
              totalPages={workTotalPages}
              totalItems={filteredPendingWork.length}
              pageSize={WORK_PAGE_SIZE}
              itemLabel="việc cần xử lý"
              onPageChange={setWorkPage}
            />
          )}
        </section>
      )}

      {/* MỤC 2: LỊCH SỬ THÔNG BÁO (Cá nhân + Thông báo chung) */}
      {showHistorySection && (
        <section
          data-testid="notifications-history-section"
          className="space-y-3"
        >
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <Megaphone className="h-5 w-5 shrink-0 text-blue-700" />
                  <span>Lịch sử thông báo</span>
                </h2>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
                  {items.length} mục
                </span>
                {unreadHistoryTotal > 0 && (
                  <span className="fbu-count-badge rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
                    {unreadHistoryTotal} chưa đọc
                  </span>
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
                    className={`min-h-[34px] rounded-xl border px-3 py-1 text-xs font-bold transition ${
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

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Lọc theo loại thông báo"
                data-testid="notifications-category-select"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value as NotificationCategoryKey);
                  setPage(1);
                }}
                className="min-h-[36px] max-w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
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
                className="min-h-[36px] max-w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
              >
                <option value="NEWEST">Mới nhất trước</option>
                <option value="OLDEST">Cũ nhất trước</option>
              </select>
            </div>
          </div>

          {pagedHistory.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
              <p className="text-sm font-bold text-slate-700">
                {items.length === 0
                  ? "Tài khoản của bạn chưa có bản ghi lịch sử thông báo nào."
                  : "Không tìm thấy thông báo nào phù hợp với bộ lọc."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pagedHistory.map((item) => {
                const vis = getCategoryVisual(item.category);
                const isCountedUnread =
                  item.syncBadgeMode === "STANDARD" && !item.isRead;
                return (
                  <article
                    key={item.id}
                    data-testid={`archive-notif-${item.id}`}
                    data-notif-read={isCountedUnread ? "false" : "true"}
                    data-sync-mode={item.syncBadgeMode}
                    className={`rounded-2xl border p-3.5 sm:p-4 transition shadow-2xs ${
                      isCountedUnread
                        ? "border-blue-300 bg-blue-50/35 ring-1 ring-blue-100"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 sm:gap-3">
                      <span
                        className={`mt-0.5 inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border ${vis.box}`}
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
                          {item.syncBadgeMode === "PENDING_WORK" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                              Đang ở Việc cần xử lý
                            </span>
                          ) : item.syncBadgeMode === "LOG_ONLY" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                              <Check className="h-3 w-3 text-emerald-600" />
                              Nhật ký sự kiện
                            </span>
                          ) : !item.isRead ? (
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

                        <h3
                          className={`text-sm leading-snug break-words ${
                            isCountedUnread
                              ? "font-extrabold text-slate-950"
                              : "font-bold text-slate-800"
                          }`}
                        >
                          {item.title}
                        </h3>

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

                            {(isCountedUnread ||
                              (item.syncBadgeMode === "PENDING_WORK" &&
                                Boolean(item.feedbackReportId))) && (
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
              totalItems={filteredHistory.length}
              pageSize={HISTORY_PAGE_SIZE}
              itemLabel="thông báo"
              onPageChange={setPage}
            />
          )}
        </section>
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
                <p className="text-xs leading-relaxed text-slate-600 break-words">
                  Thông báo <strong>“{confirmDeleteItem.title}”</strong> sẽ bị
                  xóa khỏi danh sách thông báo của tài khoản bạn và không thể
                  khôi phục.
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
