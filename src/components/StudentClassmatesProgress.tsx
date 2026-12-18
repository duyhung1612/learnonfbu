"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Clock, Search, Users } from "lucide-react";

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
  const [statusFilter, setStatusFilter] = useState<"ALL" | "DONE" | "NOT_DONE">(
    "ALL"
  );
  const [searchQuery, setSearchQuery] = useState("");

  const activeGroup =
    groups.find((g) => g.classId === selectedClassId) ?? groups[0] ?? null;

  const filteredMembers = useMemo(() => {
    if (!activeGroup) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeGroup.members.filter((m) => {
      if (statusFilter === "DONE" && m.submittedCount === 0) return false;
      if (statusFilter === "NOT_DONE" && m.submittedCount > 0) return false;
      if (
        q &&
        !m.fullName.toLowerCase().includes(q) &&
        !m.username.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeGroup, searchQuery, statusFilter]);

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

  const finalizedScores = activeGroup.members
    .map((m) => m.bestScore)
    .filter((s): s is number => s !== null);
  const avgClassScore =
    finalizedScores.length > 0
      ? Number(
          (
            finalizedScores.reduce((acc, s) => acc + s, 0) /
            finalizedScores.length
          ).toFixed(2)
        )
      : null;

  return (
    <section
      data-testid="exam-classmates-progress"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Users className="h-5 w-5 text-blue-600" />
            <span>Tiến độ &amp; Điểm của các bạn trong lớp</span>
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
          của tài khoản Test được ẩn nhất quán khỏi bảng danh sách học viên thật
          và không tính vào tỷ lệ <strong>{activeGroup.completedStudents}/{activeGroup.totalStudents}</strong> của lớp.
        </div>
      )}

      {/* Bộ lọc bạn trong lớp */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="grid w-full grid-cols-3 gap-1.5 text-xs sm:w-auto sm:flex sm:flex-wrap sm:items-center">
          {(
            [
              { key: "ALL", label: `Tất cả (${activeGroup.totalStudents})` },
              { key: "DONE", label: `Đã làm (${activeGroup.completedStudents})` },
              { key: "NOT_DONE", label: `Chưa làm (${uncompletedStudents})` },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`inline-flex items-center justify-center rounded-xl px-2 py-1.5 text-center font-semibold transition sm:px-3 ${
                statusFilter === f.key
                  ? "bg-blue-700 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-auto sm:min-w-[210px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm tên hoặc MSSV bạn..."
            className="w-full rounded-xl border border-slate-300 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {/* Bảng danh sách thành viên lớp */}
      {filteredMembers.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
          Không tìm thấy bạn nào khớp điều kiện lọc.
        </div>
      ) : (
        <>
        {/* Danh sách thẻ gọn trên điện thoại (< md) */}
        <div className="space-y-2 md:hidden">
          {filteredMembers.map((m, idx) => (
            <article
              key={`mob-${m.studentId}`}
              className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                m.isCurrentUser
                  ? "border-blue-300 bg-blue-50/60"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
                    <span className="font-mono text-slate-500">#{idx + 1}</span>
                    <span className="break-words">{m.fullName}</span>
                    {(m.displayOrder || m.studentOrder) && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        Sổ lớp #{m.displayOrder ?? m.studentOrder}
                      </span>
                    )}
                    {m.isCurrentUser && (
                      <span className="rounded-full bg-blue-700 px-2 py-0.5 text-[10px] font-bold text-white">
                        Bạn
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {m.username}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  {m.bestScore !== null ? (
                    <span className="font-extrabold text-blue-700 tabular-nums">
                      {m.bestScore}/10 điểm
                    </span>
                  ) : m.hasPendingEssay ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      Chờ GV chốt TL
                    </span>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </div>
              </div>
              <div>
                {m.submittedCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    Đã làm ({m.submittedCount} lượt)
                  </span>
                ) : m.hasInProgress ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                    <Clock className="h-3 w-3 shrink-0" />
                    Đang làm bài
                  </span>
                ) : m.hasExpiredInProgress ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
                    Hết giờ (chờ chốt)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">
                    Chưa làm
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>

        {/* Bảng đầy đủ trên Tablet/Laptop (>= md) */}
        <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[540px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-600">
                <th className="px-3.5 py-2.5 w-14">STT</th>
                <th className="px-3.5 py-2.5">Sinh viên</th>
                <th className="px-3.5 py-2.5">MSSV</th>
                <th className="px-3.5 py-2.5">Trạng thái</th>
                <th className="px-3.5 py-2.5 text-right">Điểm cao nhất</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMembers.map((m, idx) => (
                <tr
                  key={m.studentId}
                  className={
                    m.isCurrentUser ? "bg-blue-50/60 font-semibold" : "bg-white"
                  }
                >
                  <td className="px-3.5 py-2.5 text-slate-500 font-mono">
                    {idx + 1}
                  </td>
                  <td className="px-3.5 py-2.5 text-slate-900">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{m.fullName}</span>
                      {(m.displayOrder || m.studentOrder) && (
                        <span
                          title={`Số thứ tự trong danh sách lớp: #${
                            m.displayOrder ?? m.studentOrder
                          }`}
                          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600"
                        >
                          Sổ lớp #{m.displayOrder ?? m.studentOrder}
                        </span>
                      )}
                      {m.isCurrentUser && (
                        <span className="rounded-full bg-blue-700 px-2 py-0.5 text-[10px] font-bold text-white">
                          Bạn
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-slate-600">
                    {m.username}
                  </td>
                  <td className="px-3.5 py-2.5">
                    {m.submittedCount > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Đã làm ({m.submittedCount} lượt)
                      </span>
                    ) : m.hasInProgress ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                        <Clock className="h-3 w-3" />
                        Đang làm bài
                      </span>
                    ) : m.hasExpiredInProgress ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
                        Hết giờ (chờ chốt)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">
                        Chưa làm
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    {m.bestScore !== null ? (
                      <span className="font-bold text-blue-700">
                        {m.bestScore}/10 điểm
                      </span>
                    ) : m.hasPendingEssay ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        Chờ GV chốt TL
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </section>
  );
}
