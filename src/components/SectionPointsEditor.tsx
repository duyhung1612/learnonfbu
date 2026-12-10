"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import {
  buildDefaultSectionsForTypes,
  buildSmartSectionTitle,
  DEFAULT_SECTION_POINTS,
  ExamSectionConfig,
  rebalanceSectionsTo10,
  SECTION_LABELS,
  SECTION_ORDER,
  sumSectionPoints,
} from "@/lib/exam-sections";
import { ParsedQuestion, QuestionKind } from "@/lib/parsers/types";

function formatPointsPerQuestion(sectionPoints: number, qCount: number): string {
  if (qCount <= 0) return "0";
  const exact = sectionPoints / qCount;
  return Number(exact.toFixed(4)).toString();
}

export function syncSectionsWithQuestions(
  questions: ParsedQuestion[],
  currentSections: ExamSectionConfig[]
): ExamSectionConfig[] {
  const presentTypes = SECTION_ORDER.filter((t) =>
    questions.some((q) => q.questionType === t)
  );
  if (presentTypes.length === 0) return [];

  const currentByType = new Map(currentSections.map((s) => [s.type, s]));
  if (currentSections.length === 0) {
    return rebalanceSectionsTo10(buildDefaultSectionsForTypes(presentTypes));
  }

  // Giữ nguyên điểm tùy chỉnh của các phần đang tồn tại (khắc phục T1 / R1.2); chỉ thêm phần mới hoặc bỏ phần đã xóa.
  if (presentTypes.length === 1) {
    const only = presentTypes[0];
    const existing = currentByType.get(only);
    return [
      {
        type: only,
        title: existing?.title || buildSmartSectionTitle(only, questions),
        instructions: existing?.instructions,
        orderIndex: 1,
        points: 10,
      },
    ];
  }

  const mapped = presentTypes.map((type, idx) => {
    const existing = currentByType.get(type);
    if (existing) {
      return {
        ...existing,
        orderIndex: idx + 1,
      };
    }
    return {
      type,
      title: buildSmartSectionTitle(type, questions),
      orderIndex: idx + 1,
      points: DEFAULT_SECTION_POINTS[type],
    };
  });

  const prevTypes = currentSections.map((s) => s.type);
  const structureChanged =
    prevTypes.length !== presentTypes.length ||
    presentTypes.some((t, idx) => prevTypes[idx] !== t);

  if (structureChanged && Math.abs(sumSectionPoints(mapped) - 10) > 0.001) {
    return rebalanceSectionsTo10(mapped);
  }
  return mapped;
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
  const isTotalValid = Math.abs(totalPoints - 10) <= 0.001;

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
          <div className="font-bold">Phân bổ điểm theo từng phần</div>
          {props.sections.length > 0 ? (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {props.sections.map((s) => (
                <span
                  key={s.type}
                  className="rounded-md border border-blue-200 bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-blue-900"
                >
                  {SECTION_LABELS[s.type].replace("Phần ", "")}: {s.points}đ
                </span>
              ))}
            </div>
          ) : (
            <div className="mt-0.5 text-blue-800">Chưa có phần nào</div>
          )}
          <p className="mt-1.5 text-blue-800">
            {props.sections.length === 0 ? (
              <>
                Bài hiện chưa có phần câu hỏi nào. Khi thêm câu hỏi, hệ thống sẽ
                tự động phân bổ đúng <strong>10 điểm</strong> cho các phần thực
                tế có trong bài.
              </>
            ) : props.sections.length === 1 ? (
              <>
                Bài hiện có <strong>1 phần</strong> (
                {SECTION_LABELS[props.sections[0].type].replace("Phần ", "")}:{" "}
                <strong>{props.sections[0].points}đ</strong>) — không bắt buộc
                đủ 5 phần. Tổng điểm phải đúng <strong>10 điểm</strong> (điểm
                thật tính theo tỷ lệ chính xác, không làm tròn mất phần lẻ).
              </>
            ) : props.sections.length < 5 ? (
              <>
                Bài hiện có <strong>{props.sections.length} phần</strong> (
                {props.sections
                  .map(
                    (s) =>
                      `${SECTION_LABELS[s.type].replace("Phần ", "")}: ${s.points}đ`
                  )
                  .join(" · ")}
                ) — chỉ tính điểm các phần thực tế có trong bài. Bạn có thể chỉnh
                điểm từng phần sao cho tổng đúng <strong>10 điểm</strong> (tính
                tỷ lệ chính xác).
              </>
            ) : (
              <>
                Bài hiện có đủ <strong>5 phần</strong> (
                {props.sections
                  .map(
                    (s) =>
                      `${SECTION_LABELS[s.type].replace("Phần ", "")}: ${s.points}đ`
                  )
                  .join(" · ")}
                ). Bạn có thể tự chỉnh điểm từng phần bên dưới sao cho tổng đúng{" "}
                <strong>10 điểm</strong> (tính theo tỷ lệ chính xác, không làm
                tròn mất phần lẻ).
              </>
            )}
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

      {!isTotalValid && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              Tổng điểm các phần hiện là <strong>{totalPoints}đ</strong> (
              {totalPoints > 10
                ? `vượt quá ${(totalPoints - 10).toFixed(2)}đ`
                : `còn thiếu ${(10 - totalPoints).toFixed(2)}đ`}
              ). Vui lòng chỉnh lại về đúng <strong>10 điểm</strong> trước khi lưu.
            </span>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {props.sections.map((sec) => {
          const qCount = countByType.get(sec.type) || 0;
          const perQuestionStr = formatPointsPerQuestion(sec.points, qCount);
          return (
            <div
              key={sec.type}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  {SECTION_LABELS[sec.type]}
                </span>
                <span
                  title="Điểm thật mỗi câu tính theo tỷ lệ chính xác, không làm tròn mất phần lẻ"
                  className="whitespace-nowrap text-xs font-semibold text-blue-700"
                >
                  {qCount} câu ({perQuestionStr}đ/câu)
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
