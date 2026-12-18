"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  CheckCircle2,
  Crown,
  ExternalLink,
  Flame,
  Loader2,
  Monitor,
  Palette,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import {
  AVATAR_ITEM_BY_KEY,
  resolveEffectiveEquippedCharacter,
  type EquippedCharacter,
} from "@/lib/avatar-shop";
import {
  DEFAULT_LEADERBOARD_THEME,
  LEADERBOARD_PASTEL_PALETTES,
  LEADERBOARD_PATTERNS,
  LEADERBOARD_THEME_PRESETS,
  formatIsoToVnDatetimeLocal,
  parseVnDatetimeLocalToIso,
  resolveEffectiveLeaderboardTheme,
  type LeaderboardPatternId,
  type LeaderboardThemeConfig,
  type LeaderboardThemePresetId,
} from "@/lib/leaderboard-theme";
import { AvatarCharacter, StyledUserName } from "./AvatarCharacter";
import {
  LeaderboardStageWrapper,
  formatLeaderboardScoreParts,
  resolveLeaderboardGearSummary,
} from "./LeaderboardThemeBackdrop";
import { useToast } from "./ToastProvider";

function cloneThemeConfig(src: LeaderboardThemeConfig): LeaderboardThemeConfig {
  return {
    themeType: src.themeType,
    pastelIndex: src.pastelIndex,
    useGradient: src.useGradient,
    pattern: src.pattern,
    glowBorder: src.glowBorder,
    animatedEffects: src.animatedEffects,
    customBannerLabel: src.customBannerLabel ?? null,
    startAt: src.startAt ?? null,
    endAt: src.endAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

function buildSamplePreviewEquipped(rank: 1 | 2 | 3): EquippedCharacter {
  const allItems = Array.from(AVATAR_ITEM_BY_KEY.values());
  const pickNth = (
    slot: string,
    excludeKey: string,
    offset: number
  ): string | undefined => {
    const matches = allItems.filter(
      (item) => item.slot === slot && item.key !== excludeKey
    );
    if (matches.length === 0) return undefined;
    return matches[offset % matches.length]?.key;
  };

  const baseGender = rank === 1 ? "FEMALE" : rank === 2 ? "MALE" : "FEMALE";
  const offset = rank === 1 ? 0 : rank === 2 ? 1 : 2;
  return resolveEffectiveEquippedCharacter(
    {
      hat: pickNth("hat", "hat_none", offset) || "hat_none",
      hair: pickNth("hair", "hair_none", offset) || "hair_short",
      face: pickNth("face", "face_none", offset) || "face_smile",
      outfit: pickNth("outfit", "outfit_none", offset) || "outfit_fbu",
      pet: pickNth("pet", "pet_none", offset) || "pet_none",
      frame: pickNth("frame", "frame_none", offset) || "frame_none",
      profileBg: pickNth("profileBg", "bg_none", offset) || "bg_none",
      nameEffect: pickNth("nameEffect", "effect_none", offset) || "effect_none",
    },
    baseGender,
    { allowPremiumItems: true }
  );
}

interface PreviewSampleStudent {
  rank: 1 | 2 | 3;
  fullName: string;
  classCode: string;
  isPremium: boolean;
  gender: "MALE" | "FEMALE";
  titleIcon: string;
  titleLabel: string;
  badgeText: string;
  streakDays: number;
  diligencePoints: number;
  avgScore: number;
  equipped: EquippedCharacter;
}

export function LeaderboardThemeManager() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [savedConfig, setSavedConfig] = useState<LeaderboardThemeConfig | null>(
    null
  );
  const [draft, setDraft] = useState<LeaderboardThemeConfig>(() =>
    cloneThemeConfig(DEFAULT_LEADERBOARD_THEME)
  );
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "mobile">(
    "desktop"
  );
  const [previewScore999, setPreviewScore999] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/leaderboard-theme", {
          cache: "no-store",
        });
        const data = await res.json();
        if (!cancelled && res.ok) {
          const remote = (data.theme as LeaderboardThemeConfig | null) || null;
          setSavedConfig(remote);
          setDraft(cloneThemeConfig(remote ?? DEFAULT_LEADERBOARD_THEME));
        }
      } catch {
        if (!cancelled) {
          showToast("Không tải được cấu hình theme Bảng Phong Thần.", "err");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const effectivePreview = useMemo(
    () => resolveEffectiveLeaderboardTheme({ config: draft }),
    [draft]
  );

  const sampleStudents = useMemo<PreviewSampleStudent[]>(
    () => [
      {
        rank: 1,
        fullName: "Nguyễn Minh Anh",
        classCode: "K13-NNA2",
        isPremium: true,
        gender: "FEMALE",
        titleIcon: "👑",
        titleLabel: "Thủ Khoa Huyền Thoại",
        badgeText: "Bằng khen Tháng",
        streakDays: 21,
        diligencePoints: 1850,
        avgScore: previewScore999 ? 999 : 9.8,
        equipped: buildSamplePreviewEquipped(1),
      },
      {
        rank: 2,
        fullName: "Trần Gia Bảo",
        classCode: "K13-NNA1",
        isPremium: true,
        gender: "MALE",
        titleIcon: "🥈",
        titleLabel: "Bảng Nhãn FBU",
        badgeText: "Chuỗi 14 ngày",
        streakDays: 14,
        diligencePoints: 1420,
        avgScore: 9.4,
        equipped: buildSamplePreviewEquipped(2),
      },
      {
        rank: 3,
        fullName: "Lê Khánh Linh",
        classCode: "K13-CNTT",
        isPremium: false,
        gender: "FEMALE",
        titleIcon: "🥉",
        titleLabel: "Thám Hoa FBU",
        badgeText: "Chăm chỉ FBU",
        streakDays: 9,
        diligencePoints: 980,
        avgScore: 9.1,
        equipped: buildSamplePreviewEquipped(3),
      },
    ],
    [previewScore999]
  );

  const selectPreset = (themeType: LeaderboardThemePresetId) => {
    setDraft((prev) => ({
      ...prev,
      themeType,
    }));
  };

  const applyQuickScheduleDays = (days: number) => {
    const start = new Date();
    const end = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
    setDraft((prev) => ({
      ...prev,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
    }));
  };

  const clearSchedule = () => {
    setDraft((prev) => ({
      ...prev,
      startAt: null,
      endAt: null,
    }));
  };

  const handleSave = async () => {
    if (draft.startAt && draft.endAt) {
      if (new Date(draft.endAt).getTime() <= new Date(draft.startAt).getTime()) {
        showToast("Thời gian kết thúc phải sau thời gian bắt đầu.", "err");
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/leaderboard-theme", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: draft }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được theme Bảng Phong Thần.", "err");
        return;
      }
      const next = (data.config as LeaderboardThemeConfig | null) || draft;
      setSavedConfig(next);
      setDraft(cloneThemeConfig(next));
      showToast("Đã cập nhật theme Bảng Phong Thần cho toàn web!", "ok");
    } catch {
      showToast("Lỗi kết nối khi lưu theme Bảng Phong Thần.", "err");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      const res = await fetch("/api/admin/leaderboard-theme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không đặt lại được theme mặc định.", "err");
        return;
      }
      setSavedConfig(null);
      setDraft(cloneThemeConfig(DEFAULT_LEADERBOARD_THEME));
      showToast("Đã đặt lại Bảng Phong Thần về mặc định Nền sinh viên.", "ok");
    } catch {
      showToast("Lỗi kết nối khi đặt lại theme.", "err");
    } finally {
      setResetting(false);
    }
  };

  return (
    <section
      id="leaderboard-theme-manager"
      data-testid="admin-leaderboard-theme-manager"
      className="card space-y-5 border-amber-200/80"
    >
      {/* Tiêu đề khu vực */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-extrabold text-amber-800 border border-amber-200">
            <Crown className="h-3.5 w-3.5" />
            <span>Giao diện Bảng Phong Thần toàn web</span>
          </div>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900">
            Chỉnh theme Bảng Phong Thần
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 max-w-2xl">
            Chọn giao diện theo mùa lễ hội (Tết, Giáng sinh, Black Friday, Halloween, Trung thu, Khai giảng, Hè, Sinh nhật FBU) hoặc Nền sinh viên mặc định kèm 12 màu pastel. Hỗ trợ viền phát sáng chuyển màu, họa tiết nền, nhãn vinh danh, hiệu ứng động và hẹn ngày tự động quay về mặc định.
          </p>
        </div>

        <Link
          href="/leaderboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-blue-800 transition hover:bg-blue-100"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span>Xem Bảng Phong Thần</span>
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-xs font-semibold text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
          <span>Đang tải cấu hình theme Bảng Phong Thần...</span>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
          {/* Cột trái: Bộ điều khiển Theme */}
          <div className="space-y-5">
            {/* 1. Chọn Preset 9 chủ đề */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                  1. Chủ đề Bảng Phong Thần (9 mẫu)
                </label>
                {savedConfig ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="h-3 w-3" />
                    Đã lưu cấu hình riêng
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    Đang dùng mặc định
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {LEADERBOARD_THEME_PRESETS.map((preset) => {
                  const active = draft.themeType === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`lb-theme-preset-${preset.id}`}
                      onClick={() => selectPreset(preset.id)}
                      className={`group flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition ${
                        active
                          ? "border-blue-600 bg-blue-50/75 ring-2 ring-blue-500/25 shadow-xs"
                          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                      }`}
                    >
                      <div
                        className={`h-6 w-full rounded-lg border border-black/10 fbu-lb-theme-${preset.id}`}
                      />
                      <span className="text-xs font-extrabold text-slate-900 leading-tight">
                        {preset.label}
                      </span>
                      <span className="text-[10px] leading-snug text-slate-500 line-clamp-2">
                        {preset.shortDesc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Bảng màu Pastel khi ở Mặc định (Nền sinh viên) */}
            {draft.themeType === "normal" && (
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                    <Palette className="h-3.5 w-3.5 text-blue-700" />
                    2. Bảng 12 màu Pastel (Nền sinh viên)
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={draft.useGradient}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          useGradient: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-blue-700"
                    />
                    <span>Chuyển màu dịu</span>
                  </label>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {LEADERBOARD_PASTEL_PALETTES.map((pal, idx) => {
                    const selected = draft.pastelIndex === idx;
                    return (
                      <button
                        key={pal.name}
                        type="button"
                        data-testid={`lb-pastel-${idx}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            pastelIndex: idx,
                          }))
                        }
                        className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 text-center transition ${
                          selected
                            ? "border-blue-600 bg-white ring-2 ring-blue-500/25 shadow-xs"
                            : "border-slate-200 bg-white/80 hover:border-slate-300"
                        }`}
                      >
                        <span
                          className={`h-5 w-full rounded-md border border-black/10 fbu-lb-pastel-${idx}`}
                        />
                        <span className="text-[10px] font-bold text-slate-700 truncate max-w-full">
                          {pal.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. Họa tiết, Viền phát sáng & Hiệu ứng */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3.5">
                <span className="text-xs font-extrabold text-slate-800">
                  Họa tiết phủ nền
                </span>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {LEADERBOARD_PATTERNS.map((pat) => {
                    const active = draft.pattern === pat.id;
                    return (
                      <button
                        key={pat.id}
                        type="button"
                        data-testid={`lb-pattern-${pat.id}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            pattern: pat.id as LeaderboardPatternId,
                          }))
                        }
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                          active
                            ? "border-blue-600 bg-blue-700 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {pat.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5">
                <span className="text-xs font-extrabold text-slate-800">
                  Viền &amp; Hiệu ứng sân khấu
                </span>
                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    <span>Viền phát sáng chuyển màu</span>
                  </span>
                  <input
                    type="checkbox"
                    data-testid="lb-toggle-glow-border"
                    checked={draft.glowBorder}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        glowBorder: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-blue-700"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                    <span>Hiệu ứng động (tuyết/pháo)</span>
                  </span>
                  <input
                    type="checkbox"
                    data-testid="lb-toggle-animated-effects"
                    checked={draft.animatedEffects}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        animatedEffects: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-blue-700"
                  />
                </label>
              </div>
            </div>

            {/* 4. Nhãn dải vinh danh tùy chỉnh */}
            <div className="space-y-1.5">
              <label
                htmlFor="lb-custom-banner-label"
                className="text-xs font-extrabold text-slate-800"
              >
                Nhãn trên đầu Bảng Phong Thần (để trống = dùng chữ theo chủ đề)
              </label>
              <input
                id="lb-custom-banner-label"
                data-testid="lb-custom-banner-input"
                type="text"
                maxLength={70}
                value={draft.customBannerLabel || ""}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    customBannerLabel: e.target.value ? e.target.value : null,
                  }))
                }
                placeholder="VD: Đua Top Học Kỳ I · Chinh phục Tiếng Anh FBU"
                className="input w-full text-sm"
              />
            </div>

            {/* 5. Hẹn ngày bắt đầu - kết thúc (hết hạn tự về mặc định) */}
            <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/55 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
                  <CalendarClock className="h-4 w-4 text-indigo-700" />
                  <span>Hẹn giờ áp dụng (hết hạn tự về Mặc định)</span>
                </span>
                <span
                  data-testid="lb-schedule-status"
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    effectivePreview.scheduleStatus === "expired_reverted"
                      ? "bg-rose-100 text-rose-800"
                      : effectivePreview.scheduleStatus === "upcoming"
                      ? "bg-amber-100 text-amber-800"
                      : effectivePreview.scheduleStatus === "active_scheduled"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-blue-100 text-blue-800"
                  }`}
                >
                  {effectivePreview.scheduleStatus === "expired_reverted"
                    ? "Đã hết hạn · Tự về Mặc định"
                    : effectivePreview.scheduleStatus === "upcoming"
                    ? "Chưa tới giờ · Đang dùng Mặc định"
                    : effectivePreview.scheduleStatus === "active_scheduled"
                    ? "Đang chạy theo lịch hẹn"
                    : "Áp dụng ngay (không hẹn hạn)"}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-semibold text-slate-700">
                  <span>Bắt đầu (Giờ Việt Nam)</span>
                  <input
                    type="datetime-local"
                    data-testid="lb-schedule-start"
                    value={formatIsoToVnDatetimeLocal(draft.startAt)}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        startAt: parseVnDatetimeLocalToIso(e.target.value),
                      }))
                    }
                    className="input w-full text-xs"
                  />
                </label>

                <label className="space-y-1 text-xs font-semibold text-slate-700">
                  <span>Kết thúc (Tự về Mặc định sau giờ này)</span>
                  <input
                    type="datetime-local"
                    data-testid="lb-schedule-end"
                    value={formatIsoToVnDatetimeLocal(draft.endAt)}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        endAt: parseVnDatetimeLocalToIso(e.target.value),
                      }))
                    }
                    className="input w-full text-xs"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600">
                  Chọn nhanh:
                </span>
                {[1, 3, 7, 14].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => applyQuickScheduleDays(d)}
                    className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
                  >
                    {d} ngày
                  </button>
                ))}
                {(draft.startAt || draft.endAt) && (
                  <button
                    type="button"
                    onClick={clearSchedule}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    Xóa hẹn giờ
                  </button>
                )}
              </div>
            </div>

            {/* 6. Nút Lưu / Đặt lại */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                data-testid="lb-theme-save-btn"
                onClick={() => void handleSave()}
                disabled={saving || resetting}
                className="btn-primary inline-flex items-center gap-1.5"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>Lưu theme Bảng Phong Thần</span>
              </button>

              <button
                type="button"
                data-testid="lb-theme-reset-btn"
                onClick={() => void handleReset()}
                disabled={saving || resetting}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
              >
                {resetting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                <span>Đặt lại mặc định</span>
              </button>
            </div>
          </div>

          {/* Cột phải: Xem trước trực tiếp Máy tính / Điện thoại */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Xem trước Bảng Phong Thần
                </h3>
                <p className="text-[11px] text-slate-600">
                  {effectivePreview.scheduleStatus === "expired_reverted"
                    ? "Lịch đã hết hạn — hệ thống đang hiển thị giao diện Mặc định khi người dùng truy cập."
                    : "Hiển thị đầy đủ nền, viền, bục 1-2-3, nhân vật, đồ trang cá nhân & điểm rõ nét."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="lb-preview-999-toggle"
                  onClick={() => setPreviewScore999((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    previewScore999
                      ? "border-amber-400 bg-amber-100 text-amber-950"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {previewScore999 ? "Đang thử 999đ" : "Thử ngoại lệ 999"}
                </button>

                <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    data-testid="lb-preview-desktop-btn"
                    onClick={() => setPreviewViewport("desktop")}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      previewViewport === "desktop"
                        ? "bg-blue-700 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span>Máy tính</span>
                  </button>
                  <button
                    type="button"
                    data-testid="lb-preview-mobile-btn"
                    onClick={() => setPreviewViewport("mobile")}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      previewViewport === "mobile"
                        ? "bg-blue-700 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>Điện thoại</span>
                  </button>
                </div>
              </div>
            </div>

            <div
              data-testid="lb-preview-frame"
              className={`mx-auto transition-all duration-200 ${
                previewViewport === "mobile"
                  ? "max-w-[360px] rounded-3xl border-4 border-slate-800 bg-slate-100 p-2 shadow-lg"
                  : "w-full"
              }`}
            >
              <LeaderboardStageWrapper
                config={effectivePreview.config}
                compactPreview={previewViewport === "mobile"}
                bannerBadgeSlot={<Crown className="h-3.5 w-3.5 shrink-0" />}
              >
                <div
                  className={`grid gap-2.5 ${
                    previewViewport === "mobile"
                      ? "grid-cols-1"
                      : "grid-cols-3 items-end pt-1"
                  }`}
                >
                  {sampleStudents.map((stu) => {
                    const isFirst = stu.rank === 1;
                    const isSecond = stu.rank === 2;
                    const orderCls =
                      previewViewport === "mobile"
                        ? ""
                        : isFirst
                        ? "order-2"
                        : isSecond
                        ? "order-1"
                        : "order-3";
                    const pedestalCls = isFirst
                      ? "fbu-pedestal fbu-lb-pedestal-1 fbu-gold-shine h-11"
                      : isSecond
                      ? "fbu-pedestal fbu-lb-pedestal-2 h-8"
                      : "fbu-pedestal fbu-lb-pedestal-3 h-6";

                    const gear = resolveLeaderboardGearSummary({
                      equipped: stu.equipped,
                      gender: stu.gender,
                      isPremium: stu.isPremium,
                    });
                    const scoreParts = formatLeaderboardScoreParts(
                      stu.avgScore
                    );

                    return (
                      <div key={stu.rank} className={`flex flex-col ${orderCls}`}>
                        {isFirst && (
                          <div className="mb-1 flex justify-center">
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 px-2.5 py-0.5 text-[10px] font-black text-amber-950 shadow-xs">
                              <Crown className="h-3 w-3" />
                              <span>QUÁN QUÂN #1</span>
                            </span>
                          </div>
                        )}
                        <div
                          className={`rounded-t-2xl border-2 border-b-0 bg-white/95 p-2.5 text-center space-y-1.5 ${
                            isFirst
                              ? "border-amber-400"
                              : isSecond
                              ? "border-slate-300"
                              : "border-orange-300"
                          }`}
                        >
                          <div
                            className={`relative overflow-hidden rounded-xl border px-2 pt-5 pb-1 ${gear.profileBgMeta.cardClass}`}
                          >
                            <span
                              className={`absolute top-1.5 right-1.5 rounded-full px-2 py-0.5 text-[9px] font-extrabold text-white ${
                                isFirst
                                  ? "bg-amber-600"
                                  : isSecond
                                  ? "bg-slate-600"
                                  : "bg-orange-600"
                              }`}
                            >
                              #{stu.rank}
                            </span>
                            <div className="flex justify-center">
                              <AvatarCharacter
                                gender={stu.gender}
                                equipped={stu.equipped}
                                size="xs"
                                isPremium={stu.isPremium}
                                showFrame
                              />
                            </div>
                          </div>

                          <div className="flex justify-center">
                            <StyledUserName
                              name={stu.fullName}
                              effectKey={stu.equipped.nameEffect}
                              isPremium={stu.isPremium}
                              showPremiumBadge={stu.isPremium}
                              badgeSize="xs"
                            />
                          </div>

                          <div className="flex flex-wrap justify-center gap-1">
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-extrabold text-amber-900">
                              {stu.titleIcon} {stu.titleLabel}
                            </span>
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-800 border border-indigo-200">
                              {stu.badgeText}
                            </span>
                          </div>

                          <div className="fbu-lb-score-box mx-auto rounded-lg border px-2 py-1">
                            <div className="text-sm font-black leading-none text-slate-900">
                              {scoreParts.valueText}
                              <span className="ml-0.5 text-[10px] font-bold text-slate-600">
                                {scoreParts.unitText}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center justify-center gap-1 text-[9px] font-bold">
                              <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-orange-700">
                                <Flame className="h-2.5 w-2.5 shrink-0" />
                                {stu.streakDays}n
                              </span>
                              <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-amber-700">
                                <Trophy className="h-2.5 w-2.5 shrink-0" />
                                {stu.diligencePoints} Chăm
                              </span>
                            </div>
                          </div>
                        </div>

                        <div
                          className={`flex items-center justify-center rounded-b-xl border-x-2 border-b-2 text-[11px] font-black shadow-sm ${
                            isFirst
                              ? "border-amber-400"
                              : isSecond
                              ? "border-slate-300"
                              : "border-orange-300"
                          } ${pedestalCls}`}
                        >
                          {isFirst ? "🥇 Hạng 1" : isSecond ? "🥈 Hạng 2" : "🥉 Hạng 3"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </LeaderboardStageWrapper>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
