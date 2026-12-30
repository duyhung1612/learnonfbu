"use client";

import Image from "next/image";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  LogIn,
  UserPlus,
} from "lucide-react";
import { AuthFlipCard, useCardFlipNav } from "@/components/AuthFlipCard";
import { UX_SPRING } from "@/components/MotionPrimitives";
import { ThemeModeSwitcher } from "@/components/ColorThemeProvider";
import { markPremiumLoginWelcome } from "@/components/PremiumMomentEffect";
import { resolveZaloChatHref } from "@/lib/cskh";
import {
  REVOKED_NOTICE_STORAGE_KEY,
  sanitizeRevokedNotice,
  type RevokedSessionNotice,
} from "@/lib/auth/revoked-notice";
import { formatVietnamDateTime } from "@/lib/vn-time";
import {
  IS_TURNSTILE_CLIENT_ENABLED,
  TurnstileWidget,
} from "@/components/TurnstileWidget";

function AuthRequiredNotice({
  initialRevokedNotice,
}: {
  initialRevokedNotice?: RevokedSessionNotice | null;
}) {
  const searchParams = useSearchParams();
  const reason = searchParams.get("reason");
  const [clientFallbackNotice, setClientFallbackNotice] =
    useState<RevokedSessionNotice | null>(null);

  useEffect(() => {
    if (initialRevokedNotice || typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(REVOKED_NOTICE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const valid = sanitizeRevokedNotice(parsed);
      if (valid && (!reason || valid.reason === reason)) {
        queueMicrotask(() => setClientFallbackNotice(valid));
      }
    } catch {
      // ignore storage errors
    }
  }, [initialRevokedNotice, reason]);

  const activeNotice = initialRevokedNotice ?? clientFallbackNotice;
  const effectiveReason = reason || activeNotice?.reason || null;
  if (!effectiveReason) return null;

  if (effectiveReason === "account_locked") {
    const notice =
      activeNotice?.reason === "account_locked" ? activeNotice : null;
    const lockedAtText = notice?.lockedAt
      ? formatVietnamDateTime(notice.lockedAt)
      : null;
    const lockedUntilText = notice?.lockedUntil
      ? formatVietnamDateTime(notice.lockedUntil)
      : null;
    const isPermanent = Boolean(
      notice && (notice.isPermanentLock || !notice.lockedUntil)
    );
    const lockReasonText = notice?.lockReason?.trim() || null;

    return (
      <div
        role="alert"
        data-testid="login-revoked-alert"
        className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 space-y-2 break-words"
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div className="font-bold leading-snug">
            Tài khoản của bạn đang bị khóa — phiên cũ đã bị đăng xuất ngay lập tức.
          </div>
        </div>
        {notice ? (
          <div className="space-y-1 pl-6 text-xs leading-relaxed">
            {lockedAtText && (
              <div>
                <span className="font-semibold">Bắt đầu khóa:</span>{" "}
                <span className="font-mono">{lockedAtText}</span> (giờ Việt Nam)
              </div>
            )}
            <div data-testid="login-revoked-lock-expiry">
              <span className="font-semibold">Thời hạn khóa:</span>{" "}
              {isPermanent ? (
                <strong className="text-red-700">Vĩnh viễn (không tự mở)</strong>
              ) : lockedUntilText ? (
                <>
                  Khóa đến{" "}
                  <strong className="font-mono text-red-700">
                    {lockedUntilText}
                  </strong>{" "}
                  (giờ Việt Nam)
                </>
              ) : (
                <strong>Đang bị khóa bởi Quản trị viên</strong>
              )}
            </div>
            {lockReasonText && (
              <div data-testid="login-revoked-lock-reason">
                <span className="font-semibold">Lý do:</span> {lockReasonText}
              </div>
            )}
            <div className="pt-0.5 text-[11px] opacity-90">
              {isPermanent
                ? "Toàn bộ lớp học, điểm số và lượt làm bài vẫn được lưu giữ. Vui lòng liên hệ Quản trị viên nếu cần hỗ trợ."
                : "Khi hết hạn khóa, tài khoản sẽ tự mở khóa và bạn có thể đăng nhập lại (lớp học, điểm số và bài làm vẫn giữ nguyên)."}
            </div>
          </div>
        ) : (
          <p className="pl-6 text-xs leading-relaxed">
            Hãy nhập thông tin đăng nhập bên dưới để xem lý do &amp; thời hạn mở khóa hoặc liên hệ Quản trị viên.
          </p>
        )}
      </div>
    );
  }

  if (effectiveReason === "account_deleted") {
    const notice =
      activeNotice?.reason === "account_deleted" ? activeNotice : null;
    const deletedAtText = notice?.deletedAt
      ? formatVietnamDateTime(notice.deletedAt)
      : null;
    const purgeAtText = notice?.purgeAt
      ? formatVietnamDateTime(notice.purgeAt)
      : null;
    const deleteReasonText = notice?.deletedReason?.trim() || null;

    return (
      <div
        role="alert"
        data-testid="login-revoked-alert"
        className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 space-y-2 break-words"
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div className="font-bold leading-snug">
            Tài khoản của bạn đã bị Quản trị viên xóa vào thùng rác (30 ngày) — phiên cũ đã bị đăng xuất ngay.
          </div>
        </div>
        {notice && (deletedAtText || purgeAtText || deleteReasonText) ? (
          <div className="space-y-1 pl-6 text-xs leading-relaxed">
            {deletedAtText && (
              <div>
                <span className="font-semibold">Thời điểm xóa:</span>{" "}
                <span className="font-mono">{deletedAtText}</span> (giờ Việt Nam)
              </div>
            )}
            {purgeAtText && (
              <div data-testid="login-revoked-purge-date">
                <span className="font-semibold">Tự xóa vĩnh viễn vào:</span>{" "}
                <strong className="font-mono text-red-700">{purgeAtText}</strong>{" "}
                (giờ Việt Nam)
              </div>
            )}
            {deleteReasonText && (
              <div data-testid="login-revoked-delete-reason">
                <span className="font-semibold">Lý do:</span> {deleteReasonText}
              </div>
            )}
            <div className="pt-0.5 text-[11px] opacity-90">
              Trong vòng 30 ngày Quản trị viên có thể khôi phục lại toàn bộ lớp học, điểm số và lượt làm bài.
            </div>
          </div>
        ) : (
          <p className="pl-6 text-xs leading-relaxed">
            Vui lòng liên hệ Quản trị viên nếu cần khôi phục tài khoản trong thời hạn 30 ngày.
          </p>
        )}
      </div>
    );
  }

  if (effectiveReason === "session_revoked") {
    return (
      <div
        role="alert"
        data-testid="login-revoked-alert"
        className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <span>
          Phiên đăng nhập trước đó đã hết hiệu lực hoặc được Quản trị viên làm mới. Vui lòng đăng nhập lại.
        </span>
      </div>
    );
  }

  if (effectiveReason !== "auth_required") return null;

  return (
    <div
      role="alert"
      className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <span>
        Vui lòng đăng nhập bằng tài khoản được cấp để truy cập nội dung này.
      </span>
    </div>
  );
}

function cleanPastedCredential(raw: string): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    .replace(/\u00A0/g, " ")
    .trim();
}

function stripCredentialLabelPrefix(
  raw: string,
  kind: "username" | "password"
): string {
  const cleaned = cleanPastedCredential(raw);
  if (kind === "username") {
    return cleaned
      .replace(
        /^(?:tên đăng nhập(?:\s*\(msv\))?|tài khoản|mã đăng nhập|msv|mssv)\s*[:：]\s*/i,
        ""
      )
      .trim();
  }
  return cleaned
    .replace(/^(?:mật khẩu(?:\s*(?:tạm|mới))?|password)\s*[:：]\s*/i, "")
    .trim();
}

function parseCombinedCredentialPaste(
  raw: string
): { username: string; password: string } | null {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => cleanPastedCredential(l))
    .filter(Boolean);
  if (lines.length < 2) return null;

  let foundUser = "";
  let foundPass = "";
  for (const line of lines) {
    const userMatch = line.match(
      /^(?:tên đăng nhập(?:\s*\(msv\))?|tài khoản|mã đăng nhập|msv|mssv)\s*[:：]\s*(.+)$/i
    );
    if (userMatch && !foundUser) {
      foundUser = cleanPastedCredential(userMatch[1]);
      continue;
    }
    const passMatch = line.match(
      /^(?:mật khẩu(?:\s*(?:tạm|mới))?|password)\s*[:：]\s*(.+)$/i
    );
    if (passMatch && !foundPass) {
      foundPass = cleanPastedCredential(passMatch[1]);
    }
  }
  if (foundUser && foundPass) {
    return { username: foundUser, password: foundPass };
  }
  return null;
}

export function LoginFormClient({
  supportZaloPhone = "0356458178",
  senderEmail = null,
  nextPath = null,
  initialRevokedNotice = null,
}: {
  supportZaloPhone?: string;
  senderEmail?: string | null;
  nextPath?: string | null;
  initialRevokedNotice?: RevokedSessionNotice | null;
} = {}) {
  const { isFlippingOut, exitRotateY, flipNavigate } = useCardFlipNav();
  const zaloSupport = resolveZaloChatHref(supportZaloPhone);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [shakeTick, setShakeTick] = useState(0);
  const [error, setError] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || leaving || loginSuccess) return;
    if (IS_TURNSTILE_CLIENT_ENABLED && !turnstileToken) {
      setError("Vui lòng hoàn tất xác minh bảo mật trước khi đăng nhập.");
      setShakeTick((k) => k + 1);
      return;
    }
    setError("");
    setLoading(true);

    const cleanUsername = cleanPastedCredential(username);
    const cleanPassword = cleanPastedCredential(password);
    if (cleanUsername !== username) setUsername(cleanUsername);
    if (cleanPassword !== password) setPassword(cleanPassword);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: cleanUsername,
          password: cleanPassword,
          turnstileToken,
          ...(nextPath ? { next: nextPath } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng nhập không thành công.");
        setTurnstileReset((k) => k + 1);
        setShakeTick((k) => k + 1);
        setLoading(false);
        return;
      }

      setLoading(false);
      setLoginSuccess(true);
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.removeItem(REVOKED_NOTICE_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
      if (data?.user?.isPremium) {
        markPremiumLoginWelcome();
      }
      const nextReduce = Boolean(data?.user?.reduceMotion);
      if (typeof document !== "undefined") {
        if (nextReduce) {
          document.documentElement.dataset.reduceMotion = "true";
        } else {
          delete document.documentElement.dataset.reduceMotion;
        }
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-motion-change", {
            detail: { reduceMotion: nextReduce },
          })
        );
      }
      const dest = data.redirectTo || "/";
      redirectTimerRef.current = window.setTimeout(() => {
        setLeaving(true);
        // Full navigation ensures RootLayout re-reads session cookie and mounts the exact role header immediately.
        window.location.assign(dest);
      }, 150);
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
      setTurnstileReset((k) => k + 1);
      setShakeTick((k) => k + 1);
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col justify-center bg-slate-50 px-4 pt-16 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] sm:py-10">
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
            <span className="text-xl font-bold tracking-normal [word-spacing:0.08em] text-slate-900">
              Learn on FBU
            </span>
          </Link>
        </div>

        <AuthFlipCard
          entryFromDeg={85}
          exitRotateY={exitRotateY}
          leavingFade={leaving}
          shakeTick={shakeTick}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="flex items-center gap-2 text-slate-800 mb-5">
            <LockKeyhole className="h-5 w-5 text-blue-700" />
            <h1 className="text-lg font-bold">Đăng nhập hệ thống</h1>
          </div>

          {error ? (
            <div
              role="alert"
              data-testid="login-error-alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 whitespace-pre-line break-words"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          ) : (
            <Suspense fallback={null}>
              <AuthRequiredNotice initialRevokedNotice={initialRevokedNotice} />
            </Suspense>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="username"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Mã đăng nhập
              </label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData("text") ?? "";
                  if (!pasted) return;
                  e.preventDefault();
                  const combined = parseCombinedCredentialPaste(pasted);
                  if (combined) {
                    setUsername(combined.username);
                    setPassword(combined.password);
                    setError("");
                    return;
                  }
                  setUsername(stripCredentialLabelPrefix(pasted, "username"));
                  setError("");
                }}
                placeholder="MSV hoặc mã GV (VD: 23548xxxxx)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-500 outline-none transition-colors duration-200 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="password"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Mật khẩu
                </label>
                <Link
                  href={
                    username.trim()
                      ? `/forgot-password?u=${encodeURIComponent(username.trim())}`
                      : "/forgot-password"
                  }
                  prefetch
                  onClick={(e) =>
                    flipNavigate(
                      e,
                      username.trim()
                        ? `/forgot-password?u=${encodeURIComponent(username.trim())}`
                        : "/forgot-password",
                      "right"
                    )
                  }
                  className="fbu-forgot-pwd-link inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold shadow-2xs transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.97]"
                >
                  <KeyRound className="h-3.5 w-3.5 shrink-0" />
                  <span>Quên mật khẩu?</span>
                </Link>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData("text") ?? "";
                    if (!pasted) return;
                    e.preventDefault();
                    const combined = parseCombinedCredentialPaste(pasted);
                    if (combined) {
                      if (!username.trim()) setUsername(combined.username);
                      setPassword(combined.password);
                      setError("");
                      return;
                    }
                    setPassword(stripCredentialLabelPrefix(pasted, "password"));
                    setError("");
                  }}
                  placeholder="Nhập mật khẩu"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-500 outline-none transition-colors duration-200 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-500 transition-colors hover:text-slate-800"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={showPassword ? "eye-off" : "eye"}
                      initial={{ scale: 0.65, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.65, opacity: 0 }}
                      transition={{ duration: 0.14, ease: UX_SPRING }}
                      className="block"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </motion.span>
                  </AnimatePresence>
                </button>
              </div>
            </div>

            <TurnstileWidget
              onTokenChange={setTurnstileToken}
              resetSignal={turnstileReset}
              className="pt-1"
            />

            <button
              type="submit"
              disabled={loading || leaving || loginSuccess || isFlippingOut}
              className={`ux-sheen-btn mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-md active:scale-[0.97] disabled:opacity-90 ${
                loginSuccess
                  ? "bg-emerald-600 shadow-emerald-700/20 hover:bg-emerald-600"
                  : "bg-blue-700 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 shadow-blue-700/20 hover:from-blue-800 hover:to-indigo-700 hover:shadow-lg"
              }`}
            >
              {loginSuccess ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : loading || leaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              <span>
                {loginSuccess
                  ? "Đăng nhập thành công"
                  : loading || leaving
                  ? "Đang xử lý..."
                  : "Đăng nhập"}
              </span>
            </button>
          </form>

          <p className="mt-4 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2.5 text-[11px] leading-relaxed text-amber-950">
            <strong>Lưu ý cho sinh viên mới:</strong> Đăng ký <strong>trực tiếp qua web</strong> cần chờ{" "}
            <strong>Admin hoặc giảng viên duyệt</strong> mới vào lớp và làm bài được (<strong>kể cả lớp miễn phí</strong>). Nếu đăng ký qua <strong>Google Form hợp lệ</strong>, tài khoản đã được tự duyệt và gửi Gmail kèm mật khẩu tạm để vào học ngay. Nếu chưa thấy thư, hãy kiểm tra cả <strong>Hộp thư chính</strong> và <strong>Spam/Thư rác</strong>, bấm &ldquo;Không phải thư rác&rdquo; và thêm{" "}
            <strong>{senderEmail || "địa chỉ Gmail hỗ trợ của Learn on FBU"}</strong> vào danh bạ để lần sau vào hộp thư chính. Cần hỗ trợ nhắn Zalo CSKH:{" "}
            <a
              href={zaloSupport.zaloHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-blue-700 hover:underline"
            >
              {zaloSupport.digits}
            </a>
            .
          </p>
        </AuthFlipCard>

        <motion.div
          animate={{ opacity: isFlippingOut || leaving ? 0 : 1 }}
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
            href="/register"
            prefetch
            onClick={(e) => flipNavigate(e, "/register", "right")}
            className="group inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-3 text-sm font-semibold text-blue-700 shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-blue-300 hover:bg-blue-100 hover:text-blue-800 hover:shadow-sm active:scale-[0.96]"
          >
            <UserPlus className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:rotate-12" />
            <span>Đăng ký tài khoản mới</span>
          </Link>
        </motion.div>
      </div>
    </div>
  );
}
