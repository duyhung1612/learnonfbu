"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileUp,
  Presentation,
  Search,
} from "lucide-react";
import {
  getLearningResourceStatusLabel,
  type LearningResourceKindValue,
  type LearningResourceStatusValue,
} from "@/lib/learning-resources/types";

export interface TeacherResourceListItem {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  totalStudents: number;
  viewedStudents: number;
  kind: LearningResourceKindValue;
  title: string;
  chapter: string | null;
  sortOrder: number;
  status: LearningResourceStatusValue;
  isOpen: boolean;
  publishedAt: string | null;
  maxViews: number | null;
  maxViewDurationMinutes: number | null;
  sourceFileName: string;
  renderedItemCount: number;
  createdAt: string;
}

export function TeacherResourcesListClient({
  resources,
  classes,
}: {
  resources: TeacherResourceListItem[];
  classes: Array<{ id: string; code: string; name: string }>;
}) {
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [kindFilter, setKindFilter] = useState<"" | LearningResourceKindValue>("");
  const [statusFilter, setStatusFilter] = useState<"" | LearningResourceStatusValue>("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((r) => {
      if (classFilter && r.classId !== classFilter) return false;
      if (kindFilter && r.kind !== kindFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.title} ${r.chapter || ""} ${r.classCode} ${r.sourceFileName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classFilter, kindFilter, resources, search, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên bài, chương, lớp..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-600"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-600"
          >
            <option value="">Tất cả lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>

          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as "" | LearningResourceKindValue)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-600"
          >
            <option value="">Mọi loại file</option>
            <option value="PPTX_LECTURE">Bài giảng PowerPoint</option>
            <option value="XLSX_PRACTICE">Bài thực hành Excel</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "" | LearningResourceStatusValue)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-600"
          >
            <option value="">Mọi trạng thái</option>
            <option value="PUBLISHED">Đang xuất bản</option>
            <option value="DRAFT">Bản nháp</option>
            <option value="CLOSED">Đang đóng</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/teacher/upload?type=pptx"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Đăng PowerPoint</span>
          </Link>
          <Link
            href="/teacher/upload?type=xlsx"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Đăng Excel</span>
          </Link>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Chưa có bài giảng PowerPoint hoặc bài thực hành Excel nào khớp bộ lọc.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((r) => {
            const isPptx = r.kind === "PPTX_LECTURE";
            const unit = isPptx ? "slide" : "sheet";
            const unviewed = Math.max(0, r.totalStudents - r.viewedStudents);
            const statusCls =
              r.status === "PUBLISHED"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : r.status === "DRAFT"
                ? "bg-amber-50 text-amber-800 border border-amber-200"
                : "bg-slate-200 text-slate-700";

            return (
              <div
                key={r.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isPptx
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {isPptx ? (
                          <Presentation className="h-3 w-3" />
                        ) : (
                          <FileSpreadsheet className="h-3 w-3" />
                        )}
                        <span>{isPptx ? "PowerPoint" : "Excel"}</span>
                      </span>
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-800">
                        {r.classCode}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusCls}`}
                      >
                        {getLearningResourceStatusLabel(r.status)}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      #{r.sortOrder}
                    </span>
                  </div>

                  <div>
                    <h3 className="break-words text-base font-bold text-slate-900">
                      {r.title}
                    </h3>
                    <p className="mt-0.5 break-all text-xs text-slate-500">
                      {r.chapter ? `${r.chapter} · ` : ""}
                      {r.renderedItemCount} {unit} · File: {r.sourceFileName}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                      Đã xem: {r.viewedStudents}/{r.totalStudents} SV
                    </span>
                    <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                      Chưa xem: {unviewed} SV
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-600">
                      Lượt xem: {r.maxViews ?? "Không giới hạn"}
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-600">
                      Thời lượng: {r.maxViewDurationMinutes ? `${r.maxViewDurationMinutes}p/lần` : "Không giới hạn"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <a
                    href={`/api/files/learning-resources/${r.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Tải file gốc</span>
                  </a>
                  <Link
                    href={`/teacher/resources/${r.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    <span>Thống kê &amp; Cài đặt</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
