"use client";

import Link from "next/link";
import { Award } from "lucide-react";
import { PageFadeIn, StaggerRow } from "./MotionPrimitives";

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

export function StudentHistoryTable({
  attempts,
}: {
  attempts: StudentHistoryRow[];
}) {
  return (
    <PageFadeIn>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm overflow-x-auto">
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
              attempts.map((a, idx) => {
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
    </PageFadeIn>
  );
}
