"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Lock,
  Presentation,
  Search,
  User,
  X,
} from "lucide-react";
import {
  formatWatchDuration,
  type LearningResourceKindValue,
} from "@/lib/learning-resources/types";
import { prefetchRouteOnce } from "@/lib/route-prefetch";

export interface StudentResourceCatalogClass {
  id: string;
  code: string;
  name: string;
  teacherName: string | null;
}

export interface StudentResourceCatalogItem {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  teacherName: string;
  kind: LearningResourceKindValue;
  title: string;
  chapter: string | null;
  description: string | null;
  sortOrder: number;
  publishedAt: string;
  maxViews: number | null;
  maxViewDurationMinutes: number | null;
  renderedItemCount: number;
  myViewCount: number;
  myTotalDurationSeconds: number;
  myLastItemLabel: string | null;
  myLastViewedAt: string | null;
}

function formatViDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function StudentResourcesListClient({
  classes,
  resources,
  initialClassId,
  initialQuery = "",
}: {
  classes: StudentResourceCatalogClass[];
  resources: StudentResourceCatalogItem[];
  initialClassId?: string;
  initialQuery?: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState(initialQuery);
  const [selectedClassId, setSelectedClassId] = useState<string>(
    initialClassId && classes.some((c) => c.id === initialClassId)
      ? initialClassId
      : "ALL"
  );
  const [kindFilter, setKindFilter] = useState<"" | LearningResourceKindValue>("");

  const countByClass = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of resources) {
      map.set(r.classId, (map.get(r.classId) ?? 0) + 1);
    }
    return map;
  }, [resources]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((r) => {
      if (selectedClassId !== "ALL" && r.classId !== selectedClassId) {
        return false;
      }
      if (kindFilter && r.kind !== kindFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${r.title} ${r.chapter || ""} ${r.classCode} ${r.className} ${r.teacherName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [kindFilter, resources, search, selectedClassId]);

  // Chia nhóm bài giảng theo từng lớp
  const groupedByClass = useMemo(() => {
    const groupMap = new Map<
      string,
      {
        classId: string;
        classCode: string;
        className: string;
        items: StudentResourceCatalogItem[];
      }
    >();
    for (const r of filtered) {
      let group = groupMap.get(r.classId);
      if (!group) {
        group = {
          classId: r.classId,
          classCode: r.classCode,
          className: r.className,
          items: [],
        };
        groupMap.set(r.classId, group);
      }
      group.items.push(r);
    }
    return Array.from(groupMap.values());
  }, [filtered]);

  return (
    <div data-testid="student-resources-catalog" className="space-y-5">
      {/* Tiêu đề trang */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
            <BookOpen className="h-6 w-6 shrink-0 text-amber-600" />
            <span>Bài giảng &amp; Bài thực hành</span>
          </h1>
          <p className="text-xs text-slate-600 sm:text-sm">
            Chọn bài giảng PowerPoint hoặc bài thực hành Excel của lớp để mở xem trực tiếp trên web.
          </p>
        </div>
        <Link
          href="/student/classes"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
        >
          <GraduationCap className="h-4 w-4 text-blue-700" />
          <span>Vào không gian Lớp</span>
        </Link>
      </div>

      {/* Bộ lọc lớp + tìm kiếm (client-side 0 API call) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              data-testid="student-resources-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên bài giảng, chương hoặc mã lớp..."
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-8 text-xs outline-none focus:border-blue-600 sm:text-sm"
            />
            {search && (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {(
              [
                { val: "" as const, label: "Tất cả" },
                { val: "PPTX_LECTURE" as const, label: "PowerPoint" },
                { val: "XLSX_PRACTICE" as const, label: "Excel" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.val || "all"}
                type="button"
                onClick={() => setKindFilter(opt.val)}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  kindFilter === opt.val
                    ? "border-blue-700 bg-blue-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Chip chọn lớp */}
        {classes.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedClassId("ALL")}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                selectedClassId === "ALL"
                  ? "border-blue-700 bg-blue-700 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Tất cả lớp ({resources.length})
            </button>
            {classes.map((cls) => {
              const cnt = countByClass.get(cls.id) ?? 0;
              const active = selectedClassId === cls.id;
              return (
                <button
                  key={cls.id}
                  type="button"
                  data-testid={`student-resources-class-tab-${cls.code}`}
                  onClick={() => setSelectedClassId(cls.id)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "border-blue-700 bg-blue-700 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {cls.code} ({cnt})
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Danh sách bài giảng chia theo lớp */}
      {classes.length === 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center text-sm text-amber-900 space-y-2">
          <p className="font-bold">Bạn chưa tham gia lớp học phần nào đang mở.</p>
          <p className="text-xs">
            Khi được duyệt vào lớp, bài giảng PowerPoint và bài thực hành Excel của lớp sẽ hiển thị ngay tại đây.
          </p>
        </div>
      ) : groupedByClass.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 space-y-2">
          <p className="font-semibold text-slate-700">
            {resources.length === 0
              ? "Các lớp của bạn hiện chưa có bài giảng nào được xuất bản."
              : "Không tìm thấy bài giảng nào khớp từ khóa hoặc bộ lọc."}
          </p>
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setSelectedClassId("ALL");
                setKindFilter("");
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByClass.map((group) => (
            <section
              key={group.classId}
              data-testid={`student-resources-group-${group.classCode}`}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-blue-700 px-3 py-1 font-mono text-xs font-extrabold text-white">
                    {group.classCode}
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                    {group.className}
                  </h2>
                  <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                    {group.items.length} bài
                  </span>
                </div>
                <Link
                  href={`/student/classes?classId=${encodeURIComponent(group.classId)}`}
                  className="text-xs font-bold text-blue-700 hover:underline"
                >
                  Vào lớp {group.classCode} →
                </Link>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((res) => {
                  const isPptx = res.kind === "PPTX_LECTURE";
                  const unit = isPptx ? "slide" : "sheet";
                  const reachedLimit =
                    res.maxViews !== null && res.myViewCount >= res.maxViews;

                  return (
                    <Link
                      key={res.id}
                      href={`/student/resources/${res.id}`}
                      data-testid={`student-resource-link-${res.id}`}
                      onMouseEnter={() =>
                        prefetchRouteOnce(router, `/student/resources/${res.id}`)
                      }
                      onFocus={() =>
                        prefetchRouteOnce(router, `/student/resources/${res.id}`)
                      }
                      onTouchStart={() =>
                        prefetchRouteOnce(router, `/student/resources/${res.id}`)
                      }
                      className="group flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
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
                            {res.chapter && (
                              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-600">
                                {res.chapter}
                              </span>
                            )}
                          </div>
                          <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono font-bold text-slate-700">
                            {res.renderedItemCount} {unit}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <h3 className="break-words text-sm font-extrabold leading-snug text-slate-900 group-hover:text-blue-700 sm:text-[15px]">
                            {res.title}
                          </h3>
                          {res.description && (
                            <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                              {res.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <User className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[160px]">
                              {res.teacherName}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3 shrink-0" />
                            <span>{formatViDate(res.publishedAt)}</span>
                          </span>
                          {res.maxViewDurationMinutes !== null && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>{res.maxViewDurationMinutes}p/lần</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <div className="min-w-0 text-[11px] text-slate-500">
                          {res.myViewCount > 0 ? (
                            <span className="block truncate font-medium text-emerald-700">
                              Đã xem {res.myViewCount} lần
                              {res.myLastItemLabel
                                ? ` · ${res.myLastItemLabel}`
                                : res.myTotalDurationSeconds > 0
                                ? ` · ${formatWatchDuration(
                                    res.myTotalDurationSeconds
                                  )}`
                                : ""}
                            </span>
                          ) : (
                            <span>Chưa xem</span>
                          )}
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                            reachedLimit
                              ? "border border-rose-200 bg-rose-50 text-rose-700"
                              : isPptx
                              ? "bg-amber-600 text-white group-hover:bg-amber-700"
                              : "bg-emerald-700 text-white group-hover:bg-emerald-800"
                          }`}
                        >
                          {reachedLimit ? (
                            <>
                              <Lock className="h-3.5 w-3.5" />
                              <span>Hết lượt</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              <span>{res.myViewCount > 0 ? "Xem tiếp" : "Mở xem"}</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
