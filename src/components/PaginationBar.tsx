"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Thanh phân trang dùng chung cho các bảng danh sách dài (Quản trị & Giảng viên).
 */
export function PaginationBar(props: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
  className?: string;
}) {
  const safeTotalPages = Math.max(1, props.totalPages);
  const safePage = Math.min(Math.max(1, props.page), safeTotalPages);
  const startItem =
    props.totalItems === 0 ? 0 : (safePage - 1) * props.pageSize + 1;
  const endItem = Math.min(safePage * props.pageSize, props.totalItems);

  const pageNumbers: Array<number | "ellipsis-l" | "ellipsis-r"> = [];
  if (safeTotalPages <= 7) {
    for (let i = 1; i <= safeTotalPages; i++) {
      pageNumbers.push(i);
    }
  } else {
    pageNumbers.push(1);
    const left = Math.max(2, safePage - 1);
    const right = Math.min(safeTotalPages - 1, safePage + 1);
    if (left > 2) pageNumbers.push("ellipsis-l");
    for (let i = left; i <= right; i++) {
      pageNumbers.push(i);
    }
    if (right < safeTotalPages - 1) pageNumbers.push("ellipsis-r");
    pageNumbers.push(safeTotalPages);
  }

  return (
    <div
      data-pagination-bar="true"
      className={`mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs ${
        props.className || ""
      }`}
    >
      <div className="font-medium text-slate-600 tabular-nums">
        Hiển thị{" "}
        <strong className="text-slate-900">
          {startItem}–{endItem}
        </strong>{" "}
        / <strong className="text-slate-900">{props.totalItems}</strong>{" "}
        {props.itemLabel || "bản ghi"}
      </div>

      {safeTotalPages > 1 && (
        <nav
          aria-label="Phân trang bảng"
          className="flex flex-wrap items-center gap-1"
        >
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => props.onPageChange(safePage - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Trước</span>
          </button>

          {pageNumbers.map((token) =>
            typeof token === "string" ? (
              <span
                key={token}
                className="px-1.5 py-1 text-slate-400 select-none"
              >
                …
              </span>
            ) : (
              <button
                key={token}
                type="button"
                aria-current={token === safePage ? "page" : undefined}
                onClick={() => {
                  if (token !== safePage) props.onPageChange(token);
                }}
                className={`min-w-[30px] rounded-lg border px-2 py-1.5 font-bold tabular-nums transition ${
                  token === safePage
                    ? "border-blue-700 bg-blue-700 text-white shadow-2xs"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {token}
              </button>
            )
          )}

          <button
            type="button"
            disabled={safePage >= safeTotalPages}
            onClick={() => props.onPageChange(safePage + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span>Sau</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </nav>
      )}
    </div>
  );
}
