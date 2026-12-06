"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, LockKeyhole, LogIn } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reason = searchParams.get("reason");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    reason === "auth_required"
      ? "Vui lòng đăng nhập bằng tài khoản được cấp để truy cập nội dung này."
      : ""
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng nhập không thành công.");
        setLoading(false);
        return;
      }

      router.push(data.redirectTo || "/");
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-center bg-slate-50 px-4 py-10">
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
          <p className="mt-2 text-sm text-slate-600">
            Đăng nhập bằng tài khoản MSSV / mã giảng viên do Quản trị viên cấp
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-2 text-slate-800 mb-5">
            <LockKeyhole className="h-5 w-5 text-blue-700" />
            <h1 className="text-lg font-bold">Đăng nhập hệ thống</h1>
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="username"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                MSSV / Tên đăng nhập
              </label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ví dụ: SV2026001 hoặc GV001"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                Mật khẩu
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu của bạn"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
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

            <button
              type="submit"
              disabled={loading}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              <span>{loading ? "Đang kiểm tra..." : "Đăng nhập"}</span>
            </button>
          </form>

          <div className="mt-6 rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 border border-slate-200 space-y-1.5">
            <div>
              <strong className="text-slate-800">Sinh viên chưa có tài khoản?</strong>{" "}
              <Link
                href="/register"
                className="font-semibold text-blue-700 hover:underline"
              >
                Tự đăng ký bằng MSSV tại đây →
              </Link>{" "}
              (cần Quản trị viên duyệt xong mới đăng nhập được).
            </div>
            <div>
              <strong className="text-slate-800">Nếu được Admin cấp sẵn:</strong>{" "}
              mật khẩu mặc định lần đầu là họ tên viết liền không dấu, không cách (VD:{" "}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-800 border border-slate-200">
                NguyenVanA
              </code>
              ).
            </div>
          </div>
        </div>

        <div className="mt-4 text-center text-xs text-slate-500">
          <Link href="/" className="hover:underline">
            ← Quay lại trang chủ Learn on FBU
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
          Đang tải trang đăng nhập...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
