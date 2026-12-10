"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  UserPlus,
} from "lucide-react";
import { AuthFlipCard, useCardFlipNav } from "./AuthFlipCard";
import { UX_SPRING } from "./MotionPrimitives";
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
          <div className="flex items-center gap-2 text-slate-800 mb-5">
            <UserPlus className="h-5 w-5 text-blue-700" />
            <h1 className="text-lg font-bold">Đăng ký tài khoản học sinh</h1>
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
              <div>
                <label
                  htmlFor="reg-fullName"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Họ và tên *
                </label>
                <input
                  id="reg-fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nhập họ và tên đầy đủ"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-username"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Mã sinh viên (MSSV — dùng đăng nhập) *
                </label>
                <input
                  id="reg-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập mã sinh viên (dùng làm tên đăng nhập)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Gmail (bắt buộc để lấy lại mật khẩu) *
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Ví dụ: sinhvien@gmail.com (dùng cấp lại mật khẩu khi quên)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <span className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Giới tính (Nhân vật Bảng Phong Thần)
                </span>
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
              </div>

              {classes.length > 0 && (
                <div>
                  <label
                    htmlFor="reg-classId"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Lớp học phần *
                  </label>
                  <select
                    id="reg-classId"
                    required
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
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
                </div>
              )}

              {selectedClass && (
                <div>
                  <label
                    htmlFor="reg-studentOrder"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Số thứ tự (STT) trong lớp *
                  </label>
                  <input
                    id="reg-studentOrder"
                    type="number"
                    min={1}
                    max={selectedClass.maxCapacity}
                    required
                    value={studentOrder}
                    onChange={(e) => setStudentOrder(e.target.value)}
                    placeholder={`Nhập số thứ tự của bạn (1 – ${selectedClass.maxCapacity})`}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    {`Nhập đúng số thứ tự theo danh sách lớp ${selectedClass.code} (từ 1 đến ${selectedClass.maxCapacity}).`}
                    {selectedClass.takenOrders.length > 0 && (
                      <>
                        {" STT đã có người đăng ký: "}
                        <span className="font-mono font-semibold text-slate-800">
                          {selectedClass.takenOrders.join(", ")}
                        </span>
                        {"."}
                      </>
                    )}
                  </p>
                  {isTakenConflict && (
                    <p className="mt-1 text-xs font-semibold text-red-600">
                      STT {parsedOrder} trong lớp {selectedClass.code} đã có sinh viên khác đăng ký.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Tự đặt mật khẩu (tối thiểu 8 ký tự gồm chữ &amp; số) *
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Ví dụ: English2026"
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
              </div>

              <div>
                <label
                  htmlFor="reg-confirm"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Nhập lại mật khẩu *
                </label>
                <input
                  id="reg-confirm"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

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

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
            • Mỗi mã sinh viên chỉ được đăng ký <strong>1 lần</strong>.<br />
            • Bắt buộc nhập <strong>Mã sinh viên</strong> và <strong>Gmail</strong>{" "}
            hợp lệ để hệ thống gửi thông báo duyệt tài khoản và hỗ trợ cấp lại
            mật khẩu qua Gmail khi bạn quên.<br />
            • Sau khi đăng ký, tài khoản sẽ ở trạng thái <strong>Chờ duyệt</strong>{" "}
            — chỉ khi Quản trị viên duyệt xong bạn mới đăng nhập và làm bài được.
          </div>

          <div className="mt-4 text-center text-sm text-slate-600">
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
