"use client";

import { useState } from "react";
import { CheckCircle2, Clock, ShieldCheck, Users } from "lucide-react";

export interface ClassmateProgressRow {
  studentId: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  studentOrder: number | null;
  displayOrder?: number | null;
  isCurrentUser: boolean;
  submittedCount: number;
  hasInProgress: boolean;
  hasExpiredInProgress: boolean;
  hasPendingEssay: boolean;
  bestScore: number | null;
  latestSubmittedAt: string | null;
}

export interface ExamClassParticipationGroup {
  classId: string;
  classCode: string;
  className: string;
  teacherName: string | null;
  totalStudents: number;
  completedStudents: number;
  inProgressStudents?: number;
  avgClassScore?: number | null;
  members: ClassmateProgressRow[];
}

export function StudentClassmatesProgress({
  groups,
  viewerIsTestAccount = false,
}: {
  groups: ExamClassParticipationGroup[];
  viewerIsTestAccount?: boolean;
}) {
  const [selectedClassId, setSelectedClassId] = useState(
    groups.find((g) => g.totalStudents > 0)?.classId ?? groups[0]?.classId ?? ""
  );

  const activeGroup =
    groups.find((g) => g.classId === selectedClassId) ?? groups[0] ?? null;

  if (!activeGroup) {
    return null;
  }

  const uncompletedStudents = Math.max(
    0,
    activeGroup.totalStudents - activeGroup.completedStudents
  );
  const completionPct =
    activeGroup.totalStudents > 0
      ? Math.round(
          (activeGroup.completedStudents / activeGroup.totalStudents) * 100
        )
      : 0;

  const avgClassScore =
    activeGroup.avgClassScore !== undefined
      ? activeGroup.avgClassScore
      : null;

  const selfRow = activeGroup.members.find((m) => m.isCurrentUser) ?? null;

  return (
    <section
      data-testid="exam-classmates-progress"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Users className="h-5 w-5 text-blue-600" />
            <span>Tiến độ chung của lớp</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Lớp <strong>{activeGroup.classCode}</strong> —{" "}
            {activeGroup.className}
          </p>
        </div>

        {groups.length > 1 && (
          <div className="grid w-full grid-cols-2 gap-1.5 sm:w-auto sm:flex sm:flex-wrap">
            {groups.map((g) => (
              <button
                key={g.classId}
                type="button"
                onClick={() => setSelectedClassId(g.classId)}
                className={`inline-flex items-center justify-center rounded-xl px-2.5 py-1.5 text-center text-xs font-semibold transition sm:px-3 ${
                  g.classId === activeGroup.classId
                    ? "bg-blue-700 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {g.classCode} ({g.completedStudents}/{g.totalStudents})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Thống kê tổng quan lớp */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="text-[11px] font-semibold text-slate-500">
            Sĩ số lớp
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-slate-900">
            {activeGroup.totalStudents} người
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
          <div className="text-[11px] font-semibold text-emerald-700">
            Đã làm bài
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-emerald-800">
            {activeGroup.completedStudents} bạn ({completionPct}%)
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <div className="text-[11px] font-semibold text-amber-700">
            Chưa làm bài
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-amber-800">
            {uncompletedStudents} bạn
          </div>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
          <div className="text-[11px] font-semibold text-blue-700">
            Điểm TB đã chấm
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-blue-800">
            {avgClassScore !== null ? `${avgClassScore}/10` : "—"}
          </div>
        </div>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-emerald-600 transition-all duration-500"
          style={{ width: `${completionPct}%` }}
        />
      </div>

      {viewerIsTestAccount && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          Bạn đang đăng nhập bằng <strong>tài khoản Test</strong>. Các lượt làm
          của tài khoản Test không tính vào tỷ lệ{" "}
          <strong>
            {activeGroup.completedStudents}/{activeGroup.totalStudents}
          </strong>{" "}
          của lớp.
        </div>
      )}

      {/* Kết quả của riêng sinh viên hiện tại */}
      {selfRow && (
        <div
          data-testid="exam-self-progress-card"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 text-xs"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
              <span>{selfRow.fullName}</span>
              <span className="rounded-full bg-blue-700 px-2 py-0.5 text-[10px] font-bold text-white">
                Bạn
              </span>
              {(selfRow.displayOrder || selfRow.studentOrder) && (
                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 border border-slate-200">
                  Sổ lớp #{selfRow.displayOrder ?? selfRow.studentOrder}
                </span>
              )}
            </div>
            <div>
              {selfRow.submittedCount > 0 ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Đã làm ({selfRow.submittedCount} lượt)
                </span>
              ) : selfRow.hasInProgress ? (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  Đang làm bài
                </span>
              ) : selfRow.hasExpiredInProgress ? (
                <span className="font-semibold text-slate-600">
                  Hết giờ (chờ chốt)
                </span>
              ) : (
                <span className="font-medium text-slate-600">Chưa làm</span>
              )}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Điểm cao nhất của bạn
            </div>
            {selfRow.bestScore !== null ? (
              <div className="text-base font-extrabold text-blue-700 tabular-nums">
                {selfRow.bestScore}/10 điểm
              </div>
            ) : selfRow.hasPendingEssay ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                Chờ GV chốt TL
              </span>
            ) : (
              <div className="text-sm font-bold text-slate-400">—</div>
            )}
          </div>
        </div>
      )}

      <div
        data-testid="exam-classmates-privacy-note"
        className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600"
      >
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
        <span>
          Để bảo vệ quyền riêng tư, danh sách tên, MSV, Gmail, SĐT và chức năng tìm kiếm sinh viên khác đã được ẩn. Bạn chỉ xem được thống kê chung của lớp và kết quả của chính mình.
        </span>
      </div>
    </section>
  );
}
