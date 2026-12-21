"use client";

import { FormEvent, useState } from "react";
import { CheckCircle2, HelpCircle, Loader2, Send, X } from "lucide-react";
import { resolveZaloChatHref } from "@/lib/cskh";
import { AnimatedModal } from "./MotionPrimitives";

export function ForgotPasswordTrigger({
  initialUsername,
  supportZaloPhone = "0356458178",
  senderEmail = null,
}: {
  initialUsername: string;
  supportZaloPhone?: string;
  senderEmail?: string | null;
}) {
  const zaloSupport = resolveZaloChatHref(supportZaloPhone);
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState(initialUsername);
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  function openModal() {
    setUsername(initialUsername);
    setEmail("");
    setNote("");
    setError("");
    setSuccessMessage("");
    setOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim()) {
      setError("Vui lòng nhập mã đăng nhập của bạn.");
      return;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(cleanEmail)) {
      setError("Vui lòng nhập đúng địa chỉ Gmail đã liên kết với tài khoản.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccessMessage("");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          email: cleanEmail,
          note: note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Không thể gửi yêu cầu. Vui lòng thử lại.");
        return;
      }
      setSubmittedEmail(cleanEmail);
      setSuccessMessage(
        data?.message ||
          "Đã ghi nhận yêu cầu. Quản trị viên sẽ đặt lại mật khẩu giúp bạn."
      );
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline"
      >
        <HelpCircle className="h-3.5 w-3.5" />
        <span>Quên mật khẩu?</span>
      </button>

      <AnimatedModal
        open={open}
        onClose={() => setOpen(false)}
        maxWidthClass="max-w-md"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="forgot-password-title"
              className="text-base font-bold text-slate-900"
            >
              Quên mật khẩu / Cấp lại qua Gmail
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Nhập đúng mã đăng nhập và Gmail đã lưu trên tài khoản (hoặc Gmail dùng khi mua đơn tài liệu). Nếu khớp, hệ thống sẽ tự gửi mật khẩu tạm qua Gmail để bạn đăng nhập và đổi mật khẩu mới; nếu chưa lưu Gmail, yêu cầu sẽ được chuyển cho Quản trị viên xử lý.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng hộp thoại"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {successMessage ? (
          <div className="mt-4 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div className="space-y-1.5">
                <span>{successMessage}</span>
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                  {submittedEmail ? (
                    <>
                      Nếu thông tin khớp hồ sơ, thư sẽ gửi tới <strong>{submittedEmail}</strong>.{" "}
                    </>
                  ) : null}
                  Hãy kiểm tra cả <strong>Hộp thư chính</strong> và{" "}
                  <strong>Spam/Thư rác</strong>, bấm &ldquo;Không phải thư rác&rdquo; và thêm{" "}
                  <strong>{senderEmail || "địa chỉ Gmail hỗ trợ"}</strong> vào danh bạ để lần sau vào hộp thư chính. Không nhận được thư, nhắn Zalo hỗ trợ:{" "}
                  <a
                    href={zaloSupport.zaloHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold underline"
                  >
                    {zaloSupport.digits}
                  </a>
                  .
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-full rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Đóng và quay lại đăng nhập
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="forgot-username"
                className="mb-1 block text-xs font-semibold text-slate-800"
              >
                Mã đăng nhập (MSV / Mã GV) *
              </label>
              <input
                id="forgot-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ví dụ: 2454800001 hoặc GV001"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label
                htmlFor="forgot-email"
                className="mb-1 block text-xs font-semibold text-slate-800"
              >
                Gmail đã lưu của tài khoản *
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Ví dụ: sinhvien@gmail.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label
                htmlFor="forgot-note"
                className="mb-1 block text-xs font-semibold text-slate-800"
              >
                Lớp học phần / Ghi chú liên hệ (tuỳ chọn)
              </label>
              <input
                id="forgot-note"
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ví dụ: Lớp DTA204901 - SĐT/Zalo ..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{submitting ? "Đang gửi..." : "Gửi yêu cầu"}</span>
              </button>
            </div>
          </form>
        )}
      </AnimatedModal>
    </>
  );
}
