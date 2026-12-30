"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  Loader2,
  Lock,
  Presentation,
  Save,
  Search,
  Trash2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import {
  formatWatchDuration,
  getLearningResourceStatusLabel,
  type LearningResourceKindValue,
  type LearningResourceStatusValue,
  type RenderedLearningResourceContent,
  type RenderedSlideDeck,
  type RenderedSpreadsheetWorkbook,
} from "@/lib/learning-resources/types";
import {
  normalizeSlideBlocksForDisplay,
  normalizeSlideTableRows,
} from "@/lib/learning-resources/slide-layout";
import { useToast } from "./ToastProvider";

export interface ResourceStatsStudentRow {
  studentId: string;
  studentOrder: number | null;
  username: string;
  fullName: string;
  viewed: boolean;
  viewCount: number;
  totalDurationSeconds: number;
  lastItemIndex: number;
  lastItemLabel: string | null;
  maxItemReached: number;
  lastViewedAt: string | null;
}

export interface ResourceStatsMeta {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  kind: LearningResourceKindValue;
  title: string;
  chapter: string | null;
  description: string | null;
  sortOrder: number;
  status: LearningResourceStatusValue;
  isOpen: boolean;
  publishedAt: string | null;
  driveFolderPath: string | null;
  maxViews: number | null;
  maxViewDurationMinutes: number | null;
  sourceFileName: string;
  renderedItemCount: number;
}

export function TeacherResourceStatsClient({
  initialResource,
  classes,
  students,
}: {
  initialResource: ResourceStatsMeta;
  classes: Array<{ id: string; code: string; name: string }>;
  students: ResourceStatsStudentRow[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const isPptx = initialResource.kind === "PPTX_LECTURE";
  const unitLabel = isPptx ? "Slide" : "Sheet";

  const [resource, setResource] = useState(initialResource);
  const [classId, setClassId] = useState(initialResource.classId);
  const [title, setTitle] = useState(initialResource.title);
  const [chapter, setChapter] = useState(initialResource.chapter || "");
  const [description, setDescription] = useState(initialResource.description || "");
  const [sortOrder, setSortOrder] = useState(String(initialResource.sortOrder));
  const [status, setStatus] = useState<LearningResourceStatusValue>(
    initialResource.status
  );
  const [maxViews, setMaxViews] = useState(
    initialResource.maxViews !== null ? String(initialResource.maxViews) : ""
  );
  const [maxViewDurationMinutes, setMaxViewDurationMinutes] = useState(
    initialResource.maxViewDurationMinutes !== null
      ? String(initialResource.maxViewDurationMinutes)
      : ""
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Lazy preview for teacher/Admin
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewContent, setPreviewContent] =
    useState<RenderedLearningResourceContent | null>(null);
  const [previewIdx, setPreviewIdx] = useState(0);

  const [search, setSearch] = useState("");
  const [viewFilter, setViewFilter] = useState<"ALL" | "VIEWED" | "UNVIEWED">("ALL");
  const [sortBy, setSortBy] = useState<"UNVIEWED_FIRST" | "MOST_VIEWED" | "LONGEST" | "RECENT">("UNVIEWED_FIRST");

  const viewedRows = useMemo(() => students.filter((s) => s.viewed), [students]);
  const mostViewed = useMemo(
    () =>
      viewedRows.length > 0
        ? [...viewedRows].sort((a, b) => b.viewCount - a.viewCount)[0]
        : null,
    [viewedRows]
  );
  const longestViewed = useMemo(
    () =>
      viewedRows.length > 0
        ? [...viewedRows].sort((a, b) => b.totalDurationSeconds - a.totalDurationSeconds)[0]
        : null,
    [viewedRows]
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = students.filter((s) => {
      if (viewFilter === "VIEWED" && !s.viewed) return false;
      if (viewFilter === "UNVIEWED" && s.viewed) return false;
      if (q) {
        const hay = `${s.username} ${s.fullName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "MOST_VIEWED") return b.viewCount - a.viewCount;
      if (sortBy === "LONGEST") return b.totalDurationSeconds - a.totalDurationSeconds;
      if (sortBy === "RECENT") {
        return (b.lastViewedAt ? Date.parse(b.lastViewedAt) : 0) - (a.lastViewedAt ? Date.parse(a.lastViewedAt) : 0);
      }
      if (a.viewed !== b.viewed) return a.viewed ? 1 : -1;
      return a.username.localeCompare(b.username);
    });
  }, [search, sortBy, students, viewFilter]);

  async function togglePreview() {
    if (previewOpen) {
      setPreviewOpen(false);
      return;
    }
    setPreviewOpen(true);
    if (previewContent) return;
    setPreviewLoading(true);
    try {
      const res = await fetch(
        `/api/teacher/learning-resources/${resource.id}?includeContent=1`
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.resource?.renderedContent) {
        setPreviewContent(data.resource.renderedContent);
        setPreviewIdx(0);
      } else {
        showToast(data?.error || "Không tải được nội dung xem trước.", "err");
      }
    } catch {
      showToast("Lỗi kết nối khi tải nội dung xem trước.", "err");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/teacher/learning-resources/${resource.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          chapter: chapter.trim() || null,
          description: description.trim() || null,
          classId,
          sortOrder: Number(sortOrder) || 0,
          status,
          maxViews: maxViews.trim() ? Number(maxViews.trim()) : null,
          maxViewDurationMinutes: maxViewDurationMinutes.trim()
            ? Number(maxViewDurationMinutes.trim())
            : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || "Không thể cập nhật cài đặt.", "err");
        return;
      }
      setResource((prev) => ({
        ...prev,
        ...data.resource,
        driveFolderPath: data.resource?.driveFolderPath || prev.driveFolderPath,
      }));
      const notified =
        typeof data.notifiedStudentCount === "number" &&
        data.notifiedStudentCount > 0
          ? ` Đã gửi thông báo cho ${data.notifiedStudentCount} sinh viên.`
          : "";
      showToast(`Đã cập nhật cài đặt bài giảng.${notified}`, "ok");
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/teacher/learning-resources/${resource.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        showToast("Không thể xóa tài liệu.", "err");
        setDeleting(false);
        return;
      }
      showToast("Đã xóa bài giảng khỏi danh sách lớp.", "ok");
      router.push("/teacher/resources");
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
      setDeleting(false);
    }
  }

  const previewDeck =
    isPptx && previewContent?.kind === "PPTX_LECTURE"
      ? (previewContent as RenderedSlideDeck)
      : null;
  const previewWb =
    !isPptx && previewContent?.kind === "XLSX_PRACTICE"
      ? (previewContent as RenderedSpreadsheetWorkbook)
      : null;

  const statusBadgeCls =
    resource.status === "PUBLISHED"
      ? "bg-emerald-100 text-emerald-800"
      : resource.status === "DRAFT"
      ? "bg-amber-100 text-amber-900"
      : "bg-slate-200 text-slate-700";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/teacher/resources"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại danh sách bài giảng &amp; thực hành</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                isPptx
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {isPptx ? (
                <Presentation className="h-3.5 w-3.5" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              <span>{isPptx ? "PowerPoint" : "Excel"}</span>
            </span>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-800">
              {resource.classCode}
            </span>
            <span
              data-testid="teacher-resource-status-badge"
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusBadgeCls}`}
            >
              {getLearningResourceStatusLabel(resource.status)}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{resource.title}</h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span>
              File gốc: <strong>{resource.sourceFileName}</strong> ·{" "}
              {resource.renderedItemCount} {isPptx ? "slide" : "sheet"}
            </span>
            {resource.driveFolderPath && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-blue-700">
                <FolderOpen className="h-3.5 w-3.5" />
                {resource.driveFolderPath}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="teacher-resource-preview-toggle"
            onClick={() => void togglePreview()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100"
          >
            <Eye className="h-4 w-4" />
            <span>{previewOpen ? "Ẩn xem trước" : `Xem trước ${unitLabel}`}</span>
          </button>
          <a
            href={`/api/files/learning-resources/${resource.id}`}
            data-testid="resource-download-original"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-4 w-4" />
            <span>Tải file gốc</span>
          </a>
          <a
            href={`/api/teacher/learning-resources/${resource.id}/export?filter=unviewed`}
            data-testid="resource-export-unviewed"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            <Download className="h-4 w-4" />
            <span>Xuất Excel chưa xem</span>
          </a>
          <a
            href={`/api/teacher/learning-resources/${resource.id}/export?filter=all`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
          >
            <Download className="h-4 w-4" />
            <span>Xuất toàn bộ</span>
          </a>
        </div>
      </div>

      {/* Khối xem trước nội dung dành cho Giảng viên / Admin */}
      {previewOpen && (
        <section
          data-testid="teacher-resource-preview-panel"
          className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Xem trước nội dung bài ({resource.renderedItemCount}{" "}
              {isPptx ? "slide" : "sheet"})
            </h2>
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {previewLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>Đang tải nội dung xem trước...</span>
            </div>
          ) : previewDeck && previewDeck.slides[previewIdx] ? (
            <div className="space-y-3">
              <div className="fbu-slide-frame h-[min(56dvh,440px)] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3.5">
                {normalizeSlideBlocksForDisplay(
                  previewDeck.slides[previewIdx].blocks
                ).map((blk, bIdx) => {
                  if (blk.type === "text") {
                    return (
                      <div
                        key={bIdx}
                        className={`w-full min-w-0 space-y-1.5 text-sm text-slate-800 ${
                          blk.role === "title"
                            ? "fbu-slide-title-box rounded-lg px-3.5 py-2"
                            : ""
                        }`}
                      >
                        {blk.paragraphs.map((p, pIdx) => (
                          <p
                            key={pIdx}
                            className={`w-full min-w-0 break-words leading-relaxed ${
                              blk.role === "title"
                                ? "text-base font-extrabold text-blue-950"
                                : ""
                            }`}
                          >
                            {p.runs.map((r, rIdx) => (
                              <span key={rIdx}>{r.text}</span>
                            ))}
                          </p>
                        ))}
                      </div>
                    );
                  }
                  if (blk.type === "image") {
                    const src = blk.assetId
                      ? `/api/learning-resources/${encodeURIComponent(
                          resource.id
                        )}/media/${encodeURIComponent(blk.assetId)}`
                      : blk.dataUrl || "";
                    if (!src) return null;
                    return (
                      <div
                        key={bIdx}
                        className="fbu-slide-image-canvas flex justify-center rounded-xl p-2"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={blk.alt}
                          className="max-h-[260px] max-w-full w-auto rounded-lg object-contain"
                        />
                      </div>
                    );
                  }
                  if (blk.type === "table") {
                    const normalized = normalizeSlideTableRows(blk.rows);
                    if (normalized.rows.length === 0) return null;
                    return (
                      <div
                        key={bIdx}
                        className="w-full max-w-full overflow-x-auto rounded-xl border border-slate-200"
                      >
                        <table className="w-max min-w-full border-collapse text-xs">
                          <tbody>
                            {normalized.rows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className={
                                  rIdx === 0
                                    ? "bg-blue-50 font-bold text-blue-950"
                                    : rIdx % 2 === 1
                                    ? "bg-white text-slate-800"
                                    : "bg-slate-50/75 text-slate-800"
                                }
                              >
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    style={{
                                      minWidth: `${
                                        normalized.colMinWidthsPx[cIdx] ?? 120
                                      }px`,
                                    }}
                                    className="max-w-[280px] break-words border border-slate-200 px-2.5 py-1.5 align-top leading-relaxed"
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  disabled={previewIdx <= 0}
                  onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Trước</span>
                </button>
                <span className="font-mono text-xs font-bold text-slate-600">
                  Slide {previewIdx + 1}/{previewDeck.slides.length}
                </span>
                <button
                  type="button"
                  disabled={previewIdx >= previewDeck.slides.length - 1}
                  onClick={() =>
                    setPreviewIdx((i) =>
                      Math.min(previewDeck.slides.length - 1, i + 1)
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40"
                >
                  <span>Sau</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : previewWb && previewWb.sheets[previewIdx] ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {previewWb.sheets.map((sh) => (
                  <button
                    key={sh.index}
                    type="button"
                    onClick={() => setPreviewIdx(sh.index)}
                    className={`rounded-lg border px-3 py-1 text-xs font-bold ${
                      sh.index === previewIdx
                        ? "border-emerald-600 bg-emerald-700 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    {sh.name}
                  </button>
                ))}
              </div>
              <div className="max-h-[300px] overflow-auto rounded-xl border border-slate-200">
                <table className="w-max min-w-full border-collapse text-xs">
                  <tbody>
                    {previewWb.sheets[previewIdx].rows.slice(0, 30).map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={rIdx % 2 === 0 ? "bg-white" : "bg-slate-50/70"}
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="border border-slate-200 px-2.5 py-1.5"
                          >
                            {cell?.v ?? ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      )}

      {/* 5 thẻ tổng quan */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Users className="h-3.5 w-3.5" />
            <span>Tổng sinh viên</span>
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {students.length}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <Eye className="h-3.5 w-3.5" />
            <span>Đã xem</span>
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-800 tabular-nums">
            {viewedRows.length}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
          <div className="text-xs font-semibold text-amber-800">Chưa xem</div>
          <div className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">
            {students.length - viewedRows.length}
          </div>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
            <Trophy className="h-3.5 w-3.5" />
            <span>Xem nhiều nhất</span>
          </div>
          <div className="mt-1 truncate text-sm font-bold text-blue-950">
            {mostViewed ? `${mostViewed.fullName}` : "Chưa có"}
          </div>
          <div className="text-[11px] text-blue-700">
            {mostViewed ? `${mostViewed.viewCount} lần xem` : "—"}
          </div>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
            <Clock className="h-3.5 w-3.5" />
            <span>Xem lâu nhất</span>
          </div>
          <div className="mt-1 truncate text-sm font-bold text-indigo-950">
            {longestViewed ? `${longestViewed.fullName}` : "Chưa có"}
          </div>
          <div className="text-[11px] text-indigo-700">
            {longestViewed
              ? formatWatchDuration(longestViewed.totalDurationSeconds)
              : "—"}
          </div>
        </div>
      </div>

      {/* Form chỉnh sửa cài đặt & trạng thái Nháp/Xuất bản/Đóng */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Cài đặt hiển thị, trạng thái &amp; giới hạn xem
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  val: "PUBLISHED" as const,
                  label: "Xuất bản",
                  icon: <Globe className="h-3.5 w-3.5" />,
                  activeCls: "bg-emerald-700 text-white border-emerald-700",
                },
                {
                  val: "DRAFT" as const,
                  label: "Nháp",
                  icon: <EyeOff className="h-3.5 w-3.5" />,
                  activeCls: "bg-amber-600 text-white border-amber-600",
                },
                {
                  val: "CLOSED" as const,
                  label: "Đóng",
                  icon: <Lock className="h-3.5 w-3.5" />,
                  activeCls: "bg-slate-700 text-white border-slate-700",
                },
              ] as const
            ).map((st) => (
              <button
                key={st.val}
                type="button"
                data-testid={`teacher-status-btn-${st.val}`}
                onClick={() => setStatus(st.val)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                  status === st.val
                    ? st.activeCls
                    : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                }`}
              >
                {st.icon}
                <span>{st.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Tên bài
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Lớp học phần
            </label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Chương / Mục
            </label>
            <input
              type="text"
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Thứ tự hiển thị
            </label>
            <input
              type="number"
              min={0}
              max={9999}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Mô tả ngắn
            </label>
            <input
              type="text"
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Giới hạn lượt xem (trống = KGH)
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              value={maxViews}
              onChange={(e) => setMaxViews(e.target.value)}
              placeholder="Không giới hạn"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Thời lượng/lần (phút)
            </label>
            <input
              type="number"
              min={1}
              max={480}
              value={maxViewDurationMinutes}
              onChange={(e) => setMaxViewDurationMinutes(e.target.value)}
              placeholder="Không giới hạn"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={deleting}
            data-testid="teacher-resource-delete-btn"
            onClick={() => setDeleteConfirmOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Xóa bài</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            data-testid="teacher-resource-save-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>Lưu thay đổi</span>
          </button>
        </div>
      </form>

      {/* Modal xác nhận xóa rõ ràng */}
      {deleteConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => !deleting && setDeleteConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  Xác nhận xóa bài giảng?
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Bài <strong>{resource.title}</strong> sẽ bị ẩn khỏi lớp{" "}
                  <strong>{resource.classCode}</strong>. File gốc trên Google Drive
                  vẫn được giữ an toàn, không tự xóa.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteConfirmOpen(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                data-testid="teacher-resource-confirm-delete"
                onClick={() => void confirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Xác nhận xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bảng chi tiết sinh viên */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            Chi tiết lượt xem sinh viên ({filteredStudents.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên hoặc MSV..."
                className="rounded-xl border border-slate-300 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-blue-600"
              />
            </div>
            <select
              value={viewFilter}
              onChange={(e) => setViewFilter(e.target.value as "ALL" | "VIEWED" | "UNVIEWED")}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="ALL">Tất cả</option>
              <option value="VIEWED">Đã xem</option>
              <option value="UNVIEWED">Chưa xem</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as "UNVIEWED_FIRST" | "MOST_VIEWED" | "LONGEST" | "RECENT"
                )
              }
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="UNVIEWED_FIRST">Chưa xem trước</option>
              <option value="MOST_VIEWED">Xem nhiều nhất</option>
              <option value="LONGEST">Xem lâu nhất</option>
              <option value="RECENT">Gần nhất</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">MSV</th>
                <th className="px-3 py-2.5">Họ tên</th>
                <th className="px-3 py-2.5">Trạng thái</th>
                <th className="px-3 py-2.5">Số lần xem</th>
                <th className="px-3 py-2.5">Tổng thời gian</th>
                <th className="px-3 py-2.5">Xem đến ({unitLabel})</th>
                <th className="px-3 py-2.5">Lần xem gần nhất</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((s) => (
                <tr key={s.studentId} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono font-semibold text-slate-800">
                    {s.username}
                  </td>
                  <td className="px-3 py-2.5 font-medium text-slate-900">
                    {s.fullName}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        s.viewed
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {s.viewed ? "Đã xem" : "Chưa xem"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-semibold tabular-nums">
                    {s.viewCount}
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700">
                    {s.viewed ? formatWatchDuration(s.totalDurationSeconds) : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {s.viewed
                      ? s.lastItemLabel ||
                        `${unitLabel} ${s.maxItemReached + 1}/${resource.renderedItemCount}`
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-500">
                    {s.lastViewedAt
                      ? new Date(s.lastViewedAt).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })
                      : "—"}
                  </td>
                </tr>
              ))}
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                    Không có sinh viên nào khớp bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
