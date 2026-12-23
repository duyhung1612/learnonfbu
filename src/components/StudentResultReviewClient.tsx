"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bug,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import type { EssaySubtypeKind, QuestionKind } from "@/lib/parsers/types";
import { getEssaySubtypeLabel } from "@/lib/exam-sections";
import { stripDocumentHeaderFooterNoise } from "@/lib/question-text-sanitizer";
import { useIsMobileLite } from "@/lib/use-mobile-result-lite";
import { useToast } from "./ToastProvider";
import { useScrollLock } from "@/lib/scroll-lock";
import {
  PROTECTED_SHORTCUT_LABELS,
  classifyProtectedContentShortcut,
  isEditableContentTarget,
  isPageWideProtectedShortcut,
} from "@/lib/content-protection";

export const RESULT_REVIEW_PAGE_SIZE = 20;

export interface ResultReviewChoiceItem {
  id: string;
  label: string;
  content: string;
  isCorrect: boolean;
  isPicked: boolean;
}

export interface ResultReviewMatchingPair {
  id: string;
  left: string;
  picked: string;
  right: string;
  isOk: boolean;
}

export interface ResultReviewItem {
  id: string;
  questionNumber: number;
  questionType: QuestionKind;
  content: string;
  explanation: string | null;
  isCorrect: boolean;
  readingPassage?: string | null;
  imageUrl?: string | null;
  choices?: ResultReviewChoiceItem[];
  hasSelectedChoice?: boolean;
  correctLabel?: string | null;
  essaySubtype?: EssaySubtypeKind | null;
  essayPromptHint?: string | null;
  essayEarned?: number;
  essayMaxPts?: number;
  essayTextAnswer?: string;
  essaySampleAnswer?: string | null;
  essayAcceptable?: string[];
  essayTeacherFeedback?: string | null;
  matchingPairs?: ResultReviewMatchingPair[];
  matchedPairs?: number;
  totalPairs?: number;
  matchingEarnedPts?: number;
  matchingMaxPts?: number;
  studentAnswerSummary: string;
}

type ReviewFilter = "ALL" | "WRONG" | "CORRECT";

function buildPageTokens(
  currentPage: number,
  totalPages: number
): Array<number | "ellipsis-l" | "ellipsis-r"> {
  const tokens: Array<number | "ellipsis-l" | "ellipsis-r"> = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) tokens.push(i);
    return tokens;
  }
  tokens.push(1);
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);
  if (left > 2) tokens.push("ellipsis-l");
  for (let i = left; i <= right; i++) tokens.push(i);
  if (right < totalPages - 1) tokens.push("ellipsis-r");
  tokens.push(totalPages);
  return tokens;
}

function ReviewPaginationNav({
  page,
  totalPages,
  startItem,
  endItem,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  startItem: number;
  endItem: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1) return null;
  const pageTokens = buildPageTokens(page, totalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
      <div className="font-medium text-slate-600 tabular-nums">
        Đang xem câu{" "}
        <strong className="text-slate-900">
          {startItem}–{endItem}
        </strong>{" "}
        / <strong className="text-slate-900">{totalItems}</strong>{" "}
        <span className="text-slate-500">
          (Trang {page}/{totalPages})
        </span>
      </div>

      <nav
        aria-label="Phân trang câu hỏi kết quả"
        className="flex flex-wrap items-center gap-1"
      >
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Trước</span>
        </button>

        {pageTokens.map((token) =>
          typeof token === "string" ? (
            <span
              key={token}
              className="px-1 py-1 text-slate-400 select-none"
            >
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              aria-current={token === page ? "page" : undefined}
              onClick={() => {
                if (token !== page) onPageChange(token);
              }}
              className={`min-h-[36px] min-w-[36px] rounded-lg border px-2 py-1.5 font-bold tabular-nums ${
                token === page
                  ? "border-blue-700 bg-blue-700 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {token}
            </button>
          )
        )}

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>Sau</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </nav>
    </div>
  );
}

export function StudentResultReviewClient({
  examId,
  attemptId,
  items,
  isPremium = false,
  initialIsMobile = false,
  isSummaryOnlyRecord = false,
  summaryCorrectCount = 0,
  summaryTotalQuestions = 0,
  summaryPercent = 0,
}: {
  examId: string;
  attemptId: string;
  items: ResultReviewItem[];
  isPremium?: boolean;
  initialIsMobile?: boolean;
  isSummaryOnlyRecord?: boolean;
  summaryCorrectCount?: number;
  summaryTotalQuestions?: number;
  summaryPercent?: number;
}) {
  const isMobileLite = useIsMobileLite(initialIsMobile);
  const { showToast } = useToast();
  const sectionRef = useRef<HTMLElement>(null);
  const lastBlockToastAtRef = useRef(0);

  const warnBlocked = useCallback(
    (label: string) => {
      const now = Date.now();
      if (now - lastBlockToastAtRef.current < 2000) return;
      lastBlockToastAtRef.current = now;
      showToast(
        `Nội dung đề và đáp án được bảo vệ: không được phép ${label}.`,
        "err"
      );
    },
    [showToast]
  );

  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    if (bugModalRef.current?.contains(target)) return true;
    return isEditableContentTarget(target);
  }

  function handleBlockedAction(
    e: React.SyntheticEvent,
    label: string
  ) {
    if (isEditableTarget(e.target)) return;
    const alreadyPrevented = e.defaultPrevented;
    e.preventDefault();
    if (e.type === "contextmenu" && alreadyPrevented) return;
    warnBlocked(label);
  }

  useEffect(() => {
    document.body.classList.add("fbu-content-protected");
    function handleKeyDown(e: KeyboardEvent) {
      const kind = classifyProtectedContentShortcut(e);
      if (!kind) return;
      if (!isPageWideProtectedShortcut(kind) && isEditableTarget(e.target)) {
        return;
      }
      e.preventDefault();
      warnBlocked(PROTECTED_SHORTCUT_LABELS[kind]);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("fbu-content-protected");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [warnBlocked]);

  const [filter, setFilter] = useState<ReviewFilter>("ALL");
  const [page, setPage] = useState(1);
  const [expandedImages, setExpandedImages] = useState<Record<string, boolean>>(
    {}
  );
  const [sentBugIds, setSentBugIds] = useState<Record<string, boolean>>({});
  const [bugModalItem, setBugModalItem] = useState<ResultReviewItem | null>(
    null
  );
  const [bugDescription, setBugDescription] = useState("");
  const [bugSubmitting, setBugSubmitting] = useState(false);
  const bugModalRef = useRef<HTMLDivElement | null>(null);
  useScrollLock(Boolean(bugModalItem), {
    containerRef: bugModalRef,
    onEscape: () => {
      if (!bugSubmitting) setBugModalItem(null);
    },
  });

  const counts = useMemo(() => {
    if (isSummaryOnlyRecord) {
      return { all: items.length, correct: summaryCorrectCount, wrong: Math.max(0, summaryTotalQuestions - summaryCorrectCount) };
    }
    let correct = 0;
    let wrong = 0;
    for (const item of items) {
      if (item.isCorrect) correct += 1;
      else wrong += 1;
    }
    return { all: items.length, correct, wrong };
  }, [isSummaryOnlyRecord, items, summaryCorrectCount, summaryTotalQuestions]);

  const filteredItems = useMemo(() => {
    if (isSummaryOnlyRecord) return items;
    if (filter === "WRONG") return items.filter((item) => !item.isCorrect);
    if (filter === "CORRECT") return items.filter((item) => item.isCorrect);
    return items;
  }, [isSummaryOnlyRecord, items, filter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredItems.length / RESULT_REVIEW_PAGE_SIZE)
  );
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * RESULT_REVIEW_PAGE_SIZE;
  const pageItems = filteredItems.slice(
    startIdx,
    startIdx + RESULT_REVIEW_PAGE_SIZE
  );
  const startItem = filteredItems.length === 0 ? 0 : startIdx + 1;
  const endItem = Math.min(
    startIdx + RESULT_REVIEW_PAGE_SIZE,
    filteredItems.length
  );

  function handleSelectFilter(next: ReviewFilter) {
    setFilter(next);
    setPage(1);
    setExpandedImages({});
  }

  function handlePageChange(nextPage: number) {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setPage(clamped);
    setExpandedImages({});
    if (sectionRef.current) {
      sectionRef.current.scrollIntoView({
        behavior: isMobileLite ? "auto" : "smooth",
        block: "start",
      });
    }
  }

  function toggleImage(questionId: string) {
    setExpandedImages((prev) => ({
      ...prev,
      [questionId]: !prev[questionId],
    }));
  }

  function openBugModal(item: ResultReviewItem) {
    setBugModalItem(item);
    setBugDescription("");
  }

  async function handleSubmitBug(e: React.FormEvent) {
    e.preventDefault();
    if (!bugModalItem || bugSubmitting) return;
    setBugSubmitting(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "QUESTION_BUG",
          title: `Báo lỗi Câu ${bugModalItem.questionNumber}`,
          description: bugDescription.trim(),
          pageUrl:
            typeof window !== "undefined" ? window.location.pathname : "",
          examId,
          questionId: bugModalItem.id,
          attemptId,
          studentAnswerSummary: bugModalItem.studentAnswerSummary,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể gửi báo lỗi.", "err");
        return;
      }
      setSentBugIds((prev) => ({ ...prev, [bugModalItem.id]: true }));
      setBugModalItem(null);
      setBugDescription("");
      showToast(
        "Đã gửi báo lỗi câu hỏi! Nếu lỗi được xác nhận bạn sẽ nhận +10 Điểm Chăm.",
        "ok"
      );
    } catch {
      showToast("Lỗi kết nối khi gửi báo lỗi câu hỏi.", "err");
    } finally {
      setBugSubmitting(false);
    }
  }

  function renderBugButton(item: ResultReviewItem) {
    const isSent = Boolean(sentBugIds[item.id]);
    return (
      <div className="mt-3 flex items-center justify-end border-t border-slate-100 pt-2.5">
        {isSent ? (
          <span className="text-[11px] font-semibold text-emerald-700">
            ✓ Đã gửi báo lỗi câu này
          </span>
        ) : (
          <button
            type="button"
            onClick={() => openBugModal(item)}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:bg-amber-50 hover:text-amber-800"
          >
            <Bug className="h-3.5 w-3.5" />
            <span>Báo lỗi câu này (+10 Điểm Chăm nếu đúng)</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <section
      ref={sectionRef}
      id="result-review-section"
      data-testid="result-review-section"
    >
      <div
        onCopy={(e) => handleBlockedAction(e, "sao chép")}
        onCut={(e) => handleBlockedAction(e, "cắt nội dung")}
        onDragStart={(e) => handleBlockedAction(e, "kéo nội dung")}
        onContextMenu={(e) => handleBlockedAction(e, "mở menu chuột phải")}
        style={{ WebkitTouchCallout: "none" }}
        className="space-y-4 select-none"
      >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold text-slate-900">
            {isSummaryOnlyRecord
              ? "Danh sách câu hỏi & đáp án chuẩn"
              : "Xem lại từng câu hỏi và giải thích"}
          </h2>
          {isPremium && !isSummaryOnlyRecord && counts.wrong > 0 && (
            <Link
              href={`/student/review?mode=wrong&examId=${encodeURIComponent(examId)}`}
              data-testid="result-premium-review-wrong-link"
              className="fbu-premium-badge inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold transition hover:brightness-105"
            >
              <Crown className="h-3.5 w-3.5 shrink-0" />
              <RotateCcw className="h-3 w-3 shrink-0" />
              <span>Ôn lại riêng {counts.wrong} câu sai</span>
            </Link>
          )}
        </div>

        {!isSummaryOnlyRecord && (
          <div
            role="tablist"
            aria-label="Lọc câu hỏi đã làm"
            className="grid w-full grid-cols-3 gap-1.5 sm:w-auto sm:flex sm:flex-wrap sm:items-center"
          >
            {(
              [
                { key: "ALL" as const, label: `Tất cả (${counts.all})` },
                { key: "WRONG" as const, label: `Câu sai (${counts.wrong})` },
                { key: "CORRECT" as const, label: `Câu đúng (${counts.correct})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filter === tab.key}
                onClick={() => handleSelectFilter(tab.key)}
                className={`inline-flex min-h-[34px] items-center justify-center rounded-full border px-2 py-1 text-center text-xs font-bold sm:px-3 ${
                  filter === tab.key
                    ? "border-blue-700 bg-blue-700 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {isSummaryOnlyRecord && (
        <div
          role="status"
          data-testid="result-summary-only-notice"
          className="rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs leading-relaxed text-amber-950"
        >
          <strong>Lưu ý dữ liệu lượt làm này:</strong> Hệ thống đã ghi nhận kết quả tổng{" "}
          <strong>
            {summaryCorrectCount}/{summaryTotalQuestions} câu đúng ({summaryPercent}%)
          </strong>
          , nhưng lượt này không lưu chi tiết phương án bạn đã bấm ở từng câu nên không tách tab Đúng/Sai từng câu (chỉ hiển thị đề và đáp án chuẩn để tham khảo).
        </div>
      )}

      <ReviewPaginationNav
        page={safePage}
        totalPages={totalPages}
        startItem={startItem}
        endItem={endItem}
        totalItems={filteredItems.length}
        onPageChange={handlePageChange}
      />

      {pageItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Không có câu hỏi nào trong mục lọc này.
        </div>
      ) : (
        pageItems.map((q) => {
          if (q.questionType === "ESSAY") {
            const acceptable = q.essayAcceptable ?? [];
            return (
              <article
                key={q.id}
                className="fbu-result-card rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      Câu {q.questionNumber}: {stripDocumentHeaderFooterNoise(q.content)}
                    </span>
                    {q.essaySubtype && (
                      <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold text-purple-800">
                        {getEssaySubtypeLabel(q.essaySubtype, {
                          content: q.content,
                          promptHint: q.essayPromptHint,
                          sampleAnswer: q.essaySampleAnswer,
                        })}
                      </span>
                    )}
                  </div>
                  <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-900">
                    Điểm: {q.essayEarned ?? 0}/{q.essayMaxPts ?? 0}đ
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="font-bold text-slate-700 mb-1">
                      Bài làm của bạn:
                    </div>
                    <div className="whitespace-pre-line text-slate-900">
                      {q.essayTextAnswer || "(Chưa trả lời)"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-1">
                    <div className="font-bold text-emerald-900">
                      Đáp án mẫu:
                    </div>
                    <div className="text-slate-800">
                      {q.essaySampleAnswer || "—"}
                    </div>
                    {acceptable.length > 0 && (
                      <div className="text-[11px] text-slate-600">
                        Chấp nhận thêm: {acceptable.join(" | ")}
                      </div>
                    )}
                  </div>
                </div>

                {q.essayTeacherFeedback && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950">
                    <strong>Nhận xét của giảng viên:</strong>{" "}
                    {q.essayTeacherFeedback}
                  </div>
                )}

                {q.explanation && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                    <strong>Giải thích:</strong> {stripDocumentHeaderFooterNoise(q.explanation)}
                  </div>
                )}

                {renderBugButton(q)}
              </article>
            );
          }

          if (q.questionType === "MATCHING") {
            const pairs = q.matchingPairs ?? [];
            return (
              <article
                key={q.id}
                className={`fbu-result-card rounded-2xl border bg-white p-5 shadow-sm space-y-3 ${
                  q.isCorrect ? "border-emerald-300" : "border-amber-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    Câu {q.questionNumber} (Matching): {stripDocumentHeaderFooterNoise(q.content)}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="whitespace-nowrap rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                      {`Đúng ${q.matchedPairs ?? 0}/${q.totalPairs ?? 0} cặp`}
                    </span>
                    {(q.matchingMaxPts ?? 0) > 0 && (
                      <span className="whitespace-nowrap rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-900">
                        {`Điểm: ${q.matchingEarnedPts ?? 0}/${q.matchingMaxPts ?? 0}đ`}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  {pairs.map((p, pIdx) => (
                    <div
                      key={p.id}
                      className={`grid gap-2 rounded-xl border p-2.5 sm:grid-cols-[1.2fr_1.4fr_1.4fr_auto] sm:items-center ${
                        p.isOk
                          ? "border-emerald-300 bg-emerald-50 text-slate-900"
                          : "border-red-200 bg-red-50 text-slate-900"
                      }`}
                    >
                      <div className="min-w-0 font-semibold break-words">
                        {pIdx + 1}. {stripDocumentHeaderFooterNoise(p.left)}
                      </div>
                      <div className="min-w-0 break-words">
                        Bạn chọn:{" "}
                        <strong>
                          {p.picked ? stripDocumentHeaderFooterNoise(p.picked) : "(Chưa chọn)"}
                        </strong>
                      </div>
                      <div className="min-w-0 break-words">
                        Đáp án đúng: <strong>{stripDocumentHeaderFooterNoise(p.right)}</strong>
                      </div>
                      <div
                        className={`whitespace-nowrap sm:text-right font-bold ${
                          p.isOk ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {p.isOk ? "✓ Đúng" : "✗ Sai"}
                      </div>
                    </div>
                  ))}
                </div>

                {q.explanation && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                    <strong>Giải thích:</strong> {stripDocumentHeaderFooterNoise(q.explanation)}
                  </div>
                )}

                {renderBugButton(q)}
              </article>
            );
          }

          const showImage =
            Boolean(q.imageUrl) &&
            (!isMobileLite || Boolean(expandedImages[q.id]));

          return (
            <article
              key={q.id}
              className={`fbu-result-card rounded-2xl border bg-white p-5 shadow-sm ${
                isSummaryOnlyRecord
                  ? "border-slate-200"
                  : q.isCorrect
                  ? "border-emerald-300"
                  : "border-red-300"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-sm font-bold text-slate-900">
                  Câu {q.questionNumber}
                  {q.questionType === "LISTENING"
                    ? " (Phần Nghe)"
                    : q.questionType === "READING"
                    ? " (Phần Bài đọc)"
                    : ""}
                  : {stripDocumentHeaderFooterNoise(q.content)}
                </span>
                {isSummaryOnlyRecord ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                    Chỉ lưu điểm tổng
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                      q.isCorrect
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    {q.isCorrect ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Đúng</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Sai</span>
                      </>
                    )}
                  </span>
                )}
              </div>

              {q.questionType === "READING" && q.readingPassage && (
                <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs leading-relaxed text-slate-800 whitespace-pre-line">
                  <div className="mb-1 font-bold text-emerald-900">
                    Đoạn văn bài đọc:
                  </div>
                  {stripDocumentHeaderFooterNoise(q.readingPassage)}
                </div>
              )}

              {q.imageUrl && (
                <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  {showImage ? (
                    <div className="space-y-2">
                      <div
                        onContextMenu={(e) => e.preventDefault()}
                        className="relative flex justify-center select-none"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={q.imageUrl}
                          alt={`Ảnh minh họa Câu ${q.questionNumber}`}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          className="pointer-events-none mx-auto max-h-60 w-auto rounded-lg object-contain select-none"
                        />
                        <span aria-hidden="true" className="absolute inset-0" />
                      </div>
                      {isMobileLite && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => toggleImage(q.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Thu gọn ảnh</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleImage(q.id)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
                    >
                      <ImageIcon className="h-4 w-4 shrink-0" />
                      <span>Xem ảnh minh họa Câu {q.questionNumber}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2 text-xs">
                {(q.choices ?? []).map((c) => {
                  const isWrongPicked = c.isPicked && !c.isCorrect;

                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl border p-3 ${
                        c.isCorrect
                          ? "border-emerald-400 bg-emerald-50 text-slate-900 font-semibold"
                          : isWrongPicked
                          ? "border-red-400 bg-red-50 text-slate-900 font-semibold"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      <span>
                        {stripDocumentHeaderFooterNoise(c.content)
                          ? `${c.label}. ${stripDocumentHeaderFooterNoise(c.content)}`
                          : `(${c.label})`}
                      </span>
                      {c.isPicked && (
                        <span
                          className={`ml-2 text-[11px] font-semibold underline ${
                            isWrongPicked ? "text-red-700" : "text-emerald-700"
                          }`}
                        >
                          (Bạn chọn)
                        </span>
                      )}
                      {c.isCorrect && (
                        <span className="ml-2 text-[11px] font-bold text-emerald-700">
                          ✓ Đáp án đúng
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {!isSummaryOnlyRecord && !q.hasSelectedChoice && (
                <div className="mt-2 text-xs font-semibold text-red-700">
                  Bạn chưa chọn đáp án cho câu này. Đáp án đúng là{" "}
                  {q.correctLabel}.
                </div>
              )}

              {q.explanation && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                  <strong>Giải thích:</strong> {stripDocumentHeaderFooterNoise(q.explanation)}
                </div>
              )}

              {renderBugButton(q)}
            </article>
          );
        })
      )}

      <ReviewPaginationNav
        page={safePage}
        totalPages={totalPages}
        startItem={startItem}
        endItem={endItem}
        totalItems={filteredItems.length}
        onPageChange={handlePageChange}
      />
      </div>

      {bugModalItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="result-bug-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !bugSubmitting) {
              setBugModalItem(null);
            }
          }}
          className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-900/50 p-3 sm:p-4"
        >
          <div
            ref={bugModalRef}
            data-scroll-lock-surface="true"
            className="fbu-modal-panel w-full min-w-0 max-w-md max-h-[min(90dvh,calc(100dvh-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <h3
                  id="result-bug-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Báo lỗi Câu {bugModalItem.questionNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  Hệ thống tự đính kèm đề bài, câu trả lời của bạn &amp; đáp án
                  máy chấm
                </p>
              </div>
              <button
                type="button"
                disabled={bugSubmitting}
                onClick={() => setBugModalItem(null)}
                aria-label="Đóng hộp thoại báo lỗi"
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitBug} className="mt-4 space-y-3">
              <textarea
                rows={4}
                required
                minLength={5}
                value={bugDescription}
                onChange={(e) => setBugDescription(e.target.value)}
                placeholder="Mô tả lỗi sai đề, sai đáp án mẫu, thiếu audio hoặc sai chính tả..."
                className="w-full select-text rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-amber-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={bugSubmitting}
                  onClick={() => setBugModalItem(null)}
                  className="whitespace-nowrap rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={bugSubmitting}
                  className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {bugSubmitting && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Gửi báo lỗi</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
