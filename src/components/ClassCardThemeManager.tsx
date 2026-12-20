"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarClock,
  Check,
  Copy,
  Globe2,
  ImagePlus,
  Layers,
  Loader2,
  Monitor,
  Palette,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  CLASS_CARD_PATTERNS,
  CLASS_CARD_SUBJECT_ICONS,
  CLASS_CARD_THEME_PRESETS,
  DEFAULT_CLASS_CARD_THEME,
  evaluateThemeSchedule,
  formatIsoToVnDatetimeLocal,
  parseVnDatetimeLocalToIso,
  PASTEL_CLASS_PALETTES,
  resolveEffectiveClassCardTheme,
  type ClassCardPatternId,
  type ClassCardSubjectIconId,
  type ClassCardThemeConfig,
  type ClassCardThemePresetId,
} from "@/lib/class-card-theme";
import { formatMaterialPriceVnd } from "@/lib/class-materials";
import { ThemedClassCard } from "./ThemedClassCard";
import { AnimatedSelect } from "./AnimatedSelect";

interface AdminClassThemeRow {
  id: string;
  code: string;
  name: string;
  isOpen: boolean;
  materialPurchaseEnabled: boolean;
  materialPrice: number | null;
  cardTheme: ClassCardThemeConfig | null;
  examCount: number;
  materialCount: number;
  studentCount: number;
}

function encodeCoverToDataUri(img: HTMLImageElement): string | null {
  const attempts: Array<{ w: number; h: number; q: number }> = [
    { w: 720, h: 420, q: 0.78 },
    { w: 600, h: 350, q: 0.64 },
    { w: 480, h: 280, q: 0.52 },
  ];
  for (const cfg of attempts) {
    const canvas = document.createElement("canvas");
    canvas.width = cfg.w;
    canvas.height = cfg.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cfg.w, cfg.h);
    const scale = Math.max(cfg.w / img.width, cfg.h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (cfg.w - dw) / 2, (cfg.h - dh) / 2, dw, dh);
    const uri = canvas.toDataURL("image/jpeg", cfg.q);
    if (uri.length <= 360_000) return uri;
  }
  return null;
}

export function ClassCardThemeManager() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [globalTheme, setGlobalTheme] = useState<ClassCardThemeConfig | null>(null);
  const [classes, setClasses] = useState<AdminClassThemeRow[]>([]);

  const [scope, setScope] = useState<"global" | "class">("global");
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [draft, setDraft] = useState<ClassCardThemeConfig>({
    ...DEFAULT_CLASS_CARD_THEME,
  });

  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewPriceMode, setPreviewPriceMode] = useState<"free" | "paid">("free");
  const [showCopyPanel, setShowCopyPanel] = useState(false);
  const [copyTargetIds, setCopyTargetIds] = useState<string[]>([]);
  const [clockMs, setClockMs] = useState<number>(() => Date.now());

  async function loadThemes(preserveSelection = true, withSpinner = true) {
    if (withSpinner) {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/class-themes", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Không tải được cấu hình theme." });
        return;
      }
      const nextGlobal: ClassCardThemeConfig | null = data.globalTheme ?? null;
      const nextClasses: AdminClassThemeRow[] = data.classes ?? [];
      setGlobalTheme(nextGlobal);
      setClasses(nextClasses);

      const firstId = nextClasses[0]?.id || "";
      if (!preserveSelection || !selectedClassId) {
        setSelectedClassId(firstId);
      }

      if (scope === "global") {
        setDraft(nextGlobal ? { ...nextGlobal } : { ...DEFAULT_CLASS_CARD_THEME });
      } else {
        const cls = nextClasses.find((c) => c.id === (selectedClassId || firstId));
        setDraft(
          cls?.cardTheme
            ? { ...cls.cardTheme }
            : nextGlobal
            ? { ...nextGlobal }
            : { ...DEFAULT_CLASS_CARD_THEME }
        );
      }
    } catch {
      setNotice({ type: "err", text: "Lỗi kết nối khi tải theme thẻ lớp." });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/class-themes", { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setNotice({ type: "err", text: data.error || "Không tải được cấu hình theme." });
          return;
        }
        const nextGlobal: ClassCardThemeConfig | null = data.globalTheme ?? null;
        const nextClasses: AdminClassThemeRow[] = data.classes ?? [];
        setGlobalTheme(nextGlobal);
        setClasses(nextClasses);
        setSelectedClassId(nextClasses[0]?.id || "");
        setDraft(nextGlobal ? { ...nextGlobal } : { ...DEFAULT_CLASS_CARD_THEME });
      })
      .catch(() => {
        if (active) {
          setNotice({ type: "err", text: "Lỗi kết nối khi tải theme thẻ lớp." });
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    let id: number | null = null;
    const stopClock = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const startClock = () => {
      if (id !== null || document.visibilityState !== "visible") return;
      id = window.setInterval(() => {
        if (document.visibilityState === "visible") setClockMs(Date.now());
      }, 15000);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        setClockMs(Date.now());
        startClock();
      } else {
        stopClock();
      }
    };
    startClock();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      active = false;
      stopClock();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  function switchScope(nextScope: "global" | "class", nextClassId?: string) {
    setNotice(null);
    setScope(nextScope);
    if (nextScope === "global") {
      setDraft(globalTheme ? { ...globalTheme } : { ...DEFAULT_CLASS_CARD_THEME });
      return;
    }
    const targetId = nextClassId || selectedClassId || classes[0]?.id || "";
    setSelectedClassId(targetId);
    const cls = classes.find((c) => c.id === targetId);
    setDraft(
      cls?.cardTheme
        ? { ...cls.cardTheme }
        : globalTheme
        ? { ...globalTheme }
        : { ...DEFAULT_CLASS_CARD_THEME }
    );
  }

  function handleSelectClass(nextId: string) {
    setSelectedClassId(nextId);
    setNotice(null);
    const cls = classes.find((c) => c.id === nextId);
    setDraft(
      cls?.cardTheme
        ? { ...cls.cardTheme }
        : globalTheme
        ? { ...globalTheme }
        : { ...DEFAULT_CLASS_CARD_THEME }
    );
  }

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? classes[0] ?? null,
    [classes, selectedClassId]
  );

  const scheduleStatus = useMemo(
    () => evaluateThemeSchedule(draft, clockMs),
    [draft, clockMs]
  );

  const previewResolved = useMemo(
    () =>
      resolveEffectiveClassCardTheme({
        classTheme: draft,
        globalTheme: null,
        nowMs: clockMs,
      }),
    [draft, clockMs]
  );

  function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
      setNotice({
        type: "err",
        text: "Vui lòng chọn ảnh PNG, JPG hoặc WebP để đảm bảo an toàn.",
      });
      return;
    }
    setUploadingCover(true);
    setNotice(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const uri = encodeCoverToDataUri(img);
        setUploadingCover(false);
        if (!uri) {
          setNotice({
            type: "err",
            text: "Không nén được ảnh bìa, hãy thử ảnh dung lượng nhỏ hơn.",
          });
          return;
        }
        setDraft((prev) => ({
          ...prev,
          themeType: "normal",
          coverImageUrl: uri,
        }));
      };
      img.onerror = () => {
        setUploadingCover(false);
        setNotice({ type: "err", text: "Không đọc được tệp ảnh đã chọn." });
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  async function handleSave() {
    setNotice(null);
    if (scope === "class" && !selectedClassId) {
      setNotice({ type: "err", text: "Chưa chọn lớp học để lưu." });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/class-themes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          classId: scope === "class" ? selectedClassId : undefined,
          config: draft,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Không thể lưu theme." });
        return;
      }
      await loadThemes(true);
      setNotice({
        type: "ok",
        text:
          scope === "global"
            ? "Đã lưu theme thẻ lớp áp dụng Toàn web!"
            : `Đã lưu theme riêng cho lớp ${selectedClass?.code || ""}!`,
      });
    } catch {
      setNotice({ type: "err", text: "Lỗi kết nối khi lưu theme." });
    } finally {
      setSaving(false);
    }
  }

  async function handleReset(mode: "default_normal" | "inherit_global") {
    setNotice(null);
    setResetBusy(true);
    try {
      const res = await fetch("/api/admin/class-themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset",
          scope,
          classId: scope === "class" ? selectedClassId : undefined,
          resetMode: mode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Không thể đặt lại mặc định." });
        return;
      }
      if (scope === "global") {
        setDraft({ ...DEFAULT_CLASS_CARD_THEME });
      } else if (mode === "inherit_global") {
        setDraft(globalTheme ? { ...globalTheme } : { ...DEFAULT_CLASS_CARD_THEME });
      } else {
        setDraft({ ...DEFAULT_CLASS_CARD_THEME });
      }
      await loadThemes(true);
      setNotice({
        type: "ok",
        text:
          scope === "global"
            ? "Đã đặt lại Toàn web về Theme thường mặc định."
            : mode === "inherit_global"
            ? `Lớp ${selectedClass?.code || ""} đã bỏ cấu hình riêng (kế thừa Toàn web).`
            : `Đã đặt lại lớp ${selectedClass?.code || ""} về Theme thường mặc định.`,
      });
    } catch {
      setNotice({ type: "err", text: "Lỗi kết nối khi đặt lại mặc định." });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleCopyTheme(mode: "global" | "all_classes" | "selected") {
    if (mode === "selected" && copyTargetIds.length === 0) {
      setNotice({ type: "err", text: "Hãy tích chọn ít nhất 1 lớp đích để sao chép." });
      return;
    }
    setNotice(null);
    setCopyBusy(true);
    try {
      const res = await fetch("/api/admin/class-themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "copy",
          config: draft,
          targetScope: mode === "global" ? "global" : "classes",
          copyToAllClasses: mode === "all_classes",
          targetClassIds: mode === "selected" ? copyTargetIds : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Không thể sao chép theme." });
        return;
      }
      setShowCopyPanel(false);
      await loadThemes(true);
      setNotice({
        type: "ok",
        text:
          mode === "global"
            ? "Đã sao chép theme hiện tại áp dụng cho Toàn web!"
            : mode === "all_classes"
            ? `Đã sao chép theme sang toàn bộ ${data.affectedCount} lớp!`
            : `Đã sao chép theme sang ${data.affectedCount} lớp đã chọn!`,
      });
    } catch {
      setNotice({ type: "err", text: "Lỗi kết nối khi sao chép theme." });
    } finally {
      setCopyBusy(false);
    }
  }

  const classDropdownOptions = useMemo(
    () =>
      classes.map((c) => {
        const presetMeta = c.cardTheme
          ? CLASS_CARD_THEME_PRESETS.find((p) => p.id === c.cardTheme?.themeType)
          : null;
        const st = c.cardTheme ? evaluateThemeSchedule(c.cardTheme, clockMs) : null;
        const tag = !c.cardTheme
          ? "Theo Toàn web"
          : st === "expired_reverted"
          ? `Hết hạn (${presetMeta?.label}) → Thường`
          : `Riêng: ${presetMeta?.label || c.cardTheme.themeType}`;
        return {
          value: c.id,
          label: `${c.code} — ${c.name} [${tag}]`,
        };
      }),
    [classes, clockMs]
  );

  const previewCardCode = selectedClass?.code || "TA1";
  const previewCardName =
    selectedClass?.name || "Tiếng Anh 1 (Mẫu xem trước)";
  const previewExamCount = selectedClass?.examCount ?? 6;
  const previewPriceLabel =
    previewPriceMode === "free"
      ? "Miễn phí"
      : formatMaterialPriceVnd(
          typeof selectedClass?.materialPrice === "number" &&
            selectedClass.materialPrice > 0
            ? selectedClass.materialPrice
            : 20000
        );

  return (
    <section
      data-testid="admin-class-theme-manager"
      className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm sm:p-6 space-y-5"
    >
      {/* Tiêu đề mục */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-indigo-700 shrink-0" />
            <h2 className="text-lg font-bold text-slate-900">
              Giao diện &amp; Theme Thẻ Lớp Học Phần
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Admin chỉnh theme cho <strong>toàn web</strong> hoặc <strong>từng lớp riêng</strong>, hỗ trợ xem trước Máy tính &amp; Điện thoại, sao chép nhanh, đặt lại mặc định và hẹn ngày tự động về Theme thường khi hết hạn.
          </p>
        </div>

        {/* Phạm vi chỉnh */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            data-testid="theme-scope-global"
            onClick={() => switchScope("global")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              scope === "global"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" />
            <span>Toàn web</span>
          </button>
          <button
            type="button"
            data-testid="theme-scope-class"
            onClick={() => switchScope("class")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              scope === "class"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Từng lớp</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          data-testid="theme-manager-notice"
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          <span>Đang tải cấu hình theme thẻ lớp...</span>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-12">
          {/* CỘT TRÁI: BỘ CHỌN THEME & CẤU HÌNH */}
          <div className="space-y-5 xl:col-span-7">
            {/* Bộ chọn lớp khi ở chế độ Từng lớp */}
            {scope === "class" && (
              <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-indigo-950">
                    Chọn lớp đang cấu hình theme riêng
                  </label>
                  {selectedClass && (
                    <span className="text-[11px] font-semibold text-indigo-700">
                      {selectedClass.cardTheme
                        ? "Lớp này đang có cấu hình riêng"
                        : "Lớp này đang kế thừa từ Toàn web"}
                    </span>
                  )}
                </div>
                <AnimatedSelect
                  value={selectedClassId}
                  onChange={handleSelectClass}
                  options={classDropdownOptions}
                  placeholder="Chọn lớp học..."
                  size="sm"
                />
              </div>
            )}

            {/* 1. Lưới chọn 9 Theme */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  1. Chọn chủ đề (9 bộ giao diện)
                </h3>
                <span className="text-[11px] text-slate-500">
                  Đang chọn:{" "}
                  <strong className="text-indigo-700">
                    {
                      CLASS_CARD_THEME_PRESETS.find(
                        (p) => p.id === draft.themeType
                      )?.label
                    }
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {CLASS_CARD_THEME_PRESETS.map((preset) => {
                  const active = draft.themeType === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`select-theme-preset-${preset.id}`}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          themeType: preset.id as ClassCardThemePresetId,
                        }))
                      }
                      className={`group relative rounded-xl border p-2.5 text-left transition ${
                        active
                          ? "border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-500/30"
                          : "border-slate-200 bg-white hover:border-indigo-300"
                      }`}
                    >
                      <div
                        className="mb-2 flex h-7 w-full items-center justify-between rounded-lg border border-black/10 px-2"
                        style={{ background: preset.previewGradient }}
                      >
                        <div className="flex items-center gap-1">
                          {preset.swatchColors.map((hex, i) => (
                            <span
                              key={i}
                              className="h-2.5 w-2.5 rounded-full border border-white/70"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        {active && (
                          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-indigo-700 text-white">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-900">
                        {preset.label}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                        {preset.shortDesc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Tùy biến Theme thường */}
            {draft.themeType === "normal" && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Sparkles className="h-4 w-4 text-blue-600" />
                    <span>2. Tùy chỉnh Theme thường (12 màu pastel, ảnh bìa, họa tiết, icon)</span>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold">
                    <input
                      type="checkbox"
                      data-testid="theme-normal-gradient-toggle"
                      checked={draft.useGradient}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          useGradient: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-indigo-700"
                    />
                    <span>Chuyển màu (Gradient)</span>
                  </label>
                </div>

                {/* 12 màu pastel */}
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-slate-600">
                    Bảng 12 màu pastel
                  </div>
                  <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
                    {PASTEL_CLASS_PALETTES.map((p) => {
                      const selected = draft.pastelIndex === p.index;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          data-testid={`pastel-swatch-${p.index}`}
                          title={p.name}
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, pastelIndex: p.index }))
                          }
                          className={`relative flex h-8 w-full items-center justify-center rounded-lg border-2 transition ${
                            selected
                              ? "scale-105 border-indigo-700 ring-2 ring-indigo-300"
                              : "border-slate-300/80 hover:scale-105"
                          }`}
                          style={{
                            background: draft.useGradient
                              ? p.bgGradient
                              : p.swatchHex,
                          }}
                        >
                          {selected && (
                            <Check className="h-3.5 w-3.5 text-slate-900" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Họa tiết & Biểu tượng môn */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Họa tiết nền thẻ
                    </label>
                    <AnimatedSelect
                      value={draft.pattern}
                      onChange={(val) =>
                        setDraft((prev) => ({
                          ...prev,
                          pattern: val as ClassCardPatternId,
                        }))
                      }
                      options={CLASS_CARD_PATTERNS.map((p) => ({
                        value: p.id,
                        label: p.label,
                      }))}
                      size="sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Biểu tượng môn học
                    </label>
                    <AnimatedSelect
                      value={draft.subjectIcon}
                      onChange={(val) =>
                        setDraft((prev) => ({
                          ...prev,
                          subjectIcon: val as ClassCardSubjectIconId,
                        }))
                      }
                      options={CLASS_CARD_SUBJECT_ICONS.map((i) => ({
                        value: i.id,
                        label: i.label,
                      }))}
                      size="sm"
                    />
                  </div>
                </div>

                {/* Ảnh bìa */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Ảnh bìa thẻ (tùy chọn — nếu ảnh lỗi tự chuyển về màu nền theme)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                        onChange={handleCoverUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingCover}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        {uploadingCover ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Upload className="h-3 w-3" />
                        )}
                        <span>Tải ảnh lên</span>
                      </button>
                      {draft.coverImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, coverImageUrl: null }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Xóa ảnh</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <ImagePlus className="h-4 w-4 shrink-0 text-slate-400" />
                    <input
                      type="text"
                      data-testid="theme-cover-url-input"
                      value={
                        draft.coverImageUrl?.startsWith("data:")
                          ? "[Ảnh đã tải lên từ thiết bị]"
                          : draft.coverImageUrl || ""
                      }
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          coverImageUrl: e.target.value.trim() || null,
                        }))
                      }
                      placeholder="Dán đường dẫn ảnh (/images/... hoặc https://...) hoặc bấm Tải ảnh lên"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 3. Hẹn ngày bắt đầu - kết thúc (Hết hạn tự về thường) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <CalendarClock className="h-4 w-4 text-amber-600" />
                  <span>
                    {draft.themeType === "normal" ? "3" : "2"}. Hẹn ngày bắt đầu &amp; kết thúc (giờ Việt Nam)
                  </span>
                </div>
                <span
                  data-testid="theme-schedule-status-pill"
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    scheduleStatus === "expired_reverted"
                      ? "border-rose-200 bg-rose-50 text-rose-800"
                      : scheduleStatus === "upcoming"
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : scheduleStatus === "active_scheduled"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-100 text-slate-700"
                  }`}
                >
                  {scheduleStatus === "expired_reverted"
                    ? "Đã hết hạn — tự về Theme thường"
                    : scheduleStatus === "upcoming"
                    ? "Sắp đến giờ chạy"
                    : scheduleStatus === "active_scheduled"
                    ? "Đang chạy theo lịch"
                    : "Chạy không giới hạn thời gian"}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Ngày giờ bắt đầu (trống = chạy ngay)
                  </label>
                  <input
                    type="datetime-local"
                    data-testid="theme-start-at-input"
                    value={formatIsoToVnDatetimeLocal(draft.startAt)}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        startAt: parseVnDatetimeLocalToIso(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Ngày giờ kết thúc (hết hạn tự về thường)
                  </label>
                  <input
                    type="datetime-local"
                    data-testid="theme-end-at-input"
                    value={formatIsoToVnDatetimeLocal(draft.endAt)}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        endAt: parseVnDatetimeLocalToIso(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-indigo-600"
                  />
                </div>
              </div>

              {(draft.startAt || draft.endAt) && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, startAt: null, endAt: null }))
                  }
                  className="text-[11px] font-semibold text-indigo-700 hover:underline"
                >
                  Xóa hẹn giờ (áp dụng liên tục)
                </button>
              )}
            </div>

            {/* 4. Thanh thao tác Lưu / Sao chép / Đặt lại mặc định */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                data-testid="save-class-theme-btn"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-800 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>
                  {scope === "global" ? "Lưu theme Toàn web" : "Lưu theme lớp này"}
                </span>
              </button>

              <button
                type="button"
                data-testid="toggle-copy-theme-btn"
                onClick={() => setShowCopyPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Sao chép theme</span>
              </button>

              <button
                type="button"
                data-testid="reset-class-theme-btn"
                disabled={resetBusy}
                onClick={() => void handleReset("default_normal")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                {resetBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                <span>Đặt lại mặc định</span>
              </button>

              {scope === "class" && selectedClass?.cardTheme && (
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => void handleReset("inherit_global")}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <span>Theo Toàn web</span>
                </button>
              )}
            </div>

            {/* Ngăn sao chép sang lớp khác / toàn web */}
            {showCopyPanel && (
              <div
                data-testid="copy-theme-panel"
                className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 space-y-3"
              >
                <div className="text-xs font-bold text-blue-950">
                  Sao chép cấu hình theme hiện tại sang:
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={copyBusy}
                    onClick={() => void handleCopyTheme("global")}
                    className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
                  >
                    Áp dụng cho Toàn web
                  </button>
                  <button
                    type="button"
                    data-testid="copy-to-all-classes-btn"
                    disabled={copyBusy}
                    onClick={() => void handleCopyTheme("all_classes")}
                    className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    Tất cả {classes.length} lớp học
                  </button>
                </div>

                <div className="max-h-36 overflow-y-auto rounded-xl border border-blue-200/80 bg-white p-2.5 grid gap-1.5 sm:grid-cols-2">
                  {classes.map((c) => {
                    const checked = copyTargetIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setCopyTargetIds((prev) =>
                              e.target.checked
                                ? [...prev, c.id]
                                : prev.filter((id) => id !== c.id)
                            )
                          }
                          className="h-3.5 w-3.5 accent-blue-700"
                        />
                        <span className="font-mono font-bold text-slate-800">
                          {c.code}
                        </span>
                        <span className="truncate text-slate-600">{c.name}</span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={copyBusy || copyTargetIds.length === 0}
                    onClick={() => void handleCopyTheme("selected")}
                    className="rounded-lg bg-indigo-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
                  >
                    Sao chép cho {copyTargetIds.length} lớp đã chọn
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* CỘT PHẢI: XEM TRƯỚC TRỰC TIẾP MÁY TÍNH / ĐIỆN THOẠI */}
          <div className="xl:col-span-5">
            <div className="sticky top-20 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800">
                  Xem trước trực tiếp
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    data-testid="preview-desktop-btn"
                    onClick={() => setPreviewDevice("desktop")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                      previewDevice === "desktop"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span>Máy tính</span>
                  </button>
                  <button
                    type="button"
                    data-testid="preview-mobile-btn"
                    onClick={() => setPreviewDevice("mobile")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                      previewDevice === "mobile"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>Điện thoại</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 font-semibold">
                  <button
                    type="button"
                    onClick={() => setPreviewPriceMode("free")}
                    className={`rounded-md px-2 py-0.5 ${
                      previewPriceMode === "free"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600"
                    }`}
                  >
                    Mẫu Miễn phí
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPriceMode("paid")}
                    className={`rounded-md px-2 py-0.5 ${
                      previewPriceMode === "paid"
                        ? "bg-amber-500 text-slate-950"
                        : "text-slate-600"
                    }`}
                  >
                    Mẫu Có phí
                  </button>
                </div>
                <span className="text-slate-500">
                  {previewDevice === "desktop"
                    ? "Rê chuột lên thẻ để thử nghiêng & phát sáng"
                    : "Khung 360px — tự giảm hiệu ứng cho điện thoại"}
                </span>
              </div>

              {previewResolved.scheduleStatus === "expired_reverted" && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
                  Lịch hiện tại đã hết hạn — thẻ đang tự động hiển thị{" "}
                  <strong>Theme thường</strong>.
                </div>
              )}

              <div
                data-testid="theme-live-preview-stage"
                className={`mx-auto transition-all duration-200 ${
                  previewDevice === "mobile"
                    ? "max-w-[356px] rounded-[24px] border-4 border-slate-800 bg-white p-3 shadow-lg"
                    : "w-full"
                }`}
              >
                <ThemedClassCard
                  cardTestId="admin-preview-class-card"
                  classCode={previewCardCode}
                  className={previewCardName}
                  isOpen={selectedClass?.isOpen ?? true}
                  priceLabel={previewPriceLabel}
                  isFree={previewPriceMode === "free"}
                  examCount={previewExamCount}
                  overrideResolvedConfig={draft}
                  forceViewportMode={previewDevice}
                  variant="sale_module"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
