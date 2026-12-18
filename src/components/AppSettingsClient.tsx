"use client";

import { useState } from "react";
import { Headset, Loader2, Mail, Save, Send, Shield, Sparkles } from "lucide-react";
import type { AppSettingValues } from "@/lib/app-settings";
import { useToast } from "./ToastProvider";
import { GoogleFormProtectionPanel } from "./GoogleFormProtectionPanel";
import { ClassCardThemeManager } from "./ClassCardThemeManager";
import { LeaderboardThemeManager } from "./LeaderboardThemeManager";

export function AppSettingsClient({
  initialSettings,
  isAdmin = true,
}: {
  initialSettings: AppSettingValues;
  isAdmin?: boolean;
}) {
  const { showToast } = useToast();
  const [settings, setSettings] = useState(initialSettings);
  const [saving, setSaving] = useState(false);
  const [testEmailAddr, setTestEmailAddr] = useState("");
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  async function handleTestEmail() {
    const clean = testEmailAddr.trim();
    if (!clean) {
      showToast("Vui lòng nhập email muốn nhận thử.", "err");
      return;
    }
    setTestingEmail(true);
    setTestEmailResult(null);
    try {
      const res = await fetch("/api/admin/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toEmail: clean }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể gửi email kiểm tra.";
        setTestEmailResult({ ok: false, message: msg });
        showToast(msg, "err");
        return;
      }
      const okMsg = data?.message || "Đã gửi email kiểm tra thành công!";
      setTestEmailResult({ ok: true, message: okMsg });
      showToast(okMsg, "ok");
    } catch {
      const msg = "Lỗi kết nối máy chủ khi gửi email kiểm tra.";
      setTestEmailResult({ ok: false, message: msg });
      showToast(msg, "err");
    } finally {
      setTestingEmail(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = isAdmin
        ? settings
        : {
            top1BonusPoints: settings.top1BonusPoints,
            top2BonusPoints: settings.top2BonusPoints,
            top3BonusPoints: settings.top3BonusPoints,
            teacherNote: settings.teacherNote,
          };
      const res = await fetch("/api/settings/app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể lưu cấu hình.", "err");
        return;
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("fbu-theme-updated"));
      }
      showToast(
        isAdmin
          ? "Đã lưu cấu hình hệ thống!"
          : "Đã lưu điểm cộng Top 3 Bảng Phong Thần và Lời cô gửi các em!",
        "ok"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
    <form onSubmit={handleSave} className="space-y-6">
      {isAdmin && (
        <>
      {/* Chủ đề Giáng Sinh (Noel) */}
      <section className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-red-50/70 via-white to-emerald-50/80 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg">🎄</span>
              <h2 className="text-lg font-bold text-slate-900">
                Chủ đề Giáng Sinh (Tuyết rơi &amp; Sắc màu Noel)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Hiển thị hiệu ứng tuyết rơi nhẹ nhàng không cản trở thao tác và nhãn Giáng Sinh ấm áp trên toàn hệ thống.
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-emerald-200 bg-white px-4 py-2 text-xs font-bold shadow-2xs">
            <input
              type="checkbox"
              checked={settings.christmasThemeEnabled}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  christmasThemeEnabled: e.target.checked,
                }))
              }
              className="h-4 w-4 accent-emerald-700"
            />
            <span
              className={
                settings.christmasThemeEnabled
                  ? "text-emerald-700"
                  : "text-slate-600"
              }
            >
              {settings.christmasThemeEnabled ? "❄️ ĐANG BẬT NOEL" : "ĐANG TẮT"}
            </span>
          </label>
        </div>
      </section>

      {/* Chủ đề màu nền 3 chế độ */}
      <section className="rounded-2xl border border-blue-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Chế độ màu giao diện 3 mức (Sáng / Tối / Bảo vệ mắt)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Cho phép giáo viên và học sinh chuyển đổi giữa nền Trắng (mặc định), Tối (Dark) và Bảo vệ mắt (Warm Paper). Nếu tắt, toàn bộ web tự đưa về nền Trắng tiêu chuẩn.
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-blue-200 bg-slate-50 px-4 py-2 text-xs font-bold shadow-2xs">
            <input
              type="checkbox"
              checked={settings.colorThemeEnabled}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  colorThemeEnabled: e.target.checked,
                }))
              }
              className="h-4 w-4 accent-blue-700"
            />
            <span
              className={
                settings.colorThemeEnabled ? "text-blue-700" : "text-slate-600"
              }
            >
              {settings.colorThemeEnabled ? "ĐANG BẬT 3 CHẾ ĐỘ" : "CHỈ DÙNG NỀN SÁNG"}
            </span>
          </label>
        </div>
      </section>

      {/* Công tắc Premium (MẶC ĐỊNH TẮT — Không thu tiền) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Chế độ giới hạn Premium (Tùy chọn — Không thanh toán)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Mặc định <strong>TẮT</strong> để toàn bộ học sinh &amp; giáo viên sử dụng đầy đủ miễn phí. Khi bật, hệ thống áp dụng các giới hạn cấu hình dưới đây (không tích hợp thu/chi tiền trên web).
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={settings.premiumEnabled}
              onChange={(e) =>
                setSettings((s) => ({ ...s, premiumEnabled: e.target.checked }))
              }
              className="h-4 w-4 accent-blue-700"
            />
            <span
              className={
                settings.premiumEnabled ? "text-amber-700" : "text-slate-700"
              }
            >
              {settings.premiumEnabled ? "ĐANG BẬT" : "ĐANG TẮT (Free toàn bộ)"}
            </span>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-950">
            <div className="font-bold text-emerald-900 mb-1">
              Đặc quyền điểm số &amp; số lượt làm bài của Sinh viên
            </div>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                Sinh viên <strong>Free và Premium</strong> đều xem đủ điểm thật tối đa{" "}
                <strong>10/10</strong> (không chặn điểm ở 8).
              </li>
              <li>
                Sinh viên thường tối thiểu{" "}
                <strong>5 lượt/ngày/bài</strong>; Sinh viên{" "}
                <strong>★ Premium</strong> tối thiểu{" "}
                <strong>20 lượt/ngày/bài</strong> (không hạ giới hạn đề đặt cao hơn, cộng lượt mua thêm còn hiệu lực, tự reset 00:00 giờ Việt Nam, không cộng dồn).
              </li>
            </ul>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Số bài Giáo viên Free tạo tối đa / ngày (khi bật Premium)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={settings.freeTeacherMaxUploadsPerDay}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  freeTeacherMaxUploadsPerDay: Number(e.target.value) || 5,
                }))
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>
        </div>
      </section>
        </>
      )}

      {/* Cấu hình Bảng Phong Thần & Lời cô */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Shield className="h-5 w-5 text-blue-700" />
          <h2 className="text-lg font-bold text-slate-900">
            Điểm cộng Top 3 Bảng Phong Thần &amp; Lời cô gửi các em
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Điểm cộng Top 1
            </label>
            <input
              type="number"
              step="0.5"
              min={0}
              max={20}
              value={settings.top1BonusPoints}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  top1BonusPoints: Number(e.target.value) || 0,
                }))
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Điểm cộng Top 2
            </label>
            <input
              type="number"
              step="0.5"
              min={0}
              max={20}
              value={settings.top2BonusPoints}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  top2BonusPoints: Number(e.target.value) || 0,
                }))
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Điểm cộng Top 3
            </label>
            <input
              type="number"
              step="0.5"
              min={0}
              max={20}
              value={settings.top3BonusPoints}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  top3BonusPoints: Number(e.target.value) || 0,
                }))
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Lời cô gửi các em (hiển thị tại trang Cách học tiếng Anh)
          </label>
          <textarea
            rows={4}
            value={settings.teacherNote}
            onChange={(e) =>
              setSettings((s) => ({ ...s, teacherNote: e.target.value }))
            }
            className="w-full rounded-xl border border-slate-300 p-3 text-sm outline-none focus:border-blue-600"
          />
        </div>
      </section>

      {isAdmin && (
      /* Cấu hình CSKH (Messenger · Zalo · Thông tin chuyển khoản mặc định) */
      <section className="rounded-2xl border border-sky-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Headset className="h-5 w-5 text-sky-700" />
              <h2 className="text-lg font-bold text-slate-900">
                CSKH trực tuyến (Messenger · Zalo · Nhắn tin mua lớp)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Hiển thị nút CSKH nổi ở các trang công khai và khu vực học sinh (tự động ẩn trong phòng thi, trang Giáo viên và trang Admin).
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={settings.supportEnabled}
              onChange={(e) =>
                setSettings((s) => ({ ...s, supportEnabled: e.target.checked }))
              }
              className="h-4 w-4 accent-sky-700"
            />
            <span className={settings.supportEnabled ? "text-sky-800" : "text-slate-600"}>
              {settings.supportEnabled ? "ĐANG BẬT CSKH" : "ĐANG TẮT"}
            </span>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tên hiển thị CSKH
            </label>
            <input
              type="text"
              maxLength={80}
              value={settings.supportDisplayName}
              onChange={(e) =>
                setSettings((s) => ({ ...s, supportDisplayName: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Link Facebook / Messenger nhận tin
            </label>
            <input
              type="url"
              maxLength={300}
              value={settings.supportMessengerUrl}
              onChange={(e) =>
                setSettings((s) => ({ ...s, supportMessengerUrl: e.target.value }))
              }
              placeholder="https://www.facebook.com/nguyendhung.1612"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Số Zalo CSKH
            </label>
            <input
              type="text"
              maxLength={30}
              value={settings.supportZaloPhone}
              onChange={(e) =>
                setSettings((s) => ({ ...s, supportZaloPhone: e.target.value }))
              }
              placeholder="0356458178"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Thông tin chuyển khoản mặc định (hiển thị khi lớp chưa ghi chú thanh toán riêng)
          </label>
          <textarea
            rows={2}
            maxLength={1000}
            value={settings.supportBankInfo}
            onChange={(e) =>
              setSettings((s) => ({ ...s, supportBankInfo: e.target.value }))
            }
            placeholder="VD: Ngân hàng MB Bank - STK: ... - Chủ TK: Nguyễn Duy Hưng. Chuyển khoản xong gửi ảnh bill qua Zalo 0356458178 hoặc Messenger để được duyệt vào lớp."
            className="w-full rounded-xl border border-slate-300 p-3 text-sm outline-none focus:border-blue-600"
          />
        </div>
      </section>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-800 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          <span>{isAdmin ? "Lưu cấu hình hệ thống" : "Lưu điểm cộng Top 3 & Lời cô"}</span>
        </button>
      </div>
    </form>

    {isAdmin && (
    /* Kiểm tra gửi Email hệ thống (Gmail SMTP / Resend) */
    <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm space-y-4">
      <div className="flex items-start gap-2.5 border-b border-slate-100 pb-3">
        <Mail className="mt-0.5 h-5 w-5 text-indigo-700 shrink-0" />
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Kiểm tra gửi Email tự động (Gmail SMTP / Resend)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Gửi thử 1 thư thật từ biến môi trường trên server để xác nhận Gmail gửi thành công (khi tạo đơn, duyệt tài khoản, phát đề mới, còn 1 lượt, nhắc hết hạn đợt).
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="email"
          value={testEmailAddr}
          onChange={(e) => setTestEmailAddr(e.target.value)}
          placeholder="Nhập Gmail nhận thử (VD: nguyenduyhung16122005@gmail.com)"
          className="min-w-[260px] flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-600"
        />
        <button
          type="button"
          onClick={() => void handleTestEmail()}
          disabled={testingEmail}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-800 disabled:opacity-60"
        >
          {testingEmail ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          <span>Gửi Email Kiểm Tra</span>
        </button>
      </div>

      {testEmailResult && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            testEmailResult.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {testEmailResult.message}
        </div>
      )}
    </section>
    )}

    {isAdmin && (
      <ClassCardThemeManager />
    )}

    {isAdmin && (
      <LeaderboardThemeManager />
    )}

    {isAdmin && (
      <GoogleFormProtectionPanel
        initialEnabled={initialSettings.googleFormAutoCreateEnabled}
        initialPausedAt={initialSettings.googleFormAutoPausedAt}
        initialPauseReason={initialSettings.googleFormAutoPauseReason}
      />
    )}
    </div>
  );
}
