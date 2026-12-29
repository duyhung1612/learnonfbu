"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  HelpCircle,
  Info,
  Loader2,
  LogIn,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { resolveZaloChatHref } from "@/lib/cskh";
import { AuthFlipCard, useCardFlipNav } from "./AuthFlipCard";
import { AnimatedModal, UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { ThemeModeSwitcher } from "./ColorThemeProvider";
import { useToast } from "./ToastProvider";
import {
  IS_TURNSTILE_CLIENT_ENABLED,
  TurnstileWidget,
} from "./TurnstileWidget";
import {
  evaluatePasswordStrength,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
  validateStudentCode,
} from "@/lib/auth/password-policy";

interface ClassOption {
  id: string;
  code: string;
  name: string;
  maxCapacity: number;
  isOpen: boolean;
  studentCount: number;
  materialPrice?: number | null;
}

interface FieldHintEntry {
  key: string;
  label: string;
  hint: string;
  section: 1 | 2 | 3;
  side: "left" | "right";
  topPx: number;
}

function computeHintTopPx(el: HTMLElement): number {
  const card = el.closest("[data-register-card]") as HTMLElement | null;
  if (!card) return 80;
  const elRect = el.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  return Math.max(
    12,
    Math.round(elRect.top - cardRect.top + elRect.height / 2 - 22)
  );
}

function RegisterFieldRow({
  fieldKey,
  htmlFor,
  label,
  hint,
  section,
  side = "right",
  activeHintKey,
  onOpenHint,
  onCloseHint,
  onToggleHint,
  className = "",
  children,
}: {
  fieldKey: string;
  htmlFor?: string;
  label: string;
  hint: string;
  section: 1 | 2 | 3;
  side?: "left" | "right";
  activeHintKey: string | null;
  onOpenHint: (entry: FieldHintEntry) => void;
  onCloseHint: (key: string) => void;
  onToggleHint: (entry: FieldHintEntry) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const isOpen = activeHintKey === fieldKey;
  function buildEntry(el: HTMLElement): FieldHintEntry {
    return {
      key: fieldKey,
      label,
      hint,
      section,
      side,
      topPx: computeHintTopPx(el),
    };
  }
  return (
    <div className={className}>
      <div
        className={`mb-1.5 flex items-center gap-1.5 ${
          side === "left" ? "justify-start" : "justify-between"
        }`}
      >
        {htmlFor ? (
          <label
            htmlFor={htmlFor}
            className={`block text-[13px] font-semibold transition-colors ${
              isOpen ? "text-blue-700" : "text-slate-800"
            }`}
          >
            {label}
          </label>
        ) : (
          <span
            className={`block text-[13px] font-semibold transition-colors ${
              isOpen ? "text-blue-700" : "text-slate-800"
            }`}
          >
            {label}
          </span>
        )}

        <button
          type="button"
          aria-label={`Giải thích ${label}`}
          aria-expanded={isOpen}
          onMouseEnter={(e) => onOpenHint(buildEntry(e.currentTarget))}
          onMouseLeave={() => onCloseHint(fieldKey)}
          onFocus={(e) => onOpenHint(buildEntry(e.currentTarget))}
          onBlur={() => onCloseHint(`blur:${fieldKey}`)}
          onClick={(e) => onToggleHint(buildEntry(e.currentTarget))}
          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            isOpen
              ? "bg-blue-600 text-white shadow-2xs"
              : "text-slate-400 hover:bg-blue-50 hover:text-blue-600"
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        className={`rounded-xl transition-shadow duration-150 ${
          isOpen
            ? "ring-2 ring-blue-500/85 shadow-md shadow-blue-500/15"
            : ""
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function NarrowSectionHint({
  hint,
  section,
  onDismiss,
}: {
  hint: FieldHintEntry | null;
  section: 1 | 2 | 3;
  onDismiss: (key: string) => void;
}) {
  if (!hint || hint.section !== section) return null;
  return (
    <div
      role="status"
      className="flex items-start justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-2 text-xs text-slate-700 min-[1140px]:hidden"
    >
      <div className="space-y-0.5">
        <div className="font-bold text-blue-900">{hint.label}</div>
        <p className="leading-relaxed">{hint.hint}</p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(hint.key)}
        aria-label="Đóng giải thích"
        className="rounded-md p-0.5 text-slate-500 hover:bg-blue-100 hover:text-slate-800"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function RegisterForm({
  classes,
  supportZaloPhone = "0356458178",
  senderEmail = null,
}: {
  classes: ClassOption[];
  supportZaloPhone?: string;
  senderEmail?: string | null;
}) {
  const { isFlippingOut, exitRotateY, flipNavigate } = useCardFlipNav();
  const { showToast } = useToast();
  const zaloSupport = resolveZaloChatHref(supportZaloPhone);
  const inlineAlertRef = useRef<HTMLDivElement | null>(null);
  const successBoxRef = useRef<HTMLDivElement | null>(null);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [gender, setGender] = useState<"MALE" | "FEMALE">("MALE");
  const [classId, setClassId] = useState("");
  const [studentOrder, setStudentOrder] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shakeTick, setShakeTick] = useState(0);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [showGuide, setShowGuide] = useState(false);
  const [hoveredHint, setHoveredHint] = useState<FieldHintEntry | null>(null);
  const [pinnedHint, setPinnedHint] = useState<FieldHintEntry | null>(null);

  function reportFormError(message: string) {
    setError(message);
    setShakeTick((k) => k + 1);
    showToast(message, "err", "Đăng ký chưa thành công", { important: true });
    requestAnimationFrame(() => {
      inlineAlertRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  }

  const activeHint = hoveredHint ?? pinnedHint;
  const activeHintKey = activeHint?.key ?? null;

  function openFieldHint(entry: FieldHintEntry) {
    setHoveredHint(entry);
  }

  function closeFieldHint(key: string) {
    if (key.startsWith("blur:")) {
      const realKey = key.slice(5);
      setHoveredHint((prev) => (prev?.key === realKey ? null : prev));
      setPinnedHint((prev) => (prev?.key === realKey ? null : prev));
      return;
    }
    setHoveredHint((prev) => (prev?.key === key ? null : prev));
  }

  function dismissFieldHint(key: string) {
    setHoveredHint((prev) => (prev?.key === key ? null : prev));
    setPinnedHint((prev) => (prev?.key === key ? null : prev));
  }

  function toggleFieldHint(entry: FieldHintEntry) {
    setHoveredHint(null);
    setPinnedHint((prev) => (prev?.key === entry.key ? null : entry));
  }

  const selectedClass = classes.find((c) => c.id === classId) || null;
  const selectedClassIsPaid =
    Boolean(selectedClass) &&
    typeof selectedClass?.materialPrice === "number" &&
    selectedClass.materialPrice > 0;
  const usernameCheck = username.trim()
    ? validateStudentCode(username)
    : { valid: true as const, error: undefined };
  const passwordStrength = evaluatePasswordStrength(password);
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;
  const passwordsMismatch =
    confirmPassword.length > 0 && password !== confirmPassword;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setSuccessMessage("");

    const cleanUsername = username.trim();
    const mssvValidation = validateStudentCode(cleanUsername);
    if (!mssvValidation.valid) {
      reportFormError(
        mssvValidation.error ||
          "Mã sinh viên (MSV) không đúng định dạng. Vui lòng nhập 6–20 ký tự viết liền không dấu có chữ số (VD: 23548xxxxx)."
      );
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(cleanEmail)) {
      reportFormError(
        "Vui lòng nhập đúng địa chỉ Gmail để dùng lấy lại mật khẩu khi quên và nhận thông báo hệ thống."
      );
      return;
    }

    if (classes.length > 0 && !selectedClass) {
      reportFormError("Vui lòng chọn lớp học phần trước khi đăng ký.");
      return;
    }

    const trimmedOrder = studentOrder.trim();
    let parsedStudentOrder: number | null = null;
    if (trimmedOrder !== "") {
      if (!/^\d+$/.test(trimmedOrder)) {
        reportFormError("Số thứ tự (STT) chỉ được nhập số nguyên dương (VD: 12).");
        return;
      }
      const orderNum = Number(trimmedOrder);
      if (!Number.isInteger(orderNum) || orderNum < 1 || orderNum > 99999) {
        reportFormError("Số thứ tự (STT) phải nằm trong khoảng từ 1 đến 99999.");
        return;
      }
      parsedStudentOrder = orderNum;
    }

    if (!STRONG_PASSWORD_REGEX.test(password)) {
      reportFormError(STRONG_PASSWORD_MESSAGE);
      return;
    }

    if (password !== confirmPassword) {
      reportFormError("Mật khẩu xác nhận không khớp.");
      return;
    }

    if (IS_TURNSTILE_CLIENT_ENABLED && !turnstileToken) {
      reportFormError("Vui lòng hoàn tất xác minh bảo mật trước khi đăng ký.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          username: cleanUsername,
          email: cleanEmail,
          gender,
          classId: classId || null,
          studentOrder: parsedStudentOrder,
          password,
          confirmPassword,
          turnstileToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTurnstileReset((k) => k + 1);
        reportFormError(data.error || "Đăng ký không thành công.");
        setLoading(false);
        return;
      }

      setSubmittedEmail(cleanEmail);
      setSuccessMessage(data.message);
      setFullName("");
      setUsername("");
      setEmail("");
      setStudentOrder("");
      setPassword("");
      setConfirmPassword("");
      setTurnstileReset((k) => k + 1);
      showToast(
        "Đăng ký tài khoản thành công! Yêu cầu của bạn đang chờ Admin/giảng viên duyệt.",
        "ok",
        "Đăng ký thành công",
        { important: true }
      );
      requestAnimationFrame(() => {
        successBoxRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      });
    } catch {
      setTurnstileReset((k) => k + 1);
      reportFormError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col justify-center bg-slate-50 px-4 pt-16 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] sm:py-9">
      <div className="absolute right-4 top-3.5 sm:right-6 sm:top-6">
        <ThemeModeSwitcher />
      </div>
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-4 text-center">
          <Link
            href="/"
            onClick={(e) => flipNavigate(e, "/", "left")}
            className="inline-flex items-center gap-3 rounded-2xl px-3 py-1.5 transition-transform duration-150 hover:bg-white/80 active:scale-[0.97]"
          >
            <Image
              src="/images/learn-english-logo.jpg"
              alt="Logo Learn on FBU — Học tiếng Anh"
              width={56}
              height={56}
              priority
              className="h-12 w-12 rounded-full object-cover shadow-md ring-2 ring-blue-100"
            />
            <div className="text-left">
              <div className="text-lg font-extrabold leading-tight tracking-normal [word-spacing:0.08em] text-slate-900">
                Learn on FBU
              </div>
              <div className="text-xs font-medium text-slate-500">
                Cổng đăng ký tài khoản sinh viên
              </div>
            </div>
          </Link>
        </div>

        <div className="relative" data-register-card>
          <AuthFlipCard
            entryFromDeg={-85}
            exitRotateY={exitRotateY}
            shakeTick={shakeTick}
            className="rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="h-1.5 w-full rounded-t-2xl bg-gradient-to-r from-blue-700 via-sky-500 to-indigo-600" />
            <div className="p-5 sm:p-7">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200/80">
                  <UserPlus className="h-5 w-5" />
                </span>
                <div>
                  <h1 className="text-lg font-bold leading-snug text-slate-900">
                    Đăng ký tài khoản sinh viên
                  </h1>
                  <p className="text-xs text-slate-500">
                    Hoàn tất các thông tin bên dưới để gửi yêu cầu tạo tài khoản
                  </p>
                </div>
              </div>

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs leading-relaxed text-amber-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>Lưu ý quan trọng:</strong> Đăng ký <strong>trực tiếp trên web</strong> (và mọi yêu cầu vào lớp trên web, <strong>kể cả lớp miễn phí</strong>) đều ở trạng thái{" "}
                <strong>Đang chờ Admin/giảng viên duyệt</strong> — được duyệt xong bạn mới vào lớp và làm bài được. (Sinh viên đăng ký qua Google Form hợp lệ sẽ được tự duyệt và nhận Gmail vào học ngay.) Cần hỗ trợ nhắn Zalo:{" "}
                <a
                  href={zaloSupport.zaloHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold underline"
                >
                  {zaloSupport.digits}
                </a>
                .
              </span>
            </div>

            {successMessage ? (
              <div ref={successBoxRef} data-testid="register-success-box" role="status" aria-live="polite" className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <div className="font-bold">Đăng ký thành công — Chờ duyệt</div>
                    <p className="mt-1 text-xs leading-relaxed">
                      {successMessage.includes("Không phải thư rác")
                        ? "Đăng ký tài khoản thành công. Tài khoản của bạn đang ở trạng thái chờ Quản trị viên phê duyệt."
                        : successMessage}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-emerald-900">
                      {submittedEmail ? (
                        <>
                          Thư thông báo đã được gửi tới Gmail: <strong>{submittedEmail}</strong>.{" "}
                        </>
                      ) : null}
                      Hãy kiểm tra cả <strong>Hộp thư chính</strong> và{" "}
                      <strong>Spam/Thư rác</strong>, bấm &ldquo;Không phải thư rác&rdquo; và thêm{" "}
                      <strong>{senderEmail || "địa chỉ Gmail hỗ trợ của Learn on FBU"}</strong> vào danh bạ để lần sau thư vào hộp thư chính. Không nhận được thư, nhắn Zalo hỗ trợ:{" "}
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
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Đến trang Đăng nhập</span>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <UserCheck className="h-3.5 w-3.5 text-blue-700" />
                    <span>1. Thông tin cá nhân &amp; Tài khoản</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <RegisterFieldRow
                      fieldKey="fullName"
                      section={1}
                      side="left"
                      htmlFor="reg-fullName"
                      label="Tên hiển thị *"
                      hint="Nhập họ và tên thật của bạn để hiển thị trong lớp học và trên Bảng Phong Thần."
                      activeHintKey={activeHintKey}
                      onOpenHint={openFieldHint}
                      onCloseHint={closeFieldHint}
                      onToggleHint={toggleFieldHint}
                    >
                      <input
                        id="reg-fullName"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="VD: Nguyễn Văn A"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                      />
                    </RegisterFieldRow>

                    <RegisterFieldRow
                      fieldKey="username"
                      section={1}
                      side="right"
                      htmlFor="reg-username"
                      label="Mã sinh viên (MSV) *"
                      hint="Đây là tên tài khoản duy nhất dùng để đăng nhập. Nhập MSV 6–20 ký tự viết liền không dấu, không khoảng trắng và có chữ số (VD: 23548xxxxx). Mỗi MSV chỉ được đăng ký 1 lần."
                      activeHintKey={activeHintKey}
                      onOpenHint={openFieldHint}
                      onCloseHint={closeFieldHint}
                      onToggleHint={toggleFieldHint}
                    >
                      <input
                        id="reg-username"
                        type="text"
                        required
                        minLength={6}
                        maxLength={20}
                        pattern="(?=.*\d)[A-Za-z0-9_-]{6,20}"
                        title="MSV gồm 6–20 ký tự viết liền không dấu, không khoảng trắng và có chữ số (VD: 23548xxxxx)"
                        aria-invalid={!usernameCheck.valid}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="VD: 23548xxxxx"
                        className={`w-full rounded-xl border bg-white px-3.5 py-2 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-500 outline-none focus:ring-2 ${
                          !usernameCheck.valid
                            ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                            : "border-slate-300 focus:border-blue-600 focus:ring-blue-100"
                        }`}
                      />
                      {!usernameCheck.valid && usernameCheck.error && (
                        <p className="mt-1 text-[11px] font-semibold text-red-600">
                          {usernameCheck.error}
                        </p>
                      )}
                    </RegisterFieldRow>

                    <RegisterFieldRow
                      fieldKey="email"
                      section={1}
                      side="left"
                      htmlFor="reg-email"
                      label="Gmail *"
                      hint="Bắt buộc nhập Gmail đang dùng để nhận thông báo duyệt tài khoản và cấp lại mật khẩu khi quên."
                      activeHintKey={activeHintKey}
                      onOpenHint={openFieldHint}
                      onCloseHint={closeFieldHint}
                      onToggleHint={toggleFieldHint}
                    >
                      <input
                        id="reg-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="VD: nguyenvana@gmail.com"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                      />
                    </RegisterFieldRow>

                    <RegisterFieldRow
                      fieldKey="gender"
                      section={1}
                      side="right"
                      label="Giới tính"
                      hint="Dùng để chọn nhân vật đại diện hiển thị trên Bảng Phong Thần."
                      activeHintKey={activeHintKey}
                      onOpenHint={openFieldHint}
                      onCloseHint={closeFieldHint}
                      onToggleHint={toggleFieldHint}
                    >
                      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-white p-1">
                        {(
                          [
                            { val: "MALE", label: "Nam" },
                            { val: "FEMALE", label: "Nữ" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => setGender(opt.val)}
                            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                              gender === opt.val
                                ? "bg-blue-600 text-white shadow-2xs"
                                : "text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </RegisterFieldRow>
                  </div>
                  <NarrowSectionHint
                    hint={activeHint}
                    section={1}
                    onDismiss={dismissFieldHint}
                  />
                </div>

                {classes.length > 0 && (
                  <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <GraduationCap className="h-3.5 w-3.5 text-blue-700" />
                      <span>2. Lớp học phần &amp; Danh sách lớp</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                      <RegisterFieldRow
                        fieldKey="classId"
                        section={2}
                        side="left"
                        htmlFor="reg-classId"
                        label="Lớp học phần *"
                        hint="Chọn đúng lớp bạn muốn đăng ký theo học. Các lớp có phí sẽ ghi rõ mức giá ngay cạnh tên lớp; mọi yêu cầu đăng ký qua web đều cần Admin hoặc giảng viên duyệt."
                        activeHintKey={activeHintKey}
                        onOpenHint={openFieldHint}
                        onCloseHint={closeFieldHint}
                        onToggleHint={toggleFieldHint}
                        className="sm:col-span-8"
                      >
                        <AnimatedSelect
                          id="reg-classId"
                          ariaLabel="Lớp học phần"
                          size="md"
                          wrapLabel
                          value={classId}
                          onChange={setClassId}
                          placeholder="-- Chọn lớp học phần --"
                          options={[
                            { value: "", label: "-- Chọn lớp học phần --" },
                            ...classes.map((c) => {
                              const isFull = c.studentCount >= c.maxCapacity;
                              const disabled = !c.isOpen || isFull;
                              const isPaid =
                                typeof c.materialPrice === "number" &&
                                c.materialPrice > 0;
                              const priceTag = isPaid
                                ? ` · Có phí ${Math.round(c.materialPrice!).toLocaleString("vi-VN")}đ`
                                : " · Miễn phí";
                              const statusSuffix = !c.isOpen
                                ? " (Đã đóng)"
                                : isFull
                                ? ` (Đã đủ sĩ số ${c.studentCount}/${c.maxCapacity})`
                                : ` (${c.studentCount}/${c.maxCapacity})`;
                              return {
                                value: c.id,
                                label: `${c.code} — ${c.name}${priceTag}${statusSuffix}`,
                                disabled,
                              };
                            }),
                          ]}
                        />
                      </RegisterFieldRow>

                      <RegisterFieldRow
                        fieldKey="studentOrder"
                        section={2}
                        side="right"
                        htmlFor="reg-studentOrder"
                        label="STT trong lớp"
                        hint="Nhập số thứ tự của bạn theo danh sách lớp (không bắt buộc). Hệ thống giữ nguyên đúng số bạn nhập, không tự sắp xếp lại hay chặn số trùng."
                        activeHintKey={activeHintKey}
                        onOpenHint={openFieldHint}
                        onCloseHint={closeFieldHint}
                        onToggleHint={toggleFieldHint}
                        className="sm:col-span-4"
                      >
                        <input
                          id="reg-studentOrder"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={99999}
                          step={1}
                          value={studentOrder}
                          onChange={(e) => setStudentOrder(e.target.value)}
                          placeholder="VD: 12"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                        />
                      </RegisterFieldRow>
                    </div>

                    {selectedClassIsPaid && selectedClass && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        <span>
                          <strong>Cảnh báo lớp có phí:</strong> Lớp{" "}
                          <strong>{selectedClass.code} — {selectedClass.name}</strong> có mức phí{" "}
                          <strong>
                            {Math.round(selectedClass.materialPrice!).toLocaleString("vi-VN")}đ
                          </strong>
                          . Vui lòng xác nhận học phí trước khi gửi yêu cầu hoặc nhắn Zalo CSKH để được hướng dẫn.
                        </span>
                      </div>
                    )}
                    <NarrowSectionHint
                      hint={activeHint}
                      section={2}
                      onDismiss={dismissFieldHint}
                    />
                  </div>
                )}

                <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-700" />
                      <span>3. Thiết lập mật khẩu</span>
                    </div>
                    {password.length > 0 ? (
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4].map((step) => {
                            const filled = passwordStrength.score >= step;
                            const barColor = !filled
                              ? "bg-slate-200"
                              : passwordStrength.tone === "weak"
                              ? "bg-red-500"
                              : passwordStrength.tone === "medium"
                              ? "bg-amber-500"
                              : passwordStrength.tone === "good"
                              ? "bg-blue-500"
                              : "bg-emerald-500";
                            return (
                              <span
                                key={step}
                                className={`h-1.5 w-6 rounded-full transition-colors ${barColor}`}
                              />
                            );
                          })}
                        </div>
                        <span
                          className={`text-[11px] font-bold ${
                            passwordStrength.tone === "weak"
                              ? "text-red-600"
                              : passwordStrength.tone === "medium"
                              ? "text-amber-700"
                              : passwordStrength.tone === "good"
                              ? "text-blue-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {passwordStrength.label}
                        </span>
                      </div>
                    ) : (
                      <span className="fbu-pwd-rule-helper text-[11px] font-semibold">
                        Nên nhập đủ 4 tiêu chí bên dưới
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <RegisterFieldRow
                      fieldKey="password"
                      section={3}
                      side="left"
                      htmlFor="reg-password"
                      label="Mật khẩu *"
                      hint="Bắt buộc ≥ 8 ký tự gồm chữ và số. Khuyến khích đặt mật khẩu mạnh có chữ hoa, chữ thường, chữ số và ký tự đặc biệt (VD dạng: Hoa@2026)."
                      activeHintKey={activeHintKey}
                      onOpenHint={openFieldHint}
                      onCloseHint={closeFieldHint}
                      onToggleHint={toggleFieldHint}
                    >
                      <div className="relative">
                        <input
                          id="reg-password"
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 pr-10 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-500 transition-colors hover:text-slate-800"
                          aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            <motion.span
                              key={showPassword ? "reg-eye-off" : "reg-eye"}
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
                    </RegisterFieldRow>

                    <RegisterFieldRow
                      fieldKey="confirmPassword"
                      section={3}
                      side="right"
                      htmlFor="reg-confirm"
                      label="Xác nhận mật khẩu *"
                      hint="Nhập lại chính xác mật khẩu vừa đặt ở trên để tránh gõ nhầm."
                      activeHintKey={activeHintKey}
                      onOpenHint={openFieldHint}
                      onCloseHint={closeFieldHint}
                      onToggleHint={toggleFieldHint}
                    >
                      <input
                        id="reg-confirm"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                      />
                    </RegisterFieldRow>
                  </div>

                  {(passwordsMatch || passwordsMismatch) && (
                    <div className="flex justify-end">
                      {passwordsMatch ? (
                        <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <Check className="h-3 w-3 shrink-0" />
                          <span>Mật khẩu xác nhận đã khớp</span>
                        </p>
                      ) : (
                        <p className="text-[11px] font-semibold text-red-600">
                          Mật khẩu xác nhận chưa khớp
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-0.5 sm:grid-cols-4">
                    {[
                      {
                        ok: passwordStrength.hasMinLength,
                        label: "Từ 8 ký tự",
                      },
                      {
                        ok: passwordStrength.hasUpperAndLower,
                        label: "Hoa & thường",
                      },
                      {
                        ok: passwordStrength.hasDigit,
                        label: "Có chữ số",
                      },
                      {
                        ok: passwordStrength.hasSpecial,
                        label: "Ký tự đặc biệt",
                      },
                    ].map((rule) => (
                      <div
                        key={rule.label}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                          rule.ok
                            ? "fbu-pwd-rule-chip-ok"
                            : "fbu-pwd-rule-chip"
                        }`}
                      >
                        <Check
                          className="fbu-pwd-rule-icon h-3 w-3 shrink-0"
                        />
                        <span className="truncate">{rule.label}</span>
                      </div>
                    ))}
                  </div>
                  <NarrowSectionHint
                    hint={activeHint}
                    section={3}
                    onDismiss={dismissFieldHint}
                  />
                </div>

                <TurnstileWidget
                  onTokenChange={setTurnstileToken}
                  resetSignal={turnstileReset}
                  className="pt-0.5"
                />

                {error && (
                  <div
                    ref={inlineAlertRef}
                    data-testid="register-inline-error"
                    role="alert"
                    aria-live="assertive"
                    className="flex items-start justify-between gap-2.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm font-medium text-red-900 shadow-xs"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <span className="leading-snug">{error}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setError("")}
                      aria-label="Đóng thông báo lỗi"
                      className="shrink-0 rounded-md p-0.5 text-red-600 transition hover:bg-red-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5 text-center sm:text-left">
                    <div className="text-xs text-slate-600">
                      Đã có tài khoản được duyệt?{" "}
                      <Link
                        href="/login"
                        prefetch
                        onClick={(e) => flipNavigate(e, "/login", "left")}
                        className="font-semibold text-blue-700 transition-colors duration-150 hover:underline"
                      >
                        Đăng nhập ngay
                      </Link>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowGuide(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 active:scale-[0.97]"
                    >
                      <Info className="h-3.5 w-3.5 shrink-0" />
                      <span>Chi tiết hướng dẫn</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || isFlippingOut}
                    className="ux-sheen-btn inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-700/20 hover:from-blue-800 hover:to-indigo-700 hover:shadow-lg active:scale-[0.97] disabled:opacity-60 sm:w-auto sm:min-w-[210px]"
                  >
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{loading ? "Đang xử lý..." : "Đăng ký tài khoản"}</span>
                  </button>
                </div>
                <p className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
                  <strong>Lưu ý nhận Gmail:</strong> Sau khi gửi đăng ký, hãy kiểm tra cả <strong>Hộp thư chính</strong> và mục <strong>Spam/Thư rác</strong>. Nếu thư vào Spam, bấm &ldquo;Không phải thư rác&rdquo; và thêm{" "}
                  <strong>{senderEmail || "địa chỉ Gmail hỗ trợ của Learn on FBU"}</strong> vào danh bạ để lần sau vào hộp thư chính.
                </p>
              </form>
            )}
          </div>
        </AuthFlipCard>

          <AnimatePresence>
            {activeHint && (
              <motion.div
                key={activeHint.key}
                role="tooltip"
                style={{ top: activeHint.topPx }}
                initial={{
                  opacity: 0,
                  x: activeHint.side === "left" ? 6 : -6,
                  scale: 0.97,
                }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  x: activeHint.side === "left" ? 4 : -4,
                  scale: 0.97,
                }}
                transition={{ duration: 0.14, ease: UX_EASE }}
                className={`pointer-events-none absolute z-30 hidden w-52 rounded-2xl border border-blue-200 bg-white p-3.5 text-xs leading-relaxed text-slate-700 shadow-lg ring-1 ring-blue-100/80 min-[1140px]:block xl:w-64 ${
                  activeHint.side === "left"
                    ? "right-full mr-3.5 xl:mr-4"
                    : "left-full ml-3.5 xl:ml-4"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-4 h-3 w-3 rotate-45 bg-white ${
                    activeHint.side === "left"
                      ? "left-full -ml-1.5 border-r border-t border-blue-200"
                      : "right-full -mr-1.5 border-b border-l border-blue-200"
                  }`}
                />
                <div className="mb-1 flex items-center gap-1.5 font-bold text-blue-900">
                  <HelpCircle className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span>{activeHint.label}</span>
                </div>
                <p>{activeHint.hint}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <AnimatedModal
          open={showGuide}
          onClose={() => setShowGuide(false)}
          maxWidthClass="max-w-lg"
          panelClassName="p-0 overflow-hidden"
        >
          <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Info className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Chi tiết hướng dẫn đăng ký
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              aria-label="Đóng hướng dẫn"
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-5 space-y-2.5 text-xs leading-relaxed text-slate-700">
            {[
              <>
                Mỗi mã sinh viên chỉ được đăng ký <strong>1 lần</strong>.
              </>,
              <>
                Bắt buộc nhập <strong>Mã sinh viên</strong> và{" "}
                <strong>Gmail</strong> hợp lệ để hệ thống gửi thông báo duyệt
                tài khoản và hỗ trợ cấp lại mật khẩu qua Gmail khi bạn quên.
              </>,
              selectedClass ? (
                <>
                  Chọn đúng lớp học phần{" "}
                  <strong>{selectedClass.code}</strong>
                  {selectedClassIsPaid
                    ? ` (lớp có phí ${Math.round(selectedClass.materialPrice!).toLocaleString("vi-VN")}đ)`
                    : " (miễn phí)"}
                  . Yêu cầu vào lớp trực tiếp trên web cần Admin hoặc giảng viên duyệt.
                </>
              ) : (
                <>
                  Chọn đúng <strong>lớp học phần</strong> bạn muốn đăng ký theo học. Các lớp có phí sẽ ghi rõ mức giá ngay cạnh tên lớp.
                </>
              ),
              <>
                <strong>Giới tính</strong> dùng để chọn nhân vật hiển thị trên
                Bảng Phong Thần.
              </>,
              <>
                <strong>Mật khẩu</strong> bắt buộc tối thiểu 8 ký tự gồm chữ cái
                và chữ số; khuyến khích thêm chữ hoa và ký tự đặc biệt để bảo
                mật mạnh hơn.
              </>,
              <>
                Sau khi đăng ký, tài khoản sẽ ở trạng thái{" "}
                <strong>Chờ duyệt</strong> — chỉ khi Quản trị viên duyệt xong
                bạn mới đăng nhập và làm bài được.
              </>,
            ].map((item, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-700">
                  {idx + 1}
                </span>
                <div>{item}</div>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 flex justify-end">
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 active:scale-[0.97]"
            >
              Đã hiểu, quay lại đăng ký
            </button>
          </div>
        </AnimatedModal>

        <motion.div
          animate={{ opacity: isFlippingOut ? 0 : 1 }}
          transition={{ duration: 0.16 }}
          className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          <Link
            href="/"
            prefetch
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
            <span>Đăng nhập ngay</span>
          </Link>
        </motion.div>
      </div>
    </div>
  );
}
