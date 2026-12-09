"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { AnimatedModal } from "./MotionPrimitives";
import { formatMaterialPriceVnd } from "@/lib/class-materials";

export interface AdminBatchItem {
  id: string;
  code: string;
  name: string;
  startsAt: string;
  endsAt: string;
  singleModulePrice: number;
  bundle2ModulesPrice: number;
  extraAttemptsPrice: number;
  extraAttemptsCount: number;
  isActive: boolean;
  isExpired: boolean;
  purgedAt: string | null;
  purgedCount: number;
  studentEnrollmentsCount: number;
  confirmedOrdersCount: number;
}

function defaultEndsAtInput(): string {
  const dt = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
  // Luôn quy đổi sang múi giờ Việt Nam (UTC+7) cho ô datetime-local
  const vnDt = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
  return vnDt.toISOString().slice(0, 16);
}

function parseVietnamDatetimeLocalToIso(raw: string): string {
  const clean = raw.trim();
  if (!clean) return new Date().toISOString();
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(clean)) {
    return new Date(clean).toISOString();
  }
  const normalized = clean.length === 16 ? `${clean}:00` : clean;
  return new Date(`${normalized}+07:00`).toISOString();
}

function shiftIsoFromNow(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

export function AdminBatchesPanel({
  initialBatches,
}: {
  initialBatches: AdminBatchItem[];
}) {
  const [batches, setBatches] = useState<AdminBatchItem[]>(initialBatches);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [endsAt, setEndsAt] = useState(defaultEndsAtInput);
  const [singlePrice, setSinglePrice] = useState(20000);
  const [bundlePrice, setBundlePrice] = useState(40000);
  const [extraPrice, setExtraPrice] = useState(15000);
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const [exportedMap, setExportedMap] = useState<Record<string, boolean>>({});
  const [purgeTarget, setPurgeTarget] = useState<AdminBatchItem | null>(null);
  const [confirmExportChecked, setConfirmExportChecked] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [purging, setPurging] = useState(false);

  async function refreshBatches() {
    const res = await fetch("/api/admin/batches");
    const data = await res.json().catch(() => null);
    if (res.ok && Array.isArray(data?.batches)) {
      setBatches(data.batches);
    }
  }

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setMsg(null);
    setCreating(true);
    try {
      const res = await fetch("/api/admin/batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          endsAt: parseVietnamDatetimeLocalToIso(endsAt),
          singleModulePrice: singlePrice,
          bundle2ModulesPrice: bundlePrice,
          extraAttemptsPrice: extraPrice,
          extraAttemptsCount: 3,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Không thể tạo đợt bán mới." });
        return;
      }
      setCode("");
      setName("");
      setMsg({ type: "ok", text: `Đã tạo đợt bán mới ${data.batch.code}.` });
      await refreshBatches();
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleCloseBatch(batch: AdminBatchItem) {
    setMsg(null);
    const nextExpiredEndsAt =
      batch.isActive && !batch.isExpired
        ? shiftIsoFromNow(-60_000)
        : shiftIsoFromNow(20 * 24 * 60 * 60 * 1000);

    const res = await fetch("/api/admin/batches", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: batch.id,
        isActive: !batch.isActive || batch.isExpired,
        endsAt: nextExpiredEndsAt,
      }),
    });
    if (res.ok) {
      await refreshBatches();
      setMsg({
        type: "ok",
        text: `Đã cập nhật trạng thái đợt ${batch.code}.`,
      });
    }
  }

  async function handleExportBatchExcel(batch: AdminBatchItem) {
    window.open(
      `/api/admin/batches/${batch.id}/export-students`,
      "_blank",
      "noopener,noreferrer"
    );
    setExportedMap((prev) => ({ ...prev, [batch.id]: true }));
  }

  async function handleConfirmPurge() {
    if (!purgeTarget || purging) return;
    setPurging(true);
    setMsg(null);
    try {
      const res = await fetch(
        `/api/admin/batches/${purgeTarget.id}/purge-students`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmPhrase,
            exportedConfirmed: confirmExportChecked,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Không thể xóa sinh viên đợt này." });
        return;
      }
      setMsg({ type: "ok", text: data.message });
      setPurgeTarget(null);
      setConfirmPhrase("");
      setConfirmExportChecked(false);
      await refreshBatches();
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối khi xóa tài khoản đợt." });
    } finally {
      setPurging(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <CalendarClock className="h-5 w-5 text-blue-700" />
            <span>Quản lý Đợt bán &amp; Xóa tài khoản sinh viên hết hạn đợt</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chuẩn giá bán theo đợt: 1 học phần {formatMaterialPriceVnd(20000)} · 2 học phần {formatMaterialPriceVnd(40000)} · Mua thêm 3 lượt {formatMaterialPriceVnd(15000)} (mặc định ~20 ngày).
          </p>
        </div>
      </div>

      {msg && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
            msg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {msg.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
          )}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Form tạo đợt mới */}
      <form
        onSubmit={handleCreateBatch}
        className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-6"
      >
        <input
          type="text"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Mã đợt (VD: DOT-01-2027)"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono uppercase outline-none focus:border-blue-600"
        />
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tên đợt ôn thi..."
          className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
        />
        <input
          type="datetime-local"
          required
          value={endsAt}
          onChange={(e) => setEndsAt(e.target.value)}
          aria-label="Ngày hết hạn đợt (giờ Việt Nam UTC+7)"
          title="Hạn đợt tính theo giờ Việt Nam (UTC+7)"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
        />
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={1000}
            value={singlePrice}
            onChange={(e) => setSinglePrice(Number(e.target.value) || 20000)}
            title="Giá 1 học phần (VNĐ)"
            className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-blue-600"
          />
          <input
            type="number"
            min={1000}
            value={bundlePrice}
            onChange={(e) => setBundlePrice(Number(e.target.value) || 40000)}
            title="Giá Combo 2 học phần (VNĐ)"
            className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-blue-600"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={1000}
            value={extraPrice}
            onChange={(e) => setExtraPrice(Number(e.target.value) || 15000)}
            title="Giá mua thêm 3 lượt (VNĐ)"
            className="w-20 rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs outline-none focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tạo đợt</span>
          </button>
        </div>
      </form>

      {/* Danh sách đợt */}
      <div className="space-y-2.5">
        {batches.map((b) => (
          <div
            key={b.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-xs"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-blue-100 px-2 py-0.5 font-mono font-bold text-blue-800">
                  {b.code}
                </span>
                <span className="font-bold text-slate-900">{b.name}</span>
                {b.isExpired || !b.isActive ? (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                    Đã hết hạn / Đóng đợt
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                    Đang mở bán
                  </span>
                )}
              </div>
              <div className="text-slate-600">
                Hạn cuối:{" "}
                <strong>
                  {new Date(b.endsAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </strong>{" "}
                · 1 HP: {b.singleModulePrice.toLocaleString("vi-VN")}đ · 2 HP:{" "}
                {b.bundle2ModulesPrice.toLocaleString("vi-VN")}đ · +3 lượt:{" "}
                {b.extraAttemptsPrice.toLocaleString("vi-VN")}đ · SV đợt này:{" "}
                <strong>{b.studentEnrollmentsCount}</strong>
                {b.purgedAt && (
                  <span className="ml-2 text-slate-500">
                    (Đã xóa {b.purgedCount} SV hết hạn)
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleCloseBatch(b)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                {b.isExpired || !b.isActive ? "Mở gia hạn +20 ngày" : "Đóng & hết hạn ngay"}
              </button>

              <button
                type="button"
                onClick={() => void handleExportBatchExcel(b)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Xuất Excel SV đợt</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPurgeTarget(b);
                  setConfirmExportChecked(Boolean(exportedMap[b.id]));
                  setConfirmPhrase("");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-bold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa tài khoản hết hạn đợt này</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      <AnimatedModal
        open={Boolean(purgeTarget)}
        onClose={() => setPurgeTarget(null)}
        maxWidthClass="max-w-lg"
      >
        {purgeTarget && (
          <div className="p-6 space-y-4 text-xs sm:text-sm">
            <h3 className="flex items-center gap-2 text-base font-extrabold text-rose-700">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>Xác nhận 2 lần — Xóa SV hết hạn đợt {purgeTarget.code}</span>
            </h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              Thao tác này sẽ xóa vĩnh viễn các <strong>tài khoản Sinh viên</strong> thuộc đợt{" "}
              <strong>{purgeTarget.code}</strong> (không còn gói nào còn hạn ở đợt khác).{" "}
              <strong>Giáo viên, Admin, Đề thi và Tài liệu lớp đều được giữ nguyên 100%.</strong>
            </p>

            {!purgeTarget.isExpired && purgeTarget.isActive && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                Đợt này đang mở bán. Hãy nhấn &quot;Đóng &amp; hết hạn ngay&quot; ở bảng ngoài trước khi xóa.
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleExportBatchExcel(purgeTarget)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <Download className="h-4 w-4" />
              <span>Bước 1 (Bắt buộc): Tải file Excel danh sách SV đợt {purgeTarget.code}</span>
            </button>

            <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={confirmExportChecked}
                onChange={(e) => setConfirmExportChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-rose-600"
              />
              <span>
                Tôi xác nhận đã xuất &amp; lưu file Excel điểm/tài khoản sinh viên đợt {purgeTarget.code}.
              </span>
            </label>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Bước 2 (Xác nhận lần 2): Nhập chính xác{" "}
                <span className="font-mono text-rose-700">XOA DOT HET HAN</span>
              </label>
              <input
                type="text"
                value={confirmPhrase}
                onChange={(e) => setConfirmPhrase(e.target.value)}
                placeholder="XOA DOT HET HAN"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-xs uppercase outline-none focus:border-rose-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPurgeTarget(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={
                  purging ||
                  !confirmExportChecked ||
                  confirmPhrase.trim().toUpperCase() !== "XOA DOT HET HAN"
                }
                onClick={() => void handleConfirmPurge()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {purging && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Xóa SV hết hạn đợt này</span>
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>
    </section>
  );
}
