"use client";

import { useState } from "react";
import {
  AnnouncementDisplayMode,
  AnnouncementFrequency,
  AnnouncementPriority,
  AnnouncementTargetType,
} from "@prisma/client";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Megaphone,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  ANNOUNCEMENT_DISPLAY_OPTIONS,
  ANNOUNCEMENT_FREQUENCY_OPTIONS,
  ANNOUNCEMENT_PRIORITY_OPTIONS,
  ANNOUNCEMENT_TARGET_OPTIONS,
  getAnnouncementDisplayLabel,
  getAnnouncementFrequencyLabel,
  getAnnouncementPriorityLabel,
  getAnnouncementTargetBadgeLabel,
  type AdminAnnouncementRow,
} from "@/lib/announcements";
import {
  getActiveSlogansForRole,
  type SloganListAudience,
  type SloganTemplateDTO,
} from "@/lib/slogans";
import { AnimatedModal } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";
import type { SloganChangeEventDetail } from "./PersonalizedSloganBar";
import { normalizeRoleTerminologyForDisplay } from "@/lib/role-terminology";

interface ClassOption {
  id: string;
  code: string;
  name: string;
  moduleGroup: string | null;
}

interface ProfileCheckInfo {
  enabled: boolean;
  version: number;
  startedAt: string | null;
  totalActiveStudents: number;
  verifiedActiveStudents: number;
  pendingActiveStudents: number;
}

interface AnnouncementFormState {
  title: string;
  content: string;
  ctaLabel: string;
  ctaUrl: string;
  priority: AnnouncementPriority;
  targetType: AnnouncementTargetType;
  targetClassId: string;
  targetSubject: string;
  displayMode: AnnouncementDisplayMode;
  frequency: AnnouncementFrequency;
  requireAck: boolean;
  isPinned: boolean;
  isActive: boolean;
  showImmediately: boolean;
  startsAt: string;
  endsAt: string;
}

const EMPTY_ANN_FORM: AnnouncementFormState = {
  title: "",
  content: "",
  ctaLabel: "",
  ctaUrl: "",
  priority: "NORMAL",
  targetType: "ALL",
  targetClassId: "",
  targetSubject: "",
  displayMode: "BANNER",
  frequency: "ONCE",
  requireAck: false,
  isPinned: false,
  isActive: true,
  showImmediately: false,
  startsAt: "",
  endsAt: "",
};

function emitAdminBarSloganSync(
  slogans: SloganTemplateDTO[],
  globalEnabled: boolean,
  speedSeconds: number
) {
  if (typeof window === "undefined") return;
  const teacherMessages = getActiveSlogansForRole(slogans, "ADMIN");
  const detail: SloganChangeEventDetail = {
    globalEnabled,
    enabled: globalEnabled && teacherMessages.length > 0,
    speedSeconds: Math.min(90, Math.max(12, Math.round(speedSeconds || 34))),
    messages: teacherMessages,
  };
  window.dispatchEvent(new CustomEvent("fbu-slogan-change", { detail }));
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    const vnMs = dt.getTime() + 7 * 60 * 60 * 1000;
    return new Date(vnMs).toISOString().slice(0, 16);
  } catch {
    return "";
  }
}

function fromDatetimeLocalToIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Giờ Admin chọn hiểu theo múi giờ Việt Nam (+07:00)
  const withTz = /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed)
    ? trimmed
    : `${trimmed}:00+07:00`;
  const dt = new Date(withTz);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

function formatDateTimeVi(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

export function AdminAnnouncementsClient({
  initialAnnouncements,
  classes,
  subjects,
  initialProfileCheck,
  initialSlogans,
  initialSloganEnabled,
  initialSloganSpeedSeconds,
}: {
  initialAnnouncements: AdminAnnouncementRow[];
  classes: ClassOption[];
  subjects: string[];
  initialProfileCheck: ProfileCheckInfo;
  initialSlogans: SloganTemplateDTO[];
  initialSloganEnabled: boolean;
  initialSloganSpeedSeconds: number;
}) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<"announcements" | "slogans">(
    "announcements"
  );

  // State thông báo toàn web
  const [announcements, setAnnouncements] =
    useState<AdminAnnouncementRow[]>(initialAnnouncements);
  const [profileCheck, setProfileCheck] =
    useState<ProfileCheckInfo>(initialProfileCheck);
  const [launchingProfileCheck, setLaunchingProfileCheck] = useState(false);
  const [togglingProfileCheck, setTogglingProfileCheck] = useState(false);

  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [annForm, setAnnForm] = useState<AnnouncementFormState>(EMPTY_ANN_FORM);
  const [savingAnn, setSavingAnn] = useState(false);
  const [busyAnnId, setBusyAnnId] = useState<string | null>(null);
  const [deleteAnnTarget, setDeleteAnnTarget] =
    useState<AdminAnnouncementRow | null>(null);

  // State slogan chạy ngang (2 danh sách: sinh viên & giảng viên)
  const [slogans, setSlogans] = useState<SloganTemplateDTO[]>(initialSlogans);
  const [sloganEnabled, setSloganEnabled] = useState(initialSloganEnabled);
  const [sloganSpeedSeconds, setSloganSpeedSeconds] = useState(
    initialSloganSpeedSeconds
  );
  const [savingSloganConfig, setSavingSloganConfig] = useState(false);

  const [newStudentText, setNewStudentText] = useState("");
  const [newTeacherText, setNewTeacherText] = useState("");
  const [addingAudience, setAddingAudience] =
    useState<SloganListAudience | null>(null);

  const [editingSloganId, setEditingSloganId] = useState<string | null>(null);
  const [editingSloganText, setEditingSloganText] = useState("");
  const [savingSlogan, setSavingSlogan] = useState(false);
  const [busySloganId, setBusySloganId] = useState<string | null>(null);
  const [deleteSloganTarget, setDeleteSloganTarget] =
    useState<SloganTemplateDTO | null>(null);

  const studentSlogans = slogans.filter((s) => s.audience === "STUDENT");
  const teacherSlogans = slogans.filter((s) => s.audience === "TEACHER");

  function openCreateAnnouncement() {
    setEditingAnnId(null);
    setAnnForm({
      ...EMPTY_ANN_FORM,
      targetClassId: classes[0]?.id || "",
      targetSubject: subjects[0] || "",
    });
    setAnnModalOpen(true);
  }

  function openEditAnnouncement(row: AdminAnnouncementRow) {
    setEditingAnnId(row.id);
    setAnnForm({
      title: row.title,
      content: row.content,
      ctaLabel: row.ctaLabel || "",
      ctaUrl: row.ctaUrl || "",
      priority: row.priority,
      targetType: row.targetType,
      targetClassId: row.targetClassId || classes[0]?.id || "",
      targetSubject: row.targetSubject || subjects[0] || "",
      displayMode: row.displayMode,
      frequency: row.frequency,
      requireAck: row.requireAck,
      isPinned: row.isPinned,
      isActive: row.isActive,
      showImmediately: row.showImmediately,
      startsAt: toDatetimeLocalValue(row.startsAt),
      endsAt: toDatetimeLocalValue(row.endsAt),
    });
    setAnnModalOpen(true);
  }

  async function handleSaveAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (savingAnn) return;
    setSavingAnn(true);
    try {
      const payload = {
        title: annForm.title.trim(),
        content: annForm.content.trim(),
        ctaLabel: annForm.ctaLabel.trim() || null,
        ctaUrl: annForm.ctaUrl.trim() || null,
        priority: annForm.priority,
        targetType: annForm.targetType,
        targetClassId:
          annForm.targetType === "CLASS" ? annForm.targetClassId || null : null,
        targetSubject:
          annForm.targetType === "SUBJECT"
            ? annForm.targetSubject.trim() || null
            : null,
        displayMode: annForm.displayMode,
        frequency: annForm.frequency,
        requireAck: annForm.requireAck,
        isPinned: annForm.isPinned,
        isActive: annForm.isActive,
        showImmediately: annForm.showImmediately,
        startsAt: fromDatetimeLocalToIso(annForm.startsAt),
        endsAt: fromDatetimeLocalToIso(annForm.endsAt),
      };

      const url = editingAnnId
        ? `/api/admin/announcements/${encodeURIComponent(editingAnnId)}`
        : "/api/admin/announcements";
      const res = await fetch(url, {
        method: editingAnnId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể lưu thông báo.", "err");
        return;
      }
      if (data?.announcement) {
        setAnnouncements((prev) => {
          const next = editingAnnId
            ? prev.map((a) => (a.id === editingAnnId ? data.announcement : a))
            : [data.announcement, ...prev];
          return [...next].sort((a, b) => {
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
            return Date.parse(b.createdAt) - Date.parse(a.createdAt);
          });
        });
      }
      showToast(data?.message || "Đã lưu thông báo!", "ok");
      setAnnModalOpen(false);
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setSavingAnn(false);
    }
  }

  async function handleQuickPatchAnnouncement(
    row: AdminAnnouncementRow,
    patch: Partial<Pick<AdminAnnouncementRow, "isPinned" | "isActive">>
  ) {
    setBusyAnnId(row.id);
    try {
      const res = await fetch(
        `/api/admin/announcements/${encodeURIComponent(row.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể cập nhật thông báo.", "err");
        return;
      }
      if (data?.announcement) {
        setAnnouncements((prev) => {
          const next = prev.map((a) =>
            a.id === row.id ? data.announcement : a
          );
          return [...next].sort((a, b) => {
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
            return Date.parse(b.createdAt) - Date.parse(a.createdAt);
          });
        });
      }
      showToast("Đã cập nhật trạng thái thông báo.", "ok");
    } finally {
      setBusyAnnId(null);
    }
  }

  async function handleDeleteAnnouncement() {
    if (!deleteAnnTarget) return;
    setBusyAnnId(deleteAnnTarget.id);
    try {
      const res = await fetch(
        `/api/admin/announcements/${encodeURIComponent(deleteAnnTarget.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể xóa thông báo.", "err");
        return;
      }
      setAnnouncements((prev) =>
        prev.filter((a) => a.id !== deleteAnnTarget.id)
      );
      showToast(data?.message || "Đã xóa thông báo.", "ok");
      setDeleteAnnTarget(null);
    } finally {
      setBusyAnnId(null);
    }
  }

  async function handleToggleProfileCheckCampaign() {
    setTogglingProfileCheck(true);
    try {
      const next = !profileCheck.enabled;
      const res = await fetch("/api/settings/app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileCheckEnabled: next }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể cập nhật đợt kiểm tra.", "err");
        return;
      }
      setProfileCheck((prev) => ({ ...prev, enabled: next }));
      showToast(
        next
          ? "Đã bật lại thông báo bắt buộc kiểm tra thông tin cá nhân."
          : "Đã tạm tắt thông báo bắt buộc kiểm tra thông tin cá nhân.",
        "ok"
      );
    } finally {
      setTogglingProfileCheck(false);
    }
  }

  async function handleLaunchNewProfileCheck() {
    setLaunchingProfileCheck(true);
    try {
      const res = await fetch("/api/admin/profile-check/launch", {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể bật đợt kiểm tra mới.", "err");
        return;
      }
      setProfileCheck({
        enabled: true,
        version: data.profileCheckVersion,
        startedAt: data.profileCheckStartedAt,
        totalActiveStudents: data.stats?.totalActiveStudents ?? 0,
        verifiedActiveStudents: data.stats?.verifiedActiveStudents ?? 0,
        pendingActiveStudents: data.stats?.pendingActiveStudents ?? 0,
      });
      showToast(data.message || "Đã bật đợt kiểm tra thông tin mới!", "ok");
    } finally {
      setLaunchingProfileCheck(false);
    }
  }

  async function handleSaveSloganSettings() {
    setSavingSloganConfig(true);
    const safeSpeed = Math.min(
      90,
      Math.max(12, Math.round(sloganSpeedSeconds || 34))
    );
    try {
      const res = await fetch("/api/settings/app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sloganEnabled,
          sloganSpeedSeconds: safeSpeed,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể lưu cài đặt slogan.", "err");
        return;
      }
      setSloganSpeedSeconds(safeSpeed);
      emitAdminBarSloganSync(slogans, sloganEnabled, safeSpeed);
      showToast("Đã lưu cài đặt thanh slogan!", "ok");
    } finally {
      setSavingSloganConfig(false);
    }
  }

  async function handleAddSlogan(
    e: React.FormEvent,
    audience: SloganListAudience
  ) {
    e.preventDefault();
    if (addingAudience) return;
    const raw = audience === "STUDENT" ? newStudentText : newTeacherText;
    const text = raw.trim();
    if (text.length < 3) {
      showToast("Câu slogan phải có ít nhất 3 ký tự.", "err");
      return;
    }

    setAddingAudience(audience);
    try {
      const res = await fetch("/api/admin/slogans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          audience,
          isActive: true,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể thêm câu slogan.", "err");
        return;
      }
      if (data?.slogan) {
        const nextList = [...slogans, data.slogan as SloganTemplateDTO].sort(
          (a, b) => {
            if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
            return Date.parse(a.createdAt) - Date.parse(b.createdAt);
          }
        );
        setSlogans(nextList);
        if (audience === "TEACHER") {
          emitAdminBarSloganSync(nextList, sloganEnabled, sloganSpeedSeconds);
        }
      }
      if (audience === "STUDENT") {
        setNewStudentText("");
      } else {
        setNewTeacherText("");
      }
      showToast(data?.message || "Đã thêm câu slogan!", "ok");
    } finally {
      setAddingAudience(null);
    }
  }

  function startEditSlogan(item: SloganTemplateDTO) {
    setEditingSloganId(item.id);
    setEditingSloganText(item.text);
  }

  function cancelEditSlogan() {
    setEditingSloganId(null);
    setEditingSloganText("");
  }

  async function handleSaveInlineSlogan(item: SloganTemplateDTO) {
    if (savingSlogan) return;
    const text = editingSloganText.trim();
    if (text.length < 3) {
      showToast("Câu slogan phải có ít nhất 3 ký tự.", "err");
      return;
    }

    setSavingSlogan(true);
    try {
      const res = await fetch(
        `/api/admin/slogans/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể cập nhật câu slogan.", "err");
        return;
      }
      if (data?.slogan) {
        const nextList = slogans.map((s) =>
          s.id === item.id ? (data.slogan as SloganTemplateDTO) : s
        );
        setSlogans(nextList);
        if (item.audience === "TEACHER") {
          emitAdminBarSloganSync(nextList, sloganEnabled, sloganSpeedSeconds);
        }
      }
      cancelEditSlogan();
      showToast(data?.message || "Đã cập nhật câu slogan!", "ok");
    } finally {
      setSavingSlogan(false);
    }
  }

  async function handleToggleSloganActive(item: SloganTemplateDTO) {
    setBusySloganId(item.id);
    try {
      const res = await fetch(
        `/api/admin/slogans/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !item.isActive }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể cập nhật trạng thái slogan.", "err");
        return;
      }
      if (data?.slogan) {
        const nextList = slogans.map((s) =>
          s.id === item.id ? (data.slogan as SloganTemplateDTO) : s
        );
        setSlogans(nextList);
        if (item.audience === "TEACHER") {
          emitAdminBarSloganSync(nextList, sloganEnabled, sloganSpeedSeconds);
        }
      }
    } finally {
      setBusySloganId(null);
    }
  }

  async function handleDeleteSlogan() {
    if (!deleteSloganTarget) return;
    setBusySloganId(deleteSloganTarget.id);
    try {
      const res = await fetch(
        `/api/admin/slogans/${encodeURIComponent(deleteSloganTarget.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể xóa câu slogan.", "err");
        return;
      }
      const nextList = slogans.filter((s) => s.id !== deleteSloganTarget.id);
      setSlogans(nextList);
      if (deleteSloganTarget.audience === "TEACHER") {
        emitAdminBarSloganSync(nextList, sloganEnabled, sloganSpeedSeconds);
      }
      if (editingSloganId === deleteSloganTarget.id) {
        cancelEditSlogan();
      }
      showToast("Đã xóa câu slogan.", "ok");
      setDeleteSloganTarget(null);
    } finally {
      setBusySloganId(null);
    }
  }

  function renderSloganListSection(params: {
    audience: SloganListAudience;
    title: string;
    subtitle: string;
    items: SloganTemplateDTO[];
    draftText: string;
    onDraftChange: (v: string) => void;
    placeholder: string;
    testIdPrefix: "student" | "teacher";
  }) {
    const {
      audience,
      title,
      subtitle,
      items,
      draftText,
      onDraftChange,
      placeholder,
      testIdPrefix,
    } = params;
    const activeCount = items.filter((i) => i.isActive).length;
    const isAdding = addingAudience === audience;

    return (
      <section
        data-testid={`admin-slogan-section-${testIdPrefix}`}
        className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900">{title}</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 tabular-nums">
              {activeCount} đang bật / {items.length} câu
            </span>
          </div>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>

        <form
          onSubmit={(e) => void handleAddSlogan(e, audience)}
          className="space-y-2"
        >
          <textarea
            rows={2}
            maxLength={220}
            value={draftText}
            onChange={(e) => onDraftChange(e.target.value)}
            data-testid={`add-${testIdPrefix}-slogan-input`}
            placeholder={placeholder}
            className="w-full min-w-0 rounded-xl border border-slate-300 p-3 text-sm text-slate-900 outline-none focus:border-blue-600"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isAdding || draftText.trim().length < 3}
              data-testid={`add-${testIdPrefix}-slogan-btn`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isAdding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Thêm câu</span>
            </button>
          </div>
        </form>

        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Danh sách đang trống. Thanh slogan sẽ tự ẩn với nhóm người dùng này.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const isEditing = editingSloganId === item.id;
              return (
                <div
                  key={item.id}
                  data-testid={`admin-slogan-row-${item.id}`}
                  className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5"
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        maxLength={220}
                        value={editingSloganText}
                        onChange={(e) => setEditingSloganText(e.target.value)}
                        data-testid={`edit-slogan-input-${item.id}`}
                        className="w-full min-w-0 rounded-xl border border-blue-400 bg-white p-2.5 text-sm text-slate-900 outline-none focus:border-blue-600"
                      />
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={savingSlogan}
                          onClick={cancelEditSlogan}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          disabled={
                            savingSlogan || editingSloganText.trim().length < 3
                          }
                          data-testid={`save-edit-slogan-${item.id}`}
                          onClick={() => void handleSaveInlineSlogan(item)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60"
                        >
                          {savingSlogan ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          <span>Lưu</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                            item.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {item.isActive ? "Đang bật" : "Đang tắt"}
                        </span>
                        <p className="min-w-0 flex-1 text-sm font-medium leading-snug text-slate-900 break-words">
                          {item.text}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busySloganId === item.id}
                          data-testid={`toggle-slogan-${item.id}`}
                          onClick={() => void handleToggleSloganActive(item)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                        >
                          {item.isActive ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                          <span>{item.isActive ? "Tắt" : "Bật"}</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`edit-slogan-${item.id}`}
                          onClick={() => startEditSlogan(item)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`delete-slogan-${item.id}`}
                          onClick={() => setDeleteSloganTarget(item)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Thanh tab chuyển đổi Thông báo & Slogan */}
      <div
        role="tablist"
        aria-label="Quản lý thông báo và slogan"
        className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:grid-cols-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "announcements"}
          data-testid="admin-tab-announcements"
          onClick={() => setActiveTab("announcements")}
          className={`flex items-center gap-3 rounded-xl px-4 py-2.5 text-left transition ${
            activeTab === "announcements"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Megaphone className="h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-extrabold">Thông báo toàn web</div>
            <div
              className={`text-[11px] truncate ${
                activeTab === "announcements" ? "text-blue-100" : "text-slate-500"
              }`}
            >
              Đăng 1 lần, thống kê đã đọc &amp; đợt kiểm tra thông tin SV
            </div>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "slogans"}
          data-testid="admin-tab-slogans"
          onClick={() => setActiveTab("slogans")}
          className={`flex items-center gap-3 rounded-xl px-4 py-2.5 text-left transition ${
            activeTab === "slogans"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Sparkles className="h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-extrabold">Slogan chạy ngang</div>
            <div
              className={`text-[11px] truncate ${
                activeTab === "slogans" ? "text-blue-100" : "text-slate-500"
              }`}
            >
              2 danh sách: Slogan sinh viên và Slogan giảng viên
            </div>
          </div>
        </button>
      </div>

      {/* TAB 1: THÔNG BÁO TOÀN WEB */}
      {activeTab === "announcements" && (
        <div className="space-y-5">
          {/* Thẻ quản lý đợt thông báo bắt buộc kiểm tra thông tin cá nhân */}
          <section className="rounded-2xl border-2 border-blue-200 bg-gradient-to-br from-blue-50 via-white to-indigo-50/70 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white shadow-xs">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                      Kiểm tra thông tin cá nhân (Bắt buộc với sinh viên)
                    </h2>
                    <span className="rounded-full border border-blue-200 bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-900">
                      Đợt #{profileCheck.version}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        profileCheck.enabled
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {profileCheck.enabled ? "Đang bật" : "Đang tắt"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Sinh viên chưa lưu/xác nhận sẽ được nhắc vào trang cá nhân
                    kiểm tra họ tên, Gmail, ngành học (11 ngành FBU) và SĐT Zalo
                    (không bắt buộc nhập). Giảng viên/Admin chỉ hiện nhắc nhẹ.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={togglingProfileCheck}
                  onClick={() => void handleToggleProfileCheckCampaign()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {togglingProfileCheck ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : profileCheck.enabled ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                  <span>{profileCheck.enabled ? "Tạm tắt đợt này" : "Bật lại"}</span>
                </button>
                <button
                  type="button"
                  disabled={launchingProfileCheck}
                  data-testid="launch-profile-check-btn"
                  onClick={() => void handleLaunchNewProfileCheck()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {launchingProfileCheck ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Bật đợt kiểm tra mới</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div className="text-[11px] font-semibold text-slate-500">
                  Sinh viên nhận
                </div>
                <div className="text-lg font-extrabold tabular-nums text-slate-900">
                  {profileCheck.totalActiveStudents}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                <div className="text-[11px] font-semibold text-emerald-700">
                  Đã xác nhận
                </div>
                <div className="text-lg font-extrabold tabular-nums text-emerald-900">
                  {profileCheck.verifiedActiveStudents}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                <div className="text-[11px] font-semibold text-amber-800">
                  Chưa hoàn thành
                </div>
                <div className="text-lg font-extrabold tabular-nums text-amber-950">
                  {profileCheck.pendingActiveStudents}
                </div>
              </div>
            </div>
          </section>

          {/* Thanh tiêu đề + nút Tạo thông báo */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Danh sách thông báo ({announcements.length})
              </h2>
              <p className="text-xs text-slate-500">
                Thông báo hết hạn sẽ tự ẩn với người dùng. Sửa nội dung thì người
                chưa đọc luôn thấy bản mới.
              </p>
            </div>
            <button
              type="button"
              data-testid="create-announcement-btn"
              onClick={openCreateAnnouncement}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-blue-800 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo thông báo mới</span>
            </button>
          </div>

          {announcements.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
              <Megaphone className="mx-auto h-8 w-8 text-slate-400" />
              <div className="text-sm font-bold text-slate-700">
                Chưa có thông báo toàn web nào
              </div>
              <p className="text-xs text-slate-500">
                Bấm “Tạo thông báo mới” để gửi thông báo ngay trên web cho sinh
                viên hoặc giảng viên.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {announcements.map((row) => {
                const priorityMeta = ANNOUNCEMENT_PRIORITY_OPTIONS.find(
                  (p) => p.value === row.priority
                );
                const statusBadge = !row.isActive
                  ? { label: "Đang ẩn", cls: "bg-slate-200 text-slate-700" }
                  : row.isExpired
                  ? { label: "Đã hết hạn", cls: "bg-rose-100 text-rose-800" }
                  : row.isScheduled
                  ? { label: "Chờ đến giờ", cls: "bg-sky-100 text-sky-800" }
                  : { label: "Đang hiển thị", cls: "bg-emerald-100 text-emerald-800" };

                return (
                  <article
                    key={row.id}
                    data-testid={`admin-announcement-row-${row.id}`}
                    className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-xs space-y-3 ${
                      row.isPinned ? "border-indigo-300 ring-1 ring-indigo-100" : "border-slate-200"
                    }`}
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.isPinned && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                              <Pin className="h-3 w-3" />
                              Ghim
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusBadge.cls}`}
                          >
                            {statusBadge.label}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                              priorityMeta?.badgeCls || ""
                            }`}
                          >
                            {getAnnouncementPriorityLabel(row.priority)}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            <Users className="h-3 w-3" />
                            {getAnnouncementTargetBadgeLabel(row)}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                            Bản v{row.contentVersion}
                          </span>
                          {row.requireAck && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-900">
                              Bắt buộc “Đã hiểu”
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 break-words">
                          {normalizeRoleTerminologyForDisplay(row.title)}
                        </h3>
                        <p className="text-xs sm:text-[13px] text-slate-600 whitespace-pre-line break-words">
                          {normalizeRoleTerminologyForDisplay(row.content)}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-1">
                          <span>Cách hiện: {getAnnouncementDisplayLabel(row.displayMode)}</span>
                          <span>Tần suất: {getAnnouncementFrequencyLabel(row.frequency)}</span>
                          {(row.startsAt || row.endsAt) && (
                            <span className="inline-flex items-center gap-1">
                              <CalendarClock className="h-3.5 w-3.5" />
                              {formatDateTimeVi(row.startsAt)} →{" "}
                              {formatDateTimeVi(row.endsAt)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyAnnId === row.id}
                          onClick={() =>
                            void handleQuickPatchAnnouncement(row, {
                              isPinned: !row.isPinned,
                            })
                          }
                          title={row.isPinned ? "Bỏ ghim" : "Ghim lên đầu"}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          {row.isPinned ? (
                            <PinOff className="h-3.5 w-3.5" />
                          ) : (
                            <Pin className="h-3.5 w-3.5" />
                          )}
                          <span>{row.isPinned ? "Bỏ ghim" : "Ghim"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAnnId === row.id}
                          onClick={() =>
                            void handleQuickPatchAnnouncement(row, {
                              isActive: !row.isActive,
                            })
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {row.isActive ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                          <span>{row.isActive ? "Ẩn" : "Hiện"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditAnnouncement(row)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteAnnTarget(row)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>

                    {/* Thống kê đã nhận / đã đọc / chưa đọc */}
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
                      <div className="rounded-xl bg-slate-50 px-3 py-2">
                        <div className="text-[10.5px] font-semibold text-slate-500">
                          Đã nhận (đối tượng)
                        </div>
                        <div className="text-sm font-extrabold tabular-nums text-slate-900">
                          {row.stats.targetCount}
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-50/70 px-3 py-2">
                        <div className="text-[10.5px] font-semibold text-emerald-700">
                          Đã đọc
                        </div>
                        <div className="text-sm font-extrabold tabular-nums text-emerald-900">
                          {row.stats.readCount}
                        </div>
                      </div>
                      <div className="rounded-xl bg-blue-50/70 px-3 py-2">
                        <div className="text-[10.5px] font-semibold text-blue-700">
                          Đã bấm “Đã hiểu”
                        </div>
                        <div className="text-sm font-extrabold tabular-nums text-blue-900">
                          {row.stats.ackedCount}
                        </div>
                      </div>
                      <div className="rounded-xl bg-amber-50/70 px-3 py-2">
                        <div className="text-[10.5px] font-semibold text-amber-800">
                          Chưa đọc
                        </div>
                        <div className="text-sm font-extrabold tabular-nums text-amber-950">
                          {row.stats.unreadCount}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SLOGAN CHẠY NGANG (2 DANH SÁCH ĐƠN GIẢN) */}
      {activeTab === "slogans" && (
        <div className="space-y-5">
          {/* Cài đặt tổng */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Điều khiển thanh slogan chạy ngang toàn web
                </h2>
                <p className="text-xs text-slate-500">
                  Sinh viên và khách chưa đăng nhập dùng danh sách{" "}
                  <strong>Slogan sinh viên</strong>. Giảng viên và Admin dùng
                  danh sách <strong>Slogan giảng viên</strong>.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={sloganEnabled}
                data-testid="admin-slogan-global-toggle"
                onClick={() => setSloganEnabled((v) => !v)}
                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-extrabold transition ${
                  sloganEnabled
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-slate-300 bg-slate-100 text-slate-600"
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    sloganEnabled ? "bg-emerald-600" : "bg-slate-400"
                  }`}
                />
                <span>{sloganEnabled ? "Đang bật slogan" : "Đang tắt slogan"}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="admin-slogan-speed-input"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Thời gian chạy 1 vòng (giây, 12–90)
                </label>
                <input
                  id="admin-slogan-speed-input"
                  data-testid="admin-slogan-speed-input"
                  type="number"
                  min={12}
                  max={90}
                  value={sloganSpeedSeconds}
                  onChange={(e) =>
                    setSloganSpeedSeconds(Number(e.target.value) || 34)
                  }
                  className="w-36 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-blue-600"
                />
              </div>

              <button
                type="button"
                disabled={savingSloganConfig}
                data-testid="admin-slogan-save-settings-btn"
                onClick={() => void handleSaveSloganSettings()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60 sm:text-sm"
              >
                {savingSloganConfig ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>Lưu cài đặt</span>
              </button>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {renderSloganListSection({
              audience: "STUDENT",
              title: "Slogan sinh viên",
              subtitle:
                "Áp dụng trên toàn bộ web cho sinh viên đã đăng nhập và khách chưa đăng nhập.",
              items: studentSlogans,
              draftText: newStudentText,
              onDraftChange: setNewStudentText,
              placeholder:
                "Nhập câu slogan mới cho sinh viên và khách chưa đăng nhập...",
              testIdPrefix: "student",
            })}
            {renderSloganListSection({
              audience: "TEACHER",
              title: "Slogan giảng viên",
              subtitle:
                "Áp dụng trên toàn bộ web cho giảng viên và Admin.",
              items: teacherSlogans,
              draftText: newTeacherText,
              onDraftChange: setNewTeacherText,
              placeholder:
                "Nhập câu slogan mới cho giảng viên và Admin...",
              testIdPrefix: "teacher",
            })}
          </div>
        </div>
      )}

      {/* MODAL TẠO / SỬA THÔNG BÁO */}
      <AnimatedModal
        open={annModalOpen}
        onClose={() => !savingAnn && setAnnModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveAnnouncement} className="space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-base font-extrabold text-slate-900">
              {editingAnnId ? "Sửa thông báo" : "Tạo thông báo mới"}
            </h3>
            <button
              type="button"
              onClick={() => setAnnModalOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3 max-h-[68dvh] overflow-y-auto pr-1">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Tiêu đề thông báo *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={annForm.title}
                onChange={(e) =>
                  setAnnForm((f) => ({ ...f, title: e.target.value }))
                }
                placeholder="VD: Lịch mở bài ôn tập cuối kỳ"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Nội dung thông báo *
              </label>
              <textarea
                rows={4}
                required
                minLength={3}
                maxLength={3000}
                value={annForm.content}
                onChange={(e) =>
                  setAnnForm((f) => ({ ...f, content: e.target.value }))
                }
                placeholder="Nhập nội dung chi tiết hiển thị cho sinh viên / giảng viên..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Nhãn nút bấm (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={annForm.ctaLabel}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, ctaLabel: e.target.value }))
                  }
                  placeholder="VD: Vào làm bài ngay"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Đường link nút bấm (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={annForm.ctaUrl}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, ctaUrl: e.target.value }))
                  }
                  placeholder="/student hoặc https://learnonfbu.vercel.app/..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Đối tượng nhận
                </label>
                <select
                  value={annForm.targetType}
                  onChange={(e) =>
                    setAnnForm((f) => ({
                      ...f,
                      targetType: e.target.value as AnnouncementTargetType,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                >
                  {ANNOUNCEMENT_TARGET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Mức độ quan trọng
                </label>
                <select
                  value={annForm.priority}
                  onChange={(e) =>
                    setAnnForm((f) => ({
                      ...f,
                      priority: e.target.value as AnnouncementPriority,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                >
                  {ANNOUNCEMENT_PRIORITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {annForm.targetType === "CLASS" && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Chọn lớp nhận thông báo *
                </label>
                <select
                  required
                  value={annForm.targetClassId}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, targetClassId: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                >
                  <option value="">-- Chọn lớp --</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {annForm.targetType === "SUBJECT" && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Học phần nhận thông báo *
                </label>
                <input
                  type="text"
                  list="fbu-announcement-subjects"
                  required
                  maxLength={120}
                  value={annForm.targetSubject}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, targetSubject: e.target.value }))
                  }
                  placeholder="Chọn hoặc nhập tên học phần..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
                />
                <datalist id="fbu-announcement-subjects">
                  {subjects.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Cách hiển thị
                </label>
                <select
                  value={annForm.displayMode}
                  onChange={(e) =>
                    setAnnForm((f) => ({
                      ...f,
                      displayMode: e.target.value as AnnouncementDisplayMode,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                >
                  {ANNOUNCEMENT_DISPLAY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Tần suất hiển thị
                </label>
                <select
                  value={annForm.frequency}
                  onChange={(e) =>
                    setAnnForm((f) => ({
                      ...f,
                      frequency: e.target.value as AnnouncementFrequency,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                >
                  {ANNOUNCEMENT_FREQUENCY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Thời gian bắt đầu (tùy chọn)
                </label>
                <input
                  type="datetime-local"
                  value={annForm.startsAt}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, startsAt: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Thời gian kết thúc (hết hạn tự ẩn)
                </label>
                <input
                  type="datetime-local"
                  value={annForm.endsAt}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, endsAt: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={annForm.requireAck}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, requireAck: e.target.checked }))
                  }
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Bắt buộc bấm “Đã hiểu” mới tắt</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={annForm.isPinned}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, isPinned: e.target.checked }))
                  }
                  className="h-4 w-4 accent-indigo-700"
                />
                <span>Ghim lên đầu danh sách</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={annForm.showImmediately}
                  onChange={(e) =>
                    setAnnForm((f) => ({
                      ...f,
                      showImmediately: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-rose-600"
                />
                <span>Thông báo khẩn (ưu tiên hiện ngay)</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={annForm.isActive}
                  onChange={(e) =>
                    setAnnForm((f) => ({ ...f, isActive: e.target.checked }))
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
                <span>Đang hiển thị</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setAnnModalOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingAnn}
              data-testid="submit-announcement-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-extrabold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {savingAnn ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>{editingAnnId ? "Lưu thay đổi" : "Đăng thông báo"}</span>
            </button>
          </div>
        </form>
      </AnimatedModal>

      {/* MODAL XÓA THÔNG BÁO */}
      <AnimatedModal
        open={Boolean(deleteAnnTarget)}
        onClose={() => !busyAnnId && setDeleteAnnTarget(null)}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Xác nhận xóa thông báo?
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Thông báo “{deleteAnnTarget?.title}” và lịch sử đọc liên quan sẽ
                bị xóa vĩnh viễn.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteAnnTarget(null)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={Boolean(busyAnnId)}
              onClick={() => void handleDeleteAnnouncement()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              Xóa thông báo
            </button>
          </div>
        </div>
      </AnimatedModal>

      {/* MODAL XÓA SLOGAN */}
      <AnimatedModal
        open={Boolean(deleteSloganTarget)}
        onClose={() => !busySloganId && setDeleteSloganTarget(null)}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900">
                Xóa câu slogan?
              </h3>
              <p className="mt-1 text-xs text-slate-600 break-words">
                Câu “{deleteSloganTarget?.text}” sẽ bị xóa khỏi danh sách{" "}
                {deleteSloganTarget?.audience === "TEACHER"
                  ? "Slogan giảng viên"
                  : "Slogan sinh viên"}
                .
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteSloganTarget(null)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={Boolean(busySloganId)}
              data-testid="confirm-delete-slogan-btn"
              onClick={() => void handleDeleteSlogan()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              Xóa
            </button>
          </div>
        </div>
      </AnimatedModal>
    </div>
  );
}
