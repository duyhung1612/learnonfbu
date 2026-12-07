"use client";

import { useState } from "react";
import { Search } from "lucide-react";

interface LogRow {
  id: string;
  username: string;
  action: string;
  detail: string | null;
  ipAddress: string | null;
  createdAt: string;
  fullName: string | null;
  examTitle: string | null;
}

export function AdminLogsClient({ logs }: { logs: LogRow[] }) {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("");

  const distinctActions = Array.from(new Set(logs.map((l) => l.action))).sort();

  const filtered = logs.filter((l) => {
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      l.username.toLowerCase().includes(q) ||
      (l.fullName || "").toLowerCase().includes(q) ||
      (l.detail || "").toLowerCase().includes(q) ||
      (l.examTitle || "").toLowerCase().includes(q);
    const matchAction = !actionFilter || l.action === actionFilter;
    return matchQ && matchAction;
  });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="text-sm font-bold text-slate-900">
          Hiển thị {filtered.length} / {logs.length} bản ghi gần nhất
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm MSSV, tên, bài thi..."
              className="rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
          >
            <option value="">Tất cả hành động</option>
            {distinctActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2.5 pr-4 whitespace-nowrap">Thời gian</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Tài khoản</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Họ tên</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Hành động</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Bài thi</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Chi tiết</th>
              <th className="py-2.5 whitespace-nowrap">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-500">
                  Không có nhật ký phù hợp bộ lọc.
                </td>
              </tr>
            ) : (
              filtered.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-slate-500">
                    {new Date(l.createdAt).toLocaleString("vi-VN")}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs font-semibold whitespace-nowrap">
                    {l.username}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-700 whitespace-nowrap">
                    {l.fullName || "—"}
                  </td>
                  <td className="py-2.5 pr-4 text-xs font-semibold text-blue-700 whitespace-nowrap">
                    {l.action}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-600 max-w-[180px] truncate whitespace-nowrap" title={l.examTitle || undefined}>
                    {l.examTitle || "—"}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-600 min-w-[180px]">
                    {l.detail || "—"}
                  </td>
                  <td className="py-2.5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                    {l.ipAddress || "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
