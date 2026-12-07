import Link from "next/link";
import { KeyRound } from "lucide-react";

export function DefaultPasswordBanner({
  className = "",
}: {
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 ${className}`.trim()}
    >
      <div className="flex items-center gap-2">
        <KeyRound className="h-4 w-4 shrink-0 text-amber-700" />
        <span>
          Bạn đang dùng mật khẩu tạm / cấp lần đầu. Hãy đổi mật khẩu cá nhân
          (tối thiểu 8 ký tự gồm chữ &amp; số) để bảo mật tài khoản.
        </span>
      </div>
      <Link
        href="/account/password"
        className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
      >
        Đổi mật khẩu ngay
      </Link>
    </div>
  );
}
