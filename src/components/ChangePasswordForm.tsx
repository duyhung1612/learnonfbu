"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Role } from "@prisma/client";
import { AlertCircle, CheckCircle2, KeyRound, ShieldAlert } from "lucide-react";

export function ChangePasswordForm(props: {
  username: string;
  fullName: string;
  role: Role;
  isDefaultPassword: boolean;
  mustChangePassword?: boolean;
}) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể đổi mật khẩu.");
        setLoading(false);
        return;
      }

      setSuccess("Đổi mật khẩu thành công! Từ lần sau hãy dùng mật khẩu mới này.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (props.mustChangePassword) {
        const home =
          props.role === "ADMIN"
            ? "/admin"
            : props.role === "TEACHER"
            ? "/teacher"
            : "/student";
        window.setTimeout(() => {
          router.replace(home);
          router.refresh();
        }, 900);
      } else {
        router.refresh();
      }
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex items-center gap-2.5 text-slate-900">
        <KeyRound className="h-5 w-5 text-blue-700" />
        <h1 className="text-xl font-bold">Đổi mật khẩu cá nhân</h1>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Tài khoản: <strong>{props.fullName}</strong> ({props.username})
      </p>

      {props.mustChangePassword && !success ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-semibold text-red-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>
            Tài khoản đang sử dụng mật khẩu tạm (do hệ thống tạo ngẫu nhiên khi mua gói học hoặc được Quản trị viên cấp lại). Theo quy định bảo mật, bạn bắt buộc phải đổi sang mật khẩu cá nhân mới (khác mật khẩu tạm) thì mới có thể vào học và sử dụng các chức năng khác.
          </span>
        </div>
      ) : (
        props.isDefaultPassword &&
        !success && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            Bạn đang sử dụng mật khẩu tạm / cấp lần đầu do hệ thống tạo. Vui lòng đổi sang
            mật khẩu cá nhân riêng (tối thiểu 8 ký tự gồm chữ cái và chữ số) để bảo mật tài khoản.
          </div>
        )
      )}

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1.5">
            Mật khẩu hiện tại
          </label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1.5">
            Mật khẩu mới (tối thiểu 8 ký tự, gồm chữ &amp; số)
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1.5">
            Nhập lại mật khẩu mới
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
        >
          {loading ? "Đang cập nhật..." : "Lưu mật khẩu mới"}
        </button>
      </form>
    </div>
  );
}
