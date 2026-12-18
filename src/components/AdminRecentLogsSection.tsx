"use client";

import Link from "next/link";
import { ScrollText } from "lucide-react";
import { maskPiiInText, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { StaggerRow } from "./MotionPrimitives";

export interface AdminRecentLogRow {
  id: string;
  createdAt: string;
  username: string;
  actionLabel: string;
  detailText: string;
}

export function AdminRecentLogsSection({
  logs,
}: {
  logs: AdminRecentLogRow[];
}) {
  const { masked } = useAdminPiiMask();

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <ScrollText className="h-5 w-5 text-blue-700" />
          <h2 className="text-base font-bold text-slate-900">
            Hoạt động gần đây
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <AdminPiiMaskToggle />
          <Link
            href="/admin/logs"
            className="shrink-0 whitespace-nowrap text-xs font-semibold text-blue-700 hover:underline"
          >
            Xem toàn bộ nhật ký →
          </Link>
        </div>
      </div>

      {/* Thẻ gọn trên điện thoại (< md) */}
      <div className="mt-4 space-y-2.5 md:hidden">
        {logs.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500">
            Chưa có nhật ký truy cập nào.
          </div>
        ) : (
          logs.map((log) => (
            <article
              key={log.id}
              className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                  {log.actionLabel}
                </span>
                <span className="text-[11px] text-slate-500">
                  {new Date(log.createdAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </span>
              </div>
              <div className="font-mono text-xs font-bold text-slate-900 break-all">
                {masked ? maskStudentCode(log.username) : log.username}
              </div>
              <div className="text-xs text-slate-600 break-words leading-relaxed">
                {log.detailText
                  ? masked
                    ? maskPiiInText(log.detailText)
                    : log.detailText
                  : "—"}
              </div>
            </article>
          ))
        )}
      </div>

      {/* Bảng đầy đủ trên Tablet/Laptop (>= md) */}
      <div className="hidden md:block mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2.5 pr-4 whitespace-nowrap">Thời gian</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Tài khoản</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Hành động</th>
              <th className="py-2.5 whitespace-nowrap">Chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-500">
                  Chưa có nhật ký truy cập nào.
                </td>
              </tr>
            ) : (
              logs.map((log, idx) => (
                <StaggerRow
                  key={log.id}
                  index={idx}
                  className="transition-colors hover:bg-slate-50/80"
                >
                  <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-slate-500">
                    {new Date(log.createdAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                    {masked ? maskStudentCode(log.username) : log.username}
                  </td>
                  <td className="py-2.5 pr-4 text-xs font-medium text-blue-700 whitespace-nowrap">
                    {log.actionLabel}
                  </td>
                  <td className="py-2.5 text-xs text-slate-600 min-w-[200px]">
                    {log.detailText
                      ? masked
                        ? maskPiiInText(log.detailText)
                        : log.detailText
                      : "—"}
                  </td>
                </StaggerRow>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
