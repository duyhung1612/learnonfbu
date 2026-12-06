"use client";

import { useState } from "react";
import Link from "next/link";
import { Bug, Loader2, MessageSquarePlus, Send, X } from "lucide-react";
import { useToast } from "./ToastProvider";

export function FeedbackNavButton() {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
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
      setOpen(false);
    } catch {
      showToast("Lỗi kết nối khi gửi góp ý.", "err");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
        title="Góp ý hoặc báo lỗi trên trang này"
      >
        <MessageSquarePlus className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Góp ý</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Gửi Góp ý · Báo lỗi hệ thống
                </h2>
                <p className="text-xs text-slate-500">
                  Giáo viên / Quản trị viên sẽ tiếp nhận và phản hồi trực tiếp
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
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

              <div className="flex items-center justify-between pt-2">
                <Link
                  href="/feedback"
                  onClick={() => setOpen(false)}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Xem góp ý của tôi →
                </Link>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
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
          </div>
        </div>
      )}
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

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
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
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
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
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Gửi báo lỗi</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
