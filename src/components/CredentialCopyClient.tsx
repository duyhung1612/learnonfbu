"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  ShieldCheck,
  User,
} from "lucide-react";
import { ThemeModeSwitcher } from "./ColorThemeProvider";
import type { ResolvedCredentialTicket } from "@/lib/credential-copy-ticket";

async function copyExactText(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.top = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function CredentialCopyClient({
  ticket,
  focus,
}: {
  ticket: ResolvedCredentialTicket;
  focus: "username" | "password" | "both" | null;
}) {
  const [showPassword, setShowPassword] = useState(true);
  const [copiedKey, setCopiedKey] = useState<
    "username" | "password" | "both" | null
  >(null);
  const [copyFailed, setCopyFailed] = useState(false);

  async function handleCopy(
    key: "username" | "password" | "both",
    value: string
  ) {
    setCopyFailed(false);
    const ok = await copyExactText(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2800);
    } else {
      setCopyFailed(true);
    }
  }

  const bothText =
    ticket.ok && ticket.password
      ? `Tài khoản: ${ticket.username}\nMật khẩu: ${ticket.password}`
      : ticket.ok
      ? `Tài khoản: ${ticket.username}`
      : "";

  return (
    <div className="relative flex min-h-screen flex-col justify-center bg-slate-50 px-4 pt-16 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] sm:py-10">
      <div className="absolute right-4 top-3.5 sm:right-6 sm:top-6">
        <ThemeModeSwitcher />
      </div>

      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="text-center">
          <Link
            href="/"
            className="inline-flex flex-col items-center gap-2 transition-transform active:scale-[0.97]"
          >
            <Image
              src="/images/learn-english-logo.jpg"
              alt="Logo Learn on FBU"
              width={64}
              height={64}
              priority
              className="h-14 w-14 rounded-full object-cover shadow-md ring-2 ring-blue-100 sm:h-16 sm:w-16"
            />
            <span className="text-lg font-bold text-slate-900 sm:text-xl">
              Learn on FBU
            </span>
          </Link>
        </div>

        <section
          data-testid="credential-copy-card"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 space-y-4"
        >
          {!ticket.ok ? (
            <div data-testid="credential-copy-invalid" className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <AlertCircle className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-extrabold text-slate-900">
                  {ticket.reason === "PASSWORD_CHANGED"
                    ? "Liên kết copy mật khẩu tạm đã hết hiệu lực"
                    : ticket.reason === "EXPIRED"
                    ? "Liên kết copy đã hết hạn"
                    : "Liên kết không hợp lệ hoặc đã hết hạn"}
                </h1>
                <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                  {ticket.reason === "PASSWORD_CHANGED"
                    ? "Tài khoản này đã được đổi sang mật khẩu mới, nên mật khẩu tạm cũ không còn dùng được nữa. Vui lòng đăng nhập bằng mật khẩu mới của bạn."
                    : "Liên kết copy nhanh chỉ có hiệu lực trong thời gian ngắn để bảo vệ tài khoản. Bạn có thể đăng nhập trực tiếp hoặc dùng chức năng Quên mật khẩu."}
                </p>
              </div>
              {ticket.username && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left space-y-2">
                  <div className="text-xs font-semibold text-slate-600">
                    Tên đăng nhập / MSV của bạn:
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code
                      data-testid="credential-copy-username-value"
                      className="select-all font-mono text-base font-extrabold text-slate-900 break-all"
                    >
                      {ticket.username}
                    </code>
                    <button
                      type="button"
                      data-testid="btn-copy-username"
                      onClick={() => void handleCopy("username", ticket.username!)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800"
                    >
                      {copiedKey === "username" ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedKey === "username" ? "Đã copy" : "Copy tài khoản"}
                      </span>
                    </button>
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <Link
                  href="/login"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Mở trang đăng nhập</span>
                </Link>
                <Link
                  href="/forgot-password"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>Quên mật khẩu</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h1 className="text-base font-extrabold text-slate-900 sm:text-lg">
                    Copy nhanh thông tin đăng nhập
                  </h1>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Bấm nút Copy để sao chép đúng 100%, không thừa khoảng trắng hay dấu hai chấm, rồi dán vào trang đăng nhập.
                  </p>
                </div>
              </div>

              {copyFailed && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Trình duyệt chặn copy tự động. Bạn hãy bấm giữ vào chữ trong khung để chọn và sao chép trực tiếp.
                </div>
              )}

              {/* 1. Tên đăng nhập / MSV */}
              <div
                className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                  focus === "username"
                    ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-200"
                    : "border-slate-200 bg-slate-50/70"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <User className="h-3.5 w-3.5 text-blue-700" />
                  <span>Tên đăng nhập / MSV</span>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5">
                    <code
                      data-testid="credential-copy-username-value"
                      className="block select-all font-mono text-base font-extrabold tracking-wide text-slate-950 break-all"
                    >
                      {ticket.username}
                    </code>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-copy-username"
                    onClick={() => void handleCopy("username", ticket.username)}
                    className={`inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition active:scale-[0.97] ${
                      copiedKey === "username"
                        ? "bg-emerald-600 text-white"
                        : "bg-blue-700 text-white hover:bg-blue-800"
                    }`}
                  >
                    {copiedKey === "username" ? (
                      <Check className="h-4 w-4 shrink-0" />
                    ) : (
                      <Copy className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {copiedKey === "username"
                        ? "Đã copy tài khoản"
                        : "Copy tài khoản"}
                    </span>
                  </button>
                </div>
              </div>

              {/* 2. Mật khẩu tạm / Mật khẩu mới */}
              {ticket.password && (
                <div
                  className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                    focus === "password"
                      ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-200"
                      : "border-slate-200 bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                      <span>{ticket.passwordLabel}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                    >
                      {showPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                      <span>{showPassword ? "Ẩn" : "Hiện"}</span>
                    </button>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5">
                      <code
                        data-testid="credential-copy-password-value"
                        className="block select-all font-mono text-base font-extrabold tracking-wide text-slate-950 break-all"
                      >
                        {showPassword
                          ? ticket.password
                          : "•".repeat(Math.max(8, ticket.password.length))}
                      </code>
                    </div>
                    <button
                      type="button"
                      data-testid="btn-copy-password"
                      onClick={() =>
                        void handleCopy("password", ticket.password!)
                      }
                      className={`inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition active:scale-[0.97] ${
                        copiedKey === "password"
                          ? "bg-emerald-600 text-white"
                          : "bg-amber-600 text-white hover:bg-amber-700"
                      }`}
                    >
                      {copiedKey === "password" ? (
                        <Check className="h-4 w-4 shrink-0" />
                      ) : (
                        <Copy className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {copiedKey === "password"
                          ? "Đã copy mật khẩu"
                          : "Copy mật khẩu"}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* 3. Copy cả tài khoản + mật khẩu */}
              {ticket.password && (
                <div
                  className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                    focus === "both"
                      ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-200"
                      : "border-slate-200 bg-slate-50/70"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-700">
                    Sao chép cả hai dòng (có thể dán thẳng vào ô Mã đăng nhập)
                  </div>
                  <pre
                    data-testid="credential-copy-both-preview"
                    className="select-all whitespace-pre-wrap break-all rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold leading-relaxed text-slate-800"
                  >
                    {bothText}
                  </pre>
                  <button
                    type="button"
                    data-testid="btn-copy-both"
                    onClick={() => void handleCopy("both", bothText)}
                    className={`inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition active:scale-[0.98] ${
                      copiedKey === "both"
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    {copiedKey === "both" ? (
                      <Check className="h-4 w-4 shrink-0" />
                    ) : (
                      <Copy className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {copiedKey === "both"
                        ? "Đã copy cả tài khoản + mật khẩu"
                        : "Copy cả tài khoản + mật khẩu"}
                    </span>
                  </button>
                </div>
              )}

              {/* 4. Mở trang đăng nhập */}
              <div className="pt-1">
                <Link
                  href="/login"
                  data-testid="btn-open-login-from-copy"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:from-blue-800 hover:to-indigo-700 active:scale-[0.98]"
                >
                  <LogIn className="h-4 w-4 shrink-0" />
                  <span>Mở trang đăng nhập</span>
                </Link>
              </div>

              <p className="text-center text-[11px] leading-relaxed text-slate-500">
                Vì an toàn, trang này không đưa mật khẩu lên đường dẫn và sẽ tự hết hiệu lực ngay khi bạn đổi mật khẩu mới.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
