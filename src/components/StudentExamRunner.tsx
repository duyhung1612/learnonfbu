"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Send,
  WifiOff,
  XCircle,
} from "lucide-react";
import { formatDuration } from "@/lib/grading";

export interface RunnerChoice {
  id: string;
  displayLabel: string;
  content: string;
}

export interface RunnerFeedback {
  isCorrect: boolean;
  correctChoiceId: string | null;
  correctDisplayLabel: string;
  explanation: string;
}

export interface RunnerQuestion {
  id: string;
  displayNumber: number;
  content: string;
  selectedChoiceId: string | null;
  timeSpentSeconds?: number;
  choices: RunnerChoice[];
  feedback: RunnerFeedback | null;
}

export interface RunnerAttemptData {
  id: string;
  attemptNumber: number;
  startedAt: string;
  expiresAt: string;
  serverNow: string;
  exam: {
    id: string;
    title: string;
    subject: string;
    durationMinutes: number;
    displayMode: "ONE_BY_ONE" | "ALL_IN_ONE";
    revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
  };
  questions: RunnerQuestion[];
}

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function getServerOnlineSnapshot() {
  return true;
}

export function StudentExamRunner({ initialAttempt }: { initialAttempt: RunnerAttemptData }) {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const [questions, setQuestions] = useState<RunnerQuestion[]>(
    initialAttempt.questions
  );
  const [currentIdx, setCurrentIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );
  const [saveError, setSaveError] = useState("");
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    Math.max(
      0,
      Math.floor(
        (new Date(initialAttempt.expiresAt).getTime() -
          new Date(initialAttempt.serverNow).getTime()) /
          1000
      )
    )
  );
  const autoSubmittedRef = useRef(false);
  const storageKey = `fbu_attempt_${initialAttempt.id}`;
  const spentSecondsMapRef = useRef<Record<string, number>>(
    Object.fromEntries(
      initialAttempt.questions
        .filter((q) => typeof q.timeSpentSeconds === "number" && q.timeSpentSeconds > 0)
        .map((q) => [q.id, q.timeSpentSeconds as number])
    )
  );
  const activeFocusRef = useRef<{ questionId: string; sinceMs: number } | null>(null);

  const flushQuestionTiming = useCallback((nextQuestionId?: string) => {
    const now = Date.now();
    const cur = activeFocusRef.current;
    if (cur && typeof document !== "undefined" && !document.hidden) {
      const deltaSec = Math.max(0, Math.round((now - cur.sinceMs) / 1000));
      if (deltaSec > 0) {
        spentSecondsMapRef.current[cur.questionId] =
          (spentSecondsMapRef.current[cur.questionId] || 0) + deltaSec;
      }
    }
    if (nextQuestionId) {
      activeFocusRef.current = { questionId: nextQuestionId, sinceMs: now };
    } else if (cur) {
      activeFocusRef.current = { questionId: cur.questionId, sinceMs: now };
    }
  }, []);

  const submitExam = useCallback(
    async (isAuto: boolean) => {
      if (submitting) return;
      flushQuestionTiming();
      setSubmitting(true);
      setSaveError("");
      try {
        const res = await fetch(
          `/api/student/attempts/${initialAttempt.id}/submit`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              autoSubmitted: isAuto,
              questionTimings: spentSecondsMapRef.current,
            }),
          }
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setSaveError(data.error || "Không thể nộp bài. Vui lòng thử lại.");
          setSubmitting(false);
          return;
        }
        try {
          localStorage.removeItem(storageKey);
        } catch {
          // ignore
        }
        router.replace(`/student/attempts/${initialAttempt.id}/result`);
      } catch {
        setSaveError(
          "Mất kết nối khi nộp bài. Hệ thống sẽ thử lại khi có mạng."
        );
        setSubmitting(false);
      }
    },
    [flushQuestionTiming, initialAttempt.id, router, storageKey, submitting]
  );

  // Theo dõi thời gian trên từng câu hỏi (tạm dừng khi chuyển tab)
  const currentVisibleQId =
    initialAttempt.exam.displayMode === "ONE_BY_ONE"
      ? questions[currentIdx]?.id
      : questions[0]?.id;

  useEffect(() => {
    if (currentVisibleQId && !activeFocusRef.current) {
      activeFocusRef.current = {
        questionId: currentVisibleQId,
        sinceMs: Date.now(),
      };
    } else if (
      initialAttempt.exam.displayMode === "ONE_BY_ONE" &&
      currentVisibleQId
    ) {
      flushQuestionTiming(currentVisibleQId);
    }
  }, [currentVisibleQId, flushQuestionTiming, initialAttempt.exam.displayMode]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        flushQuestionTiming();
      } else if (activeFocusRef.current) {
        activeFocusRef.current.sinceMs = Date.now();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [flushQuestionTiming]);

  // Đồng bộ đáp án lưu tạm trong localStorage nếu vừa mất mạng
  const syncPendingAnswers = useCallback(async () => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const pending = JSON.parse(raw) as Record<string, string>;
      const entries = Object.entries(pending);
      if (entries.length === 0) return;

      for (const [questionId, choiceId] of entries) {
        await fetch(`/api/student/attempts/${initialAttempt.id}/answer`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId, choiceId }),
        });
      }
      localStorage.removeItem(storageKey);
    } catch {
      // Sẽ đồng bộ lại ở lần có mạng tiếp theo
    }
  }, [initialAttempt.id, storageKey]);

  // Đồng bộ đáp án tạm khi có mạng lại
  useEffect(() => {
    const onOnline = () => {
      syncPendingAnswers();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
    };
  }, [syncPendingAnswers]);

  // Cảnh báo khi rời trang giữa lúc làm bài
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!autoSubmittedRef.current && !submitting) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [submitting]);

  // Đồng hồ đếm ngược + tự nộp khi hết giờ
  useEffect(() => {
    const serverOffsetMs =
      new Date(initialAttempt.serverNow).getTime() - Date.now();
    const expiresMs = new Date(initialAttempt.expiresAt).getTime();

    const timer = setInterval(() => {
      const left = Math.max(
        0,
        Math.floor((expiresMs - (Date.now() + serverOffsetMs)) / 1000)
      );
      setRemainingSeconds(left);
      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        clearInterval(timer);
        submitExam(true);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [initialAttempt.expiresAt, initialAttempt.serverNow, submitExam]);

  async function handleSelectChoice(questionId: string, choiceId: string) {
    const targetQ = questions.find((q) => q.id === questionId);
    if (!targetQ) return;

    // Ở chế độ Ôn tập, câu đã chấm xong sẽ khóa lại trong lượt làm đó
    if (
      initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      targetQ.feedback
    ) {
      return;
    }

    setSaveError("");
    setSavingQuestionId(questionId);
    flushQuestionTiming(questionId);
    const timeSpentSeconds = spentSecondsMapRef.current[questionId] ?? 0;

    // Cập nhật giao diện ngay lập tức
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId ? { ...q, selectedChoiceId: choiceId } : q
      )
    );

    // Backup localStorage đề phòng mất mạng
    try {
      const raw = localStorage.getItem(storageKey);
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      map[questionId] = choiceId;
      localStorage.setItem(storageKey, JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }

    try {
      const res = await fetch(
        `/api/student/attempts/${initialAttempt.id}/answer`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId, choiceId, timeSpentSeconds }),
        }
      );
      const data = await res.json();

      if (res.status === 409 && (data.expired || data.finished)) {
        autoSubmittedRef.current = true;
        router.replace(`/student/attempts/${initialAttempt.id}/result`);
        return;
      }

      if (!res.ok) {
        setSaveError(data.error || "Không thể lưu đáp án.");
        return;
      }

      // Xóa khỏi queue tạm sau khi server đã lưu thành công
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const map = JSON.parse(raw) as Record<string, string>;
          delete map[questionId];
          localStorage.setItem(storageKey, JSON.stringify(map));
        }
      } catch {
        // ignore
      }

      if (data.feedback) {
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === questionId ? { ...q, feedback: data.feedback } : q
          )
        );
      }
    } catch {
      setSaveError(
        "Mất kết nối mạng: đáp án đã được lưu tạm trên máy và sẽ tự đồng bộ khi có mạng lại."
      );
    } finally {
      setSavingQuestionId(null);
    }
  }

  const answeredCount = questions.filter((q) => Boolean(q.selectedChoiceId)).length;
  const unansweredCount = questions.length - answeredCount;
  const isPractice = initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE";
  const isOneByOne = initialAttempt.exam.displayMode === "ONE_BY_ONE";
  const visibleQuestions = isOneByOne
    ? [questions[currentIdx]].filter(Boolean)
    : questions;

  const timerUrgent = remainingSeconds <= 60;
  const timerWarning = remainingSeconds > 60 && remainingSeconds <= 180;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header tối giản tập trung tối đa cho việc làm bài */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-xs font-bold text-white">
              FBU
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-blue-700">Learn on FBU</div>
              <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {initialAttempt.exam.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 sm:inline-block">
              {answeredCount}/{questions.length} câu
            </span>
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-mono text-sm font-bold transition-colors duration-200 ${
                timerUrgent
                  ? "border-red-400 bg-red-50 text-red-700 fbu-timer-urgent"
                  : timerWarning
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-slate-200 bg-slate-100 text-slate-900"
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatDuration(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{submitting ? "Đang nộp..." : "Nộp bài"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        {!isOnline && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Đang mất kết nối mạng. Các đáp án bạn chọn được lưu tạm trên trình
              duyệt và sẽ tự động gửi lên khi có mạng trở lại.
            </span>
          </div>
        )}

        {saveError && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>{saveError}</span>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          {/* Khu vực câu hỏi */}
          <div className="space-y-4">
            {visibleQuestions.map((q) => {
              const lockedInPractice = isPractice && Boolean(q.feedback);

              return (
                <div
                  key={q.id}
                  id={`exam-q-${q.displayNumber}`}
                  onMouseEnter={() => {
                    if (!isOneByOne) flushQuestionTiming(q.id);
                  }}
                  onFocusCapture={() => {
                    if (!isOneByOne) flushQuestionTiming(q.id);
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                      Câu {q.displayNumber} / {questions.length}
                    </span>
                    {savingQuestionId === q.id ? (
                      <span className="text-xs text-slate-400">Đang lưu...</span>
                    ) : q.selectedChoiceId ? (
                      <span className="text-xs font-semibold text-blue-700">
                        Đã chọn đáp án
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Chưa làm</span>
                    )}
                  </div>

                  <p className="whitespace-pre-line text-base font-medium leading-relaxed text-slate-900">
                    {q.content}
                  </p>

                  <div className="mt-4 space-y-2.5">
                    {q.choices.map((c) => {
                      const isSelected = q.selectedChoiceId === c.id;
                      const isCorrectChoice =
                        q.feedback?.correctChoiceId === c.id;
                      const isWrongSelected =
                        q.feedback && isSelected && !q.feedback.isCorrect;

                      let styleClass =
                        "border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/40 text-slate-800";
                      if (q.feedback) {
                        if (isCorrectChoice) {
                          styleClass =
                            "border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold";
                        } else if (isWrongSelected) {
                          styleClass =
                            "border-red-500 bg-red-50 text-red-950 font-semibold";
                        } else {
                          styleClass = "border-slate-200 bg-slate-50 text-slate-500";
                        }
                      } else if (isSelected) {
                        styleClass =
                          "border-blue-600 bg-blue-50 text-blue-950 font-semibold ring-2 ring-blue-100";
                      }

                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={lockedInPractice}
                          onClick={() => handleSelectChoice(q.id, c.id)}
                          className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-all duration-200 active:scale-[0.99] ${styleClass} disabled:cursor-default`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-all duration-150 ${
                              q.feedback && isCorrectChoice
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : q.feedback && isWrongSelected
                                ? "border-red-600 bg-red-600 text-white"
                                : isSelected
                                ? "border-blue-700 bg-blue-700 text-white scale-105"
                                : "border-slate-300 bg-slate-100 text-slate-700"
                            }`}
                          >
                            {c.displayLabel}
                          </span>
                          <span className="flex-1 pt-0.5">{c.content}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Phản hồi ngay lập tức ở chế độ Ôn tập */}
                  <AnimatePresence initial={false}>
                    {q.feedback && (
                      <motion.div
                        key={`feedback-${q.id}`}
                        initial={
                          prefersReduced ? false : { opacity: 0, y: -6 }
                        }
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, ease: "easeOut" }}
                        className={`mt-4 rounded-xl border p-4 text-sm ${
                          q.feedback.isCorrect
                            ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                            : "border-red-300 bg-red-50 text-red-950"
                        }`}
                      >
                        <div className="flex items-center gap-2 font-bold">
                          {q.feedback.isCorrect ? (
                            <>
                              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                              <span>Đúng</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="h-5 w-5 text-red-600" />
                              <span>
                                Sai — Đáp án đúng là{" "}
                                {q.feedback.correctDisplayLabel}
                              </span>
                            </>
                          )}
                        </div>
                        {q.feedback.explanation && (
                          <p className="mt-2 text-xs leading-relaxed">
                            <strong>Giải thích:</strong> {q.feedback.explanation}
                          </p>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}

            {isOneByOne && (
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Câu trước
                </button>
                <button
                  type="button"
                  disabled={currentIdx >= questions.length - 1}
                  onClick={() =>
                    setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
                >
                  Câu tiếp theo
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Bảng câu hỏi bên phải */}
          <aside className="space-y-4">
            <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-sm font-bold text-slate-900">
                Tiến độ làm bài
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Đã làm:{" "}
                <strong className="text-blue-700">
                  {answeredCount}/{questions.length}
                </strong>{" "}
                câu
              </div>

              <div className="mt-4 grid grid-cols-5 gap-2">
                {questions.map((q, idx) => {
                  const answered = Boolean(q.selectedChoiceId);
                  const active = isOneByOne && idx === currentIdx;
                  const practiceCorrect = q.feedback?.isCorrect === true;
                  const practiceWrong = q.feedback?.isCorrect === false;

                  let btnClass =
                    "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100";
                  if (practiceCorrect) {
                    btnClass =
                      "border-emerald-500 bg-emerald-100 text-emerald-900 font-bold";
                  } else if (practiceWrong) {
                    btnClass =
                      "border-red-500 bg-red-100 text-red-900 font-bold";
                  } else if (answered) {
                    btnClass =
                      "border-blue-600 bg-blue-600 text-white font-bold";
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        if (isOneByOne) {
                          setCurrentIdx(idx);
                        } else {
                          document
                            .getElementById(`exam-q-${q.displayNumber}`)
                            ?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }
                      }}
                      className={`h-9 rounded-lg border text-xs transition ${btnClass} ${
                        active ? "ring-2 ring-slate-900" : ""
                      }`}
                    >
                      {q.displayNumber}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={submitting}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? "Đang nộp..." : "Nộp bài ngay"}</span>
              </button>
            </div>
          </aside>
        </div>
      </main>

      {/* Xác nhận nộp bài chỉ hiện khi học sinh bấm Nộp bài */}
      <AnimatePresence>
        {confirmOpen && (
          <motion.div
            key="submit-modal-backdrop"
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          >
            <motion.div
              key="submit-modal-card"
              initial={prefersReduced ? false : { opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReduced ? undefined : { opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            >
              <h2 className="text-lg font-bold text-slate-900">
                Xác nhận nộp bài?
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Bạn đã làm <strong>{answeredCount}/{questions.length}</strong> câu.
                {unansweredCount > 0 && (
                  <span className="block mt-1 font-semibold text-amber-700">
                    Còn {unansweredCount} câu chưa chọn đáp án.
                  </span>
                )}
              </p>
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                >
                  Làm tiếp
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setConfirmOpen(false);
                    autoSubmittedRef.current = true;
                    submitExam(false);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{submitting ? "Đang chấm bài..." : "Xác nhận nộp"}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
