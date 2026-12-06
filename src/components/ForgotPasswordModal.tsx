"use client";

import { FormEvent, useState } from "react";
import { CheckCircle2, HelpCircle, Loader2, Send, X } from "lucide-react";

export function ForgotPasswordTrigger({
  initialUsername,
}: {
  initialUsername: string;
}) {
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState(initialUsername);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  function openModal() {
    setUsername(initialUsername);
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

    setSubmitting(true);
    setError("");
    setSuccessMessage("");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          note: note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Không thể gửi yêu cầu. Vui lòng thử lại.");
        return;
      }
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

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-password-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="forgot-password-title"
                  className="text-base font-bold text-slate-900"
                >
                  Yêu cầu cấp lại mật khẩu
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Hệ thống không gửi email tự động. Yêu cầu của bạn sẽ được ghi nhận vào nhật ký Quản trị viên (ADMIN) để đặt lại về mật khẩu tạm <strong className="font-mono text-slate-800">123456</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng hộp thoại"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {successMessage ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <span>{successMessage}</span>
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
                    Mã đăng nhập (MSSV / Mã GV) *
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
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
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
          </div>
        </div>
      )}
    </>
  );
}
