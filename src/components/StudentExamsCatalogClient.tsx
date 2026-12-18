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
import { StudentExamCard } from "./StudentExamCard";
import { StaggerCard } from "./MotionPrimitives";

type StatusFilter = "ALL" | "DO_NOW" | "UNCOMPLETED" | "UPCOMING" | "DONE";

export function StudentExamsCatalogClient({
  exams,
  skillFilter = null,
  onClearSkillFilter,
  unitFilter = null,
  onClearUnitFilter,
}: {
  exams: NormalizedStudentExamItem[];
  skillFilter?: QuestionKind | null;
  onClearSkillFilter?: () => void;
  unitFilter?: string | null;
  onClearUnitFilter?: () => void;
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

  const isFiltered =
    Boolean(skillFilter) ||
    Boolean(unitFilter) ||
    Boolean(searchQuery.trim()) ||
    revealFilter !== "ALL" ||
    statusFilter !== "ALL";

  return (
    <div className="space-y-6">
      {/* Thanh tìm kiếm & lọc theo chế độ đáp án / tiến độ */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <Filter className="h-4 w-4 text-blue-600" />
              <span>Bộ lọc bài kiểm tra ({filtered.length} bài)</span>
            </span>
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

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên bài, mã bài, lớp, môn..."
              className="w-full rounded-xl border border-slate-300 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">Chế độ bài:</span>
          {(
            [
              { key: "ALL", label: "Tất cả" },
              { key: "EXAM_AFTER_SUBMIT", label: "Bài kiểm tra" },
              { key: "PRACTICE_IMMEDIATE", label: "Ôn tập" },
              { key: "EXAM_AFTER_CLOSE", label: "Kiểm tra chặt" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setRevealFilter(tab.key)}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                revealFilter === tab.key
                  ? "bg-blue-700 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}

          <span className="mx-1 text-slate-300">|</span>
          <span className="font-semibold text-slate-500">Tình trạng:</span>
          {(
            [
              { key: "ALL", label: "Tất cả" },
              { key: "DO_NOW", label: "Phải làm ngay" },
              { key: "UNCOMPLETED", label: "Chưa làm" },
              { key: "UPCOMING", label: "Sắp làm" },
              { key: "DONE", label: "Đã làm" },
            ] as const
          ).map((st) => (
            <button
              key={st.key}
              type="button"
              onClick={() => setStatusFilter(st.key)}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                statusFilter === st.key
                  ? "bg-emerald-700 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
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
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                {grp.emptyText}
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
