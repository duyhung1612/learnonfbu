"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  ScanText,
  Sparkles,
  XCircle,
} from "lucide-react";

interface ExamOption {
  id: string;
  title: string;
  subject: string;
  questionCount: number;
}

interface StudentOption {
  id: string;
  fullName: string;
  username: string;
}

interface GradedResponse {
  attemptId: string;
  examTitle: string;
  score: number | null;
  estimatedTotalScore: number;
  correctCount: number;
  totalQuestions: number;
  hasEssayAwaitingReview: boolean;
  disclaimer: string;
  summary?: {
    aiSummary?: string;
  };
  previewItems: Array<{
    orderIndex: number;
    questionType: string;
    content: string;
    pickedLabel: string | null;
    correctLabel: string | null;
    textAnswer: string | null;
    suggestedRatio: number | null;
    isCorrect: boolean | null;
    confidenceNote: string | null;
  }>;
  redirectToResult: string;
  redirectToTeacherReview: string;
}

export function PaperGradeClient(props: {
  role: "STUDENT" | "TEACHER" | "ADMIN";
  exams: ExamOption[];
  students: StudentOption[];
  disclaimer: string;
}) {
  const isStaff = props.role === "TEACHER" || props.role === "ADMIN";
  const [examId, setExamId] = useState(props.exams[0]?.id || "");
  const [studentId, setStudentId] = useState(props.students[0]?.id || "");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<GradedResponse | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError("");
    setResult(null);

    if (!examId) {
      setError("Vui lòng chọn đề kiểm tra.");
      return;
    }
    if (isStaff && !studentId) {
      setError("Vui lòng chọn sinh viên sở hữu bài làm giấy.");
      return;
    }
    if (!file) {
      setError("Vui lòng chọn file ảnh (.jpg, .png, .webp) hoặc .pdf scan bài thi.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("examId", examId);
      if (isStaff) fd.set("studentId", studentId);
      fd.set("file", file);

      const res = await fetch("/api/paper-grade", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể chấm bài thi giấy.");
        return;
      }
      setResult(data as GradedResponse);
    } catch {
      setError("Lỗi kết nối máy chủ khi gửi bài thi giấy.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950 flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
        <div className="space-y-1">
          <div className="font-extrabold">
            Lưu ý quan trọng khi chấm bài thi giấy
          </div>
          <p className="leading-relaxed">{props.disclaimer}</p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2 text-base font-bold text-slate-900">
          <ScanText className="h-5 w-5 text-blue-700" />
          <span>Tải ảnh chụp hoặc file scan bài làm giấy</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Chọn bài kiểm tra tương ứng *
            </label>
            <select
              value={examId}
              onChange={(e) => setExamId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            >
              {props.exams.length === 0 && (
                <option value="">Chưa có bài kiểm tra khả dụng</option>
              )}
              {props.exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.questionCount} câu)
                </option>
              ))}
            </select>
          </div>

          {isStaff && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Chọn sinh viên nộp bài giấy *
              </label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              >
                {props.students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.username} — {st.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Ảnh bài làm (.jpg, .png, .webp) hoặc file scan (.pdf, tối đa 10 MB) *
          </label>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-7 text-center hover:border-blue-500 hover:bg-blue-50/40 transition-colors">
            <FileUp className="h-7 w-7 text-blue-700" />
            <div className="text-sm font-semibold text-slate-800">
              {file ? file.name : "Nhấn để chọn ảnh hoặc file scan PDF bài làm giấy"}
            </div>
            <div className="text-xs text-slate-500">
              Hệ thống tự chấm đáp án trắc nghiệm (A/B/C/D) và nhờ AI gợi ý điểm cho phần Tự luận viết tay.
            </div>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="sr-only"
            />
          </label>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || props.exams.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>
              {submitting ? "Đang đọc & chấm bài giấy..." : "Đọc đáp án & Chấm bài"}
            </span>
          </button>
        </div>
      </form>

      {result && (
        <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Kết quả chấm bài giấy: {result.examTitle}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {result.summary?.aiSummary || "Đã đối chiếu xong đáp án."}
              </p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-center">
              <div className="text-[11px] font-semibold text-blue-700">
                {result.hasEssayAwaitingReview
                  ? "Điểm tạm tính (chờ GV chốt Tự luận)"
                  : "Điểm chính thức"}
              </div>
              <div className="text-2xl font-black text-blue-800">
                {(result.score ?? result.estimatedTotalScore).toFixed(2)} / 10
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="py-2 pr-3">Câu</th>
                  <th className="py-2 pr-3">Loại</th>
                  <th className="py-2 pr-3">Bài giấy đọc được</th>
                  <th className="py-2 pr-3">Đáp án chuẩn</th>
                  <th className="py-2 pr-3">Kết quả / Gợi ý AI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.previewItems.map((item) => (
                  <tr key={item.orderIndex}>
                    <td className="py-2.5 pr-3 font-bold">{item.orderIndex}</td>
                    <td className="py-2.5 pr-3 text-slate-500">
                      {item.questionType}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-800">
                      {item.pickedLabel || item.textAnswer || "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {item.correctLabel || "—"}
                    </td>
                    <td className="py-2.5 pr-3">
                      {item.questionType === "ESSAY" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                          AI gợi ý:{" "}
                          {item.suggestedRatio !== null
                            ? `${Math.round(item.suggestedRatio * 100)}%`
                            : "Chờ chấm"}
                          {" (chờ GV chốt)"}
                        </span>
                      ) : item.isCorrect ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Đúng
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
                          <XCircle className="h-3.5 w-3.5" /> Sai
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            {isStaff ? (
              <Link
                href={result.redirectToTeacherReview}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
              >
                Mở trang Giảng viên kiểm tra &amp; chốt điểm Tự luận →
              </Link>
            ) : (
              <Link
                href={result.redirectToResult}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
              >
                Xem chi tiết bảng kết quả →
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
