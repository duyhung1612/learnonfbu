"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogIn,
  MailCheck,
  UserPlus,
} from "lucide-react";
import { resolveZaloChatHref } from "@/lib/cskh";
import { AuthFlipCard, useCardFlipNav } from "./AuthFlipCard";
import { ThemeModeSwitcher } from "./ColorThemeProvider";

function InitialUsernameSync({
  onInitialUsername,
}: {
  onInitialUsername: (value: string) => void;
}) {
  const searchParams = useSearchParams();
  const initialFromQuery = searchParams.get("u")?.trim() || "";

  useEffect(() => {
    if (initialFromQuery) {
      onInitialUsername(initialFromQuery);
    }
  }, [initialFromQuery, onInitialUsername]);

  return null;
}

export function ForgotPasswordForm({
  supportZaloPhone = "0356458178",
  senderEmail = null,
}: {
  supportZaloPhone?: string;
  senderEmail?: string | null;
} = {}) {
  const { isFlippingOut, exitRotateY, flipNavigate } = useCardFlipNav();
  const zaloSupport = resolveZaloChatHref(supportZaloPhone);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [shakeTick, setShakeTick] = useState(0);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || isFlippingOut) return;
    setError("");
    setSuccessMessage("");

    const cleanUsername = username.trim();
    if (cleanUsername.length < 2) {
      setError("Vui lòng nhập mã đăng nhập (MSV / Mã GV) của bạn.");
      setShakeTick((k) => k + 1);
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(cleanEmail)) {
      setError("Vui lòng nhập đúng địa chỉ Gmail đã liên kết với tài khoản.");
      setShakeTick((k) => k + 1);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: cleanUsername,
          email: cleanEmail,
          note: note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Không thể gửi yêu cầu. Vui lòng thử lại.");
        setShakeTick((k) => k + 1);
        return;
      }
      setSubmittedEmail(cleanEmail);
      setSuccessMessage(
        data?.message ||
          "Yêu cầu đã được tiếp nhận. Vui lòng kiểm tra hộp thư Gmail của bạn."
      );
      setNote("");
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
      setShakeTick((k) => k + 1);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col justify-center bg-slate-50 px-4 pt-16 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] sm:py-10">
      <Suspense fallback={null}>
        <InitialUsernameSync onInitialUsername={(v) => setUsername((prev) => prev || v)} />
      </Suspense>

      <div className="absolute right-4 top-3.5 sm:right-6 sm:top-6">
        <ThemeModeSwitcher />
      </div>

      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <Link
            href="/"
            onClick={(e) => flipNavigate(e, "/", "left")}
            className="inline-flex flex-col items-center gap-2 transition-transform duration-150 active:scale-[0.97]"
          >
            <Image
              src="/images/learn-english-logo.jpg"
              alt="Logo Learn on FBU — Học tiếng Anh"
              width={72}
              height={72}
              priority
              className="h-16 w-16 rounded-full object-cover shadow-md ring-2 ring-blue-100 sm:h-18 sm:w-18"
            />
            <span className="text-xl font-bold tracking-tight text-slate-900">
              Learn on FBU
            </span>
          </Link>
        </div>

        <AuthFlipCard
          entryFromDeg={85}
          exitRotateY={exitRotateY}
          shakeTick={shakeTick}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="mb-5">
            <div className="flex items-center gap-2.5 text-slate-800">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/80">
                <KeyRound className="h-4 w-4" />
              </span>
              <h1 className="text-lg font-bold">Khôi phục mật khẩu qua Gmail</h1>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Nhập đúng mã đăng nhập và Gmail đã lưu trên tài khoản để hệ thống tự động cấp mật khẩu tạm mới.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {successMessage ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <div className="font-bold">Đã tiếp nhận yêu cầu</div>
                  <p className="mt-1 text-xs leading-relaxed">
                    {successMessage}
                  </p>
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                    {submittedEmail ? (
                      <>
                        Nếu thông tin khớp hồ sơ, thư sẽ gửi tới <strong>{submittedEmail}</strong>.{" "}
                      </>
                    ) : null}
                    Hãy kiểm tra cả <strong>Hộp thư chính</strong> và{" "}
                    <strong>Spam/Thư rác</strong>, bấm &ldquo;Không phải thư rác&rdquo; và thêm{" "}
                    <strong>{senderEmail || "địa chỉ Gmail hỗ trợ của Learn on FBU"}</strong> vào danh bạ để lần sau vào hộp thư chính. Chưa nhận được thư, nhắn Zalo hỗ trợ:{" "}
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
              <Link
                href="/login"
                prefetch
                onClick={(e) => flipNavigate(e, "/login", "left")}
                className="ux-sheen-btn inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-700/20 transition-all duration-150 hover:from-blue-800 hover:to-indigo-700 active:scale-[0.97]"
              >
                <LogIn className="h-4 w-4" />
                <span>Quay lại đăng nhập</span>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="forgot-username"
                  className="mb-1.5 block text-sm font-semibold text-slate-800"
                >
                  Mã đăng nhập (MSV / Mã GV) *
                </label>
                <input
                  id="forgot-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ví dụ: 2454800001 hoặc GV001"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-500 outline-none transition-colors duration-200 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label
                  htmlFor="forgot-email"
                  className="mb-1.5 block text-sm font-semibold text-slate-800"
                >
                  Gmail đã lưu của tài khoản *
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Ví dụ: sinhvien@gmail.com"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none transition-colors duration-200 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label
                  htmlFor="forgot-note"
                  className="mb-1.5 block text-sm font-semibold text-slate-800"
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
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none transition-colors duration-200 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || isFlippingOut}
                className="ux-sheen-btn mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-700/20 hover:from-blue-800 hover:to-indigo-700 hover:shadow-lg active:scale-[0.97] disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MailCheck className="h-4 w-4" />
                )}
                <span>{submitting ? "Đang xử lý..." : "Gửi mật khẩu tạm qua Gmail"}</span>
              </button>
            </form>
          )}

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
            • Nếu khớp hồ sơ, mật khẩu tạm sẽ gửi tới Gmail và bắt buộc đổi ngay khi đăng nhập.<br />
            • Nếu chưa thấy, kiểm tra cả <strong>Hộp thư chính</strong> và <strong>Spam/Thư rác</strong>, bấm &ldquo;Không phải thư rác&rdquo; và thêm <strong>{senderEmail || "địa chỉ gửi Learn on FBU"}</strong> vào danh bạ.<br />
            • Không nhận được thư hoặc chưa lưu Gmail? Liên hệ Zalo hỗ trợ:{" "}
            <a
              href={zaloSupport.zaloHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-blue-700 hover:underline"
            >
              {zaloSupport.digits}
            </a>
            .
          </div>

          <div className="mt-4 text-center text-sm text-slate-600">
            Chưa có tài khoản sinh viên?{" "}
            <Link
              href="/register"
              prefetch
              onClick={(e) => flipNavigate(e, "/register", "right")}
              className="inline-flex items-center gap-1 font-semibold text-blue-700 transition-colors duration-150 hover:underline"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Đăng ký ngay</span>
            </Link>
          </div>
        </AuthFlipCard>

        <motion.div
          animate={{ opacity: isFlippingOut ? 0 : 1 }}
          transition={{ duration: 0.16 }}
          className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          <Link
            href="/"
            prefetch={false}
            onClick={(e) => flipNavigate(e, "/", "left")}
            className="group inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-700 shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 hover:shadow-sm active:scale-[0.96]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 group-hover:-translate-x-0.5" />
            <span>Quay lại trang chủ</span>
          </Link>
          <Link
            href="/login"
            prefetch
            onClick={(e) => flipNavigate(e, "/login", "left")}
            className="group inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-3 text-sm font-semibold text-blue-700 shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-blue-300 hover:bg-blue-100 hover:text-blue-800 hover:shadow-sm active:scale-[0.96]"
          >
            <LogIn className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
            <span>Quay lại đăng nhập</span>
          </Link>
        </motion.div>
      </div>
    </div>
  );
}
