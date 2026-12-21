"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { SloganPreferenceMode, SloganSpeedMode } from "@prisma/client";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";
import {
  PERSONAL_SLOGAN_MAX_LENGTH,
  resolveEffectiveSloganSpeed,
  SLOGAN_SPEED_OPTIONS,
  validatePersonalSloganText,
  type UserSloganSettingsBundle,
} from "@/lib/slogans";
import { useToast } from "./ToastProvider";
import type { SloganChangeEventDetail } from "./PersonalizedSloganBar";

function emitSloganChange(detail: SloganChangeEventDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("fbu-slogan-change", { detail }));
}

export function ProfileSloganControl({
  userId,
  username,
  email,
  phone,
  reduceMotion,
  initialSettings,
  embedded = false,
}: {
  userId: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  reduceMotion: boolean;
  initialSettings: UserSloganSettingsBundle;
  embedded?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [bundle, setBundle] = useState<UserSloganSettingsBundle>(initialSettings);
  const [editorOpen, setEditorOpen] = useState(false);
  const [pausedPreview, setPausedPreview] = useState(false);
  const [busyAction, setBusyAction] = useState<
    null | "TOGGLE" | "SAVE" | "RESET"
  >(null);
  const [toggleSaveState, setToggleSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");

  const [draftMode, setDraftMode] = useState<SloganPreferenceMode>(
    initialSettings.preference.mode
  );
  const [draftTemplateId, setDraftTemplateId] = useState<string>(
    initialSettings.preference.templateId ||
      initialSettings.availableTemplates[0]?.id ||
      ""
  );
  const [draftCustomText, setDraftCustomText] = useState<string>(
    initialSettings.preference.customText || ""
  );
  const [draftSpeedMode, setDraftSpeedMode] = useState<SloganSpeedMode>(
    initialSettings.preference.speedMode
  );
  const [customError, setCustomError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const globalEnabled = bundle.globalEnabled;
  const userEnabled = bundle.preference.enabled;
  const isEffectivelyOn = globalEnabled && userEnabled;

  const savedTemplateId =
    bundle.preference.templateId || bundle.availableTemplates[0]?.id || "";
  const hasUnsavedSloganChanges =
    draftMode !== bundle.preference.mode ||
    draftSpeedMode !== bundle.preference.speedMode ||
    (draftMode === "TEMPLATE" && draftTemplateId !== savedTemplateId) ||
    (draftMode === "CUSTOM" &&
      draftCustomText.trim() !== (bundle.preference.customText || "").trim());

  function syncDraftFromBundle(next: UserSloganSettingsBundle) {
    setDraftMode(next.preference.mode);
    setDraftTemplateId(
      next.preference.templateId || next.availableTemplates[0]?.id || ""
    );
    setDraftCustomText(next.preference.customText || "");
    setDraftSpeedMode(next.preference.speedMode);
    setCustomError(null);
  }

  function applyServerBundle(
    next: UserSloganSettingsBundle,
    options?: { syncDraft?: boolean }
  ) {
    setBundle(next);
    if (options?.syncDraft) {
      syncDraftFromBundle(next);
    }
    emitSloganChange({
      userId,
      enabled: next.effectiveEnabled,
      speedSeconds: next.effectiveSpeedSeconds,
      messages: next.effectiveMessages,
    });
    router.refresh();
  }

  const previewSpeedSeconds = useMemo(
    () => resolveEffectiveSloganSpeed(draftSpeedMode, bundle.globalSpeedSeconds),
    [draftSpeedMode, bundle.globalSpeedSeconds]
  );

  const selectedTemplate = useMemo(
    () =>
      bundle.availableTemplates.find((t) => t.id === draftTemplateId) ?? null,
    [bundle.availableTemplates, draftTemplateId]
  );

  const previewMessages = useMemo(() => {
    if (draftMode === "CUSTOM") {
      const check = validatePersonalSloganText(draftCustomText, [
        username,
        email,
        phone,
      ]);
      if (check.ok) return [check.value];
      const trimmed = draftCustomText.trim();
      return [trimmed || "Nhập slogan cá nhân của bạn để xem trước tại đây..."];
    }
    if (draftMode === "TEMPLATE") {
      if (selectedTemplate) return [selectedTemplate.resolvedText];
      return bundle.defaultMessages;
    }
    return bundle.defaultMessages;
  }, [
    bundle.defaultMessages,
    draftCustomText,
    draftMode,
    email,
    phone,
    selectedTemplate,
    username,
  ]);

  const speedLabel = useMemo(() => {
    const opt = SLOGAN_SPEED_OPTIONS.find((s) => s.value === draftSpeedMode);
    return `${opt?.label ?? "Theo hệ thống"} · ${previewSpeedSeconds}s/vòng`;
  }, [draftSpeedMode, previewSpeedSeconds]);

  const modeSummary = useMemo(() => {
    if (!globalEnabled) {
      return "Admin đang tắt thanh slogan toàn web. Khi Admin bật lại, lựa chọn riêng của bạn sẽ tự động áp dụng.";
    }
    if (!userEnabled) {
      return "Đang tắt riêng cho tài khoản của bạn. Không ảnh hưởng tài khoản khác, khách chưa đăng nhập hoặc cài đặt của Admin.";
    }
    if (bundle.preference.mode === "CUSTOM" && bundle.preference.customText) {
      return `Đang chạy slogan cá nhân: “${bundle.preference.customText}”`;
    }
    if (bundle.preference.mode === "TEMPLATE" && bundle.effectiveMessages[0]) {
      return `Đang chạy mẫu Admin đã chọn: “${bundle.effectiveMessages[0]}”`;
    }
    return "Đang chạy slogan gợi ý tự động của hệ thống theo dữ liệu học tập.";
  }, [
    bundle.effectiveMessages,
    bundle.preference.customText,
    bundle.preference.mode,
    globalEnabled,
    userEnabled,
  ]);

  async function handleToggleSwitch() {
    if (busyAction) return;
    if (!globalEnabled) {
      const msg =
        "Admin đang tắt thanh slogan toàn web nên tài khoản chưa thể tự bật lại lúc này.";
      setFeedback({ type: "err", text: msg });
      showToast(msg, "warn");
      return;
    }

    const nextEnabled = !userEnabled;
    setFeedback(null);
    setBusyAction("TOGGLE");
    setToggleSaveState("saving");

    // Ẩn/hiện ngay trên giao diện, nếu lỗi mạng sẽ khôi phục
    emitSloganChange({
      userId,
      enabled: nextEnabled,
      speedSeconds: bundle.effectiveSpeedSeconds,
      messages: bundle.effectiveMessages,
    });

    try {
      const res = await fetch("/api/profile/slogan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TOGGLE", enabled: nextEnabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emitSloganChange({
          userId,
          enabled: bundle.effectiveEnabled,
          speedSeconds: bundle.effectiveSpeedSeconds,
          messages: bundle.effectiveMessages,
        });
        const errMsg = data.error || "Không thể cập nhật trạng thái slogan.";
        setToggleSaveState("error");
        setFeedback({ type: "err", text: errMsg });
        showToast(errMsg, "err");
        if (data.code === "GLOBAL_SLOGAN_DISABLED") {
          setBundle((prev) => ({
            ...prev,
            globalEnabled: false,
            effectiveEnabled: false,
          }));
        }
        return;
      }

      applyServerBundle(data as UserSloganSettingsBundle);
      setToggleSaveState("saved");
      const okMsg =
        data.message ||
        (nextEnabled
          ? "Đã bật lại slogan chạy cho tài khoản của bạn."
          : "Đã tắt slogan chạy cho riêng tài khoản này.");
      setFeedback({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
    } catch {
      emitSloganChange({
        userId,
        enabled: bundle.effectiveEnabled,
        speedSeconds: bundle.effectiveSpeedSeconds,
        messages: bundle.effectiveMessages,
      });
      const errMsg = "Lỗi kết nối khi cập nhật trạng thái slogan.";
      setToggleSaveState("error");
      setFeedback({ type: "err", text: errMsg });
      showToast(errMsg, "err");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveSlogan() {
    if (busyAction) return;
    setFeedback(null);
    setCustomError(null);

    if (draftMode === "TEMPLATE" && !draftTemplateId) {
      const msg = "Vui lòng chọn một mẫu slogan trong danh sách của Admin.";
      setFeedback({ type: "err", text: msg });
      showToast(msg, "err");
      return;
    }

    let cleanedCustomText: string | null = null;
    if (draftMode === "CUSTOM") {
      const check = validatePersonalSloganText(draftCustomText, [
        username,
        email,
        phone,
      ]);
      if (!check.ok) {
        setCustomError(check.error);
        setFeedback({ type: "err", text: check.error });
        showToast(check.error, "err");
        return;
      }
      cleanedCustomText = check.value;
    }

    setBusyAction("SAVE");
    try {
      const res = await fetch("/api/profile/slogan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE",
          mode: draftMode,
          templateId: draftMode === "TEMPLATE" ? draftTemplateId : null,
          customText: draftMode === "CUSTOM" ? cleanedCustomText : null,
          speedMode: draftSpeedMode,
          // Khi Admin đang tắt toàn web, giữ nguyên cờ cá nhân & không gửi yêu cầu tự bật lại
          ...(globalEnabled ? { enabled: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || "Không thể lưu tùy chỉnh slogan.";
        if (data.field === "customText") {
          setCustomError(errMsg);
        }
        setFeedback({ type: "err", text: errMsg });
        showToast(errMsg, "err");
        return;
      }

      const nextBundle = data as UserSloganSettingsBundle;
      applyServerBundle(nextBundle, { syncDraft: true });
      const okMsg = globalEnabled
        ? data.message || "Đã lưu slogan chạy riêng cho tài khoản của bạn!"
        : "Đã lưu tùy chỉnh slogan (thanh slogan hiện tạm ẩn vì Admin đang tắt toàn web).";
      setFeedback({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
    } catch {
      const errMsg = "Lỗi kết nối khi lưu slogan.";
      setFeedback({ type: "err", text: errMsg });
      showToast(errMsg, "err");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResetDefault() {
    if (busyAction) return;
    setFeedback(null);
    setCustomError(null);
    setBusyAction("RESET");
    try {
      const res = await fetch("/api/profile/slogan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESET_DEFAULT" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || "Không thể đặt lại slogan mặc định.";
        setFeedback({ type: "err", text: errMsg });
        showToast(errMsg, "err");
        return;
      }

      applyServerBundle(data as UserSloganSettingsBundle, { syncDraft: true });
      setToggleSaveState("saved");
      const okMsg =
        data.message || "Đã chuyển về slogan mặc định của hệ thống!";
      setFeedback({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
    } catch {
      const errMsg = "Lỗi kết nối khi đặt lại slogan mặc định.";
      setFeedback({ type: "err", text: errMsg });
      showToast(errMsg, "err");
    } finally {
      setBusyAction(null);
    }
  }

  const trimmedCustomLen = draftCustomText.trim().length;

  return (
    <div
      id="my-slogan-section"
      data-testid="profile-slogan-section"
      className={`scroll-mt-24 w-full min-w-0 max-w-full space-y-2.5 ${
        embedded ? "" : "border-t border-slate-200/80 pt-4"
      }`}
    >
      <div
        className={`flex w-full min-w-0 flex-col gap-2 rounded-xl border transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${
          editorOpen
            ? "border-blue-300 bg-blue-50/70"
            : "border-blue-200/80 bg-blue-50/50 hover:border-blue-300 hover:bg-blue-50/70"
        }`}
      >
        <button
          type="button"
          data-testid="profile-slogan-row-trigger"
          aria-expanded={editorOpen}
          aria-controls="profile-slogan-editor-panel"
          onClick={() => {
            setEditorOpen((prev) => {
              const next = !prev;
              if (next) {
                syncDraftFromBundle(bundle);
              }
              return next;
            });
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 px-3.5 pt-3 pb-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 rounded-t-xl sm:rounded-l-xl sm:rounded-tr-none sm:py-3 sm:pr-1 scroll-mb-40"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-slate-900">
                <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
                <span>Slogan chạy của tôi</span>
              </span>
              <span
                data-testid="profile-slogan-status-badge"
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                  !globalEnabled
                    ? "bg-amber-100 text-amber-900 border border-amber-300"
                    : isEffectivelyOn
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {!globalEnabled
                  ? "Admin đã tắt"
                  : isEffectivelyOn
                  ? "Đang BẬT"
                  : "Đang TẮT"}
              </span>
              <span
                data-testid="profile-slogan-toggle-save-state"
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                  toggleSaveState === "saving"
                    ? "bg-blue-100 text-blue-800"
                    : toggleSaveState === "error"
                    ? "bg-rose-100 text-rose-800"
                    : toggleSaveState === "saved"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {toggleSaveState === "saving" ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : toggleSaveState === "error" ? (
                  <span>Chưa lưu được</span>
                ) : toggleSaveState === "saved" ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>Đã lưu</span>
                  </>
                ) : (
                  <span>Lưu ngay</span>
                )}
              </span>
            </div>
            <p className="text-[11px] leading-snug text-slate-600 break-words">
              {modeSummary}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-blue-700"
          >
            {editorOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>

        <div className="shrink-0 pr-3 sm:pr-3.5 pl-1">
          <button
            type="button"
            role="switch"
            data-testid="profile-toggle-slogan"
            aria-checked={isEffectivelyOn}
            aria-busy={busyAction === "TOGGLE"}
            disabled={!globalEnabled || busyAction !== null}
            onClick={(e) => {
              e.stopPropagation();
              void handleToggleSwitch();
            }}
            title={
              !globalEnabled
                ? "Admin đang tắt thanh slogan toàn web"
                : isEffectivelyOn
                ? "Nhấn để tắt slogan chạy riêng cho tài khoản này (lưu ngay)"
                : "Nhấn để bật lại slogan chạy cho tài khoản này (lưu ngay)"
            }
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60 scroll-mb-40 ${
              !globalEnabled
                ? "border border-amber-300 bg-amber-50 text-amber-900"
                : isEffectivelyOn
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            {busyAction === "TOGGLE" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            ) : (
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full shrink-0 ${
                  !globalEnabled
                    ? "bg-amber-500"
                    : isEffectivelyOn
                    ? "bg-white"
                    : "bg-slate-400"
                }`}
              />
            )}
            <span>
              {!globalEnabled
                ? "Tạm khóa"
                : isEffectivelyOn
                ? "Đang BẬT"
                : "Đã TẮT"}
            </span>
          </button>
        </div>
      </div>

      {!editorOpen && feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          data-testid="profile-slogan-feedback"
          className={`flex min-w-0 items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span className="min-w-0 break-words">{feedback.text}</span>
        </div>
      )}

      {editorOpen && (
        <div
          id="profile-slogan-editor-panel"
          data-testid="profile-slogan-editor"
          className="w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-4"
        >
          {!globalEnabled && (
            <div
              role="status"
              data-testid="slogan-global-disabled-notice"
              className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span className="min-w-0 break-words">
                Admin đang tắt thanh slogan toàn web nên bạn không thể tự bật lại
                lúc này. Bạn vẫn có thể chuẩn bị sẵn mẫu hoặc câu slogan riêng để
                hệ thống tự áp dụng khi Admin bật lại.
              </span>
            </div>
          )}

          {/* Xem trước slogan đang chạy */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700">
                Xem trước slogan đang chạy
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                {reduceMotion
                  ? "Đang tắt hiệu ứng chuyển động → hiển thị tĩnh"
                  : `Rê chuột hoặc chạm giữ để tạm dừng · ${speedLabel}`}
              </span>
            </div>

            <div
              data-testid="slogan-preview-bar"
              onMouseEnter={() => setPausedPreview(true)}
              onMouseLeave={() => setPausedPreview(false)}
              onTouchStart={() => setPausedPreview(true)}
              onTouchEnd={() => setPausedPreview(false)}
              onTouchCancel={() => setPausedPreview(false)}
              className="overflow-hidden rounded-xl border border-blue-200/80 bg-gradient-to-r from-blue-50 via-indigo-50/80 to-sky-50 px-3 py-2 text-blue-950 select-none"
            >
              <div className="flex min-h-[26px] items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600/10 text-blue-700"
                >
                  <Sparkles className="h-3 w-3" />
                </span>
                {reduceMotion ? (
                  <p className="min-w-0 flex-1 break-words text-xs font-semibold leading-snug text-blue-900">
                    {previewMessages[0]}
                  </p>
                ) : (
                  <div className="fbu-slogan-viewport relative min-w-0 flex-1 overflow-hidden">
                    <div
                      style={
                        {
                          "--fbu-slogan-duration": `${previewSpeedSeconds}s`,
                        } as React.CSSProperties
                      }
                      className={`fbu-slogan-track flex w-max items-center ${
                        pausedPreview ? "fbu-slogan-paused" : ""
                      }`}
                    >
                      {[0, 1].map((dupIdx) => (
                        <div
                          key={dupIdx}
                          aria-hidden={dupIdx === 1 ? "true" : undefined}
                          className="flex shrink-0 items-center gap-8 pr-8"
                        >
                          {previewMessages.map((msg, i) => (
                            <span
                              key={`${dupIdx}-${i}`}
                              className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-semibold text-blue-900"
                            >
                              <span>{msg}</span>
                              <span
                                aria-hidden="true"
                                className="inline-block h-1 w-1 rounded-full bg-blue-400"
                              />
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Chọn kiểu nội dung */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700">
              Nguồn nội dung slogan
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  {
                    value: "DEFAULT",
                    title: "Mặc định hệ thống",
                    desc: "Tự xoay vòng theo tiến độ học",
                  },
                  {
                    value: "TEMPLATE",
                    title: "Mẫu Admin đã tạo",
                    desc: `${bundle.availableTemplates.length} mẫu phù hợp tài khoản`,
                  },
                  {
                    value: "CUSTOM",
                    title: "Slogan cá nhân",
                    desc: "Tự nhập câu ngắn 5–120 ký tự",
                  },
                ] as const
              ).map((opt) => {
                const active = draftMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`slogan-mode-${opt.value.toLowerCase()}`}
                    onClick={() => {
                      setDraftMode(opt.value);
                      setCustomError(null);
                      setFeedback(null);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      active
                        ? "border-blue-600 bg-blue-50/90 ring-2 ring-blue-100"
                        : "border-slate-200 bg-slate-50/70 hover:border-blue-300 hover:bg-white"
                    }`}
                  >
                    <div
                      className={`text-xs font-extrabold ${
                        active ? "text-blue-900" : "text-slate-800"
                      }`}
                    >
                      {opt.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Danh sách mẫu Admin */}
          {draftMode === "TEMPLATE" && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">
                Chọn 1 mẫu slogan từ Admin
              </div>
              {bundle.availableTemplates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
                  Hiện chưa có mẫu slogan phù hợp với dữ liệu tài khoản này. Bạn
                  có thể tự nhập slogan cá nhân hoặc dùng mặc định hệ thống.
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto overscroll-contain pr-1 [scrollbar-width:thin]">
                  {bundle.availableTemplates.map((tpl) => {
                    const selected = draftTemplateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        data-testid={`slogan-template-option-${tpl.id}`}
                        onClick={() => {
                          setDraftTemplateId(tpl.id);
                          setFeedback(null);
                        }}
                        className={`flex w-full items-start justify-between gap-2.5 rounded-xl border p-3 text-left transition ${
                          selected
                            ? "border-blue-600 bg-blue-50 ring-2 ring-blue-100"
                            : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              {tpl.categoryLabel}
                            </span>
                            {tpl.eventLabel && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                {tpl.eventLabel}
                              </span>
                            )}
                          </div>
                          <p className="break-words text-xs font-semibold leading-snug text-slate-900">
                            {tpl.resolvedText}
                          </p>
                        </div>
                        <span
                          className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? "border-blue-600 bg-blue-600 text-white"
                              : "border-slate-300 bg-white text-transparent"
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Nhập slogan cá nhân */}
          {draftMode === "CUSTOM" && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="profile-custom-slogan-input"
                  className="text-xs font-bold text-slate-700"
                >
                  Nhập slogan cá nhân của bạn
                </label>
                <span
                  className={`text-[11px] font-semibold tabular-nums ${
                    trimmedCustomLen > PERSONAL_SLOGAN_MAX_LENGTH
                      ? "text-rose-600"
                      : "text-slate-500"
                  }`}
                >
                  {trimmedCustomLen}/{PERSONAL_SLOGAN_MAX_LENGTH} ký tự
                </span>
              </div>
              <input
                id="profile-custom-slogan-input"
                type="text"
                data-testid="slogan-custom-input"
                maxLength={PERSONAL_SLOGAN_MAX_LENGTH + 20}
                value={draftCustomText}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftCustomText(val);
                  if (customError) {
                    const check = validatePersonalSloganText(val, [
                      username,
                      email,
                      phone,
                    ]);
                    setCustomError(check.ok ? null : check.error);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleSaveSlogan();
                  }
                }}
                placeholder="VD: Hôm nay học thêm 15 phút để tự tin qua môn!"
                className={`box-border w-full min-w-0 max-w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none transition scroll-mb-36 ${
                  customError
                    ? "border-rose-500 ring-2 ring-rose-100"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
              {customError ? (
                <p
                  role="alert"
                  data-testid="slogan-custom-error"
                  className="break-words text-[11px] font-semibold text-rose-600"
                >
                  {customError}
                </p>
              ) : (
                <p className="break-words text-[11px] text-slate-500">
                  Từ 5–120 ký tự. Không chứa Gmail, SĐT, MSSV, đường link/tên miền
                  hoặc nội dung xúc phạm. Chỉ hiển thị trên tài khoản của bạn.
                </p>
              )}
            </div>
          )}

          {/* Chỉnh tốc độ chạy */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700">
              Tốc độ chạy slogan
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SLOGAN_SPEED_OPTIONS.map((opt) => {
                const active = draftSpeedMode === opt.value;
                const displaySec =
                  opt.seconds === null ? bundle.globalSpeedSeconds : opt.seconds;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`slogan-speed-${opt.value.toLowerCase()}`}
                    onClick={() => setDraftSpeedMode(opt.value)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? "border-blue-600 bg-blue-50 text-blue-900 ring-2 ring-blue-100"
                        : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-blue-300 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="text-[10.5px] opacity-80 tabular-nums">
                      {displaySec} giây / vòng
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {feedback && (
            <div
              role={feedback.type === "err" ? "alert" : "status"}
              data-testid="profile-slogan-feedback"
              className={`flex min-w-0 items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                feedback.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              {feedback.type === "ok" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span className="min-w-0 break-words">{feedback.text}</span>
            </div>
          )}

          {/* Nút thao tác (đã bỏ nút tắt trùng; chỉ dùng 1 công tắc bật/tắt ở trên) */}
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-[11.5px] font-medium">
              {hasUnsavedSloganChanges ? (
                <span
                  data-testid="slogan-unsaved-notice"
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 font-bold text-amber-900"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-amber-500 shrink-0"
                  />
                  <span>Chưa lưu — bấm “Lưu slogan” để áp dụng</span>
                </span>
              ) : (
                <span className="text-slate-500">
                  Nội dung &amp; tốc độ chỉ lưu khi bấm{" "}
                  <strong className="text-slate-700">“Lưu slogan”</strong> (riêng
                  “Dùng slogan mặc định” lưu ngay).
                </span>
              )}
            </div>

            <div className="flex flex-col gap-2 shrink-0 sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleResetDefault()}
                data-testid="slogan-reset-default-btn"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:text-sm scroll-mb-40"
              >
                {busyAction === "RESET" ? (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                ) : (
                  <RotateCcw className="h-4 w-4 shrink-0" />
                )}
                <span>Dùng slogan mặc định</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSaveSlogan()}
                data-testid="slogan-save-btn"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:text-sm scroll-mb-40"
              >
                {busyAction === "SAVE" ? (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                ) : (
                  <Save className="h-4 w-4 shrink-0" />
                )}
                <span>Lưu slogan</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
