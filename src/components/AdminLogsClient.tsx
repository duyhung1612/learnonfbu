"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import {
  formatAccessLogActionLabel,
  formatAccessLogActor,
  formatAccessLogDetail,
} from "@/lib/access-log-labels";
import { maskIp, maskPiiInText, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { AnimatedSelect } from "./AnimatedSelect";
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
  const { masked } = useAdminPiiMask();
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
          Hiển thị {startIdx}–{endIdx} / {props.totalCount.toLocaleString("vi-VN")} bản ghi
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AdminPiiMaskToggle />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigateWithParams({ page: 1, q: search, action: actionFilter });
            }}
            className="relative w-full sm:w-auto"
          >
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm MSSV, tên, chi tiết..."
              className="w-full sm:w-56 rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </form>
          <AnimatedSelect
            ariaLabel="Lọc theo hành động"
            size="sm"
            value={actionFilter}
            onChange={(v) => {
              setActionFilter(v);
              navigateWithParams({ page: 1, q: search, action: v });
            }}
            className="w-full sm:w-auto sm:min-w-[190px]"
            options={[
              { value: "", label: "Tất cả hành động" },
              ...props.actionOptions.map((act) => ({
                value: act,
                label: formatAccessLogActionLabel(act),
              })),
            ]}
          />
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

      {/* Thẻ nhật ký gọn trên điện thoại (< md), tránh tràn ngang */}
      <div className="space-y-2.5 md:hidden">
        {props.logs.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500">
            Không có nhật ký phù hợp bộ lọc.
          </div>
        ) : (
          props.logs.map((l) => {
            const actor = formatAccessLogActor(l.username, l.fullName);
            const displayUser = masked
              ? maskStudentCode(actor.usernameLabel)
              : actor.usernameLabel;
            const formattedDetail = formatAccessLogDetail(
              l.detail,
              l.ipAddress
            );
            const displayDetail = masked
              ? maskPiiInText(formattedDetail)
              : formattedDetail;
            const displayIp = l.ipAddress
              ? masked
                ? maskIp(l.ipAddress)
                : l.ipAddress
              : "—";

            return (
              <article
                key={l.id}
                className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                    {formatAccessLogActionLabel(l.action)}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {new Date(l.createdAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-mono font-bold text-slate-900">
                    {displayUser}
                  </span>
                  {actor.fullNameLabel && actor.fullNameLabel !== "—" && (
                    <span className="text-slate-700 break-words">
                      · {actor.fullNameLabel}
                    </span>
                  )}
                </div>
                {l.examTitle && (
                  <div className="text-xs font-medium text-slate-700 break-words">
                    Bài thi: {l.examTitle}
                  </div>
                )}
                {displayDetail && displayDetail !== "—" && (
                  <div className="text-xs text-slate-600 break-words leading-relaxed">
                    {displayDetail}
                  </div>
                )}
                <div className="font-mono text-[11px] text-slate-500">
                  IP: {displayIp}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Bảng đầy đủ trên Tablet/Laptop (>= md) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2.5 px-2.5 whitespace-nowrap">Thời gian</th>
              <th className="py-2.5 px-2.5 whitespace-nowrap">Tài khoản</th>
              <th className="py-2.5 px-2.5 whitespace-nowrap">Họ tên</th>
              <th className="py-2.5 px-2.5 whitespace-nowrap">Hành động</th>
              <th className="py-2.5 px-2.5 whitespace-nowrap">Bài thi</th>
              <th className="py-2.5 px-2.5">Chi tiết</th>
              <th className="py-2.5 px-2.5 whitespace-nowrap">IP</th>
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
              props.logs.map((l) => {
                const actor = formatAccessLogActor(l.username, l.fullName);
                const displayUser = masked
                  ? maskStudentCode(actor.usernameLabel)
                  : actor.usernameLabel;
                const formattedDetail = formatAccessLogDetail(
                  l.detail,
                  l.ipAddress
                );
                const displayDetail = masked
                  ? maskPiiInText(formattedDetail)
                  : formattedDetail;
                const displayIp = l.ipAddress
                  ? masked
                    ? maskIp(l.ipAddress)
                    : l.ipAddress
                  : "—";

                return (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-2.5 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td
                      className="py-2.5 px-2.5 font-mono text-xs font-semibold whitespace-nowrap text-slate-800"
                      title={masked ? undefined : l.username}
                    >
                      {displayUser}
                    </td>
                    <td className="py-2.5 px-2.5 text-xs text-slate-700 whitespace-nowrap">
                      {actor.fullNameLabel}
                    </td>
                    <td
                      className="py-2.5 px-2.5 text-xs font-semibold text-blue-700 whitespace-nowrap"
                      title={l.action}
                    >
                      <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                        {formatAccessLogActionLabel(l.action)}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-xs text-slate-600 min-w-[140px] max-w-[220px] whitespace-normal break-words">
                      {l.examTitle || "—"}
                    </td>
                    <td className="py-2.5 px-2.5 text-xs text-slate-600 min-w-[240px] whitespace-normal break-words">
                      {displayDetail}
                    </td>
                    <td
                      className="py-2.5 px-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap"
                      title={masked ? undefined : l.ipAddress || undefined}
                    >
                      {displayIp}
                    </td>
                  </tr>
                );
              })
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
