"use client";

import { useState } from "react";
import Link from "next/link";
import { Award } from "lucide-react";
import { PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { PaginationBar } from "./PaginationBar";

export interface StudentHistoryRow {
  id: string;
  examTitle: string;
  examSubject: string;
  attemptNumber: number;
  startedAt: string;
  durationFormatted: string;
  correctCount: number | null;
  totalQuestions: number;
  score: number | null;
  waitingEssayReview?: boolean;
  status: string;
}

const HISTORY_PAGE_SIZE = 20;

export function StudentHistoryTable({
  attempts,
}: {
  attempts: StudentHistoryRow[];
}) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(attempts.length / HISTORY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleAttempts = attempts.slice(
    (safePage - 1) * HISTORY_PAGE_SIZE,
    safePage * HISTORY_PAGE_SIZE
  );

  return (
    <PageFadeIn>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        {/* Giao diện thẻ gọn trên điện thoại (< md), không phải cuộn ngang bảng */}
        <div className="space-y-3 md:hidden">
          {attempts.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Bạn chưa làm bài kiểm tra nào.
            </div>
          ) : (
            visibleAttempts.map((a) => {
              const isHighScore = a.score !== null && a.score >= 8;
              return (
                <article
                  key={a.id}
                  className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-sm font-bold leading-snug text-slate-900">
                        {a.examTitle}
                      </div>
                      <div className="mt-0.5 break-words text-xs text-slate-500">
                        {a.examSubject}
                      </div>
                    </div>
                    <div className="shrink-0">
                      {a.waitingEssayReview ? (
                        <span className="inline-block whitespace-nowrap rounded-full border border-amber-200 bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                          Chưa chốt TL
                        </span>
                      ) : a.score !== null ? (
                        <span
                          className={
                            isHighScore
                              ? "inline-flex whitespace-nowrap items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200"
                              : "inline-block whitespace-nowrap rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700"
                          }
                        >
                          {isHighScore && (
                            <Award className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          )}
                          {a.score}/10
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-slate-400">—</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-700">
                      Lần {a.attemptNumber}
                    </span>
                    <span>
                      {new Date(a.startedAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </span>
                    <span className="font-mono text-slate-700">
                      ⏱ {a.durationFormatted}
                    </span>
                    <span>
                      Đúng:{" "}
                      <strong className="text-slate-800">
                        {a.waitingEssayReview
                          ? "Chưa chốt TL"
                          : a.correctCount !== null
                          ? `${a.correctCount}/${a.totalQuestions}`
                          : "—"}
                      </strong>
                    </span>
                  </div>

                  <div className="flex justify-end pt-1 border-t border-slate-200/70">
                    {a.status === "IN_PROGRESS" ? (
                      <Link
                        href={`/student/attempts/${a.id}`}
                        className="inline-flex min-h-[36px] items-center justify-center whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                      >
                        Làm tiếp
                      </Link>
                    ) : (
                      <Link
                        href={`/student/attempts/${a.id}/result`}
                        className="inline-flex min-h-[36px] items-center justify-center whitespace-nowrap rounded-lg bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-blue-700 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97]"
                      >
                        Xem kết quả
                      </Link>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Bảng đầy đủ trên Tablet/Laptop (>= md) */}
        <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2.5 pr-4 whitespace-nowrap">Bài kiểm tra</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Lần làm</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Thời gian bắt đầu</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Thời gian làm</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Đúng</th>
              <th className="py-2.5 pr-4 whitespace-nowrap">Điểm</th>
              <th className="py-2.5 text-right whitespace-nowrap">Xem lại</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {attempts.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  Bạn chưa làm bài kiểm tra nào.
                </td>
              </tr>
            ) : (
              visibleAttempts.map((a, idx) => {
                const isHighScore = a.score !== null && a.score >= 8;
                return (
                  <StaggerRow
                    key={a.id}
                    index={idx}
                    className="transition-colors duration-150 hover:bg-slate-50/90"
                  >
                    <td className="py-3 pr-4 min-w-[200px]">
                      <div className="font-semibold text-slate-900">
                        {a.examTitle}
                      </div>
                      <div className="text-xs text-slate-500">{a.examSubject}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs whitespace-nowrap">Lần {a.attemptNumber}</td>
                    <td className="py-3 pr-4 text-xs text-slate-600 whitespace-nowrap">
                      {new Date(a.startedAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">
                      {a.durationFormatted}
                    </td>
                    <td className="py-3 pr-4 text-xs whitespace-nowrap">
                      {a.waitingEssayReview ? (
                        <span className="font-medium text-amber-700">
                          Chưa chốt TL
                        </span>
                      ) : a.correctCount !== null ? (
                        `${a.correctCount}/${a.totalQuestions}`
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 pr-4 font-bold whitespace-nowrap">
                      {a.waitingEssayReview ? (
                        <span className="inline-block whitespace-nowrap rounded-full border border-amber-200 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          Chưa chốt tự luận
                        </span>
                      ) : a.score !== null ? (
                        <span
                          className={
                            isHighScore
                              ? "inline-flex whitespace-nowrap items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-2 ring-emerald-200/80 shadow-xs"
                              : "whitespace-nowrap text-blue-700"
                          }
                        >
                          {isHighScore && <Award className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                          {a.score}/10
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {a.status === "IN_PROGRESS" ? (
                        <Link
                          href={`/student/attempts/${a.id}`}
                          className="inline-block whitespace-nowrap rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                        >
                          Làm tiếp
                        </Link>
                      ) : (
                        <Link
                          href={`/student/attempts/${a.id}/result`}
                          className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97]"
                        >
                          Xem kết quả
                        </Link>
                      )}
                    </td>
                  </StaggerRow>
                );
              })
            )}
          </tbody>
        </table>
        </div>
        {attempts.length > HISTORY_PAGE_SIZE && (
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={attempts.length}
            pageSize={HISTORY_PAGE_SIZE}
            itemLabel="lượt làm bài"
            onPageChange={(next) => {
              setPage(next);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}
      </div>
    </PageFadeIn>
  );
}
