"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  UserPlus,
} from "lucide-react";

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
  const firstAvailableClass = classes.find(
    (c) => c.isOpen && c.studentCount < c.maxCapacity
  );
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [classId, setClassId] = useState(firstAvailableClass?.id || "");
  const [studentOrder, setStudentOrder] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shakeTick, setShakeTick] = useState(0);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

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

    if (password !== confirmPassword) {
      setError("Mật khẩu xác nhận không khớp.");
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
          username,
          classId: classId || null,
          studentOrder: selectedClass ? parsedOrder : null,
          password,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng ký không thành công.");
        setShakeTick((k) => k + 1);
        setLoading(false);
        return;
      }

      setSuccessMessage(data.message);
      setFullName("");
      setUsername("");
      setStudentOrder("");
      setPassword("");
      setConfirmPassword("");
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
      setShakeTick((k) => k + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="min-h-screen flex flex-col justify-center bg-slate-50 px-4 py-10"
    >
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <Link href="/" className="inline-flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-700 text-base font-bold text-white shadow-sm">
              FBU
            </span>
            <span className="text-2xl font-bold tracking-tight text-slate-900">
              Learn on FBU
            </span>
          </Link>
        </div>

        <motion.div
          key={shakeTick}
          animate={
            shakeTick > 0 ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }
          }
          transition={{ duration: 0.3 }}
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
                className="inline-flex w-full items-center justify-center rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Đến trang Đăng nhập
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
                  Mã sinh viên *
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

              {classes.length > 0 && (
                <div>
                  <label
                    htmlFor="reg-classId"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Lớp học
                  </label>
                  <select
                    id="reg-classId"
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="">
                      -- Chọn lớp (hoặc để Quản trị viên xếp sau) --
                    </option>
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
                  <p className="mt-1.5 text-xs text-slate-600">
                    Nhập đúng số thứ tự theo danh sách lớp {selectedClass.code} (từ 1 đến{" "}
                    {selectedClass.maxCapacity}).
                    {selectedClass.takenOrders.length > 0 && (
                      <>
                        {" "}
                        STT đã có người đăng ký:{" "}
                        <span className="font-mono font-semibold text-slate-800">
                          {selectedClass.takenOrders.join(", ")}
                        </span>
                        .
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
                  Tự đặt mật khẩu (tối thiểu 6 ký tự) *
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu bạn muốn đặt"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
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
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loading ? "Đang xử lý..." : "Đăng ký tài khoản"}</span>
              </button>
            </form>
          )}

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
            • Mỗi mã sinh viên chỉ được đăng ký <strong>1 lần</strong>.<br />•
            Sau khi đăng ký, tài khoản sẽ ở trạng thái <strong>Chờ duyệt</strong>{" "}
            — chỉ khi Quản trị viên duyệt xong bạn mới đăng nhập và làm bài được.
          </div>

          <div className="mt-4 text-center text-sm text-slate-600">
            Đã có tài khoản được duyệt?{" "}
            <Link href="/login" className="font-semibold text-blue-700 transition-colors duration-150 hover:underline">
              Đăng nhập ngay
            </Link>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
