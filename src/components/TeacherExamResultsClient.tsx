"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { formatDuration } from "@/lib/grading";

interface AttemptRow {
  id: string;
  studentName: string;
  studentUsername: string;
  classNames: string[];
  attemptNumber: number;
  startedAt: string;
  submittedAt: string | null;
  durationSeconds: number | null;
  score: number | null;
  correctCount: number | null;
  totalQuestions: number;
  status: string;
}

interface AssignedStudentRow {
  id: string;
  fullName: string;
  username: string;
  classNames: string[];
  attemptCount: number;
  latestAttemptId: string | null;
  bestScore: number | null;
  latestDurationSeconds: number | null;
  latestStartedAt: string | null;
  latestSubmittedAt: string | null;
  statusLabel: string;
}

interface QuestionStatRow {
  id: string;
  orderIndex: number;
  content: string;
  correctOptionLabel: string;
  correctCount: number;
  correctRate: number;
}

export function TeacherExamResultsClient(props: {
  exam: {
    id: string;
    title: string;
    subject: string;
    totalQuestions: number;
    durationMinutes: number;
    shareCode: string;
  };
  summary: {
    assignedCount: number;
    completedStudentsCount: number;
    notStartedCount: number;
    totalAttempts: number;
    highestScore: number | null;
    lowestScore: number | null;
    averageScore: number | null;
  };
  assignedStudents: AssignedStudentRow[];
  attempts: AttemptRow[];
  questionStats: QuestionStatRow[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const filteredStudents = props.assignedStudents.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      s.username.toLowerCase().includes(q) ||
      s.classNames.some((c) => c.toLowerCase().includes(q));
    const matchStatus = !statusFilter || s.statusLabel === statusFilter;
    return matchQ && matchStatus;
  });

  const filteredAttempts = props.attempts.filter((a) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      a.studentName.toLowerCase().includes(q) ||
      a.studentUsername.toLowerCase().includes(q) ||
      a.classNames.some((c) => c.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Thống kê tổng quan */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Đã làm / Tổng HS
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">
            {props.summary.completedStudentsCount} / {props.summary.assignedCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Chưa làm
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-700">
            {props.summary.notStartedCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Điểm trung bình
          </div>
          <div className="mt-1.5 text-2xl font-bold text-blue-700">
            {props.summary.averageScore !== null
              ? `${props.summary.averageScore}/10`
              : "—"}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Điểm cao nhất
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700">
            {props.summary.highestScore !== null
              ? `${props.summary.highestScore}/10`
              : "—"}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Điểm thấp nhất
          </div>
          <div className="mt-1.5 text-2xl font-bold text-red-700">
            {props.summary.lowestScore !== null
              ? `${props.summary.lowestScore}/10`
              : "—"}
          </div>
        </div>
      </div>

      {/* Bảng theo dõi từng học sinh được giao */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-base font-bold text-slate-900">
            Kết quả theo học sinh ({filteredStudents.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, MSSV, lớp..."
                className="rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-600"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="Đã làm">Đã làm</option>
              <option value="Đang làm">Đang làm</option>
              <option value="Chưa làm">Chưa làm</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">MSSV</th>
                <th className="py-2.5 pr-4">Họ tên</th>
                <th className="py-2.5 pr-4">Lớp</th>
                <th className="py-2.5 pr-4">Trạng thái</th>
                <th className="py-2.5 pr-4">Số lần làm</th>
                <th className="py-2.5 pr-4">Điểm cao nhất</th>
                <th className="py-2.5 pr-4">Thời gian làm gần nhất</th>
                <th className="py-2.5 text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 pr-4 font-mono text-xs font-semibold">
                    {s.username}
                  </td>
                  <td className="py-3 pr-4 text-sm font-medium text-slate-900">
                    {s.fullName}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    {s.classNames.join(", ")}
                  </td>
                  <td className="py-3 pr-4 text-xs font-semibold">
                    {s.statusLabel === "Đã làm" ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                        Đã làm
                      </span>
                    ) : s.statusLabel === "Đang làm" ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                        Đang làm
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">
                        Chưa làm
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs">{s.attemptCount}</td>
                  <td className="py-3 pr-4 font-bold text-blue-700">
                    {s.bestScore !== null ? `${s.bestScore}/10` : "—"}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    {s.latestDurationSeconds !== null
                      ? formatDuration(s.latestDurationSeconds)
                      : "—"}
                  </td>
                  <td className="py-3 text-right">
                    {s.latestAttemptId ? (
                      <Link
                        href={`/teacher/attempts/${s.latestAttemptId}`}
                        className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Xem bài làm
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Chi tiết tất cả lượt làm (nếu học sinh làm nhiều lần) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-4">
          Lịch sử từng lượt làm bài ({filteredAttempts.length} lượt)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Học sinh</th>
                <th className="py-2.5 pr-4">Lần thứ</th>
                <th className="py-2.5 pr-4">Bắt đầu</th>
                <th className="py-2.5 pr-4">Nộp bài</th>
                <th className="py-2.5 pr-4">Thời gian làm</th>
                <th className="py-2.5 pr-4">Số câu đúng</th>
                <th className="py-2.5 pr-4">Điểm</th>
                <th className="py-2.5 text-right">Xem bài</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAttempts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    Chưa có lượt làm bài nào.
                  </td>
                </tr>
              ) : (
                filteredAttempts.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">
                        {a.studentName}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {a.studentUsername}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs">Lần {a.attemptNumber}</td>
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {new Date(a.startedAt).toLocaleString("vi-VN")}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {a.submittedAt
                        ? new Date(a.submittedAt).toLocaleString("vi-VN")
                        : "Đang làm"}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">
                      {a.durationSeconds !== null
                        ? formatDuration(a.durationSeconds)
                        : "—"}
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      {a.correctCount !== null
                        ? `${a.correctCount}/${a.totalQuestions}`
                        : "—"}
                    </td>
                    <td className="py-3 pr-4 font-bold text-blue-700">
                      {a.score !== null ? `${a.score}/10` : "—"}
                    </td>
                    <td className="py-3 text-right">
                      <Link
                        href={`/teacher/attempts/${a.id}`}
                        className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Chi tiết
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Thống kê tỉ lệ đúng theo câu */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-4">
          Tỉ lệ làm đúng theo từng câu hỏi
        </h2>
        <div className="space-y-3">
          {props.questionStats.map((qs) => (
            <div
              key={qs.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900">
                  Câu {qs.orderIndex}: {qs.content}
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    qs.correctRate >= 70
                      ? "bg-emerald-100 text-emerald-800"
                      : qs.correctRate >= 40
                      ? "bg-amber-100 text-amber-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  Đúng {qs.correctRate}% ({qs.correctCount} lượt)
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
