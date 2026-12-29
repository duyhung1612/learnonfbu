"use client";

import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import {
  CheckCircle2,
  PenLine,
  Puzzle,
  RotateCcw,
  Shuffle,
  Undo2,
} from "lucide-react";
import {
  buildPreviewRewriteChips,
  joinRewritePhrases,
  matchTextToRewriteChips,
  type RewritePhraseChip,
} from "@/lib/sentence-rewrite";

export type RewriteInputMode = "DRAG" | "TYPE";

type DragSource = "bank" | "answer";

interface ActiveDragState {
  chipId: string;
  chipText: string;
  source: DragSource;
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
}

interface DropIndicator {
  zone: "none" | "bank" | "answer";
  insertIndex: number;
}

const DRAG_THRESHOLD_PX = 6;
const EMPTY_DROP: DropIndicator = { zone: "none", insertIndex: 0 };
const CHIP_SPRING = {
  type: "spring" as const,
  stiffness: 460,
  damping: 32,
  mass: 0.72,
};
const PILL_SPRING = {
  type: "spring" as const,
  stiffness: 520,
  damping: 34,
};

function computeDropIndicatorFromPoint(
  clientX: number,
  clientY: number,
  containerEl: HTMLElement | null,
  selectedIds: string[],
  draggedChipId: string
): DropIndicator {
  if (!containerEl) return EMPTY_DROP;
  const hit = document.elementFromPoint(clientX, clientY);
  if (!(hit instanceof Element)) return EMPTY_DROP;

  // Scope hit detection strictly to THIS question's component instance
  if (!containerEl.contains(hit)) return EMPTY_DROP;

  const overChip = hit.closest<HTMLElement>("[data-rewrite-chip-zone]");
  if (overChip && overChip.dataset.rewriteChipZone === "answer") {
    const targetId = overChip.dataset.rewriteChipId || "";
    const targetIdx = selectedIds.indexOf(targetId);
    if (targetIdx >= 0 && targetId !== draggedChipId) {
      const rect = overChip.getBoundingClientRect();
      const insertAfter = clientX > rect.left + rect.width / 2;
      return {
        zone: "answer",
        insertIndex: insertAfter ? targetIdx + 1 : targetIdx,
      };
    }
    return {
      zone: "answer",
      insertIndex: targetIdx >= 0 ? targetIdx : selectedIds.length,
    };
  }

  const overZone = hit.closest<HTMLElement>("[data-rewrite-dropzone]");
  const zoneName = overZone?.dataset.rewriteDropzone;
  if (zoneName === "answer") {
    return { zone: "answer", insertIndex: selectedIds.length };
  }
  if (zoneName === "bank") {
    return { zone: "bank", insertIndex: 0 };
  }

  return EMPTY_DROP;
}

export function SentenceRewriteInput(props: {
  questionId: string;
  chips: RewritePhraseChip[];
  value: string;
  disabled?: boolean;
  previewMode?: boolean;
  onChange: (nextValue: string) => void;
  onBlur?: (currentValue: string) => void;
  onShufflePreview?: () => void;
  placeholder?: string;
}) {
  const { chips, value, disabled = false, previewMode = false } = props;
  const hasChips = chips.length > 0;

  const initialMatch = useMemo(
    () => matchTextToRewriteChips(value, chips),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Default to DRAG when chips exist; only open in TYPE on initial mount if the student
  // already has custom free-text that does not decompose into chips (e.g. after page reload).
  const [mode, setMode] = useState<RewriteInputMode>(() => {
    if (!hasChips) return "TYPE";
    if (value.trim() && !initialMatch.exactMatch) return "TYPE";
    return "DRAG";
  });

  // Track exact chip instance order paired with the `value` string it produced so
  // duplicate chips never jump slots and external value updates stay 100% consistent.
  const [localSelection, setLocalSelection] = useState<{
    value: string;
    ids: string[];
  } | null>(null);

  const [undoTypedText, setUndoTypedText] = useState<string | null>(null);
  const [ghostStart, setGhostStart] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);
  const [draggingChipId, setDraggingChipId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator>(EMPTY_DROP);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const dropIndicatorRef = useRef<DropIndicator>(EMPTY_DROP);
  const lastDropKeyRef = useRef<string>("none:0");

  const effectiveMode: RewriteInputMode = hasChips ? mode : "TYPE";

  const chipById = useMemo(
    () => new Map(chips.map((c) => [c.id, c])),
    [chips]
  );

  const chipMatch = useMemo(
    () => matchTextToRewriteChips(value, chips),
    [value, chips]
  );

  const selectedIds = useMemo(() => {
    if (
      localSelection &&
      localSelection.value === value &&
      localSelection.ids.every((id) => chipById.has(id))
    ) {
      return localSelection.ids;
    }
    return chipMatch.selectedIds;
  }, [localSelection, value, chipById, chipMatch.selectedIds]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedChips = useMemo(
    () =>
      selectedIds
        .map((id) => chipById.get(id))
        .filter((c): c is RewritePhraseChip => Boolean(c)),
    [selectedIds, chipById]
  );
  const bankChips = useMemo(
    () => chips.filter((c) => !selectedIdSet.has(c.id)),
    [chips, selectedIdSet]
  );

  const hasUnmatchedTypedText =
    hasChips && Boolean(value.trim()) && !chipMatch.exactMatch;

  const assembledPreview = useMemo(
    () => joinRewritePhrases(selectedChips.map((c) => c.text)),
    [selectedChips]
  );

  const isComplete =
    hasChips &&
    selectedChips.length === chips.length &&
    !hasUnmatchedTypedText;

  function commitSelection(nextIds: string[]) {
    if (disabled) return;
    if (hasUnmatchedTypedText && value.trim()) {
      setUndoTypedText(value);
    } else if (undoTypedText !== null) {
      setUndoTypedText(null);
    }
    const nextText = joinRewritePhrases(
      nextIds.map((id) => chipById.get(id)?.text || "").filter(Boolean)
    );
    setLocalSelection({ value: nextText, ids: nextIds });
    props.onChange(nextText);
  }

  function addChipAt(chipId: string, insertIndex: number) {
    if (disabled || !chipById.has(chipId)) return;
    const without = selectedIds.filter((id) => id !== chipId);
    const oldIdx = selectedIds.indexOf(chipId);
    let adjustedIdx = insertIndex;
    if (oldIdx >= 0 && oldIdx < insertIndex) {
      adjustedIdx = Math.max(0, insertIndex - 1);
    }
    adjustedIdx = Math.max(0, Math.min(without.length, adjustedIdx));
    const nextIds = [...without];
    nextIds.splice(adjustedIdx, 0, chipId);
    commitSelection(nextIds);
  }

  function removeChip(chipId: string) {
    if (disabled) return;
    const nextIds = selectedIds.filter((id) => id !== chipId);
    commitSelection(nextIds);
  }

  function moveChipByOffset(chipId: string, delta: -1 | 1) {
    if (disabled) return;
    const idx = selectedIds.indexOf(chipId);
    if (idx < 0) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= selectedIds.length) return;
    const nextIds = [...selectedIds];
    [nextIds[idx], nextIds[targetIdx]] = [nextIds[targetIdx], nextIds[idx]];
    commitSelection(nextIds);
  }

  function handleClearChips() {
    if (disabled) return;
    commitSelection([]);
  }

  function handleUndoTypedText() {
    if (disabled || undoTypedText === null) return;
    const restored = undoTypedText;
    setUndoTypedText(null);
    setLocalSelection(null);
    props.onChange(restored);
    setMode("TYPE");
  }

  function handleModeSwitch(nextMode: RewriteInputMode) {
    if (nextMode === effectiveMode) return;
    if (nextMode === "TYPE") {
      // Never mutate value on mode switch; keep assembled sentence or existing typed text intact.
      setMode("TYPE");
      return;
    }
    if (!hasChips) return;
    setMode("DRAG");
  }

  function resetDragVisuals() {
    dragRef.current = null;
    dropIndicatorRef.current = EMPTY_DROP;
    lastDropKeyRef.current = "none:0";
    setDraggingChipId(null);
    setGhostStart(null);
    setDropIndicator(EMPTY_DROP);
  }

  function handleChipPointerDown(
    e: React.PointerEvent<HTMLButtonElement>,
    chip: RewritePhraseChip,
    source: DragSource
  ) {
    if (disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    dragRef.current = {
      chipId: chip.id,
      chipText: chip.text,
      source,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some synthetic test environments do not support pointer capture
    }
  }

  function handleChipPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      setDraggingChipId(drag.chipId);
      setGhostStart({ text: drag.chipText, x: e.clientX, y: e.clientY });
    }

    // Position the floating ghost directly via DOM style to avoid per-pixel React re-renders
    if (ghostRef.current) {
      ghostRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%) rotate(-2.5deg)`;
    }

    const nextIndicator = computeDropIndicatorFromPoint(
      e.clientX,
      e.clientY,
      rootRef.current,
      selectedIds,
      drag.chipId
    );
    const nextKey = `${nextIndicator.zone}:${nextIndicator.insertIndex}`;
    if (nextKey !== lastDropKeyRef.current) {
      lastDropKeyRef.current = nextKey;
      dropIndicatorRef.current = nextIndicator;
      setDropIndicator(nextIndicator);
    }
  }

  function handleChipPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Safe cleanup
    }

    const wasMoved = drag.moved;
    const finalIndicator = wasMoved
      ? computeDropIndicatorFromPoint(
          e.clientX,
          e.clientY,
          rootRef.current,
          selectedIds,
          drag.chipId
        )
      : EMPTY_DROP;

    resetDragVisuals();

    if (!wasMoved) {
      // Tap / click toggles chip between Bank and Answer zone
      if (drag.source === "bank") {
        addChipAt(drag.chipId, selectedIds.length);
      } else {
        removeChip(drag.chipId);
      }
      return;
    }

    if (finalIndicator.zone === "answer") {
      addChipAt(drag.chipId, finalIndicator.insertIndex);
    } else if (finalIndicator.zone === "bank" && drag.source === "answer") {
      removeChip(drag.chipId);
    }
  }

  function handleChipPointerCancel(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    resetDragVisuals();
  }

  function handleChipKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
    chip: RewritePhraseChip,
    source: DragSource
  ) {
    if (disabled) return;
    if (source === "answer") {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveChipByOffset(chip.id, -1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        moveChipByOffset(chip.id, 1);
      }
    }
  }

  function handleChipKeyboardClick(
    e: React.MouseEvent<HTMLButtonElement>,
    chip: RewritePhraseChip,
    source: DragSource
  ) {
    // Pointer clicks are already handled on pointerup; e.detail === 0 handles Enter/Space activation
    if (disabled || e.detail !== 0) return;
    if (source === "bank") {
      addChipAt(chip.id, selectedIds.length);
    } else {
      removeChip(chip.id);
    }
  }

  const showAnswerDropGlow =
    draggingChipId !== null && dropIndicator.zone === "answer";
  const showBankDropGlow =
    draggingChipId !== null && dropIndicator.zone === "bank";

  const dragGhostPortal =
    ghostStart && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={ghostRef}
            aria-hidden="true"
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              zIndex: 9999,
              pointerEvents: "none",
              transform: `translate3d(${ghostStart.x}px, ${ghostStart.y}px, 0) translate(-50%, -50%) rotate(-2.5deg)`,
            }}
            className="fbu-rewrite-ghost fbu-rewrite-chip-ghost inline-flex items-center rounded-2xl px-4 py-2 text-sm font-semibold select-none whitespace-nowrap"
          >
            <span>{ghostStart.text}</span>
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={rootRef}
      data-testid={`rewrite-input-${props.questionId}`}
      className="space-y-3"
    >
      {/* Mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Chọn cách làm câu viết lại câu"
          className="inline-flex items-center rounded-xl border border-slate-200/90 bg-slate-100/90 p-1 shadow-inner"
        >
          <button
            type="button"
            role="tab"
            data-testid="rewrite-mode-drag"
            aria-selected={effectiveMode === "DRAG"}
            disabled={!hasChips}
            onClick={() => handleModeSwitch("DRAG")}
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              effectiveMode === "DRAG"
                ? "text-white"
                : "text-slate-600 hover:text-purple-800"
            }`}
          >
            {effectiveMode === "DRAG" && (
              <motion.span
                layoutId={`rw-mode-pill-${props.questionId}`}
                transition={PILL_SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-lg bg-gradient-to-b from-purple-600 to-purple-700 shadow-sm ring-1 ring-inset ring-white/15"
              />
            )}
            <Puzzle className="relative z-10 h-3.5 w-3.5 shrink-0" />
            <span className="relative z-10">Kéo thả</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="rewrite-mode-type"
            aria-selected={effectiveMode === "TYPE"}
            onClick={() => handleModeSwitch("TYPE")}
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
              effectiveMode === "TYPE"
                ? "text-white"
                : "text-slate-600 hover:text-purple-800"
            }`}
          >
            {effectiveMode === "TYPE" && (
              <motion.span
                layoutId={`rw-mode-pill-${props.questionId}`}
                transition={PILL_SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-lg bg-gradient-to-b from-purple-600 to-purple-700 shadow-sm ring-1 ring-inset ring-white/15"
              />
            )}
            <PenLine className="relative z-10 h-3.5 w-3.5 shrink-0" />
            <span className="relative z-10">Gõ chữ</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {previewMode && hasChips && props.onShufflePreview && (
            <button
              type="button"
              onClick={props.onShufflePreview}
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-purple-800 shadow-2xs transition-colors hover:bg-purple-50"
            >
              <Shuffle className="h-3.5 w-3.5 shrink-0" />
              <span>Trộn thử</span>
            </button>
          )}
          {effectiveMode === "DRAG" && selectedChips.length > 0 && !disabled && (
            <button
              type="button"
              data-testid="rewrite-clear-btn"
              onClick={handleClearChips}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-2xs transition-colors hover:border-purple-300 hover:bg-purple-50 hover:text-purple-800"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>Xếp lại</span>
            </button>
          )}
        </div>
      </div>

      {/* Preserved custom text warning (when switching TYPE -> DRAG with words not matching chips) */}
      {effectiveMode === "DRAG" && hasUnmatchedTypedText && (
        <div
          data-testid="rewrite-preserved-notice"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="font-bold">Đang giữ nguyên bản gõ:</div>
            <div className="break-words text-slate-800">&ldquo;{value}&rdquo;</div>
          </div>
          <button
            type="button"
            onClick={() => handleModeSwitch("TYPE")}
            className="shrink-0 rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-bold text-amber-900 transition-colors hover:bg-amber-100"
          >
            Quay lại gõ chữ
          </button>
        </div>
      )}

      {effectiveMode === "DRAG" && undoTypedText !== null && !disabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-[11px] text-blue-900">
          <span className="truncate">
            Bản gõ cũ: &ldquo;{undoTypedText}&rdquo;
          </span>
          <button
            type="button"
            onClick={handleUndoTypedText}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-300 bg-white px-2.5 py-1 font-bold text-blue-800 transition-colors hover:bg-blue-100"
          >
            <Undo2 className="h-3 w-3 shrink-0" />
            <span>Khôi phục</span>
          </button>
        </div>
      )}

      {effectiveMode === "DRAG" ? (
        <LayoutGroup id={`rewrite-${props.questionId}`}>
          <div className="space-y-3">
            {/* Answer drop zone */}
            <div
              data-testid="rewrite-answer-zone"
              data-rewrite-dropzone="answer"
              className={`min-h-[88px] rounded-2xl border-2 p-3.5 transition-colors duration-200 ${
                disabled
                  ? "border-dashed border-slate-200 bg-slate-100/80"
                  : showAnswerDropGlow
                  ? "fbu-rewrite-drop-glow"
                  : isComplete
                  ? "fbu-rewrite-complete fbu-rewrite-answer-complete"
                  : selectedChips.length > 0
                  ? "fbu-rewrite-answer-filled"
                  : "border-dashed border-purple-200/90 bg-white"
              }`}
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-purple-900">
                  <span>Câu của bạn</span>
                  <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-800 tabular-nums">
                    {selectedChips.length}/{chips.length}
                  </span>
                </span>
                <AnimatePresence initial={false}>
                  {isComplete && (
                    <motion.span
                      key="rw-complete-badge"
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      transition={{ type: "spring", stiffness: 500, damping: 28 }}
                      data-testid="rewrite-complete-badge"
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Đã xếp đủ</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>

              {selectedChips.length === 0 ? (
                <div className="flex min-h-[42px] items-center justify-center rounded-xl border border-dashed border-slate-200/90 bg-slate-50/60 px-3 text-center text-xs font-medium text-slate-400">
                  {disabled
                    ? "(Chưa xếp cụm từ nào)"
                    : "Chọn hoặc kéo cụm từ vào đây"}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedChips.map((chip, idx) => {
                    const isBeingDragged = draggingChipId === chip.id;
                    const showCaretBefore =
                      showAnswerDropGlow && dropIndicator.insertIndex === idx;
                    const showCaretAfter =
                      showAnswerDropGlow &&
                      idx === selectedChips.length - 1 &&
                      dropIndicator.insertIndex >= selectedChips.length;

                    return (
                      <div key={chip.id} className="inline-flex items-center">
                        {showCaretBefore && (
                          <span
                            aria-hidden="true"
                            className="fbu-rewrite-caret mr-1.5 h-9 w-1.5 rounded-full"
                          />
                        )}
                        <motion.button
                          layout
                          layoutId={`rw-${props.questionId}-${chip.id}`}
                          transition={CHIP_SPRING}
                          type="button"
                          data-testid="rewrite-chip"
                          data-rewrite-chip-id={chip.id}
                          data-rewrite-chip-zone="answer"
                          disabled={disabled}
                          draggable={false}
                          onPointerDown={(e) =>
                            handleChipPointerDown(e, chip, "answer")
                          }
                          onPointerMove={handleChipPointerMove}
                          onPointerUp={handleChipPointerUp}
                          onPointerCancel={handleChipPointerCancel}
                          onKeyDown={(e) => handleChipKeyDown(e, chip, "answer")}
                          onClick={(e) =>
                            handleChipKeyboardClick(e, chip, "answer")
                          }
                          style={{ touchAction: disabled ? "auto" : "none" }}
                          className={`inline-flex min-h-[40px] select-none items-center justify-center rounded-2xl px-3.5 py-2 text-sm font-semibold transition-colors sm:text-[13.5px] ${
                            disabled
                              ? "cursor-default border border-slate-300 bg-slate-200/80 text-slate-600"
                              : isBeingDragged
                              ? "cursor-grabbing border-2 border-dashed border-purple-400 bg-purple-100/70 text-purple-600/60 opacity-45"
                              : "fbu-rewrite-chip-answer cursor-grab active:cursor-grabbing"
                          }`}
                        >
                          <span>{chip.text}</span>
                        </motion.button>
                        {showCaretAfter && (
                          <span
                            aria-hidden="true"
                            className="fbu-rewrite-caret ml-1.5 h-9 w-1.5 rounded-full"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {assembledPreview && (
                <div
                  data-testid="rewrite-preview-sentence"
                  className="mt-3 flex flex-wrap items-baseline gap-1.5 border-t border-slate-200/80 pt-2.5 text-xs"
                >
                  <span className="font-semibold text-purple-800">
                    Câu hoàn chỉnh:
                  </span>
                  <span className="font-medium text-slate-900">
                    {assembledPreview}
                  </span>
                </div>
              )}
            </div>

            {/* Bank drop zone */}
            <div
              data-testid="rewrite-bank-zone"
              data-rewrite-dropzone="bank"
              className={`rounded-2xl border p-3.5 transition-colors duration-200 ${
                disabled
                  ? "border-slate-200 bg-slate-50"
                  : showBankDropGlow
                  ? "border-rose-300 bg-rose-50/75 ring-4 ring-rose-100"
                  : "border-slate-200/90 bg-slate-50/90"
              }`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
                  <span>Kho cụm từ</span>
                  <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-bold text-slate-700 tabular-nums">
                    {bankChips.length}
                  </span>
                </span>
              </div>

              {bankChips.length === 0 ? (
                <div className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Đã xếp đủ cụm từ</span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {bankChips.map((chip) => {
                    const isBeingDragged = draggingChipId === chip.id;
                    return (
                      <motion.button
                        key={chip.id}
                        layout
                        layoutId={`rw-${props.questionId}-${chip.id}`}
                        transition={CHIP_SPRING}
                        type="button"
                        data-testid="rewrite-chip"
                        data-rewrite-chip-id={chip.id}
                        data-rewrite-chip-zone="bank"
                        disabled={disabled}
                        draggable={false}
                        onPointerDown={(e) =>
                          handleChipPointerDown(e, chip, "bank")
                        }
                        onPointerMove={handleChipPointerMove}
                        onPointerUp={handleChipPointerUp}
                        onPointerCancel={handleChipPointerCancel}
                        onClick={(e) => handleChipKeyboardClick(e, chip, "bank")}
                        style={{ touchAction: disabled ? "auto" : "none" }}
                        className={`inline-flex min-h-[40px] select-none items-center justify-center rounded-2xl px-3.5 py-2 text-sm font-semibold transition-colors sm:text-[13.5px] ${
                          disabled
                            ? "cursor-default border border-slate-200 bg-slate-100 text-slate-400"
                            : isBeingDragged
                            ? "cursor-grabbing border-2 border-dashed border-purple-400 bg-purple-100/70 text-purple-600/60 opacity-45"
                            : "fbu-rewrite-chip-bank cursor-grab active:cursor-grabbing"
                        }`}
                      >
                        <span>{chip.text}</span>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </LayoutGroup>
      ) : (
        <div className="space-y-1.5">
          {!hasChips && (
            <div className="text-[11px] text-amber-700">
              Câu này chưa có cụm từ để kéo thả nên đang dùng cách gõ chữ.
            </div>
          )}
          <textarea
            data-testid="rewrite-textarea"
            rows={3}
            disabled={disabled}
            value={value}
            onChange={(e) => {
              setLocalSelection(null);
              if (undoTypedText !== null) setUndoTypedText(null);
              props.onChange(e.target.value);
            }}
            onBlur={(e) => props.onBlur?.(e.target.value)}
            placeholder={props.placeholder || "Viết lại câu hoàn chỉnh..."}
            className="w-full select-text rounded-2xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 shadow-2xs outline-none transition-colors focus:border-purple-600 focus:ring-2 focus:ring-purple-100 disabled:bg-slate-100 disabled:text-slate-600"
          />
        </div>
      )}

      {dragGhostPortal}
    </div>
  );
}

/**
 * Interactive dual-mode preview embedded inside teacher question creation/editing forms.
 * Uses the exact same phrase splitter and interactive component students see.
 */
export function SentenceRewriteTeacherPreview(props: {
  previewKey: string;
  sampleAnswer: string;
}) {
  const [shuffleRound, setShuffleRound] = useState(0);
  const [draftAnswer, setDraftAnswer] = useState("");

  const chips = useMemo(
    () =>
      buildPreviewRewriteChips(
        props.sampleAnswer,
        `${props.previewKey}:${shuffleRound}`
      ),
    [props.sampleAnswer, props.previewKey, shuffleRound]
  );

  return (
    <div
      data-testid={`teacher-rewrite-preview-${props.previewKey}`}
      className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-indigo-950">
          Xem trước 2 cách làm của sinh viên
        </div>
        {chips.length > 0 && (
          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
            Tự tách {chips.length} cụm từ
          </span>
        )}
      </div>

      {chips.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
          Nhập <strong>Đáp án mẫu</strong> ở trên để hệ thống tự tách cụm từ và xem trước cả 2 cách làm (Kéo thả / Gõ chữ).
        </p>
      ) : (
        <SentenceRewriteInput
          questionId={`preview-${props.previewKey}`}
          chips={chips}
          value={draftAnswer}
          previewMode
          onChange={setDraftAnswer}
          onShufflePreview={() => setShuffleRound((r) => r + 1)}
          placeholder="Thử gõ câu trả lời như sinh viên..."
        />
      )}

      <p className="text-[11px] text-slate-500">
        Sinh viên mặc định thấy cách <strong>Kéo thả</strong> và có thể chuyển sang <strong>Gõ chữ</strong> bất cứ lúc nào. Cả 2 cách cùng chấm theo Đáp án mẫu ở trên (khung này chỉ để thử nghiệm, không ảnh hưởng bài thi).
      </p>
    </div>
  );
}
