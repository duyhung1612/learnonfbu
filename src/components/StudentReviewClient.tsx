"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  Flag,
  GraduationCap,
  Loader2,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";
import {
  PROTECTED_SHORTCUT_LABELS,
  classifyProtectedContentShortcut,
  isEditableContentTarget,
  isPageWideProtectedShortcut,
} from "@/lib/content-protection";
import { dispatchNotificationSummary } from "@/lib/notification-sync";
import { dispatchPetReaction } from "@/lib/pet-events";
import type { PetAnimationState } from "@/lib/pet-sprites";

export interface ReviewExamSummary {
  examId: string;
  title: string;
  shareCode: string;
  subject: string;
  language: string;
  totalCards: number;
  wrongCount: number;
  unsureCount: number;
  dueCount: number;
}

export interface ReviewClassGroup {
  classId: string;
  classCode: string;
  className: string;
  totalCards: number;
  wrongCount: number;
  unsureCount: number;
  dueCount: number;
  exams: ReviewExamSummary[];
}

export interface ReviewCardItem {
  id: string;
  examId?: string;
  language: string;
  repetition: number;
  intervalDays: number;
  reviewCount: number;
  lastResultCorrect?: boolean | null;
  isUnsure?: boolean;
  isDue?: boolean;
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

type ReviewStep = "classes" | "exams" | "practice";
type ReviewMode = "wrong" | "unsure" | "due";

function CountStatPill({
  label,
  count,
  tone,
}: {
  label: string;
  count: number;
  tone: "rose" | "amber" | "blue";
}) {
  const cls =
    tone === "rose"
      ? count > 0
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-slate-200 bg-slate-50 text-slate-500"
      : tone === "amber"
      ? count > 0
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-slate-200 bg-slate-50 text-slate-500"
      : count > 0
      ? "border-blue-200 bg-blue-50 text-blue-700"
      : "border-slate-200 bg-slate-50 text-slate-500";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${cls}`}
    >
      <span>{label}:</span>
      <span>{count}</span>
    </span>
  );
}

export function StudentReviewClient(props: {
  classGroups: ReviewClassGroup[];
  initialCards: ReviewCardItem[];
  initialNeedReviewCount?: number;
  initialDueCount?: number;
  totalCardsCount: number;
  isPremium?: boolean;
  initialMode?: ReviewMode;
  initialQuickRound?: 10 | 20 | 30 | null;
  initialClassId?: string;
  initialExamId?: string;
  initialWrongCount?: number;
  initialUnsureCount?: number;
}) {
  const { showToast } = useToast();

  const [classGroups, setClassGroups] = useState<ReviewClassGroup[]>(
    props.classGroups
  );
  const initialTotalNeedReview =
    typeof props.initialNeedReviewCount === "number"
      ? props.initialNeedReviewCount
      : props.classGroups.reduce((sum, cg) => sum + cg.totalCards, 0);
  const [globalCounts, setGlobalCounts] = useState({
    total: initialTotalNeedReview,
    wrong: props.initialWrongCount ?? 0,
    unsure: props.initialUnsureCount ?? 0,
    due: props.initialDueCount ?? 0,
  });
  const [selectedClassId, setSelectedClassId] = useState<string>(
    props.initialClassId || ""
  );
  const [selectedExamId, setSelectedExamId] = useState<string>(
    props.initialExamId || ""
  );
  const [step, setStep] = useState<ReviewStep>(() => {
    if (props.initialExamId || props.initialQuickRound) return "practice";
    if (props.initialClassId) return "exams";
    return "classes";
  });

  const [cards, setCards] = useState<ReviewCardItem[]>(props.initialCards);
  const [batchTotal, setBatchTotal] = useState(props.initialCards.length);
  const [reviewMode, setReviewMode] = useState<ReviewMode>(
    props.initialMode || "wrong"
  );
  const [quickRoundSize, setQuickRoundSize] = useState<10 | 20 | 30 | null>(
    props.initialQuickRound ?? null
  );
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [pickedChoiceLabel, setPickedChoiceLabel] = useState<string | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const correctStreakRef = useRef(0);
  const lastBlockToastAtRef = useRef(0);

  const visibleClassGroups = useMemo(
    () =>
      classGroups
        .map((cg) => ({
          ...cg,
          exams: cg.exams.filter(
            (ex) =>
              ex.totalCards > 0 &&
              (ex.wrongCount > 0 || ex.unsureCount > 0 || ex.dueCount > 0)
          ),
        }))
        .filter(
          (cg) =>
            cg.exams.length > 0 &&
            cg.totalCards > 0 &&
            (cg.wrongCount > 0 || cg.unsureCount > 0 || cg.dueCount > 0)
        ),
    [classGroups]
  );

  const selectedClass = useMemo(
    () =>
      visibleClassGroups.find((c) => c.classId === selectedClassId) ??
      classGroups.find((c) => c.classId === selectedClassId) ??
      null,
    [visibleClassGroups, classGroups, selectedClassId]
  );

  const selectedExam = useMemo(() => {
    if (!selectedExamId) return null;
    if (selectedClass) {
      const found = selectedClass.exams.find(
        (e) => e.examId === selectedExamId
      );
      if (found) return found;
    }
    for (const cg of classGroups) {
      const found = cg.exams.find((e) => e.examId === selectedExamId);
      if (found) return found;
    }
    return null;
  }, [classGroups, selectedClass, selectedExamId]);

  const totals = useMemo(() => {
    if (selectedExam) {
      return {
        wrong: selectedExam.wrongCount,
        unsure: selectedExam.unsureCount,
        due: selectedExam.dueCount,
      };
    }
    if (selectedClass) {
      return {
        wrong: selectedClass.wrongCount,
        unsure: selectedClass.unsureCount,
        due: selectedClass.dueCount,
      };
    }
    return {
      wrong: globalCounts.wrong,
      unsure: globalCounts.unsure,
      due: globalCounts.due,
    };
  }, [selectedExam, selectedClass, globalCounts]);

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

  const loadReviewBatch = useCallback(
    async (options: {
      classId?: string;
      examId?: string;
      mode: ReviewMode;
      quickRound?: 10 | 20 | 30 | null;
      enterPractice?: boolean;
    }) => {
      if (loadingBatch) return;
      setLoadingBatch(true);
      try {
        const sp = new URLSearchParams();
        if (options.examId) sp.set("examId", options.examId);
        else if (options.classId) sp.set("classId", options.classId);

        if (options.quickRound) {
          sp.set("quickRound", String(options.quickRound));
        } else {
          sp.set("mode", options.mode);
        }

        const res = await fetch(`/api/student/review?${sp.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data?.error || "Không thể tải danh sách thẻ ôn tập.", "err");
          return;
        }
        const nextCards: ReviewCardItem[] = Array.isArray(data?.cards)
          ? data.cards.map(
              (c: ReviewCardItem & { exam?: { title?: string } }) => ({
                ...c,
                examTitle: c.examTitle || c.exam?.title || "Bài kiểm tra",
              })
            )
          : [];
        setCards(nextCards);
        setBatchTotal(nextCards.length);
        setReviewMode(options.mode);
        setQuickRoundSize(options.quickRound ?? null);
        if (options.enterPractice) {
          setStep("practice");
        }
        setRevealed(false);
        setPickedChoiceLabel(null);
        if (options.quickRound) {
          showToast(
            nextCards.length > 0
              ? `Đã tạo vòng ôn nhanh ${nextCards.length} câu trong phạm vi đã chọn!`
              : "Chưa có câu sai, chưa chắc hoặc đến hạn nào trong phạm vi này.",
            nextCards.length > 0 ? "ok" : "warn"
          );
        }
      } catch {
        showToast("Lỗi kết nối khi tải thẻ ôn tập.", "err");
      } finally {
        setLoadingBatch(false);
      }
    },
    [loadingBatch, showToast]
  );

  function handleSelectClass(cls: ReviewClassGroup) {
    setSelectedClassId(cls.classId);
    setSelectedExamId("");
    setQuickRoundSize(null);
    setStep("exams");
  }

  function handleSelectExam(exam: ReviewExamSummary) {
    setSelectedExamId(exam.examId);
    const defaultMode: ReviewMode =
      exam.wrongCount > 0
        ? "wrong"
        : exam.unsureCount > 0
        ? "unsure"
        : "due";
    void loadReviewBatch({
      classId: selectedClassId,
      examId: exam.examId,
      mode: defaultMode,
      quickRound: null,
      enterPractice: true,
    });
  }

  function handleStartQuickRound(size: 10 | 20 | 30) {
    void loadReviewBatch({
      classId: selectedClassId || undefined,
      examId: selectedExamId || undefined,
      mode: "wrong",
      quickRound: size,
      enterPractice: true,
    });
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

  const completedInBatch = Math.max(0, batchTotal - cards.length);
  const current = cards[0] || null;
  const pickedChoiceObj =
    current && pickedChoiceLabel
      ? current.question.choices.find((c) => c.label === pickedChoiceLabel) ||
        null
      : null;
  const answeredWrongByPick = Boolean(
    pickedChoiceObj && !pickedChoiceObj.isCorrect
  );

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
          quickPractice:
            quickRoundSize !== null ||
            reviewMode === "wrong" ||
            reviewMode === "unsure",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể cập nhật thẻ ôn tập.", "err");
        return;
      }

      // Cập nhật số đếm câu sai/chưa chắc/đến hạn và tổng cần ôn ngay trên giao diện lớp & bài
      const targetExamId = current.examId || selectedExamId;
      const wasActionable = Boolean(
        data.wasWrong || data.wasUnsure || data.wasDue
      );
      const isStillActionable = !effectiveRemembered;
      const deltaTotal =
        wasActionable && !isStillActionable
          ? -1
          : !wasActionable && isStillActionable
          ? 1
          : 0;
      const deltaWrong =
        effectiveRemembered && data.wasWrong
          ? -1
          : !effectiveRemembered && !data.wasWrong
          ? 1
          : 0;
      const deltaUnsure = effectiveRemembered && data.wasUnsure ? -1 : 0;
      const deltaDue = data.wasDue ? -1 : 0;

      const serverExactNeedReview =
        typeof data?.bellSummary?.dueReviewCount === "number"
          ? data.bellSummary.dueReviewCount
          : null;

      setGlobalCounts((prev) => ({
        total:
          serverExactNeedReview !== null
            ? serverExactNeedReview
            : Math.max(0, prev.total + deltaTotal),
        wrong: Math.max(0, prev.wrong + deltaWrong),
        unsure: Math.max(0, prev.unsure + deltaUnsure),
        due: Math.max(0, prev.due + deltaDue),
      }));

      if (targetExamId) {
        setClassGroups((prev) =>
          prev.map((cg) => {
            const hasExam = cg.exams.some((ex) => ex.examId === targetExamId);
            if (!hasExam) return cg;
            return {
              ...cg,
              totalCards: Math.max(0, cg.totalCards + deltaTotal),
              wrongCount: Math.max(0, cg.wrongCount + deltaWrong),
              unsureCount: Math.max(0, cg.unsureCount + deltaUnsure),
              dueCount: Math.max(0, cg.dueCount + deltaDue),
              exams: cg.exams.map((ex) =>
                ex.examId === targetExamId
                  ? {
                      ...ex,
                      totalCards: Math.max(0, ex.totalCards + deltaTotal),
                      wrongCount: Math.max(0, ex.wrongCount + deltaWrong),
                      unsureCount: Math.max(0, ex.unsureCount + deltaUnsure),
                      dueCount: Math.max(0, ex.dueCount + deltaDue),
                    }
                  : ex
              ),
            };
          })
        );
      }

      if (data?.bellSummary) {
        dispatchNotificationSummary(data.bellSummary);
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
      className="space-y-5 select-none"
    >
      {/* Thanh điều hướng cấp bậc: Lớp -> Bài -> Ôn tập */}
      {step !== "classes" && (
        <nav
          aria-label="Vị trí ôn tập"
          data-testid="review-breadcrumb"
          className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-xs"
        >
          <button
            type="button"
            data-testid="review-back-to-classes"
            onClick={() => {
              setStep("classes");
              setSelectedClassId("");
              setSelectedExamId("");
              setQuickRoundSize(null);
              setRevealed(false);
              setPickedChoiceLabel(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-blue-700 transition-colors hover:bg-blue-50"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>Tất cả lớp</span>
          </button>

          {selectedClass && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <button
                type="button"
                data-testid="review-back-to-exams"
                onClick={() => {
                  setStep("exams");
                  setSelectedExamId("");
                  setQuickRoundSize(null);
                  setRevealed(false);
                  setPickedChoiceLabel(null);
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold transition-colors ${
                  step === "exams"
                    ? "bg-blue-50 text-blue-800"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {selectedClass.classCode} — {selectedClass.className}
                </span>
              </button>
            </>
          )}

          {step === "practice" && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="truncate font-bold text-slate-900">
                {selectedExam
                  ? selectedExam.title
                  : quickRoundSize
                  ? `Vòng ôn nhanh ${quickRoundSize} câu`
                  : "Ôn tập"}
              </span>
            </>
          )}
        </nav>
      )}

      {/* BƯỚC 1: CHỌN LỚP HỌC PHẦN */}
      {step === "classes" && (
        <section data-testid="review-class-list" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Bước 1 · Chọn lớp học phần cần ôn ({visibleClassGroups.length} lớp)
                </h2>
                <span
                  data-testid="review-total-need-count"
                  data-count={globalCounts.total}
                  className="fbu-count-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums"
                >
                  Tổng cần ôn: {globalCounts.total.toLocaleString("vi-VN")} câu
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Tổng kho cá nhân: <strong>{props.totalCardsCount.toLocaleString("vi-VN")}</strong> thẻ ·
                Chỉ hiển thị các học phần còn câu cần ôn tập lại (không cộng trùng lớp dùng chung đề).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <CountStatPill
                label="Câu sai"
                count={globalCounts.wrong}
                tone="rose"
              />
              <CountStatPill
                label="Chưa chắc"
                count={globalCounts.unsure}
                tone="amber"
              />
              <CountStatPill
                label="Đến hạn"
                count={globalCounts.due}
                tone="blue"
              />
            </div>
          </div>

          {visibleClassGroups.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs space-y-3">
              {props.totalCardsCount > 0 ? (
                <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
              ) : (
                <BookOpenCheck className="mx-auto h-9 w-9 text-blue-600" />
              )}
              <h3 className="text-base font-bold text-slate-900">
                {props.totalCardsCount > 0
                  ? "Tuyệt vời! Bạn không còn câu hỏi nào cần ôn tập lại"
                  : "Chưa có câu hỏi nào cần ôn tập"}
              </h3>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-600">
                {props.totalCardsCount > 0
                  ? "Các lớp chưa có câu sai, câu chưa chắc hay thẻ đến hạn sẽ tự động ẩn đi cho gọn."
                  : "Hãy hoàn thành ít nhất 1 bài kiểm tra trong lớp học phần để hệ thống tự động tổng hợp câu sai, câu chưa chắc và thẻ đến hạn cho bạn."}
              </p>
              <Link
                href="/student"
                className="inline-flex items-center justify-center rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Đi tới danh sách bài kiểm tra
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleClassGroups.map((cls) => (
                <button
                  key={cls.classId}
                  type="button"
                  data-testid={`review-class-card-${cls.classCode}`}
                  onClick={() => handleSelectClass(cls)}
                  className="group flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-blue-300 hover:shadow-md active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700">
                        <GraduationCap className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold uppercase tracking-wide text-blue-700">
                          {cls.classCode}
                        </div>
                        <div className="text-sm font-bold leading-snug text-slate-900 break-words">
                          {cls.className}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {cls.exams.length} bài cần ôn · {cls.totalCards} câu cần ôn
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                    <CountStatPill
                      label="Câu sai"
                      count={cls.wrongCount}
                      tone="rose"
                    />
                    <CountStatPill
                      label="Chưa chắc"
                      count={cls.unsureCount}
                      tone="amber"
                    />
                    <CountStatPill
                      label="Đến hạn"
                      count={cls.dueCount}
                      tone="blue"
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* BƯỚC 2: CHỌN BÀI TRONG LỚP ĐÃ CHỌN + VÒNG ÔN NHANH PHẠM VI LỚP */}
      {step === "exams" && selectedClass && (
        <section data-testid="review-exam-list" className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wide text-blue-700">
                  Bước 2 · Các bài trong lớp {selectedClass.classCode}
                </div>
                <h2 className="mt-0.5 text-base font-bold text-slate-900 break-words">
                  {selectedClass.className}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <CountStatPill
                  label="Câu sai"
                  count={selectedClass.wrongCount}
                  tone="rose"
                />
                <CountStatPill
                  label="Chưa chắc"
                  count={selectedClass.unsureCount}
                  tone="amber"
                />
                <CountStatPill
                  label="Đến hạn"
                  count={selectedClass.dueCount}
                  tone="blue"
                />
              </div>
            </div>

            {/* Vòng ôn nhanh 10/20/30 câu trong phạm vi lớp đang chọn */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                <Sparkles className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                Vòng ôn nhanh trong lớp {selectedClass.classCode}:
              </span>
              {([10, 20, 30] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  data-testid={`btn-class-quick-round-${sz}`}
                  disabled={loadingBatch || selectedClass.totalCards === 0}
                  onClick={() => handleStartQuickRound(sz)}
                  className="inline-flex min-h-[34px] items-center justify-center rounded-xl border border-amber-300 bg-amber-50 px-3 py-1 font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
                >
                  {sz} câu
                </button>
              ))}
              {loadingBatch && (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              )}
            </div>
          </div>

          {selectedClass.exams.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs space-y-2.5">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
              <h3 className="text-base font-bold text-slate-900">
                Lớp {selectedClass.classCode} chưa có thẻ ôn tập nào
              </h3>
              <p className="mx-auto max-w-md text-xs text-slate-600">
                Bạn chưa làm bài kiểm tra nào (hoặc bài chưa mở đáp án) trong lớp này.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {selectedClass.exams.map((ex) => (
                <button
                  key={ex.examId}
                  type="button"
                  data-testid={`review-exam-card-${ex.shareCode}`}
                  disabled={loadingBatch}
                  onClick={() => handleSelectExam(ex)}
                  className="group flex h-full w-full flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-blue-300 hover:shadow-md active:scale-[0.995] disabled:opacity-60"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono font-semibold text-slate-700">
                          {ex.shareCode}
                        </span>
                        <span>{ex.subject}</span>
                        <span>·</span>
                        <span>{ex.totalCards} câu cần ôn</span>
                      </div>
                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
                    </div>
                    <div className="text-sm font-bold leading-snug text-slate-900 break-words group-hover:text-blue-700">
                      {ex.title}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                    <CountStatPill
                      label="Câu sai"
                      count={ex.wrongCount}
                      tone="rose"
                    />
                    <CountStatPill
                      label="Chưa chắc"
                      count={ex.unsureCount}
                      tone="amber"
                    />
                    <CountStatPill
                      label="Đến hạn"
                      count={ex.dueCount}
                      tone="blue"
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* BƯỚC 3: ÔN CÂU SAI / CHƯA CHẮC / ĐẾN HẠN / VÒNG ÔN NHANH TRONG PHẠM VI ĐÃ CHỌN */}
      {step === "practice" && (
        <div data-testid="review-practice-panel" className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-blue-700">
                  {selectedClass
                    ? `Lớp ${selectedClass.classCode} — ${selectedClass.className}`
                    : "Phạm vi đã chọn"}
                </div>
                <h2 className="mt-0.5 text-base font-bold text-slate-900 break-words">
                  {selectedExam
                    ? selectedExam.title
                    : `Ôn tập trong lớp ${selectedClass?.classCode ?? ""}`}
                </h2>
              </div>
              {loadingBatch && (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                data-testid="btn-review-wrong-only"
                disabled={loadingBatch}
                onClick={() =>
                  void loadReviewBatch({
                    classId: selectedClassId || undefined,
                    examId: selectedExamId || undefined,
                    mode: "wrong",
                    quickRound: null,
                  })
                }
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
                  reviewMode === "wrong" && !quickRoundSize
                    ? "bg-rose-600 text-white shadow-2xs"
                    : "border border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100/70"
                }`}
              >
                <XCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Câu sai ({totals.wrong})</span>
              </button>
              <button
                type="button"
                data-testid="btn-review-unsure-only"
                disabled={loadingBatch}
                onClick={() =>
                  void loadReviewBatch({
                    classId: selectedClassId || undefined,
                    examId: selectedExamId || undefined,
                    mode: "unsure",
                    quickRound: null,
                  })
                }
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
                  reviewMode === "unsure" && !quickRoundSize
                    ? "bg-amber-600 text-white shadow-2xs"
                    : "border border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100/70"
                }`}
              >
                <Flag className="h-3.5 w-3.5 shrink-0" />
                <span>Chưa chắc ({totals.unsure})</span>
              </button>
              <button
                type="button"
                data-testid="btn-review-due-only"
                disabled={loadingBatch}
                onClick={() =>
                  void loadReviewBatch({
                    classId: selectedClassId || undefined,
                    examId: selectedExamId || undefined,
                    mode: "due",
                    quickRound: null,
                  })
                }
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
                  reviewMode === "due" && !quickRoundSize
                    ? "bg-blue-700 text-white shadow-2xs"
                    : "border border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100/70"
                }`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>Đến hạn ({totals.due})</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                <Sparkles className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                Vòng ôn nhanh ({selectedExam ? "bài này" : "lớp này"}):
              </span>
              {([10, 20, 30] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  data-testid={`btn-quick-round-${sz}`}
                  disabled={loadingBatch}
                  onClick={() => handleStartQuickRound(sz)}
                  className={`inline-flex min-h-[32px] items-center justify-center rounded-lg px-2.5 py-1 font-bold transition ${
                    quickRoundSize === sz
                      ? "bg-amber-500 text-amber-950 shadow-2xs ring-1 ring-amber-600"
                      : "border border-amber-300 bg-white text-amber-900 hover:bg-amber-50"
                  }`}
                >
                  {sz} câu
                </button>
              ))}
              <span className="text-[11px] text-slate-500">
                Đã ôn{" "}
                <strong className="text-emerald-700 tabular-nums">
                  {completedInBatch}/{batchTotal}
                </strong>{" "}
                thẻ trong lượt này
              </span>
            </div>
          </section>

          <AnimatePresence mode="wait">
            {!current ? (
              <motion.div
                key="review-empty-scope"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22, ease: UX_EASE }}
                className="rounded-2xl border border-emerald-200 bg-white p-6 sm:p-10 text-center shadow-sm space-y-3"
              >
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <h3 className="text-lg font-bold text-slate-900">
                  {batchTotal > 0
                    ? "Tuyệt vời! Bạn đã ôn xong lượt này"
                    : reviewMode === "wrong"
                    ? "Không còn câu sai nào trong mục này"
                    : reviewMode === "unsure"
                    ? "Không còn câu chưa chắc nào trong mục này"
                    : "Không còn thẻ đến hạn nào trong mục này"}
                </h3>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-600">
                  Bạn có thể chuyển sang tab Câu sai / Chưa chắc / Đến hạn, chọn Vòng ôn nhanh 10/20/30 câu hoặc quay lại chọn bài / lớp khác.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {selectedClass && (
                    <button
                      type="button"
                      onClick={() => {
                        setStep("exams");
                        setSelectedExamId("");
                        setQuickRoundSize(null);
                      }}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Chọn bài khác trong {selectedClass.classCode}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setStep("classes");
                      setSelectedClassId("");
                      setSelectedExamId("");
                      setQuickRoundSize(null);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Về danh sách lớp
                  </button>
                </div>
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
                    <span className="break-words text-slate-500">
                      Từ bài: {current.examTitle}
                    </span>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
                    Đã ôn {current.reviewCount} lần · Chu kỳ{" "}
                    {current.intervalDays} ngày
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
                            {c.content
                              ? `${c.label}. ${c.content}`
                              : `(${c.label})`}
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
                            <strong>Giải thích:</strong>{" "}
                            {current.question.explanation}
                          </p>
                        )}
                      </div>

                      <div
                        className={`grid gap-3 ${
                          answeredWrongByPick ||
                          (current.question.choices.length > 0 &&
                            !pickedChoiceLabel)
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
                              : current.question.choices.length > 0 &&
                                !pickedChoiceLabel
                              ? "Đã xem đáp án — Ôn lại sớm (+0đ)"
                              : "Chưa nhớ — Ôn lại sớm (+0đ)"}
                          </span>
                        </button>
                        {!answeredWrongByPick &&
                          !(
                            current.question.choices.length > 0 &&
                            !pickedChoiceLabel
                          ) && (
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
                                  ? current.isDue
                                    ? "Chọn đúng! Tiếp tục (+5 Điểm Chăm)"
                                    : "Chọn đúng! Tiếp tục"
                                  : current.isDue
                                  ? "Đã nhớ (+5 Điểm Chăm)"
                                  : "Đã nhớ! Tiếp tục"}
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
      )}
    </div>
  );
}
