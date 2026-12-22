"use client";

import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  GripHorizontal,
  PenLine,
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
      ghostRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;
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
              transform: `translate3d(${ghostStart.x}px, ${ghostStart.y}px, 0) translate(-50%, -50%)`,
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-purple-600 bg-purple-700 px-3.5 py-2 text-sm font-semibold text-white shadow-xl opacity-95 select-none whitespace-nowrap"
          >
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 opacity-85" />
            <span>{ghostStart.text}</span>
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={rootRef}
      data-testid={`rewrite-input-${props.questionId}`}
      className="space-y-2.5"
    >
      {/* Mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Chọn cách làm câu viết lại câu"
          className="inline-flex rounded-xl border border-purple-200 bg-purple-50/70 p-1"
        >
          <button
            type="button"
            role="tab"
            data-testid="rewrite-mode-drag"
            aria-selected={effectiveMode === "DRAG"}
            disabled={!hasChips}
            onClick={() => handleModeSwitch("DRAG")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              effectiveMode === "DRAG"
                ? "bg-purple-700 text-white shadow-xs"
                : "text-purple-900 hover:bg-purple-100"
            }`}
          >
            <GripHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>Kéo thả</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="rewrite-mode-type"
            aria-selected={effectiveMode === "TYPE"}
            onClick={() => handleModeSwitch("TYPE")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              effectiveMode === "TYPE"
                ? "bg-purple-700 text-white shadow-xs"
                : "text-purple-900 hover:bg-purple-100"
            }`}
          >
            <PenLine className="h-3.5 w-3.5 shrink-0" />
            <span>Gõ chữ</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {previewMode && hasChips && props.onShufflePreview && (
            <button
              type="button"
              onClick={props.onShufflePreview}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-purple-800 hover:bg-purple-50"
            >
              <Shuffle className="h-3 w-3 shrink-0" />
              <span>Trộn thử</span>
            </button>
          )}
          {effectiveMode === "DRAG" && selectedChips.length > 0 && !disabled && (
            <button
              type="button"
              data-testid="rewrite-clear-btn"
              onClick={handleClearChips}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-purple-300 hover:bg-purple-50 hover:text-purple-800"
            >
              <RotateCcw className="h-3 w-3 shrink-0" />
              <span>Xếp lại</span>
            </button>
          )}
        </div>
      </div>

      {/* Preserved custom text warning (when switching TYPE -> DRAG with words not matching chips) */}
      {effectiveMode === "DRAG" && hasUnmatchedTypedText && (
        <div
          data-testid="rewrite-preserved-notice"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="font-bold">
              Phần bạn đã gõ vẫn đang được giữ nguyên:
            </div>
            <div className="break-words text-slate-800">&ldquo;{value}&rdquo;</div>
            <div className="text-[11px] text-amber-800">
              Nếu bạn kéo thả hoặc bấm cụm từ bên dưới, câu trả lời sẽ cập nhật theo các cụm bạn xếp.
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleModeSwitch("TYPE")}
            className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
          >
            Quay lại gõ chữ
          </button>
        </div>
      )}

      {effectiveMode === "DRAG" && undoTypedText !== null && !disabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-blue-900">
          <span className="truncate">
            Bạn vừa thay phần đã gõ: &ldquo;{undoTypedText}&rdquo;
          </span>
          <button
            type="button"
            onClick={handleUndoTypedText}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-300 bg-white px-2.5 py-1 font-bold text-blue-800 hover:bg-blue-100"
          >
            <Undo2 className="h-3 w-3 shrink-0" />
            <span>Khôi phục bản đã gõ</span>
          </button>
        </div>
      )}

      {effectiveMode === "DRAG" ? (
        <div className="space-y-2.5">
          {/* Answer drop zone */}
          <div
            data-testid="rewrite-answer-zone"
            data-rewrite-dropzone="answer"
            className={`min-h-[76px] rounded-xl border-2 border-dashed p-3 transition-colors ${
              disabled
                ? "border-slate-200 bg-slate-100"
                : showAnswerDropGlow
                ? "border-purple-600 bg-purple-100/70 ring-2 ring-purple-200"
                : selectedChips.length > 0
                ? "border-purple-400 bg-purple-50/40"
                : "border-purple-200 bg-white"
            }`}
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-semibold text-purple-900">
              <span className="whitespace-nowrap">
                Câu của bạn ({selectedChips.length}/{chips.length} cụm từ)
              </span>
              {selectedChips.length > 0 && !disabled && (
                <span className="text-[10.5px] font-normal text-purple-700">
                  Bấm để bỏ ra · Kéo để đổi thứ tự
                </span>
              )}
            </div>

            {selectedChips.length === 0 ? (
              <div className="py-2 text-center text-xs text-slate-400">
                {disabled
                  ? "(Chưa xếp cụm từ nào)"
                  : "Kéo thả hoặc bấm các cụm từ ở khung dưới để xếp thành câu hoàn chỉnh..."}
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
                          className="mr-1.5 h-8 w-1 rounded-full bg-purple-600"
                        />
                      )}
                      <button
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
                        className={`inline-flex min-h-[38px] select-none items-center gap-1 rounded-xl border px-3 py-1.5 text-sm font-semibold transition sm:text-[13px] ${
                          disabled
                            ? "cursor-default border-slate-300 bg-slate-200/70 text-slate-600"
                            : isBeingDragged
                            ? "cursor-grabbing border-purple-400 bg-purple-200/60 text-purple-900 opacity-40"
                            : "cursor-grab border-purple-500 bg-purple-700 text-white shadow-xs hover:bg-purple-800 active:scale-95 active:cursor-grabbing"
                        }`}
                      >
                        <GripHorizontal className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        <span>{chip.text}</span>
                      </button>
                      {showCaretAfter && (
                        <span
                          aria-hidden="true"
                          className="ml-1.5 h-8 w-1 rounded-full bg-purple-600"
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
                className="mt-2.5 border-t border-purple-200/80 pt-2 text-xs text-slate-700"
              >
                <span className="font-semibold text-purple-900">
                  Câu đang xếp:
                </span>{" "}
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
            className={`rounded-xl border p-3 transition-colors ${
              disabled
                ? "border-slate-200 bg-slate-50"
                : showBankDropGlow
                ? "border-rose-400 bg-rose-50/70 ring-2 ring-rose-100"
                : "border-slate-200 bg-slate-50/80"
            }`}
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-700">
                Kho cụm từ ({bankChips.length})
              </span>
              {!disabled && (
                <span className="text-[10.5px] text-slate-500">
                  Bấm để đưa vào câu · hoặc kéo thả trực tiếp
                </span>
              )}
            </div>

            {bankChips.length === 0 ? (
              <div className="py-2 text-center text-xs text-emerald-700 font-medium">
                Đã dùng hết các cụm từ. Bấm hoặc kéo cụm từ từ khung trên xuống nếu muốn bỏ ra.
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {bankChips.map((chip) => {
                  const isBeingDragged = draggingChipId === chip.id;
                  return (
                    <button
                      key={chip.id}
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
                      className={`inline-flex min-h-[38px] select-none items-center gap-1 rounded-xl border px-3 py-1.5 text-sm font-semibold transition sm:text-[13px] ${
                        disabled
                          ? "cursor-default border-slate-200 bg-slate-100 text-slate-400"
                          : isBeingDragged
                          ? "cursor-grabbing border-purple-300 bg-purple-100 text-purple-900 opacity-40"
                          : "cursor-grab border-slate-300 bg-white text-slate-800 shadow-2xs hover:border-purple-400 hover:bg-purple-50 hover:text-purple-900 active:scale-95 active:cursor-grabbing"
                      }`}
                    >
                      <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>{chip.text}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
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
            className="w-full select-text rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-100 disabled:bg-slate-100 disabled:text-slate-600"
          />
          {hasChips && (
            <p className="text-[11px] text-slate-500">
              Bạn có thể chuyển sang cách <strong>Kéo thả</strong> bất cứ lúc nào mà không mất phần đã làm.
            </p>
          )}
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
          Xem trước 2 cách làm của học sinh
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
          placeholder="Thử gõ câu trả lời như học sinh..."
        />
      )}

      <p className="text-[11px] text-slate-500">
        Học sinh mặc định thấy cách <strong>Kéo thả</strong> và có thể chuyển sang <strong>Gõ chữ</strong> bất cứ lúc nào. Cả 2 cách cùng chấm theo Đáp án mẫu ở trên (khung này chỉ để thử nghiệm, không ảnh hưởng bài thi).
      </p>
    </div>
  );
}
