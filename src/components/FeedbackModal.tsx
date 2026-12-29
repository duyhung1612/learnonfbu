"use client";

import { useState } from "react";
import Link from "next/link";
import { Bug, Loader2, MessageSquarePlus, Send, X } from "lucide-react";
import { AnimatedModal } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";

export function FeedbackComposerModal({
  open,
  onClose,
  unreadFeedbackCount = 0,
}: {
  open: boolean;
  onClose: () => void;
  unreadFeedbackCount?: number;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const pageUrl =
        typeof window !== "undefined" ? window.location.pathname : "";
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "GENERAL",
          title: title.trim() || "Góp ý về hệ thống Learn on FBU",
          description: description.trim(),
          pageUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể gửi góp ý.", "err");
        return;
      }
      showToast("Đã gửi góp ý! Cảm ơn bạn đã đóng góp.", "ok");
      setTitle("");
      setDescription("");
      onClose();
    } catch {
      showToast("Lỗi kết nối khi gửi góp ý.", "err");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatedModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">
            Gửi Góp ý · Báo lỗi hệ thống
          </h2>
          <p className="text-xs text-slate-500">
            Giảng viên / Quản trị viên sẽ tiếp nhận và phản hồi trực tiếp
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng hộp thoại góp ý"
          className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Tiêu đề *
          </label>
          <input
            type="text"
            required
            minLength={3}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: Đề xuất thêm bài nghe / Lỗi hiển thị..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Nội dung chi tiết *
          </label>
          <textarea
            rows={4}
            required
            minLength={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả rõ vấn đề bạn gặp hoặc ý kiến đóng góp..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Link
            href="/feedback"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-blue-700 hover:underline"
          >
            <span>Xem góp ý của bạn →</span>
            {unreadFeedbackCount > 0 && (
              <span
                data-testid="unread-feedback-modal-dot"
                aria-label={`${unreadFeedbackCount} phản hồi chưa đọc`}
                className="fbu-count-badge-dot h-2 w-2 rounded-full"
              />
            )}
          </Link>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={onClose}
              className="whitespace-nowrap rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Gửi góp ý</span>
            </button>
          </div>
        </div>
      </form>
    </AnimatedModal>
  );
}

export function FeedbackNavButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 2xl:px-2.5"
        title="Góp ý hoặc báo lỗi trên trang này"
        aria-label="Góp ý hoặc báo lỗi trên trang này"
      >
        <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden 2xl:inline">Góp ý</span>
      </button>

      <FeedbackComposerModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function QuestionBugButton(props: {
  examId: string;
  questionId: string;
  attemptId?: string;
  questionNumber: number;
  studentAnswerSummary?: string;
}) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "QUESTION_BUG",
          title: `Báo lỗi Câu ${props.questionNumber}`,
          description: description.trim(),
          pageUrl:
            typeof window !== "undefined" ? window.location.pathname : "",
          examId: props.examId,
          questionId: props.questionId,
          attemptId: props.attemptId,
          studentAnswerSummary: props.studentAnswerSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể gửi báo lỗi.", "err");
        return;
      }
      setSent(true);
      setOpen(false);
      setDescription("");
      showToast(
        "Đã gửi báo lỗi câu hỏi! Nếu lỗi được xác nhận bạn sẽ nhận +10 Điểm Chăm.",
        "ok"
      );
    } catch {
      showToast("Lỗi kết nối khi gửi báo lỗi câu hỏi.", "err");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-3 flex items-center justify-end border-t border-slate-100 pt-2.5">
      {sent ? (
        <span className="text-[11px] font-semibold text-emerald-700">
          ✓ Đã gửi báo lỗi câu này
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-500 transition-colors hover:bg-amber-50 hover:text-amber-800"
        >
          <Bug className="h-3.5 w-3.5" />
          <span>Báo lỗi câu này (+10 Điểm Chăm nếu đúng)</span>
        </button>
      )}

      <AnimatedModal
        open={open}
        onClose={() => setOpen(false)}
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">
              Báo lỗi Câu {props.questionNumber}
            </h3>
            <p className="text-xs text-slate-500">
              Hệ thống tự đính kèm đề bài, câu trả lời của bạn &amp; đáp án máy chấm
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Đóng cửa sổ gửi góp ý"
            className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <textarea
            rows={4}
            required
            minLength={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả lỗi sai đề, sai đáp án mẫu, thiếu audio hoặc sai chính tả..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-amber-600"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="whitespace-nowrap rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Gửi báo lỗi</span>
            </button>
          </div>
        </form>
      </AnimatedModal>
    </div>
  );
}
