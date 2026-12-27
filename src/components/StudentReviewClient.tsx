"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Crown, Eye, Flag, Loader2, RotateCcw, Sparkles, XCircle } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings-shared";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { useToast } from "./ToastProvider";
import {
  PROTECTED_SHORTCUT_LABELS,
  classifyProtectedContentShortcut,
  isEditableContentTarget,
  isPageWideProtectedShortcut,
} from "@/lib/content-protection";
import { dispatchPetReaction } from "@/lib/pet-events";
import type { PetAnimationState } from "@/lib/pet-sprites";

export interface ReviewCardItem {
  id: string;
  language: string;
  repetition: number;
  intervalDays: number;
  reviewCount: number;
  lastResultCorrect?: boolean | null;
  isUnsure?: boolean;
  examTitle: string;
  question: {
    id: string;
    questionType: string;
    content: string;
    imageUrl?: string | null;
    explanation: string | null;
    correctOptionLabel: string | null;
    essaySampleAnswer: string | null;
    matchingPairs: Array<{ id: string; left: string; right: string }>;
    choices: Array<{ label: string; content: string; isCorrect: boolean }>;
  };
}

export function StudentReviewClient(props: {
  initialCards: ReviewCardItem[];
  initialDueCount?: number;
  totalCardsCount: number;
  isPremium?: boolean;
  initialMode?: "due" | "wrong" | "unsure";
  initialQuickRound?: 10 | 20 | 30 | null;
  initialExamId?: string;
  initialWrongCount?: number;
  initialUnsureCount?: number;
  equippedPetKey?: string;
  equippedPetName?: string;
}) {
  const { showToast } = useToast();
  const isPremium = Boolean(props.isPremium);
  const [cards, setCards] = useState(props.initialCards);
  const [batchTotal, setBatchTotal] = useState(props.initialCards.length);
  const [reviewMode, setReviewMode] = useState<"due" | "wrong" | "unsure">(
    props.initialMode || "due"
  );
  const [quickRoundSize, setQuickRoundSize] = useState<10 | 20 | 30 | null>(
    props.initialQuickRound ?? null
  );
  const [wrongCount, setWrongCount] = useState(props.initialWrongCount ?? 0);
  const [unsureCount, setUnsureCount] = useState(props.initialUnsureCount ?? 0);
  const [loadingMode, setLoadingMode] = useState(false);
  const [langFilter, setLangFilter] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [pickedChoiceLabel, setPickedChoiceLabel] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const correctStreakRef = useRef(0);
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

  function handleBlockedAction(e: React.SyntheticEvent, label: string) {
    if (isEditableContentTarget(e.target)) return;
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
      if (
        !isPageWideProtectedShortcut(kind) &&
        isEditableContentTarget(e.target)
      ) {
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

  async function loadPremiumBatch(options: {
    mode: "due" | "wrong" | "unsure";
    quickRound?: 10 | 20 | 30 | null;
  }) {
    if (loadingMode) return;
    setLoadingMode(true);
    try {
      const sp = new URLSearchParams();
      if (options.quickRound) {
        sp.set("quickRound", String(options.quickRound));
      } else if (options.mode !== "due") {
        sp.set("mode", options.mode);
      }
      if (langFilter) sp.set("language", langFilter);
      const res = await fetch(`/api/student/review?${sp.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || "Không thể tải danh sách thẻ ôn tập.", "err");
        return;
      }
      const nextCards: ReviewCardItem[] = Array.isArray(data?.cards)
        ? data.cards.map((c: ReviewCardItem & { exam?: { title?: string } }) => ({
            ...c,
            examTitle: c.examTitle || c.exam?.title || "Bài kiểm tra",
          }))
        : [];
      setCards(nextCards);
      setBatchTotal(nextCards.length);
      setReviewMode(options.mode);
      setQuickRoundSize(options.quickRound ?? null);
      if (typeof data?.wrongCount === "number") setWrongCount(data.wrongCount);
      if (typeof data?.unsureCount === "number") setUnsureCount(data.unsureCount);
      setRevealed(false);
      setPickedChoiceLabel(null);
      if (options.quickRound) {
        showToast(
          nextCards.length > 0
            ? `Đã tạo vòng ôn nhanh ${nextCards.length} câu từ câu sai & câu chưa chắc!`
            : "Bạn hiện không có câu sai hoặc câu chưa chắc nào để tạo vòng ôn nhanh.",
          nextCards.length > 0 ? "ok" : "warn"
        );
      }
    } catch {
      showToast("Lỗi kết nối khi tải thẻ ôn tập.", "err");
    } finally {
      setLoadingMode(false);
    }
  }

  function triggerPetMood(nextMood: PetAnimationState, speech: string | null) {
    if (nextMood === "happy") {
      correctStreakRef.current += 1;
      const streak = correctStreakRef.current;
      dispatchPetReaction({
        mood: "happy",
        emotion: streak >= 2 ? "joy" : "normal",
        celebrate: streak >= 2,
        hearts: true,
        clearSulk: true,
        message:
          streak >= 2
            ? `Ôn đúng ${streak} câu liên tiếp! Quá siêu! 💖✨`
            : speech,
        durationMs: streak >= 2 ? 3400 : 2800,
      });
    } else {
      correctStreakRef.current = 0;
      dispatchPetReaction({
        mood: nextMood,
        message: speech,
        durationMs: 2800,
      });
    }
  }

  const visibleCards = langFilter
    ? cards.filter((c) => c.language === langFilter)
    : cards;
  const completedInBatch = Math.max(0, batchTotal - cards.length);
  const totalDueRemaining = Math.max(
    cards.length,
    (props.initialDueCount ?? props.initialCards.length) - completedInBatch
  );
  const hasMoreBatches = cards.length === 0 && totalDueRemaining > 0;
  const isEmptyForSelectedLanguage = Boolean(langFilter) && visibleCards.length === 0;
  const current = visibleCards[0] || null;

  const pickedChoiceObj =
    current && pickedChoiceLabel
      ? current.question.choices.find((c) => c.label === pickedChoiceLabel) || null
      : null;
  const answeredWrongByPick = Boolean(pickedChoiceObj && !pickedChoiceObj.isCorrect);

  async function submitDecision(remembered: boolean) {
    if (!current || submitting) return;
    const effectiveRemembered = answeredWrongByPick ? false : remembered;
    setSubmitting(true);
    try {
      const res = await fetch("/api/student/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: current.id,
          remembered: effectiveRemembered,
          selectedChoiceLabel: pickedChoiceLabel || undefined,
          ...(isPremium && (quickRoundSize !== null || reviewMode !== "due")
            ? { quickPractice: true }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể cập nhật thẻ ôn tập.", "err");
        return;
      }
      setCards((prev) => prev.filter((c) => c.id !== current.id));
      setRevealed(false);
      setPickedChoiceLabel(null);
      triggerPetMood(
        effectiveRemembered ? "happy" : "sad",
        effectiveRemembered
          ? "Nhớ siêu tốt! Tiếp tục nhé! 🎉"
          : "Không sao, ôn lại sẽ nhớ ngay!"
      );
      showToast(
        effectiveRemembered
          ? `Đã nhớ! Hẹn ôn lại sau ${data.nextIntervalDays} ngày${
              data.awardedPoints > 0 ? ` (+${data.awardedPoints} Điểm Chăm)` : ""
            }.`
          : "Đã đánh dấu chưa nhớ — Ôn lại sớm (+0 Điểm Chăm).",
        effectiveRemembered ? "ok" : "warn"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      onCopy={(e) => handleBlockedAction(e, "sao chép")}
      onCut={(e) => handleBlockedAction(e, "cắt nội dung")}
      onDragStart={(e) => handleBlockedAction(e, "kéo nội dung")}
      onContextMenu={(e) => handleBlockedAction(e, "mở menu chuột phải")}
      style={{ WebkitTouchCallout: "none" }}
      className="space-y-6 select-none"
    >
      {/* Thanh công cụ ôn nhanh & ôn riêng câu sai — CHỈ hiển thị cho sinh viên Premium */}
      {isPremium && (
        <section
          data-testid="premium-review-toolbar"
          className="fbu-premium-card rounded-2xl border border-amber-300 p-4 shadow-xs space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="fbu-premium-badge inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-extrabold">
                <Crown className="h-3 w-3 shrink-0" />
                Premium
              </span>
              <span className="font-bold text-slate-900">
                Ôn riêng câu sai &amp; Vòng ôn nhanh
              </span>
            </div>
            {loadingMode && (
              <Loader2 className="h-4 w-4 animate-spin text-amber-700" />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              disabled={loadingMode}
              onClick={() => void loadPremiumBatch({ mode: "due", quickRound: null })}
              className={`rounded-xl px-3 py-1.5 font-bold transition ${
                reviewMode === "due" && !quickRoundSize
                  ? "bg-blue-700 text-white shadow-2xs"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Đến hạn ({props.initialDueCount ?? 0})
            </button>
            <button
              type="button"
              data-testid="btn-review-wrong-only"
              disabled={loadingMode}
              onClick={() => void loadPremiumBatch({ mode: "wrong", quickRound: null })}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-bold transition ${
                reviewMode === "wrong" && !quickRoundSize
                  ? "bg-rose-600 text-white shadow-2xs"
                  : "border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
              }`}
            >
              <XCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Ôn riêng câu sai ({wrongCount})</span>
            </button>
            <button
              type="button"
              data-testid="btn-review-unsure-only"
              disabled={loadingMode}
              onClick={() => void loadPremiumBatch({ mode: "unsure", quickRound: null })}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-bold transition ${
                reviewMode === "unsure" && !quickRoundSize
                  ? "bg-amber-600 text-white shadow-2xs"
                  : "border border-amber-300 bg-white text-amber-900 hover:bg-amber-50"
              }`}
            >
              <Flag className="h-3.5 w-3.5 shrink-0" />
              <span>Câu chưa chắc ({unsureCount})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-amber-200/70 pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1 font-bold text-amber-900">
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              Vòng ôn nhanh (từ câu sai &amp; chưa chắc):
            </span>
            {([10, 20, 30] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                data-testid={`btn-quick-round-${sz}`}
                disabled={loadingMode}
                onClick={() => void loadPremiumBatch({ mode: "wrong", quickRound: sz })}
                className={`rounded-lg px-2.5 py-1 font-extrabold transition ${
                  quickRoundSize === sz
                    ? "bg-amber-500 text-amber-950 shadow-2xs ring-1 ring-amber-600"
                    : "border border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                }`}
              >
                {sz} câu
              </button>
            ))}
            <span className="text-[11px] text-slate-600">
              (Không cộng thêm Điểm Chăm ngoài lịch nhắc để giữ công bằng)
            </span>
          </div>
        </section>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 text-xs sm:text-sm text-slate-700 leading-relaxed">
          {quickRoundSize ? (
            <>Vòng ôn nhanh {quickRoundSize} câu: </>
          ) : reviewMode === "wrong" ? (
            <>Ôn riêng câu sai: </>
          ) : reviewMode === "unsure" ? (
            <>Câu chưa chắc: </>
          ) : (
            <>Đợt này: </>
          )}
          đã ôn{" "}
          <strong className="text-emerald-700">
            {completedInBatch}/{batchTotal}
          </strong>{" "}
          thẻ
          {langFilter ? (
            <>
              {" "}· còn <strong className="text-blue-700">{visibleCards.length}</strong> thẻ{" "}
              <strong>{langFilter}</strong> trong đợt
            </>
          ) : (
            <>
              {" "}· tổng cần ôn hôm nay:{" "}
              <strong className="text-blue-700">{totalDueRemaining}</strong> thẻ
            </>
          )}
          {" · "}tổng kho cá nhân (mọi ngôn ngữ):{" "}
          <strong>{props.totalCardsCount}</strong> thẻ
        </div>

        <AnimatedSelect
          ariaLabel="Lọc theo ngôn ngữ"
          size="sm"
          align="right"
          value={langFilter}
          onChange={(v) => {
            setLangFilter(v);
            setRevealed(false);
            setPickedChoiceLabel(null);
          }}
          className="w-full shrink-0 sm:w-auto sm:min-w-[175px]"
          options={[
            { value: "", label: "Tất cả ngôn ngữ" },
            ...SUPPORTED_LANGUAGES.map((l) => ({ value: l, label: l })),
          ]}
        />
      </div>

      <AnimatePresence mode="wait">
        {!current ? (
          <motion.div
            key={isEmptyForSelectedLanguage ? `review-empty-${langFilter}` : "review-empty"}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.22, ease: UX_EASE }}
            className={`rounded-2xl border bg-white p-5 sm:p-10 text-center shadow-sm space-y-3 ${
              isEmptyForSelectedLanguage ? "border-slate-200" : "border-emerald-200"
            }`}
          >
          {isEmptyForSelectedLanguage ? (
            <>
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500 text-lg font-bold">
                0
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                Chưa có thẻ ôn tập nào cho ngôn ngữ {langFilter}
              </h2>
              <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-600">
                Kho hiện có <strong>{props.totalCardsCount} thẻ</strong> (chủ yếu ở ngôn ngữ bạn đã làm bài). Hãy chọn &quot;Tất cả ngôn ngữ&quot; hoặc làm bài kiểm tra {langFilter} để tạo thẻ ôn mới.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setLangFilter("");
                    setRevealed(false);
                    setPickedChoiceLabel(null);
                  }}
                  className="inline-flex items-center justify-center rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Xem tất cả ngôn ngữ
                </button>
              </div>
            </>
          ) : (
            <>
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Tuyệt vời! Bạn đã hoàn thành hết thẻ cần ôn hôm nay
              </h2>
              <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-600">
                Mỗi câu hỏi sau khi bạn làm bài hoặc luyện Mini Test sẽ tự động được xếp lịch ôn lại theo khoảng thời gian tối ưu (1 ngày → 3 ngày → 7 ngày → 14 ngày) để chống quên.
              </p>
              <div className="grid w-full grid-cols-2 gap-2 pt-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-center sm:gap-3">
                {hasMoreBatches && (
                  <button
                    type="button"
                    onClick={() => {
                      window.location.reload();
                    }}
                    className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-center text-xs font-semibold text-white hover:bg-emerald-800 sm:col-span-1"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Tải tiếp {Math.min(40, totalDueRemaining)} thẻ đến hạn (còn{" "}
                      {totalDueRemaining} thẻ)
                    </span>
                  </button>
                )}
                <Link
                  href="/student"
                  className="inline-flex items-center justify-center rounded-xl bg-blue-700 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-blue-800 sm:px-4"
                >
                  Về danh sách bài
                </Link>
                <Link
                  href="/student/progress"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:px-4"
                >
                  Xem Cây Tri Thức →
                </Link>
              </div>
            </>
          )}
          </motion.div>
        ) : (
          <motion.div
            key={current.id}
            initial={{ opacity: 0, x: 24, rotateY: 4 }}
            animate={{ opacity: 1, x: 0, rotateY: 0 }}
            exit={{ opacity: 0, x: -24, rotateY: -4 }}
            transition={{ duration: 0.24, ease: UX_EASE }}
            style={{ transformPerspective: 1000 }}
            className="rounded-2xl border border-blue-200 bg-white p-4 sm:p-6 shadow-sm space-y-4"
          >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-bold text-blue-800">
                {current.language}
              </span>
              <span className="break-words text-slate-500">Từ bài: {current.examTitle}</span>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
              Đã ôn {current.reviewCount} lần · Chu kỳ {current.intervalDays} ngày
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="text-base font-bold text-slate-900 whitespace-pre-line">
              {current.question.content}
            </div>

            {current.question.imageUrl && (
              <div
                onContextMenu={(e) => e.preventDefault()}
                className="relative rounded-xl border border-slate-200 bg-white p-2.5 select-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={current.question.imageUrl}
                  alt="Ảnh câu hỏi ôn tập"
                  draggable={false}
                  className="pointer-events-none mx-auto max-h-56 w-auto rounded-lg object-contain select-none"
                />
                <span aria-hidden="true" className="absolute inset-0" />
              </div>
            )}

            {current.question.choices.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2 text-xs">
                {current.question.choices.map((c) => {
                  const isPicked = pickedChoiceLabel === c.label;
                  return (
                    <button
                      key={c.label}
                      type="button"
                      disabled={revealed}
                      onClick={() => {
                        setPickedChoiceLabel(c.label);
                        setRevealed(true);
                        triggerPetMood(
                          c.isCorrect ? "happy" : "sad",
                          c.isCorrect
                            ? "Đúng rồi! Tuyệt vời! ★"
                            : "Ôi nhầm một chút rồi, xem đáp án nhé!"
                        );
                      }}
                      className={`rounded-lg border px-3 py-2.5 text-left transition ${
                        revealed && c.isCorrect
                          ? "border-emerald-400 bg-emerald-50 font-bold text-emerald-950"
                          : revealed && isPicked && !c.isCorrect
                          ? "border-red-400 bg-red-50 font-bold text-red-900"
                          : isPicked
                          ? "border-blue-500 bg-blue-50 font-semibold text-blue-950"
                          : "border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50/40"
                      }`}
                    >
                      {c.content ? `${c.label}. ${c.content}` : `(${c.label})`}
                    </button>
                  );
                })}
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

          <AnimatePresence mode="wait">
            {!revealed ? (
              <motion.button
                key="reveal-btn"
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                onClick={() => setRevealed(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-800 active:scale-[0.99]"
              >
                <Eye className="h-4 w-4" />
                <span>Hiện đáp án &amp; giải thích</span>
              </motion.button>
            ) : (
              <motion.div
                key="revealed-panel"
                initial={{ opacity: 0, rotateX: -12, y: 8 }}
                animate={{ opacity: 1, rotateX: 0, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.24, ease: UX_SPRING }}
                style={{ transformPerspective: 900 }}
                className="space-y-4"
              >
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
                  <p className="text-slate-700 pt-1 whitespace-pre-line">
                    <strong>Giải thích:</strong> {current.question.explanation}
                  </p>
                )}
              </div>

              <div
                className={`grid gap-3 ${
                  answeredWrongByPick ||
                  (current.question.choices.length > 0 && !pickedChoiceLabel)
                    ? "sm:grid-cols-1"
                    : "sm:grid-cols-2"
                }`}
              >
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
                  <span>
                    {answeredWrongByPick
                      ? "Chọn sai — Ôn lại sớm (+0đ)"
                      : current.question.choices.length > 0 && !pickedChoiceLabel
                      ? "Đã xem đáp án — Ôn lại sớm (+0đ)"
                      : "Chưa nhớ — Ôn lại sớm (+0đ)"}
                  </span>
                </button>
                {!answeredWrongByPick &&
                  !(current.question.choices.length > 0 && !pickedChoiceLabel) && (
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
                    <span>
                      {pickedChoiceObj?.isCorrect
                        ? "Chọn đúng! Tiếp tục (+5 Điểm Chăm)"
                        : "Đã nhớ (+5 Điểm Chăm)"}
                    </span>
                  </button>
                )}
              </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
