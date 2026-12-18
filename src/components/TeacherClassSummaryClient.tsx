"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Flame, Sparkles, Users } from "lucide-react";
import type { ClassSummaryStudentRow } from "@/lib/class-summary";
import { maskDisplayName, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { PageFadeIn, StaggerCard, StaggerRow } from "./MotionPrimitives";
import { PaginationBar } from "./PaginationBar";
import { StudentActivityModal } from "./StudentActivityModal";

interface Props {
  classes: Array<{ id: string; code: string; name: string }>;
  selectedClassId: string;
  selectedPeriod: "week" | "month" | "all";
  initialPage?: number;
  totalAssignedExams: number;
  totalClassPoints: number;
  avgPoints: number;
  activeWithPoints: number;
  totalStudents: number;
  hardestWorking7d: ClassSummaryStudentRow[];
  students: ClassSummaryStudentRow[];
}

export function TeacherClassSummaryClient(props: Props) {
  const router = useRouter();
  const { masked } = useAdminPiiMask();
  const [isFiltering, startTransition] = useTransition();
  const [pendingFilter, setPendingFilter] = useState<{
    classId: string;
    period: "week" | "month" | "all";
    page: number;
  } | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    null
  );
  const selectedStudent = selectedStudentId
    ? props.students.find((s) => s.userId === selectedStudentId) ??
      props.hardestWorking7d.find((s) => s.userId === selectedStudentId) ??
      null
    : null;

  const selectedClassId =
    isFiltering && pendingFilter ? pendingFilter.classId : props.selectedClassId;
  const selectedPeriod =
    isFiltering && pendingFilter ? pendingFilter.period : props.selectedPeriod;
  const page =
    isFiltering && pendingFilter ? pendingFilter.page : props.initialPage || 1;

  const SUMMARY_PAGE_SIZE = 30;
  const totalSummaryPages = Math.max(
    1,
    Math.ceil(props.students.length / SUMMARY_PAGE_SIZE)
  );
  const safeSummaryPage = Math.min(Math.max(1, page), totalSummaryPages);
  const pagedStudents = props.students.slice(
    (safeSummaryPage - 1) * SUMMARY_PAGE_SIZE,
    safeSummaryPage * SUMMARY_PAGE_SIZE
  );

  function applyFilter(
    nextClass: string,
    nextPeriod: "week" | "month" | "all",
    nextPage = 1
  ) {
    setPendingFilter({
      classId: nextClass,
      period: nextPeriod,
      page: nextPage,
    });
    const sp = new URLSearchParams();
    if (nextClass) sp.set("classId", nextClass);
    if (nextPeriod) sp.set("period", nextPeriod);
    if (nextPage > 1) sp.set("page", String(nextPage));
    startTransition(() => {
      router.push(`/teacher/classes/summary?${sp.toString()}`);
    });
  }

  const exportParams = new URLSearchParams();
  if (selectedClassId) exportParams.set("classId", selectedClassId);
  exportParams.set("period", selectedPeriod);
  const exportHref = `/api/teacher/classes/summary/export?${exportParams.toString()}`;

  const hardestHeading =
    props.selectedPeriod === "week"
      ? "Chăm chỉ nhất tuần này (7 ngày qua)"
      : props.selectedPeriod === "month"
      ? "Chăm chỉ nhất tháng này"
      : "Chăm chỉ nhất toàn thời gian";

  const hardestBadge =
    props.selectedPeriod === "week"
      ? "Tuần"
      : props.selectedPeriod === "month"
      ? "Tháng"
      : "Tất cả";

  return (
    <PageFadeIn className="space-y-6">
      {/* Bộ lọc & nút xuất Excel */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <select
            value={selectedClassId}
            onChange={(e) => applyFilter(e.target.value, selectedPeriod)}
            className="w-full sm:w-auto max-w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold outline-none"
          >
            <option value="">Tất cả lớp</option>
            {props.classes.map((c) => (
              <option key={c.id} value={c.id}>
                Lớp {c.code} — {c.name}
              </option>
            ))}
          </select>

          <select
            value={selectedPeriod}
            onChange={(e) =>
              applyFilter(
                selectedClassId,
                (e.target.value === "week" || e.target.value === "all"
                  ? e.target.value
                  : "month") as "week" | "month" | "all"
              )
            }
            className="w-full sm:w-auto max-w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold outline-none"
          >
            <option value="month">Tháng này</option>
            <option value="week">7 ngày qua</option>
            <option value="all">Toàn bộ thời gian</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AdminPiiMaskToggle />
          <a
            href={exportHref}
            aria-disabled={isFiltering}
            onClick={(e) => {
              if (isFiltering) e.preventDefault();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 ${
              isFiltering ? "opacity-60 pointer-events-none" : ""
            }`}
          >
            <Download className="h-4 w-4" />
            <span>{isFiltering ? "Đang lọc lớp..." : "Xuất Excel (.xlsx)"}</span>
          </a>
        </div>
      </div>

      {/* 4 thẻ thống kê tổng hợp lớp */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Bài tập của lớp
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
            {props.totalAssignedExams} bài
          </div>
          <div className="text-[11px] text-slate-500">Đang mở / Đã giao</div>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-sm">
          <div className="text-xs font-semibold text-blue-700 uppercase">
            Tổng Điểm Chăm lớp
          </div>
          <div className="mt-1 text-2xl font-extrabold text-blue-900 tabular-nums">
            {props.totalClassPoints}đ
          </div>
          <div className="text-[11px] text-blue-700">Tổng điểm các sinh viên</div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <div className="text-xs font-semibold text-emerald-700 uppercase">
            Trung bình mỗi bạn
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-900 tabular-nums">
            {props.avgPoints.toLocaleString("vi-VN", {
              minimumFractionDigits: 0,
              maximumFractionDigits: 1,
            })}
            đ
          </div>
          <div className="text-[11px] text-emerald-700">Điểm Chăm TB / sinh viên</div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
          <div className="text-xs font-semibold text-amber-800 uppercase">
            Số bạn có điểm
          </div>
          <div className="mt-1 text-2xl font-extrabold text-amber-950 tabular-nums">
            {props.activeWithPoints} / {props.totalStudents}
          </div>
          <div className="text-[11px] text-amber-800">Sinh viên tích cực</div>
        </div>
      </div>

      {/* Chăm chỉ nhất theo kỳ */}
      {props.hardestWorking7d.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="h-5 w-5 text-amber-600" />
            <h2 className="text-base font-bold text-slate-900">
              {hardestHeading}
            </h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {props.hardestWorking7d.map((s, idx) => (
              <StaggerCard
                key={s.userId}
                index={idx}
                onClick={() => setSelectedStudentId(s.userId)}
                className="rounded-xl border border-amber-200 bg-white p-3.5 flex items-center justify-between gap-2 cursor-pointer transition hover:border-amber-400 hover:shadow-xs"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-700 whitespace-nowrap">
                    Top {idx + 1} {hardestBadge}
                  </div>
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {masked ? maskDisplayName(s.fullName) : s.fullName}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {masked ? maskStudentCode(s.username) : s.username}
                  </div>
                </div>
                <div className="text-right shrink-0 whitespace-nowrap">
                  <div className="text-base font-extrabold text-blue-700">
                    +{s.breakdown.total}đ
                  </div>
                  <div className="text-[11px] font-bold text-orange-600">
                    🔥 {s.currentStreak} ngày liên tiếp
                  </div>
                </div>
              </StaggerCard>
            ))}
          </div>
        </section>
      )}

      {/* Bảng chi tiết từng sinh viên */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">
              Bảng chi tiết tiến độ &amp; Điểm Chăm ({props.students.length} sinh viên)
            </h2>
          </div>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            Bấm vào sinh viên để xem giờ làm, số phút, thời gian từng câu &amp; câu đúng/sai · Thứ tự: Điểm TB → Lượt → Tỷ lệ đúng → Điểm Chăm
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-2 whitespace-nowrap">Hạng</th>
                <th className="py-2 pr-2 whitespace-nowrap">MSSV</th>
                <th className="py-2 pr-2.5 whitespace-nowrap">Họ và tên</th>
                <th className="py-2 pr-2 whitespace-nowrap">Lớp</th>
                <th className="py-2 pr-2 whitespace-nowrap">Bài đã làm</th>
                <th className="py-2 pr-2 whitespace-nowrap">Điểm TB</th>
                <th className="py-2 pr-2 whitespace-nowrap">Chuỗi</th>
                <th className="py-2 pr-2 whitespace-nowrap">Ôn tập</th>
                <th className="py-2 pr-2 whitespace-nowrap">Kiểm tra</th>
                <th className="py-2 pr-2 whitespace-nowrap">Ôn thẻ</th>
                <th className="py-2 pr-2 whitespace-nowrap">Đúng hạn</th>
                <th className="py-2 pr-2 whitespace-nowrap">Báo lỗi</th>
                <th
                  className="py-2 pr-2 whitespace-nowrap"
                  title="Điểm thưởng chuỗi hoặc quà Điểm Chăm do Admin trao (không tính vào giới hạn 100đ học tập/ngày)"
                >
                  Thưởng
                </th>
                <th className="py-2 text-right whitespace-nowrap">Tổng Điểm Chăm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedStudents.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-6 text-center text-slate-500">
                    Chưa có sinh viên nào trong lớp đã chọn.
                  </td>
                </tr>
              ) : (
                pagedStudents.map((s, rowIdx) => (
                  <StaggerRow
                    key={s.userId}
                    index={rowIdx}
                    delayStepMs={24}
                    className="transition-colors hover:bg-blue-50/50"
                  >
                    <td className="py-2.5 pr-2 font-bold whitespace-nowrap">{`#${s.rank}`}</td>
                    <td className="py-2.5 pr-2 font-mono text-[11px] whitespace-nowrap">
                      {masked ? maskStudentCode(s.username) : s.username}
                    </td>
                    <td className="py-2.5 pr-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(s.userId)}
                        className="text-left font-semibold text-blue-700 hover:underline"
                        title="Xem chi tiết bài đã làm, giờ làm, số phút và câu đúng/sai"
                      >
                        {masked ? maskDisplayName(s.fullName) : s.fullName}
                      </button>
                    </td>
                    <td
                      className="py-2.5 pr-2 max-w-[120px] truncate text-[11px] text-slate-600 whitespace-nowrap"
                      title={s.classes.join(", ") || "Chưa xếp lớp"}
                    >
                      {s.classes.length > 0 ? (
                        s.classes.join(", ")
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Chưa xếp lớp
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 font-semibold text-slate-800 whitespace-nowrap">
                      {s.assignedExamsCount > 0 ? (
                        <>
                          {s.completedExamsCount}/{s.assignedExamsCount} bài
                          {s.submittedAttemptsCount > s.completedExamsCount
                            ? ` (${s.submittedAttemptsCount} lượt)`
                            : ""}
                        </>
                      ) : s.completedExamsCount > 0 ? (
                        <span>
                          {s.completedExamsCount} bài đã làm
                          {s.submittedAttemptsCount > s.completedExamsCount
                            ? ` (${s.submittedAttemptsCount} lượt)`
                            : ""}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-slate-400">
                          Chưa giao bài
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 font-bold text-indigo-700 whitespace-nowrap">
                      {s.examAvgScore !== null
                        ? `${s.examAvgScore.toLocaleString("vi-VN", {
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                          })}/10`
                        : "—"}
                    </td>
                    <td className="py-2.5 pr-2 text-xs font-bold text-orange-600 whitespace-nowrap">
                      <span className="inline-flex whitespace-nowrap items-center gap-0.5">
                        <Flame className="h-3.5 w-3.5 shrink-0" />
                        {s.currentStreak} ngày
                      </span>
                    </td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.practice}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.exam}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.review}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.onTime}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{s.breakdown.bug}</td>
                    <td
                      className="py-2.5 pr-2 whitespace-nowrap text-amber-700 font-semibold"
                      title={
                        s.breakdown.bonus > 0
                          ? `Thưởng chuỗi / Admin tặng +${s.breakdown.bonus}đ`
                          : "Không có điểm thưởng riêng trong kỳ"
                      }
                    >
                      {s.breakdown.bonus > 0 ? `+${s.breakdown.bonus}` : "0"}
                    </td>
                    <td className="py-2.5 text-right font-extrabold text-blue-700 whitespace-nowrap">
                      {s.breakdown.total}đ
                    </td>
                  </StaggerRow>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={safeSummaryPage}
          totalPages={totalSummaryPages}
          totalItems={props.students.length}
          pageSize={SUMMARY_PAGE_SIZE}
          itemLabel="sinh viên"
          onPageChange={(nextPage) =>
            applyFilter(props.selectedClassId, props.selectedPeriod, nextPage)
          }
        />
      </section>

      <StudentActivityModal
        student={selectedStudent}
        onClose={() => setSelectedStudentId(null)}
        onAttemptsChanged={() => router.refresh()}
      />
    </PageFadeIn>
  );
}
