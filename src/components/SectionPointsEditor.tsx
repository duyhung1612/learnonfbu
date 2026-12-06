"use client";

import { RotateCcw } from "lucide-react";
import {
  buildDefaultSectionsForTypes,
  ExamSectionConfig,
  rebalanceSectionsTo10,
  SECTION_LABELS,
  SECTION_ORDER,
  sumSectionPoints,
} from "@/lib/exam-sections";
import { ParsedQuestion, QuestionKind } from "@/lib/parsers/types";

export function syncSectionsWithQuestions(
  questions: ParsedQuestion[],
  currentSections: ExamSectionConfig[]
): ExamSectionConfig[] {
  const presentTypes = SECTION_ORDER.filter((t) =>
    questions.some((q) => q.questionType === t)
  );
  if (presentTypes.length === 0) return [];

  const currentByType = new Map(currentSections.map((s) => [s.type, s]));
  const isSingleType = presentTypes.length === 1;
  const sameSet =
    presentTypes.length === currentSections.length &&
    presentTypes.every((t) => currentByType.has(t));

  if (sameSet) {
    return presentTypes.map((type, idx) => ({
      ...currentByType.get(type)!,
      orderIndex: idx + 1,
    }));
  }

  // Khi thay đổi tập phần trong bài, khởi tạo lại mặc định cân đối để tổng gợi ý = 10 hoặc 4/2/2/2
  const defaults = buildDefaultSectionsForTypes(presentTypes);
  if (isSingleType) {
    return defaults;
  }
  return defaults.map((def, idx) => ({
    ...def,
    orderIndex: idx + 1,
  }));
}

export function SectionPointsEditor(props: {
  questions: ParsedQuestion[];
  sections: ExamSectionConfig[];
  onChange: (next: ExamSectionConfig[]) => void;
  disabled?: boolean;
}) {
  const countByType = new Map<QuestionKind, number>();
  for (const q of props.questions) {
    countByType.set(
      q.questionType,
      (countByType.get(q.questionType) || 0) + 1
    );
  }

  const totalPoints = sumSectionPoints(props.sections);
  const isTotalValid = Math.abs(totalPoints - 10) <= 0.01;

  function handlePointChange(type: QuestionKind, raw: string) {
    const num = Number.parseFloat(raw);
    const val = Number.isFinite(num) ? Math.max(0, Math.min(10, num)) : 0;
    props.onChange(
      props.sections.map((s) => (s.type === type ? { ...s, points: val } : s))
    );
  }

  function handleTitleChange(type: QuestionKind, nextTitle: string) {
    props.onChange(
      props.sections.map((s) =>
        s.type === type ? { ...s, title: nextTitle } : s
      )
    );
  }

  function handleResetDefault() {
    props.onChange(
      rebalanceSectionsTo10(
        buildDefaultSectionsForTypes(props.sections.map((s) => s.type))
      )
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-blue-950">
        <div>
          <div className="font-bold">
            Phân bổ điểm theo từng phần (mặc định 4 phần: Trắc nghiệm 4đ · Tự luận 2đ · Nghe 2đ · Matching 2đ)
          </div>
          <p className="mt-0.5 text-blue-800">
            Bạn có thể tự nhập điểm từng phần bên dưới, miễn tổng điểm các phần đang có câu hỏi bằng đúng{" "}
            <strong>10 điểm</strong>.
          </p>
        </div>

        {!props.disabled && (
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-semibold text-blue-800 hover:bg-blue-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Chia tự động về 10đ</span>
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {props.sections.map((sec) => {
          const qCount = countByType.get(sec.type) || 0;
          const perQuestion =
            qCount > 0 ? Math.round((sec.points / qCount) * 100) / 100 : 0;
          return (
            <div
              key={sec.type}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  {SECTION_LABELS[sec.type]}
                </span>
                <span className="text-xs font-semibold text-blue-700">
                  {qCount} câu ({perQuestion}đ/câu)
                </span>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Tên hiển thị của phần
                </label>
                <input
                  type="text"
                  disabled={props.disabled}
                  value={sec.title}
                  onChange={(e) => handleTitleChange(sec.type, e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Điểm tối đa của phần này *
                </label>
                <input
                  type="number"
                  step="0.25"
                  min={0.25}
                  max={10}
                  disabled={props.disabled}
                  value={sec.points}
                  onChange={(e) => handlePointChange(sec.type, e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-blue-600 disabled:bg-slate-50"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-bold ${
          isTotalValid
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-red-200 bg-red-50 text-red-900"
        }`}
      >
        <span>Tổng điểm toàn bài:</span>
        <span>
          {totalPoints} / 10 điểm{" "}
          {isTotalValid
            ? "✓ Hợp lệ"
            : `(${totalPoints < 10 ? `còn thiếu ${(10 - totalPoints).toFixed(2)}đ` : `vượt quá ${(totalPoints - 10).toFixed(2)}đ`})`}
        </span>
      </div>
    </div>
  );
}
