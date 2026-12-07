"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Clock, Download, Edit, FilterX } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings";
import { PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { PaginationBar } from "./PaginationBar";

export interface TeacherExamRowItem {
  id: string;
  title: string;
  subject: string;
  language?: string;
  shareCode: string;
  revealMode: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  durationMinutes: number;
  closeAt: string | null;
  sourceFileKey: string | null;
  allowedClassCodes: string[];
  questionCount: number;
  sectionCount?: number;
  totalPoints?: number;
  attemptCount: number;
}

export function TeacherExamsClient(props: {
  exams: TeacherExamRowItem[];
  closing72hFilter: boolean;
  closing72hCount: number;
  initialPage?: number;
}) {
  const router = useRouter();
  const [langFilter, setLangFilter] = useState("");
  const [page, setPage] = useState(props.initialPage || 1);
  const visibleExams = langFilter
    ? props.exams.filter((e) => (e.language || e.subject) === langFilter)
    : props.exams;

  const EXAMS_PAGE_SIZE = 20;
  const totalExamPages = Math.max(
    1,
    Math.ceil(visibleExams.length / EXAMS_PAGE_SIZE)
  );
  const safeExamPage = Math.min(Math.max(1, page), totalExamPages);
  const pagedExams = visibleExams.slice(
    (safeExamPage - 1) * EXAMS_PAGE_SIZE,
    safeExamPage * EXAMS_PAGE_SIZE
  );

  function syncExamPageUrl(nextPage: number) {
    const sp = new URLSearchParams();
    if (props.closing72hFilter) sp.set("filter", "closing72h");
    if (nextPage > 1) sp.set("page", String(nextPage));
    const qs = sp.toString();
    router.replace(qs ? `/teacher/exams?${qs}` : "/teacher/exams", {
      scroll: false,
    });
  }

  return (
    <PageFadeIn className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {props.closing72hFilter ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-900">
                <Clock className="h-3.5 w-3.5" />
                Đang lọc: Bài sắp đóng trong 72 giờ tới ({visibleExams.length})
              </span>
              <span className="text-slate-500">
                Bấm vào tên bài để mở trang cài đặt / chỉnh sửa hạn đóng bài.
              </span>
            </>
          ) : (
            <span className="text-slate-600 font-medium">
              Hiển thị <strong>{visibleExams.length}</strong> bài kiểm tra
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            value={langFilter}
            onChange={(e) => {
              setLangFilter(e.target.value);
              setPage(1);
              syncExamPageUrl(1);
            }}
            className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
          >
            <option value="">Tất cả ngôn ngữ</option>
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          {props.closing72hFilter ? (
            <Link
              href="/teacher/exams"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
            >
              <FilterX className="h-3.5 w-3.5" />
              Xem tất cả bài
            </Link>
          ) : (
            <Link
              href="/teacher/exams?filter=closing72h"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
            >
              <Clock className="h-3.5 w-3.5" />
              Sắp đóng 72h ({props.closing72hCount})
            </Link>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:p-6 shadow-sm">
        <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2.5 pr-3 xl:pr-4 whitespace-nowrap">Tên bài</th>
              <th className="py-2.5 pr-3 xl:pr-4 whitespace-nowrap">Chế độ</th>
              <th className="py-2.5 pr-3 xl:pr-4 whitespace-nowrap">Lớp giao</th>
              <th className="py-2.5 pr-3 xl:pr-4 whitespace-nowrap">Câu / Phút</th>
              <th className="py-2.5 pr-3 xl:pr-4 whitespace-nowrap">Tổng điểm</th>
              <th className="py-2.5 pr-3 xl:pr-4 whitespace-nowrap">Lượt làm</th>
              <th className="py-2.5 pr-3 xl:pr-4 whitespace-nowrap">Trạng thái</th>
              <th className="py-2.5 pl-3 xl:pl-4 text-center whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pagedExams.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  {props.closing72hFilter
                    ? "Không có bài kiểm tra nào sắp đóng trong 72 giờ tới."
                    : "Chưa có bài kiểm tra nào."}
                </td>
              </tr>
            ) : (
              pagedExams.map((e, idx) => (
                <StaggerRow
                  key={e.id}
                  index={idx}
                  className="transition-colors duration-150 hover:bg-blue-50/40"
                >
                  <td
                    onClick={() => router.push(`/teacher/exams/${e.id}/edit`)}
                    className="py-3 pr-3 xl:pr-4 cursor-pointer max-w-[230px] xl:max-w-[330px] 2xl:max-w-[480px]"
                  >
                    <Link
                      href={`/teacher/exams/${e.id}/edit`}
                      onClick={(ev) => ev.stopPropagation()}
                      title={e.title}
                      className="block truncate whitespace-nowrap font-semibold text-slate-900 transition-colors hover:text-blue-700 hover:underline"
                    >
                      {e.title}
                    </Link>
                    <div
                      title={`${e.subject} · Mã: ${e.shareCode}${
                        e.closeAt
                          ? ` · Đóng: ${new Date(e.closeAt).toLocaleString("vi-VN")}`
                          : ""
                      }`}
                      className="mt-0.5 truncate whitespace-nowrap text-xs text-slate-500"
                    >
                      {e.subject} · Mã:{" "}
                      <code className="font-mono">{e.shareCode}</code>
                      {e.closeAt && (
                        <>
                          {" "}
                          · Đóng:{" "}
                          <span className="font-medium text-amber-700">
                            {new Date(e.closeAt).toLocaleString("vi-VN")}
                          </span>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-3 xl:pr-4 text-xs whitespace-nowrap">
                    {e.revealMode === "PRACTICE_IMMEDIATE"
                      ? "Ôn tập"
                      : "Kiểm tra"}
                  </td>
                  <td className="py-3 pr-3 xl:pr-4 max-w-[160px] truncate text-xs text-slate-600 whitespace-nowrap" title={e.allowedClassCodes.join(", ")}>
                    {e.allowedClassCodes.length > 0
                      ? e.allowedClassCodes.join(", ")
                      : "Chưa chọn"}
                  </td>
                  <td className="py-3 pr-3 xl:pr-4 text-xs whitespace-nowrap">
                    {e.questionCount} câu / {e.durationMinutes}p
                  </td>
                  <td className="py-3 pr-3 xl:pr-4 text-xs font-bold text-blue-700 whitespace-nowrap">
                    {e.totalPoints ?? 10}đ
                    {e.sectionCount && e.sectionCount > 1 ? (
                      <span className="ml-1 font-normal text-slate-500">
                        ({e.sectionCount} phần)
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 pr-3 xl:pr-4 text-xs font-semibold whitespace-nowrap">
                    {e.attemptCount}
                  </td>
                  <td className="py-3 pr-3 xl:pr-4 text-xs font-semibold whitespace-nowrap">
                    {e.status === "PUBLISHED" ? (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                        Đã xuất bản
                      </span>
                    ) : e.status === "DRAFT" ? (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                        Nháp
                      </span>
                    ) : (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-slate-200 px-2.5 py-0.5 text-slate-700">
                        Đã đóng
                      </span>
                    )}
                  </td>
                  <td className="py-3 pl-3 xl:pl-4 text-center whitespace-nowrap">
                    <div className="inline-flex flex-nowrap items-center justify-center gap-1.5">
                      {e.sourceFileKey && (
                        <a
                          href={`/api/files/${e.id}`}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97] xl:px-2.5"
                          title="Tải lại file tài liệu gốc"
                        >
                          <Download className="h-3.5 w-3.5" />
                          File gốc
                        </a>
                      )}
                      <Link
                        href={`/teacher/exams/${e.id}/edit`}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97] xl:px-2.5"
                      >
                        <Edit className="h-3.5 w-3.5" />
                        Sửa
                      </Link>
                      <Link
                        href={`/teacher/exams/${e.id}/results`}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97] xl:px-2.5"
                      >
                        <BarChart3 className="h-3.5 w-3.5" />
                        Kết quả
                      </Link>
                    </div>
                  </td>
                </StaggerRow>
              ))
            )}
          </tbody>
        </table>
        </div>

        <PaginationBar
          page={safeExamPage}
          totalPages={totalExamPages}
          totalItems={visibleExams.length}
          pageSize={EXAMS_PAGE_SIZE}
          itemLabel="bài kiểm tra"
          onPageChange={(nextPage) => {
            setPage(nextPage);
            syncExamPageUrl(nextPage);
          }}
        />
      </div>
    </PageFadeIn>
  );
}
