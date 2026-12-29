"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Presentation,
  Save,
  Search,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import {
  formatWatchDuration,
  type LearningResourceKindValue,
} from "@/lib/learning-resources/types";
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
  isOpen: boolean;
  maxViews: number | null;
  maxViewDurationMinutes: number | null;
  sourceFileName: string;
  renderedItemCount: number;
}

export function TeacherResourceStatsClient({
  initialResource,
  students,
}: {
  initialResource: ResourceStatsMeta;
  students: ResourceStatsStudentRow[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const isPptx = initialResource.kind === "PPTX_LECTURE";
  const unitLabel = isPptx ? "Slide" : "Sheet";

  const [resource, setResource] = useState(initialResource);
  const [title, setTitle] = useState(initialResource.title);
  const [chapter, setChapter] = useState(initialResource.chapter || "");
  const [sortOrder, setSortOrder] = useState(String(initialResource.sortOrder));
  const [isOpen, setIsOpen] = useState(initialResource.isOpen);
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
          sortOrder: Number(sortOrder) || 0,
          isOpen,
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
      setResource((prev) => ({ ...prev, ...data.resource }));
      showToast("Đã cập nhật cài đặt bài giảng / bài thực hành.", "ok");
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (deleting) return;
    if (!window.confirm(`Xác nhận xóa "${resource.title}"?`)) return;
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
      showToast("Đã xóa tài liệu.", "ok");
      router.push("/teacher/resources");
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
      setDeleting(false);
    }
  }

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
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{resource.title}</h1>
          <p className="text-xs text-slate-500">
            File gốc: <strong>{resource.sourceFileName}</strong> · {resource.renderedItemCount}{" "}
            {isPptx ? "slide" : "sheet"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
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

      {/* Form chỉnh sửa cài đặt */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Cài đặt hiển thị &amp; giới hạn xem
          </h2>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
            <input
              type="checkbox"
              checked={isOpen}
              onChange={(e) => setIsOpen(e.target.checked)}
              className="h-4 w-4 accent-blue-700"
            />
            <span>{isOpen ? "Đang mở cho sinh viên xem" : "Đang đóng xem"}</span>
          </label>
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
              Thời lượng/lần (phút, trống = KGH)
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2 text-xs">
            <label className="text-slate-600 font-semibold">Thứ tự:</label>
            <input
              type="number"
              min={0}
              max={9999}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa bài</span>
            </button>
            <button
              type="submit"
              disabled={saving}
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
        </div>
      </form>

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
