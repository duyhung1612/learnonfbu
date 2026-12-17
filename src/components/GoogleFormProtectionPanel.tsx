"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "./ToastProvider";

interface GoogleFormLogRow {
  id: string;
  sheetRow: number | null;
  username: string | null;
  fullName: string | null;
  email: string | null;
  major: string | null;
  classesRaw: string | null;
  outcome: string;
  sheetStatus: string;
  reason: string | null;
  emailSent: boolean;
  ipAddress: string | null;
  createdAt: string;
}

const OUTCOME_BADGE: Record<string, { label: string; cls: string }> = {
  CREATED: { label: "Đã tạo", cls: "bg-emerald-100 text-emerald-800" },
  EXISTS: { label: "Đã tồn tại", cls: "bg-slate-100 text-slate-700" },
  NEEDS_ADMIN_REVIEW: {
    label: "Cần Admin kiểm tra",
    cls: "bg-amber-100 text-amber-900",
  },
  PENDING_ADMIN: {
    label: "Chờ Admin duyệt (>2 MSSV)",
    cls: "bg-amber-100 text-amber-900",
  },
  REJECTED: { label: "Bị chặn / Sai dữ liệu", cls: "bg-red-100 text-red-800" },
  RATE_LIMITED: {
    label: "Vượt giới hạn tốc độ",
    cls: "bg-rose-100 text-rose-800",
  },
  PAUSED: { label: "Đang tạm dừng", cls: "bg-slate-200 text-slate-700" },
};

export function GoogleFormProtectionPanel(props: {
  initialEnabled: boolean;
  initialPausedAt: string | null;
  initialPauseReason: string | null;
}) {
  const { showToast } = useToast();
  const [enabled, setEnabled] = useState(props.initialEnabled);
  const [pausedAt, setPausedAt] = useState(props.initialPausedAt);
  const [pauseReason, setPauseReason] = useState(props.initialPauseReason);
  const [stats24h, setStats24h] = useState({ created: 0, errors: 0, review: 0 });
  const [logs, setLogs] = useState<GoogleFormLogRow[]>([]);
  const [filter, setFilter] = useState<"all" | "errors" | "review" | "created">(
    "all"
  );
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  const loadLogs = useCallback(async (activeFilter: typeof filter) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/google-form-logs?filter=${encodeURIComponent(activeFilter)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.protection) {
        setEnabled(Boolean(data.protection.enabled));
        setPausedAt(data.protection.pausedAt ?? null);
        setPauseReason(data.protection.pauseReason ?? null);
      }
      if (data.stats24h) {
        setStats24h(data.stats24h);
      }
      if (Array.isArray(data.logs)) {
        setLogs(data.logs);
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs(filter);
  }, [filter, loadLogs]);

  async function handleToggleProtection() {
    if (toggling) return;
    const nextEnabled = !enabled;
    setToggling(true);
    try {
      const res = await fetch("/api/settings/app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ googleFormAutoCreateEnabled: nextEnabled }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể cập nhật trạng thái Google Form.",
          "err"
        );
        return;
      }
      setEnabled(nextEnabled);
      if (nextEnabled) {
        setPausedAt(null);
        setPauseReason(null);
        showToast("Đã bật lại tự động tạo tài khoản từ Google Form!", "ok");
      } else {
        setPausedAt(new Date().toISOString());
        setPauseReason("Quản trị viên tạm dừng thủ công");
        showToast("Đã tạm dừng tự động tạo tài khoản từ Google Form.", "ok");
      }
      await loadLogs(filter);
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setToggling(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {enabled ? (
              <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-rose-700 shrink-0" />
            )}
            <h2 className="text-lg font-bold text-slate-900">
              Bảo vệ Google Form tự động tạo tài khoản
            </h2>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                enabled
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-rose-100 text-rose-800"
              }`}
            >
              {enabled ? "ĐANG BẬT TỰ ĐỘNG" : "ĐANG TẠM DỪNG"}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Kiểm tra nghiêm ngặt MSSV (8–12 số), Gmail (@gmail.com / @st.fbu.edu.vn), ngành &amp; lớp miễn phí cho phép; chặn link/mã độc; khóa trùng từng dòng Sheet; mỗi Gmail tối đa 2 MSSV tự động; tự tạm dừng khi có bão rác.
          </p>
          {!enabled && (
            <div className="mt-2 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
              <span>
                <strong>Lý do tạm dừng:</strong>{" "}
                {pauseReason || "Đang tạm dừng tạo tự động"}
                {pausedAt && (
                  <span className="ml-1.5 text-rose-700">
                    (lúc{" "}
                    {new Date(pausedAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                    )
                  </span>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={toggling}
            onClick={() => void handleToggleProtection()}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-[0.97] disabled:opacity-60 ${
              enabled
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {toggling ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : enabled ? (
              <PauseCircle className="h-4 w-4" />
            ) : (
              <PlayCircle className="h-4 w-4" />
            )}
            <span>
              {enabled ? "Tạm dừng tạo tự động" : "Bật lại tạo tự động"}
            </span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadLogs(filter)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Làm mới
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs">
          <div className="text-slate-600">Tạo thành công (24 giờ)</div>
          <div className="mt-1 text-xl font-extrabold text-emerald-700">
            {stats24h.created}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs">
          <div className="text-slate-600">Cần Admin kiểm tra / duyệt (24 giờ)</div>
          <div className="mt-1 text-xl font-extrabold text-amber-800">
            {stats24h.review}
          </div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-4 py-3 text-xs">
          <div className="text-slate-600">Bị chặn / Lỗi / Giới hạn tốc độ (24 giờ)</div>
          <div className="mt-1 text-xl font-extrabold text-rose-700">
            {stats24h.errors}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "all", label: "Tất cả" },
            { key: "errors", label: "Lỗi / Bị chặn" },
            { key: "review", label: "Cần Admin kiểm tra / duyệt" },
            { key: "created", label: "Đã tạo thành công" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              filter === tab.key
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-3 py-2.5">Thời gian</th>
              <th className="px-3 py-2.5">Dòng / MSSV</th>
              <th className="px-3 py-2.5">Họ tên / Gmail</th>
              <th className="px-3 py-2.5">Kết quả</th>
              <th className="px-3 py-2.5">Chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                  Đang tải nhật ký Google Form...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                  Chưa có bản ghi nào trong mục này.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const badge = OUTCOME_BADGE[log.outcome] || {
                  label: log.outcome,
                  cls: "bg-slate-100 text-slate-700",
                };
                return (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-500">
                      {new Date(log.createdAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <div className="font-mono font-semibold text-slate-900">
                        {log.username || "—"}
                      </div>
                      {log.sheetRow && (
                        <div className="text-[11px] text-slate-500">
                          Dòng #{log.sheetRow}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-800">
                        {log.fullName || "—"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {log.email || "—"}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-3 py-2 max-w-[280px] text-slate-700">
                      <div className="break-words">
                        {log.reason || log.sheetStatus}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="space-y-2.5 md:hidden">
        {loading && logs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
            Đang tải nhật ký Google Form...
          </div>
        ) : logs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
            Chưa có bản ghi nào trong mục này.
          </div>
        ) : (
          logs.map((log) => {
            const badge = OUTCOME_BADGE[log.outcome] || {
              label: log.outcome,
              cls: "bg-slate-100 text-slate-700",
            };
            return (
              <div
                key={log.id}
                className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900">
                      {log.username || "—"}
                      {log.sheetRow ? ` · Dòng #${log.sheetRow}` : ""}
                    </div>
                    <div className="font-medium text-slate-800 break-words">
                      {log.fullName || "—"}
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                </div>
                {log.email && (
                  <div className="text-[11px] text-slate-500 break-all">
                    {log.email}
                  </div>
                )}
                <div className="text-[11px] text-slate-500">
                  {new Date(log.createdAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </div>
                <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-700 break-words">
                  {log.reason || log.sheetStatus}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
