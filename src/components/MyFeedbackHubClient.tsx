"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquare, MessageSquarePlus, Send } from "lucide-react";
import {
  FeedbackItemRow,
  FeedbackManageClient,
} from "./FeedbackManageClient";
import { useToast } from "./ToastProvider";

export type FeedbackHubTab = "compose" | "mine";

export function MyFeedbackHubClient({
  initialReports,
  highlightReportId,
  initialUnreadCount,
  initialTab,
}: {
  initialReports: FeedbackItemRow[];
  highlightReportId: string | null;
  initialUnreadCount: number;
  initialTab: FeedbackHubTab;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<FeedbackHubTab>(initialTab);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onNotifUpdate = (event: Event) => {
      const detail = (
        event as CustomEvent<{ unreadFeedbackReplyCount?: number }>
      )?.detail;
      if (typeof detail?.unreadFeedbackReplyCount === "number") {
        setUnreadCount(detail.unreadFeedbackReplyCount);
      }
    };
    window.addEventListener("fbu-notifications-updated", onNotifUpdate);
    return () => {
      window.removeEventListener("fbu-notifications-updated", onNotifUpdate);
    };
  }, []);

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    if (cleanTitle.length < 3) {
      showToast("Tiêu đề cần ít nhất 3 ký tự.", "err");
      return;
    }
    if (cleanDesc.length < 5) {
      showToast("Nội dung chi tiết cần ít nhất 5 ký tự.", "err");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "GENERAL",
          title: cleanTitle,
          description: cleanDesc,
          pageUrl: "/feedback",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Không thể gửi góp ý.", "err");
        return;
      }
      showToast("Đã gửi góp ý! Cảm ơn bạn đã đóng góp.", "ok");
      setTitle("");
      setDescription("");
      setActiveTab("mine");
      router.refresh();
    } catch {
      showToast("Lỗi kết nối khi gửi góp ý.", "err");
    } finally {
      setSubmitting(false);
    }
  }

  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <div className="space-y-5">
      {/* 2 thẻ rõ ràng: Gửi góp ý | Góp ý của tôi */}
      <div
        role="tablist"
        aria-label="Chọn mục góp ý và phản hồi"
        data-testid="feedback-hub-tabs"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs"
      >
        <button
          type="button"
          role="tab"
          data-testid="feedback-tab-compose"
          aria-selected={activeTab === "compose"}
          onClick={() => setActiveTab("compose")}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition sm:text-sm ${
            activeTab === "compose"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <MessageSquarePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Gửi góp ý</span>
        </button>

        <button
          type="button"
          role="tab"
          data-testid="feedback-tab-mine"
          aria-selected={activeTab === "mine"}
          onClick={() => setActiveTab("mine")}
          className={`relative flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition sm:text-sm ${
            activeTab === "mine"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Góp ý của tôi</span>
          {unreadCount > 0 && (
            <span
              data-testid="feedback-tab-mine-badge"
              aria-label={`${unreadCount} phản hồi chưa đọc`}
              className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[10.5px] font-extrabold leading-none text-white tabular-nums shadow-xs ring-2 ring-white"
            >
              {badgeText}
            </span>
          )}
        </button>
      </div>

      {activeTab === "compose" ? (
        <section
          role="tabpanel"
          data-testid="feedback-compose-panel"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
        >
          <div className="mb-4 space-y-1">
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              Gửi góp ý mới
            </h2>
            <p className="text-xs text-slate-500 sm:text-sm">
              Chia sẻ lỗi hiển thị, đề xuất tính năng hoặc ý kiến về bài học. Giảng viên và Quản trị viên sẽ tiếp nhận và phản hồi trực tiếp trong mục “Góp ý của tôi”.
            </p>
          </div>

          <form onSubmit={handleSubmitFeedback} className="space-y-4">
            <div className="min-w-0">
              <label
                htmlFor="feedback-hub-title"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Tiêu đề *
              </label>
              <input
                id="feedback-hub-title"
                type="text"
                required
                minLength={3}
                maxLength={150}
                data-testid="feedback-hub-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Đề xuất thêm bài nghe / Lỗi hiển thị..."
                className="box-border w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base outline-none transition focus:border-blue-600 sm:text-sm"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="feedback-hub-description"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Nội dung chi tiết *
              </label>
              <textarea
                id="feedback-hub-description"
                rows={5}
                required
                minLength={5}
                maxLength={2000}
                data-testid="feedback-hub-desc-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mô tả rõ vấn đề bạn gặp hoặc ý kiến đóng góp..."
                className="box-border w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base outline-none transition focus:border-blue-600 sm:text-sm"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => setActiveTab("mine")}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 sm:text-sm"
              >
                Xem góp ý của tôi ({initialReports.length})
              </button>

              <button
                type="submit"
                disabled={submitting}
                data-testid="feedback-hub-submit-btn"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                ) : (
                  <Send className="h-4 w-4 shrink-0" />
                )}
                <span>Gửi góp ý</span>
              </button>
            </div>
          </form>
        </section>
      ) : (
        <div role="tabpanel" data-testid="feedback-mine-panel">
          <FeedbackManageClient
            initialReports={initialReports}
            canModerate={false}
            highlightReportId={highlightReportId}
          />
        </div>
      )}
    </div>
  );
}
