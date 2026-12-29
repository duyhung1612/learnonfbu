"use client";

import { useMemo, useState } from "react";
import { Filter, Search, X } from "lucide-react";
import type { RevealModeKey } from "@/lib/exam-meta";
import type { QuestionKind } from "@/lib/parsers/types";
import type { NormalizedStudentExamItem } from "@/lib/student-exams-data";
import {
  SKILL_NAV_META,
  doesExamMatchUnitKey,
  formatUnitKeyLabel,
} from "@/lib/student-skill-nav";
import { AnimatedSelect } from "./AnimatedSelect";
import { StudentExamCard } from "./StudentExamCard";
import { StaggerCard } from "./MotionPrimitives";

type StatusFilter = "ALL" | "DO_NOW" | "UNCOMPLETED" | "UPCOMING" | "DONE";

export function StudentExamsCatalogClient({
  exams,
  classes = [],
  selectedClassId = "ALL",
  onSelectClassId,
  skillFilter = null,
  onClearSkillFilter,
  unitFilter = null,
  onClearUnitFilter,
  activeLanguageLabel = null,
  onClearLanguageFilter,
}: {
  exams: NormalizedStudentExamItem[];
  classes?: Array<{ classId: string; code: string; name: string }>;
  selectedClassId?: string;
  onSelectClassId?: (classId: string) => void;
  skillFilter?: QuestionKind | null;
  onClearSkillFilter?: () => void;
  unitFilter?: string | null;
  onClearUnitFilter?: () => void;
  activeLanguageLabel?: string | null;
  onClearLanguageFilter?: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [revealFilter, setRevealFilter] = useState<"ALL" | RevealModeKey>(
    "ALL"
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return exams.filter((item) => {
      if (skillFilter) {
        const hasSkillCount = (item.questionCountsByType?.[skillFilter] ?? 0) > 0;
        const hasSkillSection =
          item.questionCount > 0 && item.sectionTypes.includes(skillFilter);
        if (!hasSkillCount && !hasSkillSection) return false;
      }
      if (unitFilter && !doesExamMatchUnitKey(item, unitFilter)) {
        return false;
      }
      if (revealFilter !== "ALL" && item.revealMode !== revealFilter) {
        return false;
      }
      if (
        statusFilter === "DO_NOW" &&
        item.todoBucket !== "DO_NOW" &&
        item.todoBucket !== "IN_PROGRESS"
      ) {
        return false;
      }
      if (statusFilter === "UNCOMPLETED" && item.submittedCount > 0) {
        return false;
      }
      if (statusFilter === "UPCOMING" && item.todoBucket !== "UPCOMING") {
        return false;
      }
      if (statusFilter === "DONE" && item.submittedCount === 0) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.shareCode} ${item.subject} ${
          item.language
        } ${item.classLabels.map((c) => `${c.code} ${c.name}`).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [exams, revealFilter, searchQuery, skillFilter, statusFilter, unitFilter]);

  const groups: Array<{
    key: "OPEN" | "UPCOMING" | "COMPLETED" | "CLOSED";
    title: string;
    emptyText: string;
  }> = [
    {
      key: "OPEN",
      title: "Bài đang mở",
      emptyText: "Hiện không có bài kiểm tra nào khớp bộ lọc đang mở.",
    },
    {
      key: "UPCOMING",
      title: "Bài sắp mở",
      emptyText: "Không có bài sắp mở.",
    },
    {
      key: "COMPLETED",
      title: "Bài đã hoàn thành / hết lượt hôm nay",
      emptyText: "Bạn chưa hoàn thành bài nào.",
    },
    {
      key: "CLOSED",
      title: "Bài đã đóng",
      emptyText: "Không có bài đã đóng.",
    },
  ];

  const hasClassFilter = selectedClassId !== "ALL";
  const hasToolbarFilter =
    hasClassFilter ||
    revealFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    Boolean(searchQuery.trim());

  const isFiltered =
    hasToolbarFilter ||
    Boolean(skillFilter) ||
    Boolean(unitFilter) ||
    Boolean(activeLanguageLabel);

  function resetToolbarFilters() {
    setSearchQuery("");
    setRevealFilter("ALL");
    setStatusFilter("ALL");
    if (hasClassFilter && onSelectClassId) {
      onSelectClassId("ALL");
    }
  }

  return (
    <div className="space-y-6">
      {/* Thanh tìm kiếm & lọc theo lớp / chế độ đáp án / tiến độ */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:px-4 shadow-xs">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-3">
          <div className="flex items-center justify-between gap-2 lg:shrink-0">
            <div className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-bold text-slate-700">
              <Filter className="h-4 w-4 shrink-0 text-blue-600" />
              <span>Bộ lọc bài kiểm tra</span>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-extrabold text-blue-700 tabular-nums">
                {filtered.length} bài
              </span>
            </div>

            {hasToolbarFilter && (
              <button
                type="button"
                onClick={resetToolbarFilters}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100 lg:hidden"
              >
                <X className="h-3 w-3" />
                <span>Xóa lọc</span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:flex-1 lg:justify-end">
            <div className="relative w-full sm:flex-1 sm:min-w-[180px] lg:max-w-[240px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên bài, mã bài, lớp, môn..."
                className="h-[36px] w-full rounded-xl border border-slate-300 bg-white py-1.5 pl-8 pr-8 text-xs outline-none focus:border-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {classes.length > 0 && onSelectClassId && (
              <AnimatedSelect
                ariaLabel="Lọc theo lớp học phần"
                size="sm"
                value={selectedClassId}
                onChange={onSelectClassId}
                className="w-full sm:w-auto sm:min-w-[170px]"
                buttonClassName="h-[36px] min-h-[36px] py-1"
                options={[
                  { value: "ALL", label: "Lớp: Tất cả" },
                  ...classes.map((c) => ({
                    value: c.classId,
                    label: `${c.code} — ${c.name}`,
                  })),
                ]}
              />
            )}

            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
              <AnimatedSelect
                ariaLabel="Lọc theo chế độ bài"
                size="sm"
                value={revealFilter}
                onChange={(v) => setRevealFilter(v as "ALL" | RevealModeKey)}
                className="w-full sm:w-auto sm:min-w-[156px]"
                buttonClassName="h-[36px] min-h-[36px] py-1"
                options={[
                  { value: "ALL", label: "Chế độ: Tất cả" },
                  { value: "EXAM_AFTER_SUBMIT", label: "Chế độ: Bài kiểm tra" },
                  { value: "PRACTICE_IMMEDIATE", label: "Chế độ: Ôn tập" },
                  { value: "EXAM_AFTER_CLOSE", label: "Chế độ: Kiểm tra chặt" },
                ]}
              />
              <AnimatedSelect
                ariaLabel="Lọc theo tình trạng"
                size="sm"
                value={statusFilter}
                onChange={(v) => setStatusFilter(v as StatusFilter)}
                className="w-full sm:w-auto sm:min-w-[162px]"
                buttonClassName="h-[36px] min-h-[36px] py-1"
                options={[
                  { value: "ALL", label: "Tình trạng: Tất cả" },
                  { value: "DO_NOW", label: "Tình trạng: Phải làm ngay" },
                  { value: "UNCOMPLETED", label: "Tình trạng: Chưa làm" },
                  { value: "UPCOMING", label: "Tình trạng: Sắp làm" },
                  { value: "DONE", label: "Tình trạng: Đã làm" },
                ]}
              />
            </div>

            {hasToolbarFilter && (
              <button
                type="button"
                onClick={resetToolbarFilters}
                className="hidden h-[36px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
                <span>Xóa lọc</span>
              </button>
            )}
          </div>
        </div>

        {(skillFilter || unitFilter) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-xs">
            <span className="font-semibold text-slate-500">Đang lọc theo:</span>
            {skillFilter && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 ring-1 ring-blue-200">
                <span>Phần: {SKILL_NAV_META[skillFilter].label}</span>
                {onClearSkillFilter && (
                  <button
                    type="button"
                    onClick={onClearSkillFilter}
                    aria-label="Bỏ lọc phần kỹ năng"
                    className="rounded-full p-0.5 hover:bg-blue-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            )}
            {unitFilter && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                <span>{formatUnitKeyLabel(unitFilter, exams)}</span>
                {onClearUnitFilter && (
                  <button
                    type="button"
                    onClick={onClearUnitFilter}
                    aria-label="Bỏ lọc Unit"
                    className="rounded-full p-0.5 hover:bg-indigo-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            )}
          </div>
        )}
      </div>

      {groups.map((grp) => {
        const items = filtered.filter((item) => item.group === grp.key);
        if (grp.key !== "OPEN" && items.length === 0) return null;
        if (grp.key === "OPEN" && isFiltered && items.length === 0 && filtered.length > 0) {
          return null;
        }

        return (
          <section key={grp.key} className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">
              {grp.title} ({items.length})
            </h2>

            {items.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 space-y-2.5">
                <p>{grp.emptyText}</p>
                {isFiltered && (
                  <button
                    type="button"
                    onClick={() => {
                      resetToolbarFilters();
                      onClearSkillFilter?.();
                      onClearUnitFilter?.();
                      onClearLanguageFilter?.();
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Xóa tất cả bộ lọc</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:gap-5">
                {items.map((exam, idx) => (
                  <StaggerCard key={exam.id} index={idx}>
                    <StudentExamCard exam={exam} />
                  </StaggerCard>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
