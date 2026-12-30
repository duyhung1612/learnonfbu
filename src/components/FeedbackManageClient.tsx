"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  Bug,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquare,
  Pencil,
} from "lucide-react";
import {
  maskDisplayName,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { dispatchNotificationSummary } from "@/lib/notification-sync";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { PageFadeIn, StaggerCard } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";

export interface FeedbackItemRow {
  id: string;
  category: "GENERAL" | "QUESTION_BUG";
  status: "NEW" | "IN_PROGRESS" | "RESOLVED" | "EXPLAINED" | "REJECTED";
  pageUrl: string | null;
  title: string;
  description: string;
  questionId?: string | null;
  questionOrder?: number | null;
  canEditExam?: boolean;
  questionSnapshot: {
    questionOrder?: number;
    questionType?: string;
    content?: string;
    expectedAnswer?: string;
    studentAnswer?: string;
    systemGraded?: string | null;
  } | null;
  teacherReply: string | null;
  repliedAt: string | null;
  studentSeenReplyAt?: string | null;
  isUnreadReply?: boolean;
  bonusAwarded: boolean;
  createdAt: string;
  user: {
    id: string;
    fullName: string;
    username: string;
    role: string;
  };
  replier: {
    fullName: string;
    username: string;
    role?: string;
  } | null;
  exam: {
    id: string;
    title: string;
    shareCode: string;
  } | null;
}

const STATUS_META: Record<
  FeedbackItemRow["status"],
  { label: string; cls: string }
> = {
  NEW: { label: "Mới", cls: "bg-blue-100 text-blue-800" },
  IN_PROGRESS: { label: "Đang xử lý", cls: "bg-amber-100 text-amber-800" },
  RESOLVED: { label: "Đã sửa", cls: "bg-emerald-100 text-emerald-800" },
  EXPLAINED: { label: "Đã giải thích", cls: "bg-purple-100 text-purple-800" },
  REJECTED: { label: "Không phải lỗi", cls: "bg-slate-200 text-slate-700" },
};

export interface FeedbackManageClientProps {
  initialReports: FeedbackItemRow[];
  canModerate: boolean;
  highlightReportId?: string | null;
  initialStatusFilter?: string;
  initialSearch?: string;
  hideMaskToggle?: boolean;
  defaultMasked?: boolean;
}

function buildQuickEditHref(r: FeedbackItemRow): {
  href: string;
  resolvedOrder: number | null;
} | null {
  if (!r.exam?.id || r.canEditExam === false) return null;
  const resolvedOrder =
    r.questionOrder ?? r.questionSnapshot?.questionOrder ?? null;
  const params = new URLSearchParams();
  if (r.questionId) {
    params.set("questionId", r.questionId);
  }
  if (resolvedOrder && resolvedOrder > 0) {
    params.set("questionOrder", String(resolvedOrder));
  }
  const query = params.toString();
  const hash =
    resolvedOrder && resolvedOrder > 0 ? `#preview-q-${resolvedOrder}` : "";
  return {
    href: `/teacher/exams/${encodeURIComponent(r.exam.id)}/edit${
      query ? `?${query}` : ""
    }${hash}`,
    resolvedOrder,
  };
}

export function FeedbackManageClient(props: FeedbackManageClientProps) {
  const { showToast } = useToast();
  const { masked: piiMasked } = useAdminPiiMask({
    defaultMasked: props.defaultMasked,
  });
  const masked = props.canModerate ? piiMasked : false;
  const [reports, setReports] = useState(props.initialReports);
  const [statusFilter, setStatusFilter] = useState(props.initialStatusFilter || "");
  const [catFilter, setCatFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState(props.initialSearch || "");
  const [page, setPage] = useState(1);
  const FEEDBACK_PAGE_SIZE = 20;
  const [savingId, setSavingId] = useState<string | null>(null);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() =>
    props.initialReports
      .filter(
        (r) =>
          r.isUnreadReply ||
          (Boolean(props.highlightReportId) && r.id === props.highlightReportId)
      )
      .map((r) => r.id)
  );
  const markedSeenKeysRef = useRef<Set<string>>(new Set());

  const [syncedReportsProp, setSyncedReportsProp] = useState(
    props.initialReports
  );
  const [syncedStatusFilterProp, setSyncedStatusFilterProp] = useState(
    props.initialStatusFilter
  );
  const [syncedHighlightIdProp, setSyncedHighlightIdProp] = useState(
    props.highlightReportId
  );

  if (syncedReportsProp !== props.initialReports) {
    setSyncedReportsProp(props.initialReports);
    setReports(props.initialReports);
  }
  if (syncedStatusFilterProp !== props.initialStatusFilter) {
    setSyncedStatusFilterProp(props.initialStatusFilter);
    if (props.initialStatusFilter !== undefined) {
      setStatusFilter(props.initialStatusFilter);
    }
  }
  if (syncedHighlightIdProp !== props.highlightReportId) {
    setSyncedHighlightIdProp(props.highlightReportId);
    if (props.highlightReportId) {
      setStatusFilter("");
      setCatFilter("");
    }
  }

  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        status: FeedbackItemRow["status"];
        reply: string;
        awardBugBonus: boolean;
      }
    >
  >({});

  const markReportsSeen = useCallback(
    async (targets: Array<{ id: string; repliedAt: string | null }>) => {
      const pending = targets.filter((item) => {
        const key = `${item.id}:${item.repliedAt || ""}`;
        return !markedSeenKeysRef.current.has(key);
      });
      if (pending.length === 0) return;

      for (const item of pending) {
        markedSeenKeysRef.current.add(`${item.id}:${item.repliedAt || ""}`);
      }

      const succeededIds: string[] = [];
      let latestUnreadCount: number | null = null;

      // Gom toàn bộ các phản hồi chưa đọc vào 1 request duy nhất thay vì gọi vòng lặp N lần
      try {
        const res = await fetch("/api/feedback/seen", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ ids: pending.map((item) => item.id) }),
        });
        if (res.ok) {
          const payload = await res.json().catch(() => null);
          const marked = Array.isArray(payload?.markedIds)
            ? (payload.markedIds as string[])
            : pending.map((item) => item.id);
          succeededIds.push(...marked);
          if (typeof payload?.unreadFeedbackReplyCount === "number") {
            latestUnreadCount = payload.unreadFeedbackReplyCount;
          }
        } else {
          for (const item of pending) {
            markedSeenKeysRef.current.delete(`${item.id}:${item.repliedAt || ""}`);
          }
        }
      } catch {
        for (const item of pending) {
          markedSeenKeysRef.current.delete(`${item.id}:${item.repliedAt || ""}`);
        }
      }

      if (succeededIds.length === 0) return;

      const seenAtIso = new Date().toISOString();
      setReports((prev) =>
        prev.map((item) =>
          succeededIds.includes(item.id)
            ? {
                ...item,
                isUnreadReply: false,
                studentSeenReplyAt: item.studentSeenReplyAt || seenAtIso,
              }
            : item
        )
      );

      setRecentlyViewedIds((prev) =>
        Array.from(new Set([...prev, ...succeededIds]))
      );

      if (typeof window !== "undefined" && latestUnreadCount !== null) {
        window.dispatchEvent(
          new CustomEvent("fbu-notifications-updated", {
            detail: { unreadFeedbackReplyCount: latestUnreadCount },
          })
        );
      }
    },
    []
  );

  useEffect(() => {
    if (props.highlightReportId) {
      const targetEl = document.getElementById(
        `feedback-report-${props.highlightReportId}`
      );
      if (targetEl) {
        window.setTimeout(() => {
          targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 120);
      }
    }

    if (props.canModerate) return;

    const toMark = reports.filter((r) => {
      if (!r.isUnreadReply) return false;
      const key = `${r.id}:${r.repliedAt || ""}`;
      if (markedSeenKeysRef.current.has(key)) return false;
      if (props.highlightReportId) {
        return r.id === props.highlightReportId;
      }
      return true;
    });

    if (toMark.length > 0) {
      void markReportsSeen(toMark);
    }
  }, [props.canModerate, props.highlightReportId, reports, markReportsSeen]);

  const filtered = reports.filter((r) => {
    if (statusFilter && r.status !== statusFilter) return false;
    if (catFilter && r.category !== catFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const hay = `${r.title} ${r.description} ${r.user.fullName} ${r.user.username} ${r.exam?.title || ""} ${r.exam?.shareCode || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / FEEDBACK_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleReports = filtered.slice(
    (safePage - 1) * FEEDBACK_PAGE_SIZE,
    safePage * FEEDBACK_PAGE_SIZE
  );

  function getDraft(r: FeedbackItemRow) {
    return (
      drafts[r.id] || {
        status: r.status,
        reply: r.teacherReply || "",
        awardBugBonus: false,
      }
    );
  }

  async function handleSaveModeration(r: FeedbackItemRow) {
    if (savingId) return;
    const d = getDraft(r);
    setSavingId(r.id);
    try {
      const res = await fetch(`/api/feedback/${r.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: d.status,
          teacherReply: d.reply,
          awardBugBonus: d.awardBugBonus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể cập nhật phản hồi.", "err");
        return;
      }
      setReports((prev) =>
        prev.map((item) =>
          item.id === r.id
            ? {
                ...item,
                status: d.status,
                teacherReply: data.report.teacherReply,
                repliedAt: data.report.repliedAt ?? item.repliedAt,
                bonusAwarded: data.report.bonusAwarded,
              }
            : item
        )
      );
      if (data?.bellSummary) {
        dispatchNotificationSummary(data.bellSummary);
      }
      showToast(data.message || "Đã phản hồi thành công!", "ok");
    } catch {
      showToast("Lỗi kết nối khi lưu phản hồi.", "err");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <PageFadeIn className="space-y-5">
      <div className="grid grid-cols-2 items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:flex sm:flex-wrap sm:gap-3 sm:p-4">
        <AnimatedSelect
          ariaLabel="Lọc theo loại góp ý"
          size="sm"
          value={catFilter}
          onChange={(v) => {
            setCatFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-auto sm:min-w-[145px]"
          options={[
            { value: "", label: "Tất cả loại" },
            { value: "QUESTION_BUG", label: "Báo lỗi câu hỏi" },
            { value: "GENERAL", label: "Góp ý chung" },
          ]}
        />

        <AnimatedSelect
          ariaLabel="Lọc theo trạng thái góp ý"
          size="sm"
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-auto sm:min-w-[160px]"
          options={[
            { value: "", label: "Tất cả trạng thái" },
            { value: "NEW", label: "Mới" },
            { value: "IN_PROGRESS", label: "Đang xử lý" },
            { value: "RESOLVED", label: "Đã sửa" },
            { value: "EXPLAINED", label: "Đã giải thích" },
            { value: "REJECTED", label: "Không phải lỗi" },
          ]}
        />

        <input
          type="text"
          data-testid="feedback-search-input"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm tiêu đề, tên, MSV, bài kiểm tra..."
          className="col-span-2 min-h-[36px] w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600 sm:col-span-1 sm:w-64"
        />

        {props.canModerate && !props.hideMaskToggle && (
          <div className="col-span-2 flex justify-end sm:col-span-1 sm:ml-auto">
            <AdminPiiMaskToggle defaultMasked={props.defaultMasked} />
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Chưa có góp ý hay báo lỗi nào.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleReports.map((r, idx) => {
            const meta = STATUS_META[r.status];
            const draft = getDraft(r);
            const isUnreadReply = !props.canModerate && Boolean(r.isUnreadReply);
            const isDirectHighlight =
              Boolean(props.highlightReportId) &&
              r.id === props.highlightReportId;
            const isHighlighted =
              isDirectHighlight ||
              (!props.canModerate &&
                (isUnreadReply || recentlyViewedIds.includes(r.id)));
            const replierRoleLabel =
              r.replier?.role === "ADMIN" ? "Admin" : "Giảng viên";
            const quickEdit = props.canModerate ? buildQuickEditHref(r) : null;

            return (
              <StaggerCard
                key={r.id}
                index={idx}
                delayStepMs={35}
                className={`rounded-2xl border bg-white p-5 shadow-sm space-y-3 ${
                  isDirectHighlight
                    ? "fbu-notif-highlight border-blue-400"
                    : isUnreadReply
                    ? "border-rose-400 ring-2 ring-rose-200"
                    : isHighlighted
                    ? "border-blue-300 ring-2 ring-blue-100"
                    : "border-slate-200"
                }`}
              >
                <div
                  id={`feedback-report-${r.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 scroll-mt-24"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {isUnreadReply && r.teacherReply && (
                      <button
                        type="button"
                        onClick={() =>
                          void markReportsSeen([
                            { id: r.id, repliedAt: r.repliedAt },
                          ])
                        }
                        className="fbu-count-badge inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold transition hover:opacity-90"
                        title="Bấm để đánh dấu đã đọc"
                      >
                        <span
                          data-testid="feedback-item-unread-dot"
                          aria-hidden="true"
                          className="fbu-count-badge-dot h-2 w-2 rounded-full"
                        />
                        <span>Phản hồi chưa đọc từ {replierRoleLabel}</span>
                      </button>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        r.category === "QUESTION_BUG"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {r.category === "QUESTION_BUG" ? (
                        <Bug className="h-3.5 w-3.5" />
                      ) : (
                        <MessageSquare className="h-3.5 w-3.5" />
                      )}
                      {r.category === "QUESTION_BUG"
                        ? "Báo lỗi câu hỏi"
                        : "Góp ý"}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${meta.cls}`}
                    >
                      {r.status === "NEW" && (
                        <span
                          aria-hidden="true"
                          className="fbu-count-badge-dot h-2 w-2 rounded-full"
                        />
                      )}
                      {meta.label}
                    </span>
                    {r.bonusAwarded && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                        <Award className="h-3.5 w-3.5" />
                        +10 Điểm Chăm
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">
                    {new Date(r.createdAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {masked ? maskPiiInText(r.title) : r.title}
                  </h3>
                  <div className="text-xs text-slate-500">
                    Người gửi:{" "}
                    <strong>
                      {masked ? maskDisplayName(r.user.fullName) : r.user.fullName}
                    </strong>{" "}
                    ({masked ? maskStudentCode(r.user.username) : r.user.username})
                    {r.exam && ` · Bài: ${r.exam.title} (#${r.exam.shareCode})`}
                    {r.pageUrl && ` · Trang: ${r.pageUrl}`}
                  </div>
                  {quickEdit && !r.questionSnapshot && (
                    <div className="mt-2">
                      <a
                        href={quickEdit.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 transition hover:border-blue-300 hover:bg-blue-100"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {quickEdit.resolvedOrder
                            ? `Mở bài & sửa Câu ${quickEdit.resolvedOrder}`
                            : "Mở bài để sửa"}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
                      </a>
                    </div>
                  )}
                  <p className="mt-2 whitespace-pre-line text-sm text-slate-800">
                    {masked ? maskPiiInText(r.description) : r.description}
                  </p>
                </div>

                {r.questionSnapshot && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-700">
                        Thông tin câu hỏi tự động đính kèm (Câu{" "}
                        {r.questionSnapshot.questionOrder || r.questionOrder || "?"}):
                      </div>
                      {quickEdit && (
                        <a
                          href={quickEdit.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Mở tab mới tới đúng bài kiểm tra và câu hỏi này để sửa, giữ nguyên trang hiện tại để phản hồi sinh viên"
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-bold text-blue-700 shadow-2xs transition hover:border-blue-400 hover:bg-blue-50"
                        >
                          <Pencil className="h-3 w-3 shrink-0" />
                          <span>
                            {quickEdit.resolvedOrder
                              ? `Mở bài & sửa Câu ${quickEdit.resolvedOrder}`
                              : "Mở bài để sửa"}
                          </span>
                          <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
                        </a>
                      )}
                    </div>
                    {r.questionSnapshot.content && (
                      <div className="text-slate-800">
                        <strong>Nội dung:</strong>{" "}
                        {masked
                          ? maskPiiInText(r.questionSnapshot.content)
                          : r.questionSnapshot.content}
                      </div>
                    )}
                    {r.questionSnapshot.studentAnswer && (
                      <div className="text-slate-700">
                        <strong>SV trả lời:</strong>{" "}
                        {masked
                          ? maskPiiInText(r.questionSnapshot.studentAnswer)
                          : r.questionSnapshot.studentAnswer}
                      </div>
                    )}
                    {r.questionSnapshot.systemGraded && (
                      <div className="text-slate-700">
                        <strong>
                          {masked
                            ? maskPiiInText(r.questionSnapshot.systemGraded)
                            : r.questionSnapshot.systemGraded}
                        </strong>
                      </div>
                    )}
                    {props.canModerate && r.questionSnapshot.expectedAnswer && (
                      <div className="text-emerald-800">
                        <strong>Đáp án chuẩn trên hệ thống:</strong>{" "}
                        {masked
                          ? maskPiiInText(r.questionSnapshot.expectedAnswer)
                          : r.questionSnapshot.expectedAnswer}
                      </div>
                    )}
                  </div>
                )}

                {r.teacherReply && !props.canModerate && (
                  <div
                    onClick={() => {
                      if (isUnreadReply) {
                        void markReportsSeen([
                          { id: r.id, repliedAt: r.repliedAt },
                        ]);
                      }
                    }}
                    className={`rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-950 ${
                      isUnreadReply ? "cursor-pointer" : ""
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="h-4 w-4 text-blue-700" />
                      <span>
                        Phản hồi từ{" "}
                        {r.replier?.role === "ADMIN"
                          ? "Quản trị viên"
                          : "Giảng viên"}
                        {r.replier?.fullName
                          ? ` (${
                              masked
                                ? maskDisplayName(r.replier.fullName)
                                : r.replier.fullName
                            })`
                          : ""}
                        :
                      </span>
                      {isUnreadReply && (
                        <span
                          aria-label="Chưa đọc"
                          className="fbu-count-badge-dot ml-1 h-2 w-2 rounded-full"
                        />
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-line">
                      {masked ? maskPiiInText(r.teacherReply) : r.teacherReply}
                    </p>
                  </div>
                )}

                {props.canModerate && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Cập nhật trạng thái
                        </label>
                        <AnimatedSelect<FeedbackItemRow["status"]>
                          ariaLabel="Cập nhật trạng thái góp ý"
                          size="sm"
                          value={draft.status}
                          onChange={(nextStatus) => {
                            const allowsBonus =
                              nextStatus === "RESOLVED" ||
                              nextStatus === "EXPLAINED";
                            setDrafts((prev) => ({
                              ...prev,
                              [r.id]: {
                                ...draft,
                                status: nextStatus,
                                awardBugBonus: allowsBonus
                                  ? draft.awardBugBonus
                                  : false,
                              },
                            }));
                          }}
                          options={[
                            { value: "NEW", label: "Mới" },
                            { value: "IN_PROGRESS", label: "Đang xử lý" },
                            { value: "RESOLVED", label: "Đã sửa" },
                            { value: "EXPLAINED", label: "Đã giải thích" },
                            { value: "REJECTED", label: "Không phải lỗi" },
                          ]}
                        />
                      </div>

                      {r.category === "QUESTION_BUG" &&
                        r.user.role === "STUDENT" &&
                        !r.bonusAwarded && (() => {
                          const canAwardForStatus =
                            draft.status === "RESOLVED" ||
                            draft.status === "EXPLAINED";
                          return (
                            <div className="flex flex-col justify-end pb-1">
                              <label
                                className={`inline-flex items-center gap-2 text-xs font-semibold ${
                                  canAwardForStatus
                                    ? "cursor-pointer text-emerald-800"
                                    : "cursor-not-allowed text-slate-400"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!canAwardForStatus}
                                  checked={canAwardForStatus && draft.awardBugBonus}
                                  onChange={(e) =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [r.id]: {
                                        ...draft,
                                        awardBugBonus: e.target.checked,
                                      },
                                    }))
                                  }
                                  className="h-4 w-4 accent-emerald-600 disabled:opacity-50"
                                />
                                <span>
                                  Xác nhận lỗi &amp; Thưởng +10 Điểm Chăm (tối đa 5/tháng)
                                </span>
                              </label>
                              {!canAwardForStatus && (
                                <span className="mt-0.5 pl-6 text-[11px] text-slate-500">
                                  Chỉ thưởng khi chọn &ldquo;Đã sửa&rdquo; hoặc &ldquo;Đã giải thích&rdquo;
                                </span>
                              )}
                            </div>
                          );
                        })()}
                    </div>

                    <textarea
                      rows={2}
                      value={draft.reply}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [r.id]: { ...draft, reply: e.target.value },
                        }))
                      }
                      placeholder="Nhập câu trả lời hoặc giải thích gửi sinh viên..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                    />

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingId === r.id}
                        onClick={() => void handleSaveModeration(r)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                      >
                        {savingId === r.id && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        <span>Lưu xử lý &amp; Phản hồi</span>
                      </button>
                    </div>
                  </div>
                )}
              </StaggerCard>
            );
          })}
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={FEEDBACK_PAGE_SIZE}
            itemLabel="phản hồi"
            onPageChange={(next) => {
              setPage(next);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        </div>
      )}
    </PageFadeIn>
  );
}
