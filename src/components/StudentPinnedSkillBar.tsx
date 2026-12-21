"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Headphones,
  Layers,
  Link2,
  ListChecks,
  Loader2,
  PenLine,
  PlayCircle,
  Send,
  X,
} from "lucide-react";
import type { QuestionKind } from "@/lib/parsers/types";
import { useScrollLock } from "@/lib/scroll-lock";
import {
  buildSkillNavGroups,
  buildUnitNavGroups,
  type StudentExamUnitInfo,
  type StudentSkillNavExamSummary,
  type StudentSkillNavGroup,
  type StudentUnitNavGroup,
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
  hasUnitInAttempt?: (unitKey: string) => boolean;
  onSelectInternalUnit?: (unitKey: string | null) => void;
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
  activeUnitKey = null,
  currentExamId = null,
  preferredExamId = null,
  customOrder,
  currentAttemptQuestionsByType,
  currentAttemptUnits,
  classes,
  selectedClassId = "ALL",
  onSelectClassId,
  onSelectSkillFilter,
  onSelectUnitFilter,
  runnerContext,
}: {
  exams: StudentSkillNavExamSummary[];
  activeSkillKey?: QuestionKind | null;
  activeUnitKey?: string | null;
  currentExamId?: string | null;
  preferredExamId?: string | null;
  customOrder?: QuestionKind[];
  currentAttemptQuestionsByType?: Partial<Record<QuestionKind, number>>;
  currentAttemptUnits?: StudentExamUnitInfo[];
  classes?: StudentSkillBarClassOption[];
  selectedClassId?: string;
  onSelectClassId?: (classId: string) => void;
  onSelectSkillFilter?: (skill: QuestionKind | null) => void;
  onSelectUnitFilter?: (unitKey: string | null) => void;
  runnerContext?: RunnerSwitchContext;
}) {
  const router = useRouter();
  const trackRef = useRef<HTMLDivElement>(null);
  const unitTrackRef = useRef<HTMLDivElement>(null);
  const pillBtnRefs = useRef<Partial<Record<QuestionKind, HTMLButtonElement | null>>>({});
  const unitBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [trayState, setTrayState] = useState<{
    title: string;
    skillKey: QuestionKind | null;
    unitKey: string | null;
    exams: StudentSkillNavExamSummary[];
  } | null>(null);
  const [switchingBusy, setSwitchingBusy] = useState(false);
  const [switchError, setSwitchError] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<{
    skillKey: QuestionKind | null;
    unitKey: string | null;
    targetLabel: string;
    targetExam: StudentSkillNavExamSummary;
    conflictingActiveExam: StudentSkillNavExamSummary | null;
  } | null>(null);
  const confirmModalRef = useRef<HTMLDivElement | null>(null);
  useScrollLock(Boolean(pendingConfirm), {
    containerRef: confirmModalRef,
    onEscape: () => {
      if (!switchingBusy) setPendingConfirm(null);
    },
  });

  const scopedExams = useMemo(() => {
    if (
      !classes ||
      classes.length <= 1 ||
      !selectedClassId ||
      selectedClassId === "ALL"
    ) {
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
        currentExamId,
        preferredExamId: preferredExamId ?? currentExamId,
        customOrder,
        currentAttemptQuestionsByType,
      }),
    [
      scopedExams,
      currentExamId,
      preferredExamId,
      customOrder,
      currentAttemptQuestionsByType,
    ]
  );

  const unitGroups = useMemo(
    () =>
      buildUnitNavGroups(scopedExams, {
        activeSkillKey,
        currentExamId,
        preferredExamId: preferredExamId ?? currentExamId,
        currentAttemptUnits,
      }),
    [
      scopedExams,
      activeSkillKey,
      currentExamId,
      preferredExamId,
      currentAttemptUnits,
    ]
  );

  // Giữ nút kỹ năng đang chọn gọn trong tầm mắt khi cuộn ngang trên điện thoại nhỏ
  useEffect(() => {
    if (!activeSkillKey) return;
    const track = trackRef.current;
    const btn = pillBtnRefs.current[activeSkillKey];
    if (!track || !btn) return;
    if (track.scrollWidth <= track.clientWidth + 2) return;

    const targetScrollLeft = Math.max(
      0,
      btn.offsetLeft - track.clientWidth / 2 + btn.offsetWidth / 2
    );
    track.scrollTo({ left: targetScrollLeft, behavior: "smooth" });
  }, [activeSkillKey, groups.length]);

  // Giữ nút Unit đang chọn gọn trong tầm mắt khi cuộn ngang trên điện thoại nhỏ
  useEffect(() => {
    if (!activeUnitKey) return;
    const track = unitTrackRef.current;
    const btn = unitBtnRefs.current[activeUnitKey];
    if (!track || !btn) return;
    if (track.scrollWidth <= track.clientWidth + 2) return;

    const targetScrollLeft = Math.max(
      0,
      btn.offsetLeft - track.clientWidth / 2 + btn.offsetWidth / 2
    );
    track.scrollTo({ left: targetScrollLeft, behavior: "smooth" });
  }, [activeUnitKey, unitGroups.length]);

  if (groups.length === 0 && unitGroups.length === 0) {
    return null;
  }

  function buildTargetQuery(
    targetExam: StudentSkillNavExamSummary,
    skillKey: QuestionKind | null,
    unitKey: string | null
  ): string {
    const params = new URLSearchParams();
    if (skillKey && (targetExam.questionCountsByType[skillKey] ?? 0) > 0) {
      params.set("section", skillKey);
    }
    if (
      unitKey &&
      (targetExam.unitSummaries ?? []).some((u) => u.unitKey === unitKey)
    ) {
      params.set("unit", unitKey);
    }
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }

  async function launchTargetExam(
    targetExam: StudentSkillNavExamSummary,
    skillKey: QuestionKind | null,
    unitKey: string | null,
    autoStartIfNeeded: boolean
  ) {
    setSwitchError("");
    const query = buildTargetQuery(targetExam, skillKey, unitKey);

    if (currentExamId && targetExam.id === currentExamId && !runnerContext) {
      setTrayState(null);
      router.push(`/student/exams/${targetExam.id}${query}`);
      return;
    }

    if (targetExam.activeAttemptId) {
      setTrayState(null);
      router.push(`/student/attempts/${targetExam.activeAttemptId}${query}`);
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
          setTrayState(null);
          router.push(`/student/attempts/${data.attemptId}${query}`);
          return;
        }
        setTrayState(null);
        router.push(`/student/exams/${targetExam.id}${query}`);
      } catch {
        setSwitchError("Lỗi kết nối khi chuyển phần. Vui lòng thử lại.");
        setSwitchingBusy(false);
      }
      return;
    }

    setTrayState(null);
    router.push(`/student/exams/${targetExam.id}${query}`);
  }

  function handleSelectSpecificExam(
    targetExam: StudentSkillNavExamSummary,
    skillKey: QuestionKind | null,
    unitKey: string | null,
    targetLabel: string
  ) {
    setSwitchError("");
    if (runnerContext) {
      if (targetExam.id === runnerContext.currentExamId) {
        if (
          unitKey &&
          runnerContext.hasUnitInAttempt?.(unitKey) &&
          runnerContext.onSelectInternalUnit
        ) {
          setTrayState(null);
          runnerContext.onSelectInternalUnit(unitKey);
          return;
        }
        if (skillKey && runnerContext.hasSectionInAttempt(skillKey)) {
          setTrayState(null);
          runnerContext.onSelectInternalSection(skillKey);
          return;
        }
        setTrayState(null);
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }

      setPendingConfirm({
        skillKey,
        unitKey,
        targetLabel,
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
        unitKey,
        targetLabel,
        targetExam,
        conflictingActiveExam: conflicting,
      });
      return;
    }

    void launchTargetExam(targetExam, skillKey, unitKey, false);
  }

  function handleClickSkillPill(group: StudentSkillNavGroup) {
    setSwitchError("");

    // Đang làm 1 đề có sẵn phần kỹ năng này -> chuyển thẳng ngay trong đề, không mất lượt
    if (runnerContext && runnerContext.hasSectionInAttempt(group.key)) {
      setTrayState(null);
      runnerContext.onSelectInternalSection(group.key);
      return;
    }

    // Nếu phần kỹ năng có >= 2 bài (thường là các Unit 1, Unit 2...)
    if (group.exams.length > 1) {
      if (onSelectSkillFilter) {
        const nextSkill = activeSkillKey === group.key ? null : group.key;
        onSelectSkillFilter(nextSkill);
        if (onSelectUnitFilter) onSelectUnitFilter(null);
        // Nếu có các nút Unit bên dưới cho kỹ năng này -> không cần bật khay phụ trùng lặp
        const skillUnits = nextSkill
          ? buildUnitNavGroups(scopedExams, {
              activeSkillKey: nextSkill,
              currentExamId,
              preferredExamId: preferredExamId ?? currentExamId,
              currentAttemptUnits,
            })
          : [];
        if (nextSkill && skillUnits.length < 2) {
          setTrayState({
            title: `Chọn bài trong phần ${group.label} (${group.exams.length} bài):`,
            skillKey: group.key,
            unitKey: null,
            exams: group.exams,
          });
        } else {
          setTrayState(null);
        }
        return;
      }

      const nextUnits = buildUnitNavGroups(scopedExams, {
        activeSkillKey: group.key,
        currentExamId,
        preferredExamId: preferredExamId ?? currentExamId,
        currentAttemptUnits,
      });
      const matchingUnits = nextUnits.filter(
        (u) => (u.primaryExam.questionCountsByType[group.key] ?? 0) > 0
      );
      if (matchingUnits.length >= 2) {
        const firstUnit = matchingUnits[0];
        handleSelectSpecificExam(
          firstUnit.primaryExam,
          group.key,
          firstUnit.isInternalToExam ? firstUnit.unitKey : null,
          `${group.label} (${firstUnit.label})`
        );
        return;
      }

      const toggleSame = trayState?.skillKey === group.key;
      setTrayState(
        toggleSame
          ? null
          : {
              title: `Chọn bài trong phần ${group.label} (${group.exams.length} bài):`,
              skillKey: group.key,
              unitKey: null,
              exams: group.exams,
            }
      );
      return;
    }

    handleSelectSpecificExam(group.primaryExam, group.key, null, group.label);
  }

  function handleClickUnitPill(unit: StudentUnitNavGroup) {
    setSwitchError("");

    // 1) Đang làm bài và Unit nằm ngay trong đề hiện tại -> lọc thẳng câu của Unit đó, không hỏi xác nhận
    if (
      runnerContext &&
      unit.isInternalToExam &&
      runnerContext.hasUnitInAttempt?.(unit.unitKey) &&
      runnerContext.onSelectInternalUnit
    ) {
      setTrayState(null);
      runnerContext.onSelectInternalUnit(unit.unitKey);
      return;
    }

    // 2) Unit có nhiều bài thi rời (vd trên trang Lớp khi chưa chọn kỹ năng)
    if (unit.exams.length > 1) {
      if (onSelectUnitFilter) {
        const nextUnit = activeUnitKey === unit.unitKey ? null : unit.unitKey;
        onSelectUnitFilter(nextUnit);
        setTrayState(
          nextUnit
            ? {
                title: `Các bài trong ${unit.label} (${unit.exams.length} bài):`,
                skillKey: activeSkillKey,
                unitKey: unit.unitKey,
                exams: unit.exams,
              }
            : null
        );
        return;
      }

      const toggleSame = trayState?.unitKey === unit.unitKey;
      setTrayState(
        toggleSame
          ? null
          : {
              title: `Chọn bài trong ${unit.label} (${unit.exams.length} bài):`,
              skillKey: activeSkillKey,
              unitKey: unit.unitKey,
              exams: unit.exams,
            }
      );
      return;
    }

    const effectiveSkill =
      activeSkillKey &&
      (unit.primaryExam.questionCountsByType[activeSkillKey] ?? 0) > 0
        ? activeSkillKey
        : null;

    handleSelectSpecificExam(
      unit.primaryExam,
      effectiveSkill,
      unit.isInternalToExam ? unit.unitKey : null,
      unit.label
    );
  }

  async function handleConfirmPauseAndSwitch() {
    if (!pendingConfirm || switchingBusy) return;
    const { targetExam, skillKey, unitKey } = pendingConfirm;
    setSwitchingBusy(true);
    setSwitchError("");
    try {
      if (runnerContext) {
        await runnerContext.onPauseAndLeave();
      }
      await launchTargetExam(
        targetExam,
        skillKey,
        unitKey,
        Boolean(runnerContext)
      );
    } catch {
      setSwitchError("Không thể chuyển phần lúc này. Vui lòng thử lại.");
      setSwitchingBusy(false);
    }
  }

  async function handleConfirmSubmitAndSwitch() {
    if (!pendingConfirm || !runnerContext || switchingBusy) return;
    const { targetExam, skillKey, unitKey } = pendingConfirm;
    setSwitchingBusy(true);
    setSwitchError("");
    try {
      const res = await runnerContext.onSubmitAndLeave();
      if (!res.ok) {
        setSwitchError(res.error || "Không thể nộp bài lúc này.");
        setSwitchingBusy(false);
        return;
      }
      await launchTargetExam(targetExam, skillKey, unitKey, true);
    } catch {
      setSwitchError("Lỗi kết nối khi nộp bài và chuyển phần.");
      setSwitchingBusy(false);
    }
  }

  const showAllInternalUnitsBtn = Boolean(
    runnerContext?.onSelectInternalUnit &&
      unitGroups.length >= 2 &&
      unitGroups.every((u) => u.isInternalToExam)
  );
  const totalUnitPills = (showAllInternalUnitsBtn ? 1 : 0) + unitGroups.length;
  const mobileUnitGridCols =
    totalUnitPills === 1
      ? "grid-cols-1"
      : totalUnitPills === 2 || totalUnitPills === 4
      ? "grid-cols-2"
      : "grid-cols-3";
  const isEvenClassCount = Boolean(classes && classes.length % 2 === 0);

  const wrapperClassName =
    "static w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs";

  return (
    <>
      <div className={wrapperClassName} data-testid="student-pinned-skill-bar">
        <div className="w-full min-w-0 divide-y divide-slate-100">
          {classes && classes.length > 1 && onSelectClassId && (
            <div className="px-3 py-2 text-xs sm:px-4 md:flex md:items-center md:gap-3 md:py-2">
              <div className="mb-1.5 flex items-center justify-between gap-2 md:hidden">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Học phần ({classes.length})
                </span>
                {isEvenClassCount && (
                  <button
                    type="button"
                    onClick={() => {
                      setTrayState(null);
                      onSelectClassId("ALL");
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      selectedClassId === "ALL"
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    Tất cả ({classes.length})
                  </button>
                )}
              </div>
              <span className="hidden md:inline-block md:w-[72px] shrink-0 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Học phần
              </span>
              <div className="grid grid-cols-2 gap-1.5 md:flex md:flex-1 md:flex-wrap md:items-center md:gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTrayState(null);
                    onSelectClassId("ALL");
                  }}
                  className={`${
                    isEvenClassCount ? "hidden md:inline-flex" : "inline-flex"
                  } min-h-[34px] w-full items-center justify-center whitespace-nowrap rounded-xl px-2.5 py-1 text-center text-xs font-semibold transition md:min-h-[28px] md:w-auto md:rounded-full md:px-3 md:py-1 ${
                    selectedClassId === "ALL"
                      ? "bg-slate-900 text-white shadow-2xs"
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
                      setTrayState(null);
                      onSelectClassId(cls.classId);
                    }}
                    title={`${cls.code} — ${cls.name}`}
                    className={`inline-flex min-h-[34px] w-full min-w-0 items-center justify-center rounded-xl px-2.5 py-1 text-center text-xs font-semibold transition md:min-h-[28px] md:w-auto md:rounded-full md:px-3 md:py-1 ${
                      selectedClassId === cls.classId
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <span className="break-words">{cls.code}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Hàng 1: Các phần kỹ năng (Trắc nghiệm, Bài đọc, Tự luận, Bài nghe...) */}
          {groups.length > 0 && (
            <div className="px-3 py-2 sm:px-4 md:flex md:items-center md:gap-3 md:py-2">
              <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 md:hidden">
                Kỹ năng
              </div>
              <span className="hidden md:inline-block md:w-[72px] shrink-0 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Kỹ năng
              </span>
              <div
                ref={trackRef}
                role="tablist"
                aria-label="Các phần kỹ năng học phần"
                className={`grid ${
                  groups.length === 1 ? "grid-cols-1" : "grid-cols-2"
                } w-full min-w-0 gap-1.5 md:flex md:flex-1 md:flex-wrap md:items-center md:gap-2`}
              >
                {groups.map((g) => {
                  const isActive =
                    activeSkillKey === g.key || trayState?.skillKey === g.key;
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
                      className={`flex min-h-[48px] w-full min-w-0 flex-col items-start justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-bold transition-all duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 md:inline-flex md:min-h-[34px] md:w-auto md:flex-row md:items-center md:justify-start md:gap-1.5 md:rounded-full md:px-3.5 md:py-1 md:text-[13px] ${
                        isActive
                          ? "border-blue-700 bg-blue-700 text-white shadow-xs shadow-blue-700/20"
                          : "border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50/60 hover:text-blue-800"
                      }`}
                    >
                      <span className="flex w-full min-w-0 items-center gap-1.5 md:w-auto">
                        {renderSkillIcon(
                          g.key,
                          `h-3.5 w-3.5 shrink-0 md:h-4 md:w-4 ${
                            isActive ? "text-white" : g.iconColor
                          }`
                        )}
                        <span className="text-left leading-tight whitespace-normal md:whitespace-nowrap">
                          {g.label}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 md:ml-0">
                        <span
                          className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums md:px-2 md:text-[11px] ${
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
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hàng 2: Các nút Unit 1, Unit 2, Unit 3... theo đúng cấu trúc bài */}
          {unitGroups.length > 0 && (
            <div className="bg-slate-50/70 px-3 py-2 sm:px-4 md:flex md:items-center md:gap-3 md:py-2">
              <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 md:hidden">
                Bài / Unit
              </div>
              <span className="hidden md:inline-block md:w-[72px] shrink-0 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Bài / Unit
              </span>
              <div
                ref={unitTrackRef}
                role="tablist"
                aria-label="Các Unit trong phần"
                data-testid="student-pinned-unit-bar"
                className={`grid ${mobileUnitGridCols} w-full min-w-0 gap-1.5 md:flex md:flex-1 md:flex-wrap md:items-center md:gap-1.5 ${
                  totalUnitPills > 9
                    ? "max-h-[204px] overflow-y-auto md:max-h-none md:overflow-visible"
                    : ""
                }`}
              >
                {showAllInternalUnitsBtn && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!activeUnitKey || activeUnitKey === "ALL"}
                    data-testid="unit-pill-ALL"
                    onClick={() => {
                      setTrayState(null);
                      runnerContext?.onSelectInternalUnit?.(null);
                    }}
                    className={`relative flex min-h-[44px] w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-1 text-center text-xs font-bold transition-all duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 md:inline-flex md:min-h-[30px] md:w-auto md:flex-row md:gap-1.5 md:rounded-full md:px-2.5 md:py-1 md:text-xs ${
                      !activeUnitKey || activeUnitKey === "ALL"
                        ? "border-indigo-700 bg-indigo-700 text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/60 hover:text-indigo-800"
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span className="leading-tight">Tất cả Unit</span>
                  </button>
                )}

                {unitGroups.map((u) => {
                  const isActive =
                    activeUnitKey === u.unitKey ||
                    trayState?.unitKey === u.unitKey ||
                    (!activeUnitKey &&
                      !u.isInternalToExam &&
                      currentExamId !== null &&
                      u.exams.some((ex) => ex.id === currentExamId));
                  return (
                    <button
                      key={u.unitKey}
                      ref={(el) => {
                        unitBtnRefs.current[u.unitKey] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-testid={`unit-pill-${u.unitKey}`}
                      title={`${u.label} — ${u.questionCount} câu`}
                      onClick={() => handleClickUnitPill(u)}
                      className={`relative flex min-h-[44px] w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-1 text-center text-xs font-bold transition-all duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 md:inline-flex md:min-h-[30px] md:w-auto md:flex-row md:gap-1.5 md:rounded-full md:px-2.5 md:py-1 md:text-xs ${
                        isActive
                          ? "border-indigo-700 bg-indigo-700 text-white shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/60 hover:text-indigo-800"
                      }`}
                    >
                      <span className="w-full break-words leading-tight md:w-auto">
                        {u.label}
                      </span>
                      <span
                        className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none tabular-nums ${
                          isActive
                            ? "bg-white/25 text-white"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {u.questionCount} câu
                      </span>
                      {u.hasActiveAttempt && !isActive && (
                        <span
                          title="Unit này đang có bài làm dở"
                          className="absolute top-1.5 right-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500 md:static"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {trayState && trayState.exams.length > 1 && (
            <div
              data-testid="skill-multi-exam-tray"
              className="border-t border-slate-200 bg-slate-50/90 px-3 py-2.5 sm:px-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  {trayState.title}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTrayState(null);
                    if (onSelectSkillFilter && trayState.skillKey) {
                      onSelectSkillFilter(null);
                    }
                    if (onSelectUnitFilter && trayState.unitKey) {
                      onSelectUnitFilter(null);
                    }
                  }}
                  aria-label="Đóng danh sách bài"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                {trayState.exams.map((ex) => {
                  const qCnt = trayState.skillKey
                    ? ex.questionCountsByType[trayState.skillKey] ??
                      ex.questionCount
                    : ex.questionCount;
                  const isCurrent = currentExamId === ex.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() =>
                        handleSelectSpecificExam(
                          ex,
                          trayState.skillKey,
                          trayState.unitKey,
                          ex.title
                        )
                      }
                      className={`flex min-h-[40px] w-full min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition sm:inline-flex sm:w-auto sm:justify-start sm:rounded-full sm:px-3.5 sm:py-1.5 ${
                        isCurrent
                          ? "border-blue-600 bg-blue-50 text-blue-800"
                          : "border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:text-blue-700"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {ex.submittedCount > 0 && !ex.activeAttemptId && (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        )}
                        {ex.activeAttemptId && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                        )}
                        <span className="min-w-0 break-words leading-snug text-left">{ex.title}</span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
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
          className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-950/60 p-3 sm:p-4"
        >
          <div
            ref={confirmModalRef}
            data-scroll-lock-surface="true"
            className="fbu-modal-panel w-full min-w-0 max-w-md max-h-[min(90dvh,calc(100dvh-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h2
                  id="switch-skill-confirm-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  {pendingConfirm.unitKey
                    ? "Đang làm bài dở chưa nộp — Xác nhận chuyển Unit?"
                    : "Đang làm bài dở chưa nộp — Xác nhận chuyển phần?"}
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
                    ). Nếu rời sang{" "}
                    <strong className="text-blue-700">
                      {pendingConfirm.targetLabel}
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
                    làm dở chưa nộp. Nếu mở{" "}
                    <strong className="text-blue-700">
                      {pendingConfirm.targetLabel}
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
                      <span>
                        Nộp bài này &amp; sang {pendingConfirm.targetLabel}
                      </span>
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
                      Tạm rời (giữ bài dở) &amp; sang {pendingConfirm.targetLabel}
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
                        target.unitKey,
                        false
                      );
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                  >
                    <ArrowRight className="h-4 w-4" />
                    <span>Vẫn chuyển sang {pendingConfirm.targetLabel}</span>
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
