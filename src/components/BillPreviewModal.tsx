"use client";

import { useRef } from "react";
import { ExternalLink, Receipt, X } from "lucide-react";
import { useScrollLock } from "@/lib/scroll-lock";

export interface BillPreviewTarget {
  orderCode: string;
  buyerName?: string | null;
  billUrl: string;
}

export function BillPreviewModal({
  target,
  onClose,
}: {
  target: BillPreviewTarget | null;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useScrollLock(Boolean(target), {
    containerRef: panelRef,
    onEscape: onClose,
  });

  if (!target) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fbu-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center overflow-hidden overscroll-contain bg-slate-950/70 p-3 sm:p-4"
    >
      <div
        ref={panelRef}
        data-scroll-lock-surface="true"
        onClick={(e) => e.stopPropagation()}
        className="fbu-modal-panel flex max-h-[min(90dvh,calc(100dvh-1.5rem))] sm:max-h-[min(90dvh,calc(100dvh-2rem))] w-full min-w-0 max-w-2xl flex-col overflow-hidden overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Receipt className="h-4 w-4 text-blue-700" />
            <span>
              Ảnh bill đơn <span className="font-mono text-blue-700">{target.orderCode}</span>
              {target.buyerName ? ` — ${target.buyerName}` : ""}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={target.billUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Mở tab mới</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xem ảnh bill"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-100 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={target.billUrl}
            alt={`Bill chuyển khoản ${target.orderCode}`}
            className="max-h-[75vh] w-auto max-w-full rounded-xl border border-slate-200 bg-white object-contain shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
