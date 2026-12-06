"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Plus, Trash2 } from "lucide-react";
import {
  CHOICE_LABELS,
  ChoiceLabel,
  ParsedQuestion,
  validateParsedQuestion,
} from "@/lib/parsers/types";

export function QuestionListEditor(props: {
  questions: ParsedQuestion[];
  onChange: (next: ParsedQuestion[]) => void;
  disabled?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  function revalidateAt(idx: number, next: ParsedQuestion): ParsedQuestion {
    return validateParsedQuestion({
      index: idx + 1,
      sourceLabel: next.sourceLabel || `Câu ${idx + 1}`,
      content: next.content,
      choices: next.choices,
      correctOption: next.correctOption,
      explanation: next.explanation,
    });
  }

  function updateQuestion(idx: number, updater: (q: ParsedQuestion) => ParsedQuestion) {
    props.onChange(
      props.questions.map((q, i) => (i === idx ? revalidateAt(idx, updater(q)) : q))
    );
  }

  function updateChoice(qIdx: number, label: ChoiceLabel, content: string) {
    updateQuestion(qIdx, (q) => {
      const exists = q.choices.some((c) => c.label === label);
      const nextChoices = exists
        ? q.choices.map((c) => (c.label === label ? { ...c, content } : c))
        : [...q.choices, { label, content }].sort(
            (a, b) =>
              CHOICE_LABELS.indexOf(a.label) - CHOICE_LABELS.indexOf(b.label)
          );
      return { ...q, choices: nextChoices };
    });
  }

  function removeChoice(qIdx: number, label: ChoiceLabel) {
    updateQuestion(qIdx, (q) => ({
      ...q,
      choices: q.choices.filter((c) => c.label !== label),
      correctOption: q.correctOption === label ? null : q.correctOption,
    }));
  }

  function deleteQuestion(idx: number) {
    props.onChange(
      props.questions
        .filter((_, i) => i !== idx)
        .map((q, newIdx) => revalidateAt(newIdx, q))
    );
  }

  function addBlankQuestion() {
    const nextIdx = props.questions.length;
    const blank = revalidateAt(nextIdx, {
      index: nextIdx + 1,
      sourceLabel: `Câu ${nextIdx + 1} (thêm mới)`,
      content: "",
      choices: [
        { label: "A", content: "" },
        { label: "B", content: "" },
        { label: "C", content: "" },
        { label: "D", content: "" },
      ],
      correctOption: null,
      explanation: "",
      errors: [],
    });
    props.onChange([...props.questions, blank]);
  }

  return (
    <div className="space-y-4">
      <AnimatePresence initial={false}>
        {props.questions.map((q, qIdx) => {
          const hasErr = q.errors.length > 0;
          const cardKey = `${q.sourceLabel || "question"}-${qIdx}`;
          const isManualNew = (q.sourceLabel || "").includes("thêm mới");
          return (
            <motion.div
              key={cardKey}
              layout={!prefersReduced}
              initial={
                prefersReduced
                  ? false
                  : { opacity: 0, y: isManualNew ? -12 : 10 }
              }
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, scale: 0.98 }}
              transition={{
                duration: 0.22,
                delay: isManualNew ? 0 : Math.min(qIdx * 0.03, 0.28),
                ease: "easeOut",
              }}
              id={`preview-q-${qIdx + 1}`}
              className={`rounded-2xl border bg-white p-5 shadow-sm transition-shadow ${
                hasErr ? "border-red-300 ring-2 ring-red-100" : "border-slate-200"
              }`}
            >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                  Câu {qIdx + 1}
                </span>
                {q.sourceLabel && (
                  <span className="text-xs text-slate-500">({q.sourceLabel})</span>
                )}
                {hasErr ? (
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                    Lỗi cần sửa
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    Hợp lệ
                  </span>
                )}
              </div>

              {!props.disabled && (
                <button
                  type="button"
                  onClick={() => deleteQuestion(qIdx)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa câu
                </button>
              )}
            </div>

            {hasErr && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {q.errors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nội dung câu hỏi *
                </label>
                <textarea
                  rows={2}
                  disabled={props.disabled}
                  value={q.content}
                  onChange={(e) =>
                    updateQuestion(qIdx, (cur) => ({
                      ...cur,
                      content: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {CHOICE_LABELS.map((label) => {
                  const choiceObj = q.choices.find((c) => c.label === label);
                  const isSelectedCorrect = q.correctOption === label;
                  return (
                    <div
                      key={label}
                      className={`flex items-center gap-2 rounded-xl border p-2.5 ${
                        isSelectedCorrect
                          ? "border-emerald-400 bg-emerald-50/70"
                          : "border-slate-200 bg-slate-50/60"
                      }`}
                    >
                      <input
                        type="radio"
                        disabled={props.disabled}
                        name={`correct-${qIdx}`}
                        checked={isSelectedCorrect}
                        onChange={() =>
                          updateQuestion(qIdx, (cur) => ({
                            ...cur,
                            correctOption: label,
                          }))
                        }
                        title={`Chọn ${label} làm đáp án đúng`}
                        className="h-4 w-4 accent-emerald-600"
                      />
                      <span className="text-xs font-bold text-slate-700 w-4">
                        {label}.
                      </span>
                      <input
                        type="text"
                        disabled={props.disabled}
                        value={choiceObj?.content ?? ""}
                        placeholder={`Lựa chọn ${label}${
                          label === "C" || label === "D" ? " (tùy chọn)" : ""
                        }`}
                        onChange={(e) =>
                          updateChoice(qIdx, label, e.target.value)
                        }
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                      />
                      {!props.disabled && choiceObj && (label === "C" || label === "D") && (
                        <button
                          type="button"
                          onClick={() => removeChoice(qIdx, label)}
                          className="text-xs text-slate-400 hover:text-red-600"
                          title={`Bỏ lựa chọn ${label}`}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Giải thích đáp án (khuyên có)
                </label>
                <textarea
                  rows={2}
                  disabled={props.disabled}
                  value={q.explanation}
                  onChange={(e) =>
                    updateQuestion(qIdx, (cur) => ({
                      ...cur,
                      explanation: e.target.value,
                    }))
                  }
                  placeholder="Giải thích ngắn gọn vì sao đáp án đúng..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600 disabled:bg-slate-50"
                />
              </div>
            </div>
          </motion.div>
        );
      })}
      </AnimatePresence>

      {!props.disabled && (
        <button
          type="button"
          onClick={addBlankQuestion}
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97]"
        >
          <Plus className="h-3.5 w-3.5" />
          Thêm câu hỏi thủ công
        </button>
      )}
    </div>
  );
}
