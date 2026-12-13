"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Headphones,
  Link2,
  ListChecks,
  Loader2,
  PenLine,
  PlayCircle,
  Send,
  X,
} from "lucide-react";
import type { QuestionKind } from "@/lib/parsers/types";
import {
  buildSkillNavGroups,
  type StudentSkillNavExamSummary,
  type StudentSkillNavGroup,
} from "@/lib/student-skill-nav";

export interface StudentSkillBarClassOption {
  classId: string;
  code: string;
  name: string;
}

export interface RunnerSwitchContext {
  currentExamId: string;
  currentExamTitle: string;
  currentSkillLabel: string;
  answeredCount: number;
  totalQuestions: number;
  remainingTimeLabel: string;
  hasIncompleteMatching: boolean;
  hasSectionInAttempt: (kind: QuestionKind) => boolean;
  onSelectInternalSection: (kind: QuestionKind) => void;
  onPauseAndLeave: () => Promise<void>;
  onSubmitAndLeave: () => Promise<{ ok: boolean; error?: string }>;
  onJumpToMissingMatching?: () => void;
}

function renderSkillIcon(kind: QuestionKind, className: string) {
  switch (kind) {
    case "MULTIPLE_CHOICE":
      return <ListChecks className={className} />;
    case "READING":
      return <BookOpen className={className} />;
    case "ESSAY":
      return <PenLine className={className} />;
    case "LISTENING":
      return <Headphones className={className} />;
    case "MATCHING":
      return <Link2 className={className} />;
  }
}

export function StudentPinnedSkillBar({
  exams,
  activeSkillKey = null,
  currentExamId = null,
  preferredExamId = null,
  customOrder,
  currentAttemptQuestionsByType,
  classes,
  selectedClassId = "ALL",
  onSelectClassId,
  onSelectSkillFilter,
  embeddedInStickyHeader = false,
  runnerContext,
}: {
  exams: StudentSkillNavExamSummary[];
  activeSkillKey?: QuestionKind | null;
  currentExamId?: string | null;
  preferredExamId?: string | null;
  customOrder?: QuestionKind[];
  currentAttemptQuestionsByType?: Partial<Record<QuestionKind, number>>;
  classes?: StudentSkillBarClassOption[];
  selectedClassId?: string;
  onSelectClassId?: (classId: string) => void;
  onSelectSkillFilter?: (skill: QuestionKind | null) => void;
  embeddedInStickyHeader?: boolean;
  runnerContext?: RunnerSwitchContext;
}) {
  const router = useRouter();
  const trackRef = useRef<HTMLDivElement>(null);
  const pillBtnRefs = useRef<Partial<Record<QuestionKind, HTMLButtonElement | null>>>({});

  const [traySkillKey, setTraySkillKey] = useState<QuestionKind | null>(null);
  const [switchingBusy, setSwitchingBusy] = useState(false);
  const [switchError, setSwitchError] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<{
    skillKey: QuestionKind;
    skillLabel: string;
    targetExam: StudentSkillNavExamSummary;
    conflictingActiveExam: StudentSkillNavExamSummary | null;
  } | null>(null);

  const scopedExams = useMemo(() => {
    if (!classes || classes.length <= 1 || !selectedClassId || selectedClassId === "ALL") {
      return exams;
    }
    return exams.filter(
      (ex) =>
        ex.assignedClassIds.includes(selectedClassId) ||
        ex.assignedClassIds.length === 0
    );
  }, [classes, exams, selectedClassId]);

  const groups = useMemo(
    () =>
      buildSkillNavGroups(scopedExams, {
        preferredExamId: preferredExamId ?? currentExamId,
        customOrder,
        currentAttemptQuestionsByType,
      }),
    [
      scopedExams,
      preferredExamId,
      currentExamId,
      customOrder,
      currentAttemptQuestionsByType,
    ]
  );

  // Giữ nút đang chọn gọn trong tầm mắt khi cuộn ngang trên màn hình điện thoại nhỏ
  useEffect(() => {
    if (!activeSkillKey) return;
    const track = trackRef.current;
    const btn = pillBtnRefs.current[activeSkillKey];
    if (!track || !btn) return;
    if (track.scrollWidth <= track.clientWidth + 2) return;

    const btnLeft = btn.offsetLeft;
    const btnWidth = btn.offsetWidth;
    const targetScrollLeft = Math.max(
      0,
      btnLeft - track.clientWidth / 2 + btnWidth / 2
    );
    track.scrollTo({ left: targetScrollLeft, behavior: "smooth" });
  }, [activeSkillKey, groups.length]);

  if (groups.length === 0) {
    return null;
  }

  const trayGroup = traySkillKey
    ? groups.find((g) => g.key === traySkillKey) ?? null
    : null;

  async function launchTargetExam(
    targetExam: StudentSkillNavExamSummary,
    skillKey: QuestionKind,
    autoStartIfNeeded: boolean
  ) {
    setSwitchError("");
    if (
      currentExamId &&
      targetExam.id === currentExamId &&
      !runnerContext
    ) {
      setTraySkillKey(null);
      router.push(`/student/exams/${targetExam.id}?section=${skillKey}`);
      return;
    }

    if (targetExam.activeAttemptId) {
      setTraySkillKey(null);
      router.push(
        `/student/attempts/${targetExam.activeAttemptId}?section=${skillKey}`
      );
      return;
    }

    if (autoStartIfNeeded && targetExam.canStart) {
      setSwitchingBusy(true);
      try {
        const res = await fetch(`/api/student/exams/${targetExam.id}/start`, {
          method: "POST",
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.attemptId) {
          setTraySkillKey(null);
          router.push(`/student/attempts/${data.attemptId}?section=${skillKey}`);
          return;
        }
        setTraySkillKey(null);
        router.push(`/student/exams/${targetExam.id}?section=${skillKey}`);
      } catch {
        setSwitchError("Lỗi kết nối khi chuyển phần. Vui lòng thử lại.");
        setSwitchingBusy(false);
      }
      return;
    }

    setTraySkillKey(null);
    router.push(`/student/exams/${targetExam.id}?section=${skillKey}`);
  }

  function handleSelectSpecificExam(
    targetExam: StudentSkillNavExamSummary,
    skillKey: QuestionKind,
    skillLabel: string
  ) {
    setSwitchError("");
    if (runnerContext) {
      if (
        targetExam.id === runnerContext.currentExamId &&
        runnerContext.hasSectionInAttempt(skillKey)
      ) {
        setTraySkillKey(null);
        runnerContext.onSelectInternalSection(skillKey);
        return;
      }

      setPendingConfirm({
        skillKey,
        skillLabel,
        targetExam,
        conflictingActiveExam: null,
      });
      return;
    }

    const conflicting =
      exams.find(
        (ex) => Boolean(ex.activeAttemptId) && ex.id !== targetExam.id
      ) ?? null;

    if (conflicting) {
      setPendingConfirm({
        skillKey,
        skillLabel,
        targetExam,
        conflictingActiveExam: conflicting,
      });
      return;
    }

    void launchTargetExam(targetExam, skillKey, false);
  }

  function handleClickSkillPill(group: StudentSkillNavGroup) {
    setSwitchError("");

    // Nếu đang làm 1 đề tổng hợp có sẵn phần này bên trong -> chuyển thẳng ngay, không mất lượt
    if (runnerContext && runnerContext.hasSectionInAttempt(group.key)) {
      setTraySkillKey(null);
      runnerContext.onSelectInternalSection(group.key);
      return;
    }

    // Nếu phần kỹ năng có từ 2 bài trở lên -> mở khay chọn nhanh ngay dưới thanh nút tròn + lọc danh sách (nếu đang ở trang danh sách)
    if (group.exams.length > 1) {
      const nextTray = traySkillKey === group.key ? null : group.key;
      setTraySkillKey(nextTray);
      if (onSelectSkillFilter) {
        onSelectSkillFilter(nextTray);
      }
      return;
    }

    handleSelectSpecificExam(group.primaryExam, group.key, group.label);
  }

  async function handleConfirmPauseAndSwitch() {
    if (!pendingConfirm || switchingBusy) return;
    const { targetExam, skillKey } = pendingConfirm;
    setSwitchingBusy(true);
    setSwitchError("");
    try {
      if (runnerContext) {
        await runnerContext.onPauseAndLeave();
      }
      await launchTargetExam(targetExam, skillKey, Boolean(runnerContext));
    } catch {
      setSwitchError("Không thể chuyển phần lúc này. Vui lòng thử lại.");
      setSwitchingBusy(false);
    }
  }

  async function handleConfirmSubmitAndSwitch() {
    if (!pendingConfirm || !runnerContext || switchingBusy) return;
    const { targetExam, skillKey } = pendingConfirm;
    setSwitchingBusy(true);
    setSwitchError("");
    try {
      const res = await runnerContext.onSubmitAndLeave();
      if (!res.ok) {
        setSwitchError(res.error || "Không thể nộp bài lúc này.");
        setSwitchingBusy(false);
        return;
      }
      await launchTargetExam(targetExam, skillKey, true);
    } catch {
      setSwitchError("Lỗi kết nối khi nộp bài và chuyển phần.");
      setSwitchingBusy(false);
    }
  }

  const wrapperClassName = embeddedInStickyHeader
    ? "w-full max-w-full min-w-0 border-t border-slate-200/80 bg-slate-50/90"
    : "sticky z-20 w-full max-w-full min-w-0 border-b border-slate-200/90 bg-white/95 backdrop-blur-xs shadow-2xs top-[var(--fbu-header-h,101px)] lg:top-[var(--fbu-header-h,57px)]";

  return (
    <>
      <div className={wrapperClassName} data-testid="student-pinned-skill-bar">
        <div className="mx-auto w-full max-w-6xl min-w-0">
          {classes && classes.length > 1 && onSelectClassId && (
            <div className="flex w-full min-w-0 items-center gap-1.5 overflow-x-auto overflow-y-hidden border-b border-slate-100 px-4 py-1.5 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6">
              <span className="shrink-0 font-bold text-slate-500">Học phần:</span>
              <button
                type="button"
                onClick={() => {
                  setTraySkillKey(null);
                  onSelectClassId("ALL");
                }}
                className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 font-bold transition ${
                  selectedClassId === "ALL"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Tất cả ({classes.length})
              </button>
              {classes.map((cls) => (
                <button
                  key={cls.classId}
                  type="button"
                  onClick={() => {
                    setTraySkillKey(null);
                    onSelectClassId(cls.classId);
                  }}
                  title={`${cls.code} — ${cls.name}`}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 font-bold transition ${
                    selectedClassId === cls.classId
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {cls.code}
                </button>
              ))}
              <span aria-hidden="true" className="w-2 shrink-0 sm:hidden" />
            </div>
          )}

          <div
            ref={trackRef}
            role="tablist"
            aria-label="Các phần kỹ năng học phần"
            className="flex w-full min-w-0 items-center gap-2 overflow-x-auto overflow-y-hidden px-4 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6 md:flex-wrap md:gap-3 md:overflow-visible md:py-3"
          >
            {groups.map((g) => {
              const isActive =
                activeSkillKey === g.key || traySkillKey === g.key;
              return (
                <button
                  key={g.key}
                  ref={(el) => {
                    pillBtnRefs.current[g.key] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`skill-pill-${g.key}`}
                  title={`${g.label} (${g.englishHint}) — ${g.questionCount} câu`}
                  onClick={() => handleClickSkillPill(g)}
                  className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-full border-2 min-h-[44px] px-4 py-2 text-sm font-bold transition-all duration-150 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 md:min-h-[48px] md:px-5 md:py-2.5 md:text-[15px] ${
                    isActive
                      ? "border-blue-700 bg-blue-700 text-white shadow-md shadow-blue-700/25 ring-2 ring-blue-300/80"
                      : "border-slate-200 bg-white text-slate-800 shadow-2xs hover:border-blue-400 hover:bg-blue-50/60 hover:text-blue-800"
                  }`}
                >
                  {renderSkillIcon(
                    g.key,
                    `h-4 w-4 shrink-0 md:h-[18px] md:w-[18px] ${
                      isActive ? "text-white" : g.iconColor
                    }`
                  )}
                  <span>{g.label}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                      isActive
                        ? "bg-white/25 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {g.questionCount} câu
                  </span>
                  {g.hasActiveAttempt && !isActive && (
                    <span
                      title="Phần này đang có bài làm dở"
                      className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                    />
                  )}
                </button>
              );
            })}
            <span aria-hidden="true" className="w-2 shrink-0 md:hidden" />
          </div>

          {trayGroup && trayGroup.exams.length > 1 && (
            <div
              data-testid="skill-multi-exam-tray"
              className="border-t border-slate-200 bg-slate-50/90 px-4 py-2.5 sm:px-6"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Chọn bài trong phần {trayGroup.label} ({trayGroup.exams.length} bài):
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTraySkillKey(null);
                    if (onSelectSkillFilter) onSelectSkillFilter(null);
                  }}
                  aria-label="Đóng danh sách bài"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {trayGroup.exams.map((ex) => {
                  const qCnt =
                    ex.questionCountsByType[trayGroup.key] ?? ex.questionCount;
                  const isCurrent = currentExamId === ex.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() =>
                        handleSelectSpecificExam(
                          ex,
                          trayGroup.key,
                          trayGroup.label
                        )
                      }
                      className={`inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                        isCurrent
                          ? "border-blue-600 bg-blue-50 text-blue-800"
                          : "border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:text-blue-700"
                      }`}
                    >
                      {ex.submittedCount > 0 && !ex.activeAttemptId && (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      )}
                      {ex.activeAttemptId && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                      )}
                      <span className="truncate">{ex.title}</span>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                        {qCnt} câu
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="switch-skill-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h2
                  id="switch-skill-confirm-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Đang làm bài dở chưa nộp — Xác nhận chuyển phần?
                </h2>
                {runnerContext ? (
                  <p className="text-xs leading-relaxed text-slate-600">
                    Bạn đang làm dở{" "}
                    <strong className="text-slate-900">
                      {runnerContext.currentExamTitle}
                    </strong>{" "}
                    (đã làm{" "}
                    <strong>
                      {runnerContext.answeredCount}/{runnerContext.totalQuestions}
                    </strong>{" "}
                    câu, còn{" "}
                    <strong className="font-mono">
                      {runnerContext.remainingTimeLabel}
                    </strong>
                    ). Nếu rời sang phần{" "}
                    <strong className="text-blue-700">
                      {pendingConfirm.skillLabel}
                    </strong>
                    , đồng hồ bài đang làm vẫn tiếp tục chạy và sẽ tự nộp khi hết
                    giờ (tính 1 lượt) — dễ mất lượt oan.
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-600">
                    Bạn đang có bài{" "}
                    <strong className="text-slate-900">
                      {pendingConfirm.conflictingActiveExam?.title}
                    </strong>{" "}
                    làm dở chưa nộp. Nếu mở phần{" "}
                    <strong className="text-blue-700">
                      {pendingConfirm.skillLabel}
                    </strong>{" "}
                    ngay lúc này, bài đang làm dở vẫn tiếp tục tính giờ và có thể
                    tự nộp khi hết giờ (tính 1 lượt).
                  </p>
                )}
              </div>
            </div>

            {switchError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                {switchError}
              </div>
            )}

            {runnerContext?.hasIncompleteMatching && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1.5">
                <div className="font-bold">
                  Lưu ý: Phần Nối cặp (Matching) hiện tại chưa chọn đủ nên chưa thể
                  nộp ngay.
                </div>
                {runnerContext.onJumpToMissingMatching && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingConfirm(null);
                      runnerContext.onJumpToMissingMatching?.();
                    }}
                    className="font-bold text-amber-800 underline hover:text-amber-950"
                  >
                    Đi tới câu Matching còn thiếu →
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              {runnerContext ? (
                <>
                  <button
                    type="button"
                    disabled={switchingBusy}
                    onClick={() => {
                      setSwitchError("");
                      setPendingConfirm(null);
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60"
                  >
                    Ở lại làm tiếp bài này
                  </button>

                  {!runnerContext.hasIncompleteMatching && (
                    <button
                      type="button"
                      disabled={switchingBusy}
                      onClick={() => void handleConfirmSubmitAndSwitch()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                    >
                      {switchingBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      <span>Nộp bài này &amp; sang {pendingConfirm.skillLabel}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={switchingBusy}
                    onClick={() => void handleConfirmPauseAndSwitch()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                  >
                    {switchingBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                    <span>
                      Tạm rời (giữ bài dở) &amp; sang {pendingConfirm.skillLabel}
                    </span>
                  </button>
                </>
              ) : (
                <>
                  {pendingConfirm.conflictingActiveExam?.activeAttemptId && (
                    <button
                      type="button"
                      disabled={switchingBusy}
                      onClick={() => {
                        const aid =
                          pendingConfirm.conflictingActiveExam?.activeAttemptId;
                        setPendingConfirm(null);
                        if (aid) router.push(`/student/attempts/${aid}`);
                      }}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60"
                    >
                      <PlayCircle className="h-4 w-4" />
                      <span>Quay lại làm tiếp bài đang dở</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={switchingBusy}
                    onClick={() => {
                      const target = pendingConfirm;
                      setPendingConfirm(null);
                      void launchTargetExam(
                        target.targetExam,
                        target.skillKey,
                        false
                      );
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                  >
                    <ArrowRight className="h-4 w-4" />
                    <span>Vẫn chuyển sang {pendingConfirm.skillLabel}</span>
                  </button>

                  <button
                    type="button"
                    disabled={switchingBusy}
                    onClick={() => setPendingConfirm(null)}
                    className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                  >
                    Ở lại trang này
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
