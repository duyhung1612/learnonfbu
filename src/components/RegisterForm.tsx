"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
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
} from "lucide-react";
import { AuthFlipCard, useCardFlipNav } from "./AuthFlipCard";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { ThemeModeSwitcher } from "./ColorThemeProvider";
import {
  IS_TURNSTILE_CLIENT_ENABLED,
  TurnstileWidget,
} from "./TurnstileWidget";
import {
  evaluatePasswordStrength,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
} from "@/lib/auth/password-policy";

interface ClassOption {
  id: string;
  code: string;
  name: string;
  maxCapacity: number;
  isOpen: boolean;
  studentCount: number;
  takenOrders: number[];
}

function RegisterFieldRow({
  fieldKey,
  htmlFor,
  label,
  hint,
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
  activeHintKey: string | null;
  onOpenHint: (key: string) => void;
  onCloseHint: (key: string) => void;
  onToggleHint: (key: string) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const isOpen = activeHintKey === fieldKey;
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        {htmlFor ? (
          <label
            htmlFor={htmlFor}
            className="block text-[13px] font-semibold text-slate-800"
          >
            {label}
          </label>
        ) : (
          <span className="block text-[13px] font-semibold text-slate-800">
            {label}
          </span>
        )}

        <div
          className="relative inline-flex shrink-0"
          onMouseEnter={() => onOpenHint(fieldKey)}
          onMouseLeave={() => onCloseHint(fieldKey)}
        >
          <button
            type="button"
            aria-label={`Giải thích ${label}`}
            aria-expanded={isOpen}
            onClick={() => onToggleHint(fieldKey)}
            onFocus={() => onOpenHint(fieldKey)}
            onBlur={() => onCloseHint(fieldKey)}
            className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
              isOpen
                ? "bg-blue-100 text-blue-700"
                : "text-slate-400 hover:bg-blue-50 hover:text-blue-600"
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>

          <AnimatePresence>
            {isOpen && (
              <motion.div
                role="tooltip"
                initial={{ opacity: 0, y: 4, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 3, scale: 0.97 }}
                transition={{ duration: 0.14, ease: UX_EASE }}
                className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 w-60 max-w-[min(240px,calc(100vw-3rem))] rounded-xl bg-slate-900 px-3 py-2 text-xs font-normal leading-relaxed text-slate-100 shadow-lg ring-1 ring-slate-700/80"
              >
                <span>{hint}</span>
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1 right-1.5 h-2 w-2 rotate-45 bg-slate-900"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {children}
    </div>
  );
}

export function RegisterForm({ classes }: { classes: ClassOption[] }) {
  const { isFlippingOut, exitRotateY, flipNavigate } = useCardFlipNav();
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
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
  const [hoveredHintKey, setHoveredHintKey] = useState<string | null>(null);
  const [pinnedHintKey, setPinnedHintKey] = useState<string | null>(null);

  const activeHintKey = hoveredHintKey ?? pinnedHintKey;

  function openFieldHint(key: string) {
    setHoveredHintKey(key);
  }

  function closeFieldHint(key: string) {
    setHoveredHintKey((prev) => (prev === key ? null : prev));
    setPinnedHintKey((prev) => (prev === key ? null : prev));
  }

  function toggleFieldHint(key: string) {
    setHoveredHintKey(null);
    setPinnedHintKey((prev) => (prev === key ? null : key));
  }

  const selectedClass = classes.find((c) => c.id === classId) || null;
  const parsedOrder = studentOrder.trim() ? Number(studentOrder) : null;
  const isTakenConflict =
    Boolean(selectedClass) &&
    parsedOrder !== null &&
    Number.isInteger(parsedOrder) &&
    selectedClass!.takenOrders.includes(parsedOrder);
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
    if (cleanUsername.length < 3 || !/^[A-Za-z0-9_-]{3,30}$/.test(cleanUsername)) {
      setError(
        "Vui lòng nhập Mã sinh viên (MSSV) hợp lệ từ 3–30 ký tự không dấu (chữ, số, - hoặc _)."
      );
      setShakeTick((k) => k + 1);
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(cleanEmail)) {
      setError(
        "Vui lòng nhập đúng địa chỉ Gmail để dùng lấy lại mật khẩu khi quên và nhận thông báo hệ thống."
      );
      setShakeTick((k) => k + 1);
      return;
    }

    if (classes.length > 0 && !selectedClass) {
      setError("Vui lòng chọn lớp học phần trước khi đăng ký.");
      setShakeTick((k) => k + 1);
      return;
    }

    if (selectedClass) {
      if (
        parsedOrder === null ||
        !Number.isInteger(parsedOrder) ||
        parsedOrder < 1 ||
        parsedOrder > selectedClass.maxCapacity
      ) {
        setError(
          `Vui lòng nhập số thứ tự (STT) hợp lệ từ 1 đến ${selectedClass.maxCapacity}.`
        );
        setShakeTick((k) => k + 1);
        return;
      }
      if (isTakenConflict) {
        setError(
          `Số thứ tự (STT) ${parsedOrder} trong lớp ${selectedClass.code} đã có sinh viên khác đăng ký.`
        );
        setShakeTick((k) => k + 1);
        return;
      }
    }

    if (!STRONG_PASSWORD_REGEX.test(password)) {
      setError(STRONG_PASSWORD_MESSAGE);
      setShakeTick((k) => k + 1);
      return;
    }

    if (password !== confirmPassword) {
      setError("Mật khẩu xác nhận không khớp.");
      setShakeTick((k) => k + 1);
      return;
    }

    if (IS_TURNSTILE_CLIENT_ENABLED && !turnstileToken) {
      setError("Vui lòng hoàn tất xác minh bảo mật trước khi đăng ký.");
      setShakeTick((k) => k + 1);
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
          studentOrder: selectedClass ? parsedOrder : null,
          password,
          confirmPassword,
          turnstileToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng ký không thành công.");
        setTurnstileReset((k) => k + 1);
        setShakeTick((k) => k + 1);
        setLoading(false);
        return;
      }

      setSuccessMessage(data.message);
      setFullName("");
      setUsername("");
      setEmail("");
      setStudentOrder("");
      setPassword("");
      setConfirmPassword("");
      setTurnstileReset((k) => k + 1);
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
      setTurnstileReset((k) => k + 1);
      setShakeTick((k) => k + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col justify-center bg-slate-50 px-4 py-7 sm:py-9">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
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
              <div className="text-lg font-extrabold leading-tight tracking-tight text-slate-900">
                Learn on FBU
              </div>
              <div className="text-xs font-medium text-slate-500">
                Cổng đăng ký tài khoản sinh viên
              </div>
            </div>
          </Link>
        </div>

        <AuthFlipCard
          entryFromDeg={-85}
          exitRotateY={exitRotateY}
          shakeTick={shakeTick}
          className="rounded-2xl border border-slate-200 bg-white shadow-sm"
        >
          <div className="h-1.5 w-full rounded-t-2xl bg-gradient-to-r from-blue-700 via-sky-500 to-indigo-600" />
          <div className="p-5 sm:p-7">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200/80">
                  <UserPlus className="h-5 w-5" />
                </span>
                <div>
                  <h1 className="text-lg font-bold leading-snug text-slate-900">
                    Đăng ký tài khoản học sinh
                  </h1>
                  <p className="text-xs text-slate-500">
                    Bấm hoặc di chuột vào dấu <strong className="text-slate-700">?</strong> cạnh mỗi ô nếu cần xem hướng dẫn
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-expanded={showGuide}
                aria-controls="register-guide-panel"
                onClick={() => setShowGuide((prev) => !prev)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 active:scale-[0.97]"
              >
                <Info className="h-3.5 w-3.5 shrink-0" />
                <span>Chi tiết hướng dẫn</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                    showGuide ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>

            <AnimatePresence initial={false}>
              {showGuide && (
                <motion.div
                  id="register-guide-panel"
                  initial={{ height: 0, opacity: 0, marginBottom: 0 }}
                  animate={{ height: "auto", opacity: 1, marginBottom: 18 }}
                  exit={{ height: 0, opacity: 0, marginBottom: 0 }}
                  transition={{ duration: 0.2, ease: UX_EASE }}
                  className="overflow-hidden"
                >
                  <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 p-3.5 text-xs leading-relaxed text-slate-700">
                    <div className="mb-1.5 font-bold text-blue-900">
                      Chi tiết hướng dẫn đăng ký
                    </div>
                    <ul className="grid gap-1 sm:grid-cols-2 sm:gap-x-4">
                      <li>
                        • Mỗi mã sinh viên chỉ được đăng ký <strong>1 lần</strong>.
                      </li>
                      <li>
                        • <strong>Giới tính</strong> dùng để chọn nhân vật trên Bảng Phong Thần.
                      </li>
                      <li>
                        • Bắt buộc nhập <strong>Mã sinh viên</strong> và{" "}
                        <strong>Gmail</strong> hợp lệ để nhận thông báo duyệt và
                        cấp lại mật khẩu khi quên.
                      </li>
                      <li>
                        • <strong>Mật khẩu</strong> tối thiểu 8 ký tự gồm cả chữ cái và chữ số.
                      </li>
                      <li>
                        •{" "}
                        {selectedClass
                          ? `Nhập đúng STT danh sách lớp ${selectedClass.code} (1–${selectedClass.maxCapacity}).`
                          : "Chọn đúng lớp học phần và nhập đúng số thứ tự (STT) theo danh sách."}
                      </li>
                      <li>
                        • Tài khoản mới sẽ ở trạng thái <strong>Chờ duyệt</strong> trước khi đăng nhập làm bài.
                      </li>
                    </ul>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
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
                    <div className="font-bold">Đăng ký thành công — Chờ duyệt</div>
                    <p className="mt-1 text-xs leading-relaxed">
                      {successMessage}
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
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <UserCheck className="h-3.5 w-3.5 text-blue-700" />
                    <span>1. Thông tin cá nhân &amp; Tài khoản</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <RegisterFieldRow
                      fieldKey="fullName"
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
                        placeholder="Nguyễn Văn An"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                      />
                    </RegisterFieldRow>

                    <RegisterFieldRow
                      fieldKey="username"
                      htmlFor="reg-username"
                      label="Mã sinh viên (MSSV - tài khoản) *"
                      hint="Đây là tên tài khoản dùng để đăng nhập. Nhập MSSV 3–30 ký tự không dấu (VD: 2454800001). Mỗi MSSV chỉ được đăng ký 1 lần."
                      activeHintKey={activeHintKey}
                      onOpenHint={openFieldHint}
                      onCloseHint={closeFieldHint}
                      onToggleHint={toggleFieldHint}
                    >
                      <input
                        id="reg-username"
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="2454800001"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                      />
                    </RegisterFieldRow>

                    <RegisterFieldRow
                      fieldKey="email"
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
                        placeholder="sinhvien@gmail.com"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                      />
                    </RegisterFieldRow>

                    <RegisterFieldRow
                      fieldKey="gender"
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
                </div>

                {classes.length > 0 && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <GraduationCap className="h-3.5 w-3.5 text-blue-700" />
                      <span>2. Lớp học phần &amp; Danh sách lớp</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                      <RegisterFieldRow
                        fieldKey="classId"
                        htmlFor="reg-classId"
                        label="Lớp học phần *"
                        hint="Chọn đúng lớp bạn đang theo học. Khi chọn lớp xong sẽ hiện thêm ô nhập số thứ tự (STT) của lớp đó."
                        activeHintKey={activeHintKey}
                        onOpenHint={openFieldHint}
                        onCloseHint={closeFieldHint}
                        onToggleHint={toggleFieldHint}
                        className={selectedClass ? "sm:col-span-8" : "sm:col-span-12"}
                      >
                        <select
                          id="reg-classId"
                          required
                          value={classId}
                          onChange={(e) => setClassId(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                        >
                          <option value="">-- Chọn lớp học phần --</option>
                          {classes.map((c) => {
                            const isFull = c.studentCount >= c.maxCapacity;
                            const disabled = !c.isOpen || isFull;
                            const statusSuffix = !c.isOpen
                              ? " (Đã đóng)"
                              : isFull
                              ? ` (Lớp đã đủ sĩ số ${c.studentCount}/${c.maxCapacity})`
                              : ` (${c.studentCount}/${c.maxCapacity})`;
                            return (
                              <option key={c.id} value={c.id} disabled={disabled}>
                                {c.code} — {c.name}
                                {statusSuffix}
                              </option>
                            );
                          })}
                        </select>
                      </RegisterFieldRow>

                      {selectedClass && (
                        <RegisterFieldRow
                          fieldKey="studentOrder"
                          htmlFor="reg-studentOrder"
                          label="Số thứ tự (STT) *"
                          hint={`Nhập đúng số thứ tự của bạn theo danh sách lớp ${selectedClass.code} (từ 1 đến ${selectedClass.maxCapacity}). Hệ thống báo ngay nếu STT đã có bạn khác đăng ký.`}
                          activeHintKey={activeHintKey}
                          onOpenHint={openFieldHint}
                          onCloseHint={closeFieldHint}
                          onToggleHint={toggleFieldHint}
                          className="sm:col-span-4"
                        >
                          <input
                            id="reg-studentOrder"
                            type="number"
                            min={1}
                            max={selectedClass.maxCapacity}
                            required
                            value={studentOrder}
                            onChange={(e) => setStudentOrder(e.target.value)}
                            placeholder={`1 – ${selectedClass.maxCapacity}`}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                          />
                        </RegisterFieldRow>
                      )}
                    </div>

                    {selectedClass && selectedClass.takenOrders.length > 0 && (
                      <p className="text-xs leading-relaxed text-slate-600">
                        {"STT đã có người đăng ký: "}
                        <span className="font-mono font-semibold text-slate-800">
                          {selectedClass.takenOrders.join(", ")}
                        </span>
                        {"."}
                      </p>
                    )}
                    {isTakenConflict && selectedClass && (
                      <p className="text-xs font-semibold text-red-600">
                        STT {parsedOrder} trong lớp {selectedClass.code} đã có sinh viên khác đăng ký.
                      </p>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-700" />
                      <span>3. Thiết lập mật khẩu</span>
                    </div>
                    <span className="rounded-lg border border-blue-200 bg-blue-50/80 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                      Nên dùng: ≥ 8 ký tự · Chữ hoa · Chữ thường · Số · Ký tự đặc biệt
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <RegisterFieldRow
                      fieldKey="password"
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

                      {password.length > 0 && (
                        <div className="mt-1.5 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <div className="grid flex-1 grid-cols-4 gap-1">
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
                                    className={`h-1.5 rounded-full transition-colors ${barColor}`}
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
                        </div>
                      )}
                    </RegisterFieldRow>

                    <RegisterFieldRow
                      fieldKey="confirmPassword"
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
                      {passwordsMatch && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <Check className="h-3 w-3 shrink-0" />
                          <span>Mật khẩu xác nhận đã khớp</span>
                        </p>
                      )}
                      {passwordsMismatch && (
                        <p className="mt-1 text-[11px] font-semibold text-red-600">
                          Mật khẩu xác nhận chưa khớp
                        </p>
                      )}
                    </RegisterFieldRow>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                    {[
                      {
                        ok: passwordStrength.hasMinLength,
                        label: "Từ 8 ký tự trở lên",
                      },
                      {
                        ok: passwordStrength.hasUpperAndLower,
                        label: "Chữ hoa & chữ thường",
                      },
                      {
                        ok: passwordStrength.hasDigit,
                        label: "Có chữ số (0–9)",
                      },
                      {
                        ok: passwordStrength.hasSpecial,
                        label: "Ký tự đặc biệt (!@#$...)",
                      },
                    ].map((rule) => (
                      <span
                        key={rule.label}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors ${
                          rule.ok
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-white text-slate-600"
                        }`}
                      >
                        <Check
                          className={`h-3 w-3 shrink-0 ${
                            rule.ok ? "text-emerald-600" : "text-slate-400"
                          }`}
                        />
                        <span>{rule.label}</span>
                      </span>
                    ))}
                  </div>
                </div>

                <TurnstileWidget
                  onTokenChange={setTurnstileToken}
                  resetSignal={turnstileReset}
                  className="pt-0.5"
                />

                <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-center text-xs text-slate-600 sm:text-left">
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
                    type="submit"
                    disabled={loading || isFlippingOut}
                    className="ux-sheen-btn inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-700/20 hover:from-blue-800 hover:to-indigo-700 hover:shadow-lg active:scale-[0.97] disabled:opacity-60 sm:w-auto sm:min-w-[210px]"
                  >
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{loading ? "Đang xử lý..." : "Đăng ký tài khoản"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </AuthFlipCard>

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
