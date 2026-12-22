"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { UX_EASE } from "./MotionPrimitives";
import { formatDisplayDateFromKey, isValidDateKey } from "@/lib/dashboard-analytics";

const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function parseDateKey(key: string): { year: number; month: number; day: number } | null {
  if (!isValidDateKey(key)) return null;
  const [y, m, d] = key.split("-").map(Number);
  return { year: y, month: m, day: d };
}

function formatKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function CustomDatePicker(props: {
  label: string;
  ariaLabel: string;
  value: string;
  maxDateKey: string;
  hasError?: boolean;
  compact?: boolean;
  align?: "left" | "right" | "start-compact";
  onChange: (nextDateKey: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const initialParts = useMemo(
    () => parseDateKey(props.value) || parseDateKey(props.maxDateKey) || { year: 2026, month: 1, day: 1 },
    [props.value, props.maxDateKey]
  );

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
  const [typedInput, setTypedInput] = useState("");
  const [editingText, setEditingText] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setEditingText(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setEditingText(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    // Monday-first weekday index (0..6)
    const startOffset = (firstDayUtc.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();

    const cells: Array<{ key: string | null; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ key: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ key: formatKey(viewYear, viewMonth, d), day: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: null, day: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  function shiftMonth(delta: number) {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    while (nextMonth < 1) {
      nextMonth += 12;
      nextYear -= 1;
    }
    while (nextMonth > 12) {
      nextMonth -= 12;
      nextYear += 1;
    }
    setViewYear(nextYear);
    setViewMonth(nextMonth);
  }

  function applyTypedDate(raw: string) {
    const trimmed = raw.trim();
    // Accept either DD/MM/YYYY or YYYY-MM-DD
    const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    let candidate = trimmed;
    if (dmy) {
      candidate = formatKey(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
    }
    if (isValidDateKey(candidate)) {
      const clamped = candidate > props.maxDateKey ? props.maxDateKey : candidate;
      props.onChange(clamped);
      setEditingText(false);
    }
  }

  const displayText = isValidDateKey(props.value)
    ? formatDisplayDateFromKey(props.value)
    : "Chọn ngày";
  const popoverAlignClass =
    props.align === "right"
      ? "right-0"
      : props.align === "start-compact"
      ? "left-0 sm:left-auto sm:right-0"
      : props.align === "left"
      ? "left-0"
      : "right-0 sm:left-0 sm:right-auto";

  return (
    <div
      ref={rootRef}
      className={
        props.compact
          ? "relative flex min-w-0 flex-col gap-0.5 text-[11px]"
          : "relative inline-flex items-center gap-1.5 text-xs"
      }
    >
      <span
        className={
          props.compact
            ? "whitespace-nowrap text-[10px] font-medium leading-none text-slate-500"
            : "whitespace-nowrap font-medium text-slate-600"
        }
      >
        {props.label}
      </span>

      <button
        type="button"
        aria-label={props.ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (!open) {
            const parts = parseDateKey(props.value);
            if (parts) {
              setViewYear(parts.year);
              setViewMonth(parts.month);
            }
          }
          setOpen((v) => !v);
          setTypedInput(displayText);
        }}
        className={
          props.compact
            ? `inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-all duration-150 focus:outline-none sm:w-auto ${
                props.hasError
                  ? "border-red-400 bg-red-50/40 text-red-700"
                  : open
                  ? "border-blue-600 bg-white text-blue-700 ring-2 ring-blue-500/15"
                  : "border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300 hover:bg-white"
              }`
            : `inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-all duration-150 focus:outline-none ${
                props.hasError
                  ? "border-red-400 bg-red-50/40 text-red-700"
                  : open
                  ? "border-blue-600 bg-white text-blue-700 ring-2 ring-blue-500/15"
                  : "border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300 hover:bg-white"
              }`
        }
      >
        <Calendar
          className={
            props.compact
              ? "h-3 w-3 shrink-0 text-blue-600"
              : "h-3.5 w-3.5 shrink-0 text-blue-600"
          }
        />
        <span className="tabular-nums whitespace-nowrap">{displayText}</span>
        {!props.compact && (
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
              open ? "rotate-180 text-blue-600" : ""
            }`}
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={props.ariaLabel}
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: UX_EASE }}
            className={`fbu-popover absolute top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl ${popoverAlignClass}`}
          >
            {/* Header tháng & điều hướng */}
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Tháng trước"
                onClick={() => shiftMonth(-1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs font-bold text-slate-800">
                Tháng {String(viewMonth).padStart(2, "0")}/{viewYear}
              </span>
              <button
                type="button"
                aria-label="Tháng sau"
                onClick={() => shiftMonth(1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Thứ trong tuần */}
            <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-400">
              {WEEKDAY_LABELS.map((wd) => (
                <span key={wd} className="py-1">
                  {wd}
                </span>
              ))}
            </div>

            {/* Lưới ngày */}
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell.key || !cell.day) {
                  return <span key={`empty-${idx}`} className="h-8" />;
                }
                const isDisabled = cell.key > props.maxDateKey;
                const isSelected = cell.key === props.value;
                const isToday = cell.key === props.maxDateKey;

                return (
                  <button
                    key={cell.key}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      props.onChange(cell.key!);
                      setOpen(false);
                      setEditingText(false);
                    }}
                    className={`relative flex h-8 w-full items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-all duration-100 ${
                      isDisabled
                        ? "cursor-not-allowed text-slate-300"
                        : isSelected
                        ? "bg-blue-700 text-white shadow-xs"
                        : isToday
                        ? "border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Chân lịch: nhập nhanh hoặc chọn hôm nay */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              {editingText ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    applyTypedDate(typedInput);
                    setOpen(false);
                  }}
                  className="flex flex-1 items-center gap-1"
                >
                  <input
                    type="text"
                    value={typedInput}
                    onChange={(e) => setTypedInput(e.target.value)}
                    placeholder="dd/mm/yyyy"
                    aria-label={`Nhập tay ${props.ariaLabel}`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 outline-none focus:border-blue-600"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
                  >
                    OK
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTypedInput(displayText);
                    setEditingText(true);
                  }}
                  className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-blue-700 hover:underline"
                >
                  Nhập ngày
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  props.onChange(props.maxDateKey);
                  setOpen(false);
                  setEditingText(false);
                }}
                className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 transition hover:bg-blue-100"
              >
                Hôm nay
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
