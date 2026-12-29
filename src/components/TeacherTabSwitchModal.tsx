"use client";

import { useRef } from "react";
import { Clock3, EyeOff, X } from "lucide-react";
import { useScrollLock } from "@/lib/scroll-lock";
import { maskDisplayName, maskStudentCode } from "@/lib/mask-pii";
import {
  formatTabEventTimestamp,
  formatTabLeaveDurationVerbose,
  formatTabSummaryDuration,
  type TabSwitchEventEntry,
} from "@/lib/tab-switch-log";

export interface TeacherTabSwitchModalTarget {
  studentName: string;
  studentUsername: string;
  subtitle: string;
  count: number;
  totalDurationSeconds: number;
  startedAt?: string | null;
  submittedAt?: string | null;
  submitModeLabel?: string | null;
  events: TabSwitchEventEntry[];
}

export function TeacherTabSwitchModal({
  target,
  maskPii,
  onClose,
}: {
  target: TeacherTabSwitchModalTarget | null;
  maskPii: boolean;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useScrollLock(Boolean(target), {
    containerRef: panelRef,
    onEscape: onClose,
  });

  if (!target) return null;

  const displayName = maskPii
    ? maskDisplayName(target.studentName)
    : target.studentName;
  const displayCode = maskPii
    ? maskStudentCode(target.studentUsername)
    : target.studentUsername;
  const hasAttemptColumn = target.events.some(
    (e) => e.attemptNumber !== undefined
  );
  const unreturnedCount = target.events.filter((e) => !e.returnedAt).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tab-switch-modal-title"
      data-testid="teacher-tab-switch-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-900/50 p-3 sm:p-4"
    >
      <div
        ref={panelRef}
        data-scroll-lock-surface="true"
        className="fbu-modal-panel flex max-h-[min(90dvh,calc(100dvh-1.5rem))] w-full min-w-0 max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
          <div className="min-w-0">
            <h3
              id="tab-switch-modal-title"
              className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900"
            >
              <EyeOff className="h-4 w-4 shrink-0 text-amber-700" />
              <span>Chi tiết chuyển tab / rời trang</span>
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              {displayName} · MSV:{" "}
              <span className="font-mono font-semibold">{displayCode}</span> ·{" "}
              {target.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết chuyển tab"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="text-[11px] font-semibold uppercase text-amber-800">
                Tổng số lần out / rời trang
              </div>
              <div className="mt-0.5 text-xl font-bold text-amber-950 tabular-nums">
                {target.count} lần
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-1 text-[11px] font-semibold uppercase text-slate-600">
                <Clock3 className="h-3.5 w-3.5" />
                <span>Tổng thời gian vắng</span>
              </div>
              <div className="mt-0.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatTabSummaryDuration({
                  totalDurationSeconds: target.totalDurationSeconds,
                  count: target.count,
                  eventCount: target.events.length,
                  unreturnedCount,
                })}
              </div>
            </div>
          </div>

          {(target.startedAt || target.submittedAt || target.submitModeLabel) && (
            <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-500 font-semibold">Bắt đầu: </span>
                <span className="font-mono font-bold text-slate-800">
                  {target.startedAt ? formatTabEventTimestamp(target.startedAt) : "—"}
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-semibold">Nộp lúc: </span>
                <span className="font-mono font-bold text-slate-800">
                  {target.submittedAt
                    ? formatTabEventTimestamp(target.submittedAt)
                    : "Đang làm"}
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-semibold">Hình thức: </span>
                <span className="font-bold text-slate-900">
                  {target.submitModeLabel || "—"}
                </span>
              </div>
            </div>
          )}

          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
            Lưu ý bảo mật trình duyệt: web không biết sinh viên chuyển sang tab,
            ứng dụng hay trang web nào, và không ghi tên tab/trang khác. Hệ
            thống chỉ ghi thời điểm rời trang, thời điểm quay lại và thời lượng
            rời trang.
          </p>

          {target.events.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
              Lượt làm cũ này chỉ lưu tổng số lần chuyển tab ({target.count} lần),
              chưa có mốc thời gian chi tiết từng lần.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              {/* Mobile: stacked cards so every field fits with zero horizontal scroll */}
              <div className="divide-y divide-slate-200 md:hidden">
                {target.events.map((ev, idx) => (
                  <div
                    key={`m-${ev.id}-${idx}`}
                    className="space-y-2 p-3 text-xs bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">
                          Lần {idx + 1}
                        </span>
                        {hasAttemptColumn && ev.attemptNumber ? (
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            Lượt {ev.attemptNumber}
                          </span>
                        ) : null}
                      </div>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-950">
                        Thời gian rời: {formatTabLeaveDurationVerbose(ev.durationSeconds)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-700">
                      <div className="flex flex-wrap justify-between gap-x-2">
                        <span className="font-semibold text-slate-500">Rời lúc:</span>
                        <span className="font-mono text-slate-900 tabular-nums">
                          {formatTabEventTimestamp(ev.leftAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-x-2">
                        <span className="font-semibold text-slate-500">Quay lại lúc:</span>
                        <span className="font-mono text-slate-800 tabular-nums">
                          {ev.returnedAt
                            ? formatTabEventTimestamp(ev.returnedAt)
                            : "Chưa ghi nhận quay lại"}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-x-2">
                        <span className="font-semibold text-slate-500">Ghi chú:</span>
                        <span className="min-w-0 break-words text-right text-slate-600">
                          {ev.reason}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Laptop / Tablet: full-width table without forced min-width clipping */}
              <div className="hidden md:block overflow-x-hidden">
                <table className="w-full table-auto text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Lần</th>
                      {hasAttemptColumn && (
                        <th className="px-2.5 py-2.5 whitespace-nowrap">Lượt làm</th>
                      )}
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Rời lúc</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Quay lại lúc</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Thời gian rời</th>
                      <th className="px-2.5 py-2.5">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {target.events.map((ev, idx) => (
                      <tr key={`${ev.id}-${idx}`} className="hover:bg-slate-50/80">
                        <td className="px-2.5 py-2.5 font-bold text-slate-800 whitespace-nowrap">
                          Lần {idx + 1}
                        </td>
                        {hasAttemptColumn && (
                          <td className="px-2.5 py-2.5 text-slate-600 whitespace-nowrap">
                            {ev.attemptNumber ? `Lượt ${ev.attemptNumber}` : "—"}
                          </td>
                        )}
                        <td className="px-2.5 py-2.5 font-mono text-slate-800 whitespace-nowrap tabular-nums">
                          {formatTabEventTimestamp(ev.leftAt)}
                        </td>
                        <td className="px-2.5 py-2.5 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                          {ev.returnedAt
                            ? formatTabEventTimestamp(ev.returnedAt)
                            : "Chưa ghi nhận quay lại"}
                        </td>
                        <td className="px-2.5 py-2.5 font-mono font-bold text-amber-900 whitespace-nowrap tabular-nums">
                          {formatTabLeaveDurationVerbose(ev.durationSeconds)}
                        </td>
                        <td className="px-2.5 py-2.5 break-words text-slate-600">
                          {ev.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div
                data-testid="tab-switch-modal-summary-footer"
                className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950"
              >
                <span className="font-bold">
                  Tổng: {target.count} lần
                  {unreturnedCount > 0
                    ? ` (${unreturnedCount} lần chưa quay lại)`
                    : ""}
                </span>
                <span className="font-mono font-bold tabular-nums">
                  Tổng thời gian rời:{" "}
                  {formatTabSummaryDuration({
                    totalDurationSeconds: target.totalDurationSeconds,
                    count: target.count,
                    eventCount: target.events.length,
                    unreturnedCount,
                    verbose: true,
                  })}
                </span>
              </div>
              {target.count > target.events.length && (
                <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600">
                  Có {target.count - target.events.length} lần chuyển tab thuộc
                  lượt làm cũ chưa lưu mốc giờ chi tiết.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-100 p-3 sm:px-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
