"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  Layers,
  Loader2,
  Sparkles,
} from "lucide-react";
import type { WebValidationReport } from "@/lib/parsers/classified-normalizer";
import {
  IMPORT_CATEGORY_OPTIONS,
  ImportCategory,
  inferImportCategory,
  mapImportCategoryToQuestionType,
  ParsedQuestion,
} from "@/lib/parsers/types";

interface AppliedRangeChip {
  id: string;
  from: number;
  to: number;
  category: ImportCategory;
}

const PAGE_SIZE = 50;

function getCategoryMeta(cat: ImportCategory) {
  return (
    IMPORT_CATEGORY_OPTIONS.find((o) => o.value === cat) ||
    IMPORT_CATEGORY_OPTIONS[0]
  );
}

function applyCategoryToQuestion(
  q: ParsedQuestion,
  category: ImportCategory
): ParsedQuestion {
  const { questionType, defaultEssaySubtype } =
    mapImportCategoryToQuestionType(category);
  const next: ParsedQuestion = {
    ...q,
    importCategory: category,
    questionType,
  };
  if (questionType === "ESSAY") {
    next.essaySubtype = q.essaySubtype || defaultEssaySubtype || "EN_TO_VI";
  }
  return next;
}

export function Step2ReviewAndClassifyPanel(props: {
  fileName: string;
  fileType: string;
  questions: ParsedQuestion[];
  warnings: string[];
  normalizing: boolean;
  step2Validated: boolean;
  validationReport: WebValidationReport | null;
  onQuestionsChange: (
    next: ParsedQuestion[],
    invalidateValidation?: boolean
  ) => void;
  onBackToStep1: () => void;
  onRunAiNormalizeAndValidate: () => void;
  onProceedToStep3: () => void;
}) {
  const total = props.questions.length;
  const [rangeFrom, setRangeFrom] = useState<string>("1");
  const [rangeTo, setRangeTo] = useState<string>(
    String(Math.min(100, Math.max(1, total)))
  );
  const [rangeCategory, setRangeCategory] =
    useState<ImportCategory>("MULTIPLE_CHOICE");
  const [appliedRanges, setAppliedRanges] = useState<AppliedRangeChip[]>([]);

  const [activeFilter, setActiveFilter] = useState<
    "ALL" | "ERRORS" | "UNCERTAIN" | ImportCategory
  >("ALL");
  const [selectedSet, setSelectedSet] = useState<Set<number>>(new Set());
  const [lastClickedIdx, setLastClickedIdx] = useState<number | null>(null);
  const [page, setPage] = useState<number>(1);
  const [showAllRows, setShowAllRows] = useState<boolean>(false);
  const [expandedSnippetIdx, setExpandedSnippetIdx] = useState<number | null>(
    null
  );

  const normalizedCategories = useMemo(
    () => props.questions.map((q) => inferImportCategory(q)),
    [props.questions]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<ImportCategory, number>();
    for (const opt of IMPORT_CATEGORY_OPTIONS) counts.set(opt.value, 0);
    for (const cat of normalizedCategories) {
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return counts;
  }, [normalizedCategories]);

  const errorCount = useMemo(
    () => props.questions.filter((q) => q.errors.length > 0).length,
    [props.questions]
  );

  const uncertainCount = useMemo(
    () => props.questions.filter((q) => q.aiUncertain || q.errors.length > 0).length,
    [props.questions]
  );

  const filteredRows = useMemo(() => {
    return props.questions
      .map((q, idx) => ({
        q,
        idx,
        num: idx + 1,
        cat: normalizedCategories[idx],
      }))
      .filter((item) => {
        if (activeFilter === "ERRORS") return item.q.errors.length > 0;
        if (activeFilter === "UNCERTAIN") {
          return Boolean(item.q.aiUncertain) || item.q.errors.length > 0;
        }
        if (activeFilter !== "ALL") return item.cat === activeFilter;
        return true;
      });
  }, [props.questions, normalizedCategories, activeFilter]);

  const totalPages = showAllRows
    ? 1
    : Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = showAllRows
    ? filteredRows
    : filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function parseRangeBounds(): { from: number; to: number } | null {
    const f = Number.parseInt(rangeFrom, 10);
    const t = Number.parseInt(rangeTo, 10);
    if (!Number.isFinite(f) || !Number.isFinite(t)) return null;
    const clampedFrom = Math.max(1, Math.min(total, f));
    const clampedTo = Math.max(1, Math.min(total, t));
    if (clampedFrom > clampedTo) return null;
    return { from: clampedFrom, to: clampedTo };
  }

  function handleApplyRange() {
    if (props.normalizing || total === 0) return;
    const bounds = parseRangeBounds();
    if (!bounds) return;

    const next = props.questions.map((q, idx) => {
      const qNum = idx + 1;
      if (qNum >= bounds.from && qNum <= bounds.to) {
        return applyCategoryToQuestion(q, rangeCategory);
      }
      return q;
    });

    props.onQuestionsChange(next, true);
    setAppliedRanges((prev) => [
      ...prev.filter(
        (r) => !(r.from === bounds.from && r.to === bounds.to)
      ),
      {
        id: `${bounds.from}-${bounds.to}-${Date.now()}`,
        from: bounds.from,
        to: bounds.to,
        category: rangeCategory,
      },
    ]);

    if (bounds.to < total) {
      const nextFrom = bounds.to + 1;
      const nextTo = Math.min(total, bounds.to + 50);
      setRangeFrom(String(nextFrom));
      setRangeTo(String(nextTo));
    }
  }

  function handleSelectRangeCheckboxes() {
    const bounds = parseRangeBounds();
    if (!bounds) return;
    const next = new Set(selectedSet);
    for (let qNum = bounds.from; qNum <= bounds.to; qNum++) {
      next.add(qNum - 1);
    }
    setSelectedSet(next);
  }

  function handleToggleRowCheckbox(idx: number, shiftKey: boolean) {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIdx !== null) {
        const start = Math.min(lastClickedIdx, idx);
        const end = Math.max(lastClickedIdx, idx);
        const targetState = !prev.has(idx);
        for (let i = start; i <= end; i++) {
          if (targetState) next.add(i);
          else next.delete(i);
        }
      } else if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
    setLastClickedIdx(idx);
  }

  function handleBulkChangeSelected(category: ImportCategory) {
    if (props.normalizing || selectedSet.size === 0) return;
    const next = props.questions.map((q, idx) =>
      selectedSet.has(idx) ? applyCategoryToQuestion(q, category) : q
    );
    props.onQuestionsChange(next, true);
    setSelectedSet(new Set());
  }

  function handleSingleCategoryChange(idx: number, category: ImportCategory) {
    if (props.normalizing) return;
    const next = props.questions.map((q, i) =>
      i === idx ? applyCategoryToQuestion(q, category) : q
    );
    props.onQuestionsChange(next, true);
  }

  const parsedBounds = parseRangeBounds();
  const isRangeValid = Boolean(parsedBounds);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Bước 2: Duyệt phần, phân loại câu &amp; AI kiểm tra dữ liệu đầu vào
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            File đang duyệt:{" "}
            <strong className="text-slate-900">{props.fileName}</strong> (
            {total} câu hỏi trích xuất sơ bộ). Hãy rà soát hoặc áp dụng nhanh
            theo khoảng câu phần nào là <strong>Trắc nghiệm</strong>,{" "}
            <strong>Bài đọc</strong>, <strong>Nghe</strong>,{" "}
            <strong>Tự luận</strong>, <strong>Nối</strong> — sau đó bấm{" "}
            <strong className="text-blue-700">
              AI chuẩn hóa &amp; Kiểm tra dữ liệu web
            </strong>
            .
          </p>
        </div>

        <button
          type="button"
          disabled={props.normalizing}
          onClick={props.onBackToStep1}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Đổi file ở Bước 1
        </button>
      </div>

      {/* Category Summary Filter Strip */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700">
          <Filter className="h-3.5 w-3.5 text-blue-700" />
          <span>Thống kê phân loại các phần (bấm để lọc nhanh):</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveFilter("ALL");
              setPage(1);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              activeFilter === "ALL"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            Tất cả ({total})
          </button>
          {IMPORT_CATEGORY_OPTIONS.map((opt) => {
            const cnt = categoryCounts.get(opt.value) || 0;
            const active = activeFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setActiveFilter(opt.value);
                  setPage(1);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "ring-2 ring-blue-500 border-blue-600 bg-white text-blue-900"
                    : `${opt.badgeCls} hover:opacity-90`
                }`}
              >
                {opt.shortLabel}: {cnt}
              </button>
            );
          })}
          {uncertainCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveFilter("UNCERTAIN");
                setPage(1);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                activeFilter === "UNCERTAIN"
                  ? "border-amber-700 bg-amber-600 text-white"
                  : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
              }`}
            >
              Cần giáo viên xem kỹ ({uncertainCount})
            </button>
          )}
          {props.step2Validated && errorCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveFilter("ERRORS");
                setPage(1);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                activeFilter === "ERRORS"
                  ? "border-red-700 bg-red-700 text-white"
                  : "border-red-300 bg-red-50 text-red-800 hover:bg-red-100"
              }`}
            >
              Chưa đạt chuẩn ({errorCount})
            </button>
          )}
        </div>
      </div>

      {/* Bulk Range Assign Panel */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-blue-950">
            <Layers className="h-4 w-4 text-blue-700 shrink-0" />
            <span>
              Chọn nhanh loại câu theo khoảng số thứ tự (ví dụ: 1–100 Trắc
              nghiệm, 101–150 Tự luận...)
            </span>
          </div>
          <span className="text-[11px] font-medium text-blue-800">
            Tối đa {total} câu trong file này
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-[110px_110px_1fr_auto] items-end">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Từ câu
            </label>
            <input
              type="number"
              min={1}
              max={total || 1}
              disabled={props.normalizing}
              value={rangeFrom}
              onChange={(e) => setRangeFrom(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Đến câu
            </label>
            <input
              type="number"
              min={1}
              max={total || 1}
              disabled={props.normalizing}
              value={rangeTo}
              onChange={(e) => setRangeTo(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Phân loại phần / dạng bài
            </label>
            <div className="flex flex-wrap gap-1.5">
              {IMPORT_CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={props.normalizing}
                  onClick={() => setRangeCategory(opt.value)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    rangeCategory === opt.value
                      ? "border-blue-700 bg-blue-700 text-white shadow-xs"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!isRangeValid || props.normalizing}
              onClick={handleApplyRange}
              className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-800 disabled:opacity-50"
            >
              Áp dụng cho khoảng
            </button>
            <button
              type="button"
              disabled={!isRangeValid || props.normalizing}
              onClick={handleSelectRangeCheckboxes}
              className="rounded-xl border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
              title="Tích checkbox tất cả các câu trong khoảng này"
            >
              Tích chọn khoảng
            </button>
          </div>
        </div>

        {appliedRanges.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-semibold text-blue-900">
              Các khoảng vừa gán:
            </span>
            {appliedRanges.map((r) => {
              const meta = getCategoryMeta(r.category);
              return (
                <span
                  key={r.id}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeCls}`}
                >
                  Câu {r.from}–{r.to}: {meta.shortLabel}
                </span>
              );
            })}
            <button
              type="button"
              onClick={() => setAppliedRanges([])}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 ml-1"
            >
              (Ẩn ghi chú)
            </button>
          </div>
        )}
      </div>

      {/* Cảnh báo minh bạch (A9): luôn hiện mọi chỗ web/AI tự suy luận sửa định dạng hoặc dòng lạc */}
      {props.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
          <div className="flex items-center gap-1.5 font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Cảnh báo &amp; các chỗ hệ thống/AI đã tự suy luận sửa định dạng ({props.warnings.length}):
            </span>
          </div>
          <ul className="mt-1.5 list-disc pl-5 space-y-1">
            {props.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* AI Loading State Overlay */}
      {props.normalizing && (
        <div className="rounded-2xl border-2 border-indigo-300 bg-indigo-50 p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-700 shrink-0" />
            <div>
              <div className="text-sm font-bold text-indigo-950">
                Web đang tải — AI &amp; hệ thống đang chuẩn hóa đầu vào cho{" "}
                {total} câu theo phân loại đã duyệt...
              </div>
              <p className="mt-1 text-xs text-indigo-800">
                Đang đối chiếu bảng đáp án, tách lựa chọn, nhận diện dạng bài
                và kiểm tra hợp lệ từng câu theo yêu cầu nhập liệu của web. Vui
                lòng đợi giây lát...
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Validation & AI Result Card after AI run */}
      {!props.normalizing && props.step2Validated && props.validationReport && (
        <div
          className={`rounded-2xl border p-4 space-y-3 ${
            props.validationReport.readyForImport
              ? "border-emerald-300 bg-emerald-50/80"
              : "border-amber-300 bg-amber-50/80"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {props.validationReport.readyForImport ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-700 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-700 shrink-0" />
              )}
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {props.validationReport.readyForImport
                    ? `AI & Web đã kiểm tra xong: ${props.validationReport.validCount}/${props.validationReport.totalCount} câu đạt 100% chuẩn dữ liệu để import!`
                    : `AI & Web đã xử lý ${props.validationReport.totalCount} câu: ${props.validationReport.validCount} câu đạt chuẩn, ${props.validationReport.errorCount} câu cần sửa/bổ sung.`}
                </div>
                <ul className="mt-1.5 list-disc pl-4 text-xs text-slate-700 space-y-0.5">
                  {props.validationReport.checksSummary.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>

            <button
              type="button"
              onClick={props.onProceedToStep3}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-800"
            >
              <span>
                {props.validationReport.readyForImport
                  ? "Sang Bước 3: Xem chi tiết & Media"
                  : "Sang Bước 3 để sửa câu & gắn Media"}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Multi-select checkbox action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            disabled={props.normalizing}
            onClick={() => {
              const next = new Set(selectedSet);
              for (const row of visibleRows) next.add(row.idx);
              setSelectedSet(next);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
          >
            Chọn tất cả trang này ({visibleRows.length})
          </button>
          {selectedSet.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedSet(new Set())}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-100"
            >
              Bỏ chọn ({selectedSet.size})
            </button>
          )}
          <span className="text-[11px] text-slate-500">
            Mẹo: giữ <kbd className="rounded bg-slate-100 px-1">Shift</kbd> +
            click checkbox để chọn cả đoạn
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-600">
            Đang xem {visibleRows.length}/{filteredRows.length} câu
          </span>
          {filteredRows.length > PAGE_SIZE && (
            <button
              type="button"
              onClick={() => setShowAllRows((v) => !v)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-50"
            >
              {showAllRows ? `Thu gọn (${PAGE_SIZE}/trang)` : "Hiện tất cả"}
            </button>
          )}
        </div>
      </div>

      {selectedSet.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs">
          <span className="font-bold text-indigo-950">
            Đã tích {selectedSet.size} câu → Đổi hàng loạt sang phần:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {IMPORT_CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={props.normalizing}
                onClick={() => handleBulkChangeSelected(opt.value)}
                className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 font-semibold text-indigo-900 hover:bg-indigo-100"
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Question Review Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="divide-y divide-slate-100">
          {visibleRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Không có câu hỏi nào thuộc bộ lọc hiện tại.
            </div>
          ) : (
            visibleRows.map(({ q, idx, num, cat }) => {
              const catMeta = getCategoryMeta(cat);
              const isChecked = selectedSet.has(idx);
              const isExpanded = expandedSnippetIdx === idx;
              const previewText =
                q.content?.trim() ||
                (q.rawSnippet || "").split(/\r?\n/)[0] ||
                "(Chưa trích xuất nội dung câu hỏi)";

              const metaSummary =
                cat === "MATCHING"
                  ? `${q.matchingPairs?.length || 0} cặp nối`
                  : cat === "ESSAY" || cat === "WRITING"
                  ? q.essaySampleAnswer?.trim()
                    ? "Đã có đáp án mẫu"
                    : "Chưa có đáp án mẫu"
                  : cat === "READING"
                  ? `${q.choices.length} lựa chọn${
                      q.correctOption ? ` · Đáp án: ${q.correctOption}` : " · Chưa có đáp án"
                    }${q.readingPassage?.trim() ? " · Có đoạn văn bài đọc" : ""}`
                  : `${q.choices.length} lựa chọn${
                      q.correctOption ? ` · Đáp án: ${q.correctOption}` : " · Chưa có đáp án"
                    }`;

              return (
                <div
                  key={`step2-row-${num}`}
                  className={`p-3 sm:px-4 transition-colors ${
                    q.errors.length > 0 && props.step2Validated
                      ? "bg-red-50/40"
                      : isChecked
                      ? "bg-blue-50/40"
                      : "hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex flex-wrap items-start gap-3">
                    <label className="mt-1 flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={props.normalizing}
                        onChange={() => {}}
                        onClick={(e) => handleToggleRowCheckbox(idx, e.shiftKey)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                    </label>

                    <div className="flex items-center gap-1.5 min-w-[82px]">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                        Câu {num}
                      </span>
                    </div>

                    <div className="shrink-0">
                      <select
                        value={cat}
                        disabled={props.normalizing}
                        onChange={(e) =>
                          handleSingleCategoryChange(
                            idx,
                            e.target.value as ImportCategory
                          )
                        }
                        className={`rounded-lg border px-2.5 py-1 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500 ${catMeta.badgeCls}`}
                      >
                        {IMPORT_CATEGORY_OPTIONS.map((opt) => (
                          <option
                            key={opt.value}
                            value={opt.value}
                            className="bg-white text-slate-900"
                          >
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-medium text-slate-900 line-clamp-2">
                        {previewText}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>{metaSummary}</span>
                        {q.audioFileName && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 font-medium">
                            Audio file gốc: {q.audioFileName}
                          </span>
                        )}
                        {q.rawSnippet && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSnippetIdx(isExpanded ? null : idx)
                            }
                            className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3 w-3" /> Ẩn văn bản gốc
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3 w-3" /> Xem văn bản gốc
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      {props.step2Validated && q.errors.length > 0 && (
                        <div className="text-[11px] font-semibold text-red-700">
                          Lỗi chuẩn web: {q.errors[0]}
                        </div>
                      )}
                      {q.aiUncertain && q.aiUncertaintyReason && (
                        <div className="text-[11px] font-semibold text-amber-800">
                          Cần giáo viên xem kỹ: {q.aiUncertaintyReason}
                        </div>
                      )}
                      {q.aiChanges && q.aiChanges.length > 0 && (
                        <div className="text-[11px] text-indigo-700 space-y-0.5">
                          {q.aiChanges.map((chg, chIdx) => (
                            <div key={chIdx}>• Tự sửa định dạng: {chg}</div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 flex flex-col items-end gap-1">
                      {!props.step2Validated ? (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          Chờ AI kiểm tra
                        </span>
                      ) : q.errors.length === 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Đạt chuẩn web
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-800">
                          <AlertTriangle className="h-3 w-3" />
                          Chưa đạt ({q.errors.length})
                        </span>
                      )}
                      {q.aiUncertain && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                          <AlertTriangle className="h-3 w-3" />
                          Cần xem kỹ
                        </span>
                      )}
                    </div>
                  </div>

                  {isExpanded && q.rawSnippet && (
                    <pre className="mt-2 ml-8 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700">
                      {q.rawSnippet}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Pagination Bar if > PAGE_SIZE */}
      {!showAllRows && totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-600">
            Trang {safePage} / {totalPages}
          </span>
          <div className="flex flex-wrap gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => {
              const startQ = (pNum - 1) * PAGE_SIZE + 1;
              const endQ = Math.min(filteredRows.length, pNum * PAGE_SIZE);
              return (
                <button
                  key={pNum}
                  type="button"
                  onClick={() => setPage(pNum)}
                  className={`rounded-lg border px-2.5 py-1 font-semibold ${
                    safePage === pNum
                      ? "border-blue-700 bg-blue-700 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {startQ}–{endQ}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <div className="text-xs text-slate-600">
          {!props.step2Validated ? (
            <span>
              Sau khi duyệt xong phân loại các phần, bấm nút bên phải để AI
              chuẩn hóa đầu vào và web kiểm tra dữ liệu.
            </span>
          ) : (
            <span>
              Bạn vẫn có thể chỉnh lại khoảng câu bên trên rồi bấm chạy lại AI
              bất cứ lúc nào, hoặc chuyển sang Bước 3.
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={props.normalizing || total === 0}
            onClick={props.onRunAiNormalizeAndValidate}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-all duration-150 hover:bg-indigo-800 active:scale-[0.97] disabled:opacity-60"
          >
            {props.normalizing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>
              {props.normalizing
                ? "Đang tải AI & kiểm tra dữ liệu..."
                : props.step2Validated
                ? "Chạy lại AI chuẩn hóa & Kiểm tra web"
                : "Xác nhận phân loại → AI chuẩn hóa & Kiểm tra web"}
            </span>
          </button>

          {props.step2Validated && !props.normalizing && (
            <button
              type="button"
              onClick={props.onProceedToStep3}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
            >
              <span>Bước 3: Xem chi tiết, Ảnh &amp; Audio</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
