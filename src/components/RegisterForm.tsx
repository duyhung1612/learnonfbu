"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  HelpCircle,
  Info,
  Loader2,
  LogIn,
  UserPlus,
} from "lucide-react";
import { AuthFlipCard, useCardFlipNav } from "./AuthFlipCard";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { ThemeModeSwitcher } from "./ColorThemeProvider";
import {
  IS_TURNSTILE_CLIENT_ENABLED,
  TurnstileWidget,
} from "./TurnstileWidget";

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
  children: React.ReactNode;
}) {
  const isOpen = activeHintKey === fieldKey;
  return (
    <div
      className="relative"
      onMouseEnter={() => onOpenHint(fieldKey)}
      onMouseLeave={() => onCloseHint(fieldKey)}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        {htmlFor ? (
          <label
            htmlFor={htmlFor}
            className="block text-sm font-semibold text-slate-800"
          >
            {label}
          </label>
        ) : (
          <span className="block text-sm font-semibold text-slate-800">
            {label}
          </span>
        )}

        <button
          type="button"
          aria-label={`Giải thích ${label}`}
          aria-expanded={isOpen}
          onClick={() => onToggleHint(fieldKey)}
          onFocus={() => onOpenHint(fieldKey)}
          onBlur={() => onCloseHint(fieldKey)}
          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            isOpen
              ? "bg-blue-100 text-blue-700"
              : "text-slate-400 hover:bg-blue-50 hover:text-blue-600"
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="pointer-events-none absolute left-full top-1/2 z-30 ml-10 hidden -translate-y-1/2 min-[900px]:block lg:ml-11">
        <AnimatePresence>
          {isOpen && (
            <motion.div
              role="tooltip"
              initial={{ opacity: 0, x: -6, scale: 0.97 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -4, scale: 0.97 }}
              transition={{ duration: 0.14, ease: UX_EASE }}
              className="relative w-52 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-normal leading-relaxed text-slate-100 shadow-lg ring-1 ring-slate-700/80 lg:w-64"
            >
              <span
                aria-hidden="true"
                className="absolute right-full top-1/2 -mr-1 h-2.5 w-2.5 -translate-y-1/2 rotate-45 bg-slate-900"
              />
              <span>{hint}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {children}

      {isOpen && (
        <p
          role="tooltip"
          className="mt-1.5 rounded-lg border border-blue-200 bg-blue-50/90 px-2.5 py-1.5 text-xs leading-relaxed text-slate-700 min-[900px]:hidden"
        >
          {hint}
        </p>
      )}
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

    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,100}$/.test(password)) {
      setError("Mật khẩu phải có ít nhất 8 ký tự, bao gồm cả chữ cái và chữ số.");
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
    <div className="relative min-h-screen flex flex-col justify-center bg-slate-50 px-4 py-10">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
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
              className="h-16 w-16 rounded-full object-cover shadow-md ring-2 ring-blue-100"
            />
            <span className="text-xl font-bold tracking-tight text-slate-900">
              Learn on FBU
            </span>
          </Link>
        </div>

        <AuthFlipCard
          entryFromDeg={-85}
          exitRotateY={exitRotateY}
          shakeTick={shakeTick}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-slate-800">
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-blue-700" />
              <h1 className="text-lg font-bold">Đăng ký tài khoản học sinh</h1>
            </div>
            <button
              type="button"
              aria-expanded={showGuide}
              aria-controls="register-guide-panel"
              onClick={() => setShowGuide((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 active:scale-[0.97]"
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
                animate={{ height: "auto", opacity: 1, marginBottom: 20 }}
                exit={{ height: 0, opacity: 0, marginBottom: 0 }}
                transition={{ duration: 0.2, ease: UX_EASE }}
                className="overflow-hidden"
              >
                <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 p-3.5 text-xs leading-relaxed text-slate-700">
                  <div className="mb-1.5 font-bold text-blue-900">
                    Chi tiết hướng dẫn đăng ký
                  </div>
                  <ul className="space-y-1">
                    <li>
                      • Mỗi mã sinh viên chỉ được đăng ký <strong>1 lần</strong>.
                    </li>
                    <li>
                      • Bắt buộc nhập <strong>Mã sinh viên</strong> và{" "}
                      <strong>Gmail</strong> hợp lệ để hệ thống gửi thông báo
                      duyệt tài khoản và hỗ trợ cấp lại mật khẩu qua Gmail khi
                      bạn quên.
                    </li>
                    <li>
                      •{" "}
                      {selectedClass
                        ? `Nhập đúng số thứ tự theo danh sách lớp ${selectedClass.code} (từ 1 đến ${selectedClass.maxCapacity}).`
                        : "Chọn đúng lớp học phần và nhập đúng số thứ tự (STT) theo danh sách lớp."}
                    </li>
                    <li>
                      • <strong>Giới tính</strong> dùng để chọn nhân vật hiển
                      thị trên Bảng Phong Thần.
                    </li>
                    <li>
                      • <strong>Mật khẩu</strong> phải có tối thiểu 8 ký tự gồm
                      cả chữ cái và chữ số.
                    </li>
                    <li>
                      • Sau khi đăng ký, tài khoản sẽ ở trạng thái{" "}
                      <strong>Chờ duyệt</strong> — chỉ khi Quản trị viên duyệt
                      xong bạn mới đăng nhập và làm bài được.
                    </li>
                  </ul>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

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
            <form onSubmit={handleSubmit} className="space-y-4">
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
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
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
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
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
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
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
                <div className="grid grid-cols-2 gap-2.5">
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
                      className={`rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
                        gender === opt.val
                          ? "border-blue-600 bg-blue-50 text-blue-700 ring-1 ring-blue-500/20"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </RegisterFieldRow>

              {classes.length > 0 && (
                <RegisterFieldRow
                  fieldKey="classId"
                  htmlFor="reg-classId"
                  label="Lớp học phần *"
                  hint="Chọn đúng lớp bạn đang theo học. Khi chọn lớp xong sẽ hiện thêm ô nhập số thứ tự (STT) của lớp đó."
                  activeHintKey={activeHintKey}
                  onOpenHint={openFieldHint}
                  onCloseHint={closeFieldHint}
                  onToggleHint={toggleFieldHint}
                >
                  <select
                    id="reg-classId"
                    required
                    value={classId}
                    onMouseDown={() => closeFieldHint("classId")}
                    onChange={(e) => {
                      setClassId(e.target.value);
                      closeFieldHint("classId");
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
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
              )}

              {selectedClass && (
                <RegisterFieldRow
                  fieldKey="studentOrder"
                  htmlFor="reg-studentOrder"
                  label="Số thứ tự (STT) trong lớp *"
                  hint={`Nhập đúng số thứ tự của bạn theo danh sách lớp ${selectedClass.code} (từ 1 đến ${selectedClass.maxCapacity}). Hệ thống báo ngay nếu STT đã có bạn khác đăng ký.`}
                  activeHintKey={activeHintKey}
                  onOpenHint={openFieldHint}
                  onCloseHint={closeFieldHint}
                  onToggleHint={toggleFieldHint}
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
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                  {selectedClass.takenOrders.length > 0 && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {"STT đã có người đăng ký: "}
                      <span className="font-mono font-semibold text-slate-800">
                        {selectedClass.takenOrders.join(", ")}
                      </span>
                      {"."}
                    </p>
                  )}
                  {isTakenConflict && (
                    <p className="mt-1 text-xs font-semibold text-red-600">
                      STT {parsedOrder} trong lớp {selectedClass.code} đã có sinh viên khác đăng ký.
                    </p>
                  )}
                </RegisterFieldRow>
              )}

              <RegisterFieldRow
                fieldKey="password"
                htmlFor="reg-password"
                label="Mật khẩu *"
                hint="Tự đặt mật khẩu bảo mật tối thiểu 8 ký tự, bắt buộc gồm cả chữ cái và chữ số."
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
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-500 transition-colors hover:text-slate-800"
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
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </RegisterFieldRow>

              <TurnstileWidget
                onTokenChange={setTurnstileToken}
                resetSignal={turnstileReset}
                className="pt-1"
              />

              <button
                type="submit"
                disabled={loading || isFlippingOut}
                className="ux-sheen-btn inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-700/20 hover:from-blue-800 hover:to-indigo-700 hover:shadow-lg active:scale-[0.97] disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loading ? "Đang xử lý..." : "Đăng ký tài khoản"}</span>
              </button>
            </form>
          )}

          <div className="mt-5 text-center text-sm text-slate-600">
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
