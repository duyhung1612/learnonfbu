"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, Loader2, RotateCcw, XCircle } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings";
import { useToast } from "./ToastProvider";

export interface ReviewCardItem {
  id: string;
  language: string;
  repetition: number;
  intervalDays: number;
  reviewCount: number;
  examTitle: string;
  question: {
    id: string;
    questionType: string;
    content: string;
    explanation: string | null;
    correctOptionLabel: string | null;
    essaySampleAnswer: string | null;
    matchingPairs: Array<{ id: string; left: string; right: string }>;
    choices: Array<{ label: string; content: string; isCorrect: boolean }>;
  };
}

export function StudentReviewClient(props: {
  initialCards: ReviewCardItem[];
  totalCardsCount: number;
}) {
  const { showToast } = useToast();
  const [cards, setCards] = useState(props.initialCards);
  const [langFilter, setLangFilter] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const visibleCards = langFilter
    ? cards.filter((c) => c.language === langFilter)
    : cards;
  const current = visibleCards[0] || null;

  async function submitDecision(remembered: boolean) {
    if (!current || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/student/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: current.id, remembered }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể cập nhật thẻ ôn tập.", "err");
        return;
      }
      setCards((prev) => prev.filter((c) => c.id !== current.id));
      setRevealed(false);
      showToast(
        remembered
          ? `Đã nhớ! Hẹn ôn lại sau ${data.nextIntervalDays} ngày${
              data.awardedPoints > 0 ? ` (+${data.awardedPoints} Điểm Chăm)` : ""
            }.`
          : `Đã đánh dấu cần ôn kỹ hơn — sẽ nhắc lại sớm${
              data.awardedPoints > 0 ? ` (+${data.awardedPoints} Điểm Chăm)` : ""
            }.`,
        "ok"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="text-xs sm:text-sm text-slate-700">
          Còn{" "}
          <strong className="text-blue-700">{visibleCards.length}</strong> thẻ
          cần ôn hôm nay (tổng kho cá nhân: {props.totalCardsCount} thẻ)
        </div>

        <select
          value={langFilter}
          onChange={(e) => {
            setLangFilter(e.target.value);
            setRevealed(false);
          }}
          className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold outline-none"
        >
          <option value="">Tất cả ngôn ngữ</option>
          {SUPPORTED_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>

      {!current ? (
        <div className="rounded-2xl border border-emerald-200 bg-white p-10 text-center shadow-sm space-y-3">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <h2 className="text-lg font-bold text-slate-900">
            Tuyệt vời! Bạn đã hoàn thành hết thẻ cần ôn hôm nay
          </h2>
          <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-600">
            Mỗi câu hỏi sau khi bạn làm bài hoặc luyện Mini Test sẽ tự động được xếp lịch ôn lại theo khoảng thời gian tối ưu (1 ngày → 3 ngày → 7 ngày → 14 ngày) để chống quên.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              href="/student"
              className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Về danh sách bài
            </Link>
            <Link
              href="/student/progress"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Xem Cây Tri Thức →
            </Link>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-blue-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-bold text-blue-800">
                {current.language}
              </span>
              <span className="text-slate-500">Từ bài: {current.examTitle}</span>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
              Đã ôn {current.reviewCount} lần · Chu kỳ {current.intervalDays} ngày
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="text-base font-bold text-slate-900 whitespace-pre-line">
              {current.question.content}
            </div>

            {current.question.choices.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2 text-xs">
                {current.question.choices.map((c) => (
                  <div
                    key={c.label}
                    className={`rounded-lg border px-3 py-2 ${
                      revealed && c.isCorrect
                        ? "border-emerald-400 bg-emerald-50 font-bold text-emerald-950"
                        : "border-slate-200 bg-white text-slate-800"
                    }`}
                  >
                    {c.label}. {c.content}
                  </div>
                ))}
              </div>
            )}

            {current.question.questionType === "MATCHING" &&
              current.question.matchingPairs.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  {current.question.matchingPairs.map((p, idx) => (
                    <div
                      key={p.id}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 flex flex-wrap justify-between gap-2"
                    >
                      <span className="font-semibold">
                        {idx + 1}. {p.left}
                      </span>
                      {revealed && (
                        <span className="font-bold text-emerald-700">
                          ↔ {p.right}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
          </div>

          {!revealed ? (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800"
            >
              <Eye className="h-4 w-4" />
              <span>Hiện đáp án &amp; giải thích</span>
            </button>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs space-y-1.5">
                <div className="font-bold text-emerald-900">
                  Đáp án chuẩn:
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  {current.question.questionType === "ESSAY"
                    ? current.question.essaySampleAnswer || "—"
                    : current.question.questionType === "MATCHING"
                    ? "Đã hiển thị từng cặp nối màu xanh ở trên."
                    : current.question.correctOptionLabel || "—"}
                </div>
                {current.question.explanation && (
                  <p className="text-slate-700 pt-1">
                    <strong>Giải thích:</strong> {current.question.explanation}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDecision(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-800 hover:bg-red-100 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  <span>Chưa nhớ — Ôn lại sớm</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDecision(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RotateCcw className="h-4 w-4" />
                  )}
                  <span>Đã nhớ (+5 Điểm Chăm)</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
