"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { PaginationBar } from "./PaginationBar";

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

export function AdminLogsClient(props: {
  logs: LogRow[];
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
  initialSearch: string;
  initialAction: string;
  actionOptions: string[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState(props.initialSearch);
  const [actionFilter, setActionFilter] = useState(props.initialAction);

  function navigateWithParams(next: {
    page?: number;
    q?: string;
    action?: string;
  }) {
    const sp = new URLSearchParams();
    const qVal = (next.q ?? search).trim();
    const actVal = (next.action ?? actionFilter).trim();
    const pageVal = next.page ?? 1;
    if (qVal) sp.set("q", qVal);
    if (actVal) sp.set("action", actVal);
    if (pageVal > 1) sp.set("page", String(pageVal));
    const qs = sp.toString();
    router.push(qs ? `/admin/logs?${qs}` : "/admin/logs");
  }

  useEffect(() => {
    if (search.trim() === props.initialSearch) return;
    const t = window.setTimeout(() => {
      navigateWithParams({ page: 1, q: search, action: actionFilter });
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const startIdx =
    props.totalCount === 0 ? 0 : (props.page - 1) * props.pageSize + 1;
  const endIdx = Math.min(props.page * props.pageSize, props.totalCount);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="text-sm font-bold text-slate-900 tabular-nums">
          Hiển thị {startIdx}–{endIdx} / {props.totalCount} bản ghi
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigateWithParams({ page: 1, q: search, action: actionFilter });
            }}
            className="relative"
          >
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm MSSV, tên, chi tiết..."
              className="rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </form>
          <select
            aria-label="Lọc theo hành động"
            value={actionFilter}
            onChange={(e) => {
              const v = e.target.value;
              setActionFilter(v);
              navigateWithParams({ page: 1, q: search, action: v });
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
          >
            <option value="">Tất cả hành động</option>
            {props.actionOptions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
          {(props.initialSearch || props.initialAction) && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setActionFilter("");
                router.push("/admin/logs");
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
              <span>Xóa lọc</span>
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] lg:min-w-0 lg:table-fixed text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="w-[12%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Thời gian</th>
              <th className="w-[16%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Tài khoản</th>
              <th className="w-[13%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Họ tên</th>
              <th className="w-[12%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Hành động</th>
              <th className="w-[14%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Bài thi</th>
              <th className="w-[22%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Chi tiết</th>
              <th className="w-[11%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {props.logs.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-500">
                  Không có nhật ký phù hợp bộ lọc.
                </td>
              </tr>
            ) : (
              props.logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-1.5 xl:px-2 text-xs text-slate-500 lg:whitespace-normal xl:whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </td>
                  <td
                    className="py-2.5 px-1.5 xl:px-2 font-mono text-[11px] font-semibold break-all text-slate-800"
                    title={l.username}
                  >
                    {l.username}
                  </td>
                  <td
                    className="py-2.5 px-1.5 xl:px-2 text-xs text-slate-700 truncate overflow-hidden"
                    title={l.fullName || undefined}
                  >
                    {l.fullName || "—"}
                  </td>
                  <td
                    className="py-2.5 px-1.5 xl:px-2 text-xs font-semibold text-blue-700 truncate overflow-hidden"
                    title={l.action}
                  >
                    {l.action}
                  </td>
                  <td
                    className="py-2.5 px-1.5 xl:px-2 text-xs text-slate-600 truncate overflow-hidden"
                    title={l.examTitle || undefined}
                  >
                    {l.examTitle || "—"}
                  </td>
                  <td
                    className="py-2.5 px-1.5 xl:px-2 text-xs text-slate-600 break-words"
                    title={l.detail || undefined}
                  >
                    {l.detail || "—"}
                  </td>
                  <td
                    className="py-2.5 px-1.5 xl:px-2 font-mono text-[11px] text-slate-400 truncate overflow-hidden"
                    title={l.ipAddress || undefined}
                  >
                    {l.ipAddress || "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <PaginationBar
        page={props.page}
        totalPages={props.totalPages}
        totalItems={props.totalCount}
        pageSize={props.pageSize}
        itemLabel="bản ghi"
        onPageChange={(nextPage) =>
          navigateWithParams({
            page: nextPage,
            q: props.initialSearch,
            action: props.initialAction,
          })
        }
      />
    </div>
  );
}
