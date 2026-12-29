"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Crown,
  Headset,
  Layers,
  Loader2,
  Mail,
  Palette,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  SunMoon,
} from "lucide-react";
import type { AppSettingValues } from "@/lib/app-settings";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
} from "@/lib/daily-attempts";
import { AnimatedModal } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";
import { GoogleFormProtectionPanel } from "./GoogleFormProtectionPanel";
import { EmailDeliveryQueuePanel } from "./EmailDeliveryQueuePanel";
import { ClassCardThemeManager } from "./ClassCardThemeManager";
import { LeaderboardThemeManager } from "./LeaderboardThemeManager";

type AdminSettingsTab = "general" | "themes" | "integrations";
type ThemeStudioSubTab = "class" | "leaderboard";

function SettingToggleSwitch({
  checked,
  onChange,
  onLabel,
  offLabel,
  tone = "blue",
  testId,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  onLabel: string;
  offLabel: string;
  tone?: "blue" | "emerald" | "amber" | "sky";
  testId?: string;
  ariaLabel: string;
}) {
  const toneStyles: Record<
    NonNullable<typeof tone>,
    { pillOn: string; trackOn: string }
  > = {
    blue: {
      pillOn: "border-blue-200 bg-blue-50 text-blue-800",
      trackOn: "bg-blue-700",
    },
    emerald: {
      pillOn: "border-emerald-200 bg-emerald-50 text-emerald-800",
      trackOn: "bg-emerald-600",
    },
    amber: {
      pillOn: "border-amber-300 bg-amber-50 text-amber-900",
      trackOn: "bg-amber-600",
    },
    sky: {
      pillOn: "border-sky-200 bg-sky-50 text-sky-800",
      trackOn: "bg-sky-600",
    },
  };

  const activeStyle = toneStyles[tone];

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={`inline-flex h-10 w-[192px] shrink-0 cursor-pointer items-center justify-start gap-2.5 rounded-xl border px-3.5 text-xs font-extrabold shadow-2xs transition-all active:scale-[0.98] ${
        checked
          ? activeStyle.pillOn
          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100"
      }`}
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? activeStyle.trackOn : "bg-slate-300"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? "translate-x-4.5" : "translate-x-1"
          }`}
        />
      </span>
      <span className="flex-1 truncate text-left whitespace-nowrap">
        {checked ? onLabel : offLabel}
      </span>
    </button>
  );
}

export interface ProfileCheckCampaignStats {
  totalActiveStudents: number;
  verifiedActiveStudents: number;
  pendingActiveStudents: number;
}

export function AppSettingsClient({
  initialSettings,
  initialProfileCheckStats,
  isAdmin = true,
}: {
  initialSettings: AppSettingValues;
  initialProfileCheckStats?: ProfileCheckCampaignStats;
  isAdmin?: boolean;
}) {
  const { showToast } = useToast();
  const [settings, setSettings] = useState(initialSettings);
  const [savedSnapshot, setSavedSnapshot] = useState(initialSettings);
  const [profileCheckStats, setProfileCheckStats] = useState<
    ProfileCheckCampaignStats | undefined
  >(initialProfileCheckStats);
  const [launchConfirmOpen, setLaunchConfirmOpen] = useState(false);
  const [launchingRound, setLaunchingRound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminSettingsTab>("general");
  const [themeSubTab, setThemeSubTab] = useState<ThemeStudioSubTab>("class");
  const [testEmailAddr, setTestEmailAddr] = useState("");
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !isAdmin) return;
    const syncFromHash = () => {
      const h = window.location.hash.replace(/^#/, "");
      if (h === "leaderboard-theme-manager") {
        setActiveTab("themes");
        setThemeSubTab("leaderboard");
      } else if (h === "class-theme-manager") {
        setActiveTab("themes");
        setThemeSubTab("class");
      } else if (h === "themes") {
        setActiveTab("themes");
      } else if (h === "integrations" || h === "email-google-form") {
        setActiveTab("integrations");
      } else if (h === "general") {
        setActiveTab("general");
      }
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [isAdmin]);

  const isDirty =
    settings.christmasThemeEnabled !== savedSnapshot.christmasThemeEnabled ||
    settings.colorThemeEnabled !== savedSnapshot.colorThemeEnabled ||
    settings.premiumEnabled !== savedSnapshot.premiumEnabled ||
    settings.freeStudentDailyMaxAttempts !==
      savedSnapshot.freeStudentDailyMaxAttempts ||
    settings.premiumStudentDailyMaxAttempts !==
      savedSnapshot.premiumStudentDailyMaxAttempts ||
    settings.freeTeacherMaxUploadsPerDay !==
      savedSnapshot.freeTeacherMaxUploadsPerDay ||
    settings.top1BonusPoints !== savedSnapshot.top1BonusPoints ||
    settings.top2BonusPoints !== savedSnapshot.top2BonusPoints ||
    settings.top3BonusPoints !== savedSnapshot.top3BonusPoints ||
    settings.teacherNote !== savedSnapshot.teacherNote ||
    settings.supportEnabled !== savedSnapshot.supportEnabled ||
    settings.supportDisplayName !== savedSnapshot.supportDisplayName ||
    settings.supportMessengerUrl !== savedSnapshot.supportMessengerUrl ||
    settings.supportZaloPhone !== savedSnapshot.supportZaloPhone ||
    settings.supportBankInfo !== savedSnapshot.supportBankInfo ||
    settings.profileCheckEnabled !== savedSnapshot.profileCheckEnabled;

  async function handleLaunchNewProfileCheckRound() {
    if (launchingRound) return;
    setLaunchingRound(true);
    try {
      const res = await fetch("/api/admin/profile-check/launch", {
        method: "POST",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể bật đợt kiểm tra thông tin mới.",
          "err"
        );
        return;
      }
      setSettings((prev) => ({
        ...prev,
        profileCheckEnabled: true,
        profileCheckVersion:
          data.profileCheckVersion ?? prev.profileCheckVersion + 1,
        profileCheckStartedAt:
          data.profileCheckStartedAt ?? new Date().toISOString(),
      }));
      setSavedSnapshot((prev) => ({
        ...prev,
        profileCheckEnabled: true,
        profileCheckVersion:
          data.profileCheckVersion ?? prev.profileCheckVersion + 1,
        profileCheckStartedAt:
          data.profileCheckStartedAt ?? new Date().toISOString(),
      }));
      if (data.stats) {
        setProfileCheckStats(data.stats);
      }
      setLaunchConfirmOpen(false);
      showToast(
        data.message || "Đã bật đợt kiểm tra thông tin cá nhân mới!",
        "ok"
      );
    } catch {
      showToast("Lỗi kết nối máy chủ khi bật đợt kiểm tra mới.", "err");
    } finally {
      setLaunchingRound(false);
    }
  }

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
      const normalizedAdminSettings = {
        ...settings,
        freeStudentDailyMaxAttempts: Math.min(
          100,
          Math.max(
            1,
            Math.floor(
              Number(settings.freeStudentDailyMaxAttempts) ||
                STANDARD_STUDENT_DAILY_MAX_ATTEMPTS
            )
          )
        ),
        premiumStudentDailyMaxAttempts: Math.min(
          200,
          Math.max(
            1,
            Math.floor(
              Number(settings.premiumStudentDailyMaxAttempts) ||
                PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS
            )
          )
        ),
        freeTeacherMaxUploadsPerDay: Math.min(
          100,
          Math.max(
            1,
            Math.floor(Number(settings.freeTeacherMaxUploadsPerDay) || 5)
          )
        ),
      };
      const payload = isAdmin
        ? normalizedAdminSettings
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
      const nextSaved = isAdmin ? normalizedAdminSettings : settings;
      setSettings(nextSaved);
      setSavedSnapshot(nextSaved);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-theme-updated", {
            detail: {
              christmasThemeEnabled: settings.christmasThemeEnabled,
              colorThemeEnabled: settings.colorThemeEnabled,
            },
          })
        );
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

  // Giao diện riêng cho Giảng viên (/teacher/settings)
  if (!isAdmin) {
    return (
      <form onSubmit={handleSave} className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
              <Shield className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Điểm cộng Top 3 Bảng Phong Thần &amp; Lời cô gửi các em
              </h2>
              <p className="text-xs text-slate-600">
                Điều chỉnh điểm thưởng cộng vào học phần và lời nhắn khích lệ hiển thị tại trang Cách học tiếng Anh.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {[
              {
                key: "top1BonusPoints" as const,
                label: "🥇 Điểm cộng Top 1",
                val: settings.top1BonusPoints,
              },
              {
                key: "top2BonusPoints" as const,
                label: "🥈 Điểm cộng Top 2",
                val: settings.top2BonusPoints,
              },
              {
                key: "top3BonusPoints" as const,
                label: "🥉 Điểm cộng Top 3",
                val: settings.top3BonusPoints,
              },
            ].map((item) => (
              <div key={item.key}>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  {item.label}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={20}
                  value={item.val}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      [item.key]: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Lời cô gửi các em (hiển thị tại trang Cách học tiếng Anh)
            </label>
            <textarea
              rows={4}
              value={settings.teacherNote}
              onChange={(e) =>
                setSettings((s) => ({ ...s, teacherNote: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
            />
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-7 py-3 text-sm font-extrabold text-white shadow-lg shadow-blue-600/30 transition-all duration-150 hover:-translate-y-0.5 hover:from-blue-800 hover:via-blue-700 hover:to-indigo-700 hover:shadow-xl hover:shadow-blue-700/35 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>Lưu điểm cộng Top 3 &amp; Lời cô</span>
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-6">
      {/* Thanh chuyển 3 nhóm Tab gọn gàng */}
      <div
        role="tablist"
        aria-label="Nhóm cài đặt hệ thống"
        data-testid="admin-settings-tabs"
        className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:grid-cols-3"
      >
        {(
          [
            {
              id: "general" as const,
              title: "Chung & CSKH",
              subtitle: "Hiển thị, Premium, Top 3 & CSKH",
              Icon: SlidersHorizontal,
            },
            {
              id: "themes" as const,
              title: "Giao diện thẻ lớp & Phong Thần",
              subtitle: "9 chủ đề lễ hội & 12 màu pastel",
              Icon: Palette,
            },
            {
              id: "integrations" as const,
              title: "Email & Google Form",
              subtitle: "Kiểm tra SMTP & bảo vệ tạo đơn",
              Icon: Mail,
            },
          ] as const
        ).map(({ id, title, subtitle, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`admin-settings-tab-${id}`}
              onClick={() => {
                setActiveTab(id);
                if (typeof window !== "undefined") {
                  const nextHash =
                    id === "general" ? "#general" : id === "themes" ? "#themes" : "#integrations";
                  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${nextHash}`);
                }
              }}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-all ${
                active
                  ? "bg-blue-700 text-white shadow-sm"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  active
                    ? "bg-white/15 text-white"
                    : "bg-slate-100 text-blue-700"
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs sm:text-[13px] font-extrabold">
                  {title}
                </span>
                <span
                  className={`block truncate text-[11px] ${
                    active ? "text-blue-100" : "text-slate-500"
                  }`}
                >
                  {subtitle}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CHUNG & CSKH */}
      {activeTab === "general" && (
        <form
          onSubmit={handleSave}
          data-testid="admin-settings-panel-general"
          className="space-y-5"
        >
          {/* Khối 1: Giao diện & Trải nghiệm hiển thị toàn web */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
              <Settings2 className="h-4.5 w-4.5 text-blue-700 shrink-0" />
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Hiển thị &amp; Trải nghiệm toàn hệ thống
                </h2>
                <p className="text-[11px] text-slate-500">
                  Áp dụng đồng bộ hiệu ứng theo mùa và tùy chọn chế độ sáng/tối cho người dùng.
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {/* Thẻ hàng 1A: Chủ đề Giáng Sinh */}
              <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
                    <Snowflake className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900">
                      Chủ đề Giáng Sinh (Tuyết rơi &amp; Sắc màu Noel)
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Hiển thị hiệu ứng tuyết rơi nhẹ nhàng không cản trở thao tác và nhãn Giáng Sinh ấm áp trên toàn hệ thống.
                    </p>
                  </div>
                </div>

                <div className="shrink-0 self-start sm:self-center">
                  <SettingToggleSwitch
                    checked={settings.christmasThemeEnabled}
                    onChange={(next) =>
                      setSettings((s) => ({ ...s, christmasThemeEnabled: next }))
                    }
                    onLabel="Đang bật Noel"
                    offLabel="Đang tắt"
                    tone="emerald"
                    testId="toggle-christmas-theme"
                    ariaLabel="Bật hoặc tắt chủ đề Giáng Sinh"
                  />
                </div>
              </div>

              {/* Thẻ hàng 1B: Chế độ màu 3 mức */}
              <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700">
                    <SunMoon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900">
                      Chế độ màu giao diện 3 mức (Sáng / Tối / Bảo vệ mắt)
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Cho phép giảng viên và sinh viên chuyển đổi giữa nền Trắng (mặc định), Tối (Dark) và Bảo vệ mắt (Warm Paper). Nếu tắt, toàn bộ web tự đưa về nền Trắng tiêu chuẩn.
                    </p>
                  </div>
                </div>

                <div className="shrink-0 self-start sm:self-center">
                  <SettingToggleSwitch
                    checked={settings.colorThemeEnabled}
                    onChange={(next) =>
                      setSettings((s) => ({ ...s, colorThemeEnabled: next }))
                    }
                    onLabel="Đang bật 3 chế độ"
                    offLabel="Chỉ dùng nền sáng"
                    tone="blue"
                    testId="toggle-color-theme"
                    ariaLabel="Bật hoặc tắt chế độ màu 3 mức"
                  />
                </div>
              </div>

              {/* Thẻ hàng 1C: Thông báo bắt buộc kiểm tra thông tin cá nhân */}
              <div className="px-5 py-4 sm:px-6 space-y-3.5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700">
                      <ShieldCheck className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900">
                        Thông báo kiểm tra thông tin cá nhân toàn web
                      </h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        Bắt buộc sinh viên chưa xác nhận trong đợt hiện tại kiểm tra họ tên, Gmail, ngành học và SĐT Zalo (không chặn lúc đang làm bài thi). Giảng viên/Admin chỉ thấy nhắc nhẹ.
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 self-start sm:self-center">
                    <SettingToggleSwitch
                      checked={settings.profileCheckEnabled}
                      onChange={(next) =>
                        setSettings((s) => ({ ...s, profileCheckEnabled: next }))
                      }
                      onLabel="Đang bật đợt"
                      offLabel="Đã tạm tắt"
                      tone="blue"
                      testId="toggle-profile-check-enabled"
                      ariaLabel="Bật hoặc tắt thông báo kiểm tra thông tin cá nhân"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-lg bg-white px-2.5 py-1 font-extrabold text-indigo-800 ring-1 ring-indigo-200">
                      Đợt hiện tại: #{settings.profileCheckVersion}
                    </span>
                    {profileCheckStats && (
                      <>
                        <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800 ring-1 ring-emerald-200 tabular-nums">
                          Đã kiểm tra: {profileCheckStats.verifiedActiveStudents}/
                          {profileCheckStats.totalActiveStudents} SV
                        </span>
                        <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-bold text-amber-800 ring-1 ring-amber-200 tabular-nums">
                          Chưa kiểm tra: {profileCheckStats.pendingActiveStudents} SV
                        </span>
                      </>
                    )}
                    {settings.profileCheckStartedAt && (
                      <span className="text-[11px] text-slate-500">
                        (Bắt đầu:{" "}
                        {new Date(
                          settings.profileCheckStartedAt
                        ).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}
                        )
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid="launch-new-profile-check-btn"
                    disabled={launchingRound}
                    onClick={() => setLaunchConfirmOpen(true)}
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-800 disabled:opacity-60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Bật đợt kiểm tra mới cho toàn bộ sinh viên</span>
                  </button>
                </div>
              </div>

              {/* Thẻ hàng 1D: Gộp Chế độ giới hạn Premium & lượt làm bài */}
              <div
                data-testid="settings-premium-limit-row"
                className="px-5 py-4 sm:px-6 space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
                      <Sparkles className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900">
                        Chế độ giới hạn Premium (Tùy chọn — Không thanh toán)
                      </h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        Mặc định <strong>TẮT</strong> để toàn bộ sinh viên &amp; giảng viên sử dụng đầy đủ miễn phí. Điều chỉnh trực tiếp giới hạn lượt làm bài/ngày của sinh viên Free, sinh viên Premium (mặc định {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} và {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS}) và số bài Giảng viên Free tạo mỗi ngày (không tích hợp thu/chi tiền trên web).
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 self-start sm:self-center">
                    <SettingToggleSwitch
                      checked={settings.premiumEnabled}
                      onChange={(next) =>
                        setSettings((s) => ({ ...s, premiumEnabled: next }))
                      }
                      onLabel="Đang bật"
                      offLabel="Đang tắt · Free"
                      tone="amber"
                      testId="toggle-premium-limit"
                      ariaLabel="Bật hoặc tắt chế độ giới hạn Premium"
                    />
                  </div>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-3">
                  {/* Sinh viên Free */}
                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/75 p-3.5 space-y-2.5">
                    <div>
                      <label
                        htmlFor="free-student-daily-max-attempts"
                        className="block text-xs font-extrabold text-slate-800"
                      >
                        Sinh viên Free (Thường)
                      </label>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Mặc định {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="free-student-daily-max-attempts"
                        data-testid="input-free-student-max-attempts"
                        type="number"
                        min={1}
                        max={100}
                        step={1}
                        value={settings.freeStudentDailyMaxAttempts}
                        onChange={(e) => {
                          const v = Math.floor(Number(e.target.value));
                          setSettings((s) => ({
                            ...s,
                            freeStudentDailyMaxAttempts: Number.isFinite(v)
                              ? Math.max(0, Math.min(100, v))
                              : 0,
                          }));
                        }}
                        onBlur={() =>
                          setSettings((s) => ({
                            ...s,
                            freeStudentDailyMaxAttempts:
                              s.freeStudentDailyMaxAttempts >= 1
                                ? Math.min(100, s.freeStudentDailyMaxAttempts)
                                : STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-extrabold tabular-nums text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                      />
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-slate-500">
                        lượt/ngày
                      </span>
                    </div>
                  </div>

                  {/* Sinh viên Premium */}
                  <div className="flex flex-col justify-between rounded-xl border border-amber-300 bg-amber-50/60 p-3.5 space-y-2.5">
                    <div>
                      <label
                        htmlFor="premium-student-daily-max-attempts"
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-900"
                      >
                        <Crown className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>Sinh viên Premium</span>
                      </label>
                      <p className="mt-0.5 text-[11px] text-amber-800/80">
                        Mặc định {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="premium-student-daily-max-attempts"
                        data-testid="input-premium-student-max-attempts"
                        type="number"
                        min={1}
                        max={200}
                        step={1}
                        value={settings.premiumStudentDailyMaxAttempts}
                        onChange={(e) => {
                          const v = Math.floor(Number(e.target.value));
                          setSettings((s) => ({
                            ...s,
                            premiumStudentDailyMaxAttempts: Number.isFinite(v)
                              ? Math.max(0, Math.min(200, v))
                              : 0,
                          }));
                        }}
                        onBlur={() =>
                          setSettings((s) => ({
                            ...s,
                            premiumStudentDailyMaxAttempts:
                              s.premiumStudentDailyMaxAttempts >= 1
                                ? Math.min(200, s.premiumStudentDailyMaxAttempts)
                                : PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
                          }))
                        }
                        className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-extrabold tabular-nums text-amber-950 outline-none transition focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                      />
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-amber-800/80">
                        lượt/ngày
                      </span>
                    </div>
                  </div>

                  {/* Giảng viên Free tạo bài */}
                  <div className="flex flex-col justify-between rounded-xl border border-blue-200 bg-blue-50/55 p-3.5 space-y-2.5">
                    <div>
                      <label
                        htmlFor="free-teacher-max-uploads"
                        className="block text-xs font-extrabold text-blue-950"
                      >
                        Giảng viên Free tạo bài
                      </label>
                      <p className="mt-0.5 text-[11px] text-blue-800/80">
                        Áp dụng khi bật công tắc Premium
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="free-teacher-max-uploads"
                        data-testid="input-free-teacher-max-uploads"
                        type="number"
                        min={1}
                        max={100}
                        step={1}
                        value={settings.freeTeacherMaxUploadsPerDay}
                        onChange={(e) => {
                          const v = Math.floor(Number(e.target.value));
                          setSettings((s) => ({
                            ...s,
                            freeTeacherMaxUploadsPerDay: Number.isFinite(v)
                              ? Math.max(0, Math.min(100, v))
                              : 0,
                          }));
                        }}
                        onBlur={() =>
                          setSettings((s) => ({
                            ...s,
                            freeTeacherMaxUploadsPerDay:
                              s.freeTeacherMaxUploadsPerDay >= 1
                                ? Math.min(100, s.freeTeacherMaxUploadsPerDay)
                                : 5,
                          }))
                        }
                        className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-extrabold tabular-nums text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                      />
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-blue-800/80">
                        bài/ngày
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-950">
                  Giới hạn lượt làm bài áp dụng riêng cho từng bài, tự reset <strong>00:00 giờ Việt Nam</strong>, không cộng dồn.
                </div>
              </div>
            </div>
          </section>

          <AnimatedModal
            open={launchConfirmOpen}
            onClose={() => !launchingRound && setLaunchConfirmOpen(false)}
            maxWidthClass="max-w-md"
          >
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Bật đợt kiểm tra thông tin mới (Đợt #
                    {settings.profileCheckVersion + 1})?
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Toàn bộ sinh viên (kể cả những bạn đã xác nhận ở đợt #
                    {settings.profileCheckVersion}) sẽ thấy lại thông báo bắt
                    buộc kiểm tra thông tin cá nhân đúng một lần nữa khi truy
                    cập hoặc đăng nhập lại. Không ảnh hưởng sinh viên đang làm
                    bài kiểm tra.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={launchingRound}
                  onClick={() => setLaunchConfirmOpen(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={launchingRound}
                  data-testid="confirm-launch-profile-check-btn"
                  onClick={() => void handleLaunchNewProfileCheckRound()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-60"
                >
                  {launchingRound ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {launchingRound ? "Đang bật..." : "Xác nhận bật đợt mới"}
                  </span>
                </button>
              </div>
            </div>
          </AnimatedModal>

          {/* Khối 2: Điểm cộng Top 3 Bảng Phong Thần & Lời cô gửi các em */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700">
                <Shield className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Điểm cộng Top 3 Bảng Phong Thần &amp; Lời cô gửi các em
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Cài đặt mức điểm cộng tháng cho Top 3 sinh viên xuất sắc và lời nhắn động viên tại trang Cách học tiếng Anh.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {[
                {
                  key: "top1BonusPoints" as const,
                  label: "🥇 Điểm cộng Top 1",
                  val: settings.top1BonusPoints,
                },
                {
                  key: "top2BonusPoints" as const,
                  label: "🥈 Điểm cộng Top 2",
                  val: settings.top2BonusPoints,
                },
                {
                  key: "top3BonusPoints" as const,
                  label: "🥉 Điểm cộng Top 3",
                  val: settings.top3BonusPoints,
                },
              ].map((item) => (
                <div key={item.key}>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    {item.label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={20}
                      value={item.val}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          [item.key]: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                    />
                    <span className="shrink-0 text-xs font-semibold text-slate-500">
                      điểm
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Lời cô gửi các em (hiển thị tại trang Cách học tiếng Anh)
              </label>
              <textarea
                rows={4}
                value={settings.teacherNote}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, teacherNote: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
              />
            </div>
          </section>

          {/* Khối 4: CSKH trực tuyến & Thông tin chuyển khoản */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700">
                  <Headset className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                    CSKH trực tuyến (Messenger · Zalo · Nhắn tin mua lớp)
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Hiển thị nút CSKH nổi ở các trang công khai và khu vực sinh viên (tự động ẩn trong phòng thi, trang Giảng viên và trang Admin).
                  </p>
                </div>
              </div>

              <div className="shrink-0 self-start sm:self-center">
                <SettingToggleSwitch
                  checked={settings.supportEnabled}
                  onChange={(next) =>
                    setSettings((s) => ({ ...s, supportEnabled: next }))
                  }
                  onLabel="Đang bật CSKH"
                  offLabel="Đang tắt"
                  tone="sky"
                  testId="toggle-support-enabled"
                  ariaLabel="Bật hoặc tắt nút CSKH trực tuyến"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Tên hiển thị CSKH
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={settings.supportDisplayName}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      supportDisplayName: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Link Facebook / Messenger nhận tin
                </label>
                <input
                  type="url"
                  maxLength={300}
                  value={settings.supportMessengerUrl}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      supportMessengerUrl: e.target.value,
                    }))
                  }
                  placeholder="https://www.facebook.com/..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Số Zalo CSKH
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={settings.supportZaloPhone}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      supportZaloPhone: e.target.value,
                    }))
                  }
                  placeholder="VD: 0356458178"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Thông tin chuyển khoản mặc định (hiển thị khi lớp chưa ghi chú thanh toán riêng)
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={settings.supportBankInfo}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, supportBankInfo: e.target.value }))
                }
                placeholder="VD: MB Bank - STK của giảng viên - NGUYEN VAN A; chuyển khoản xong nhắn Zalo để duyệt vào lớp"
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
              />
            </div>
          </section>

          {/* Thanh Lưu cấu hình chung đồng bộ */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 shadow-md transition-colors ${
              isDirty
                ? "border-amber-300 bg-amber-50/85"
                : "border-slate-200 bg-white"
            }`}
          >
            <div className="flex items-center gap-2 text-xs sm:text-[13px]">
              {isDirty ? (
                <span className="inline-flex items-center gap-2 font-bold text-amber-800">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" />
                  <span>Có thay đổi chưa lưu trong tab Chung &amp; CSKH</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                  <span>Mọi cấu hình chung đã được đồng bộ</span>
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              data-testid="save-general-settings-btn"
              className={`inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-7 py-3 text-sm font-extrabold text-white shadow-lg shadow-blue-600/30 transition-all duration-150 hover:-translate-y-0.5 hover:from-blue-800 hover:via-blue-700 hover:to-indigo-700 hover:shadow-xl hover:shadow-blue-700/35 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto ${
                isDirty ? "ring-2 ring-amber-400 ring-offset-2" : ""
              }`}
            >
              {saving ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin shrink-0" />
              ) : (
                <Save className="h-4.5 w-4.5 shrink-0" />
              )}
              <span>{saving ? "Đang lưu..." : "Lưu cấu hình hệ thống"}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: GIAO DIỆN THẺ LỚP & BẢNG PHONG THẦN */}
      {activeTab === "themes" && (
        <div data-testid="admin-settings-panel-themes" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="settings-subtab-class"
                onClick={() => setThemeSubTab("class")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  themeSubTab === "class"
                    ? "bg-indigo-700 text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <Layers className="h-4 w-4" />
                <span>Theme Thẻ lớp học &amp; Toàn web</span>
              </button>

              <button
                type="button"
                data-testid="settings-subtab-leaderboard"
                onClick={() => setThemeSubTab("leaderboard")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  themeSubTab === "leaderboard"
                    ? "bg-amber-600 text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <Crown className="h-4 w-4" />
                <span>Theme Bảng Phong Thần</span>
              </button>
            </div>

            <span className="text-[11px] font-medium text-slate-500">
              Chọn khu vực muốn chỉnh sửa và xem trước trực tiếp
            </span>
          </div>

          {themeSubTab === "class" ? (
            <ClassCardThemeManager />
          ) : (
            <LeaderboardThemeManager />
          )}
        </div>
      )}

      {/* TAB 3: EMAIL & GOOGLE FORM */}
      {activeTab === "integrations" && (
        <div
          data-testid="admin-settings-panel-integrations"
          className="space-y-6"
        >
          {/* Kiểm tra gửi Email hệ thống (Gmail SMTP / Resend) */}
          <section className="rounded-2xl border border-indigo-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700">
                <Mail className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Kiểm tra gửi Email tự động (Gmail SMTP / Resend)
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Gửi thử 1 thư thật từ biến môi trường trên server để xác nhận Gmail gửi thành công (khi tạo đơn, duyệt tài khoản, phát đề mới, còn 1 lượt, nhắc hết hạn đợt).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="email"
                value={testEmailAddr}
                onChange={(e) => setTestEmailAddr(e.target.value)}
                placeholder="VD: nguyenvana@gmail.com"
                className="min-w-[260px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/15"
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

            <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950">
              <strong>Lưu ý về giới hạn Gmail thường:</strong> Hệ thống đang gửi qua Gmail SMTP cá nhân (tối đa khoảng 500 thư/ngày, dễ bị chậm/lọc Spam khi gửi dồn và không cấu hình được SPF/DKIM/DMARC riêng cho tên miền web). Khi cần mở rộng ổn định hơn, đề xuất sử dụng tên miền riêng kết hợp SPF, DKIM và DMARC (chỉ chuyển nhà cung cấp gửi thư khi được chủ web phê duyệt).
            </p>
          </section>

          <EmailDeliveryQueuePanel />

          <section className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 max-w-2xl">
              <h2 className="text-sm font-bold text-slate-900">
                Đơn lớp TOEIC riêng (Google Form + SePay 30.000đ)
              </h2>
              <p className="text-xs text-slate-600">
                Danh sách đơn, mã giao dịch SePay, giao dịch đến sớm/sai tiền, trạng thái gửi Gmail và duyệt tay dự phòng cho lớp TOEIC.
              </p>
            </div>
            <Link
              href="/admin/toeic-orders"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-800"
            >
              <span>Mở Đơn TOEIC →</span>
            </Link>
          </section>

          <GoogleFormProtectionPanel
            initialEnabled={initialSettings.googleFormAutoCreateEnabled}
            initialPausedAt={initialSettings.googleFormAutoPausedAt}
            initialPauseReason={initialSettings.googleFormAutoPauseReason}
          />
        </div>
      )}
    </div>
  );
}
