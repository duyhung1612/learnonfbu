"use client";

import { Eye, EyeOff } from "lucide-react";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";

export function AdminPiiMaskToggle({
  className = "",
  defaultMasked = false,
  iconOnly = false,
}: {
  className?: string;
  defaultMasked?: boolean;
  iconOnly?: boolean;
}) {
  const { masked, toggleMasked } = useAdminPiiMask({ defaultMasked });

  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={toggleMasked}
        aria-pressed={masked}
        aria-label={masked ? "Hiện thông tin cá nhân" : "Ẩn thông tin cá nhân"}
        title={
          masked
            ? "Đang ẩn thông tin cá nhân — bấm để hiện"
            : "Đang hiện thông tin cá nhân — bấm để ẩn"
        }
        className={`inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border transition-all active:scale-[0.97] ${
          masked
            ? "border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
            : "border-slate-300 bg-white text-slate-600 hover:border-blue-400 hover:bg-slate-50 hover:text-slate-900"
        } ${className}`}
      >
        {masked ? (
          <EyeOff className="h-4 w-4 shrink-0" />
        ) : (
          <Eye className="h-4 w-4 shrink-0" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleMasked}
      aria-pressed={masked}
      title="Ẩn/hiện Gmail, SĐT, MSSV và IP để chụp ảnh báo cáo an toàn"
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold transition-all active:scale-[0.97] ${
        masked
          ? "border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      } ${className}`}
    >
      {masked ? (
        <EyeOff className="h-3.5 w-3.5 shrink-0 text-indigo-700" />
      ) : (
        <Eye className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      )}
      <span>
        {masked ? "Đang che thông tin cá nhân" : "Che thông tin cá nhân"}
      </span>
    </button>
  );
}
