"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Save } from "lucide-react";

interface EditExamProps {
  exam: {
    id: string;
    title: string;
    subject: string;
    description: string;
    durationMinutes: number;
    maxAttempts: number;
    displayMode: "ALL_IN_ONE" | "ONE_BY_ONE";
    revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
    shuffleQuestions: boolean;
    shuffleChoices: boolean;
    status: "DRAFT" | "PUBLISHED" | "CLOSED";
    allowedClassIds: string[];
    attemptCount: number;
  };
  classes: Array<{ id: string; code: string; name: string }>;
  canEdit: boolean;
}

export function TeacherExamEditClient({ exam, classes, canEdit }: EditExamProps) {
  const router = useRouter();
  const [title, setTitle] = useState(exam.title);
  const [subject, setSubject] = useState(exam.subject);
  const [description, setDescription] = useState(exam.description);
  const [durationMinutes, setDurationMinutes] = useState(exam.durationMinutes);
  const [maxAttempts, setMaxAttempts] = useState(exam.maxAttempts);
  const [displayMode, setDisplayMode] = useState(exam.displayMode);
  const [revealMode, setRevealMode] = useState(exam.revealMode);
  const [shuffleQuestions, setShuffleQuestions] = useState(exam.shuffleQuestions);
  const [shuffleChoices, setShuffleChoices] = useState(exam.shuffleChoices);
  const [status, setStatus] = useState(exam.status);
  const [allowedClassIds, setAllowedClassIds] = useState<string[]>(
    exam.allowedClassIds
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setMsg(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/teacher/exams/${exam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          subject,
          description,
          durationMinutes,
          maxAttempts,
          displayMode,
          revealMode,
          shuffleQuestions,
          shuffleChoices,
          status,
          allowedClassIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Không thể cập nhật bài kiểm tra." });
        return;
      }
      setMsg({ type: "ok", text: "Đã lưu thay đổi bài kiểm tra!" });
      router.refresh();
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
    >
      {msg && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3.5 text-sm ${
            msg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {msg.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-600" />
          )}
          <span>{msg.text}</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Tên bài kiểm tra
          </label>
          <input
            type="text"
            required
            disabled={!canEdit}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Môn / Chủ đề
          </label>
          <input
            type="text"
            disabled={!canEdit}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Mô tả
          </label>
          <textarea
            rows={2}
            disabled={!canEdit}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Thời gian làm (phút)
          </label>
          <input
            type="number"
            min={1}
            max={300}
            disabled={!canEdit}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value) || 15)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Số lần làm tối đa
          </label>
          <input
            type="number"
            min={1}
            max={50}
            disabled={!canEdit}
            value={maxAttempts}
            onChange={(e) => setMaxAttempts(Number(e.target.value) || 1)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Chế độ hiện đáp án
          </label>
          <select
            disabled={!canEdit}
            value={revealMode}
            onChange={(e) => setRevealMode(e.target.value as typeof revealMode)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
          >
            <option value="EXAM_AFTER_SUBMIT">Kiểm tra — Sau khi nộp bài</option>
            <option value="PRACTICE_IMMEDIATE">Ôn tập — Hiện ngay từng câu</option>
            <option value="EXAM_AFTER_CLOSE">Kiểm tra chặt — Sau giờ đóng bài</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Trạng thái bài
          </label>
          <select
            disabled={!canEdit}
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
          >
            <option value="DRAFT">Nháp (học sinh chưa thấy)</option>
            <option value="PUBLISHED">Đã xuất bản (đang mở)</option>
            <option value="CLOSED">Đã đóng</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-6">
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={shuffleQuestions}
            onChange={(e) => setShuffleQuestions(e.target.checked)}
            className="h-4 w-4 accent-blue-700"
          />
          <span>Xáo trộn câu hỏi</span>
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={shuffleChoices}
            onChange={(e) => setShuffleChoices(e.target.checked)}
            className="h-4 w-4 accent-blue-700"
          />
          <span>Xáo trộn đáp án</span>
        </label>
        <select
          disabled={!canEdit}
          value={displayMode}
          onChange={(e) => setDisplayMode(e.target.value as typeof displayMode)}
          className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none"
        >
          <option value="ALL_IN_ONE">Hiển thị cả trang</option>
          <option value="ONE_BY_ONE">Hiển thị từng câu</option>
        </select>
      </div>

      <div>
        <div className="text-xs font-semibold text-slate-700 mb-2">
          Lớp được phép làm bài:
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {classes.map((c) => {
            const checked = allowedClassIds.includes(c.id);
            return (
              <label
                key={c.id}
                className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs cursor-pointer ${
                  checked
                    ? "border-blue-600 bg-blue-50 text-blue-900"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={checked}
                  onChange={(e) =>
                    setAllowedClassIds((prev) =>
                      e.target.checked
                        ? [...prev, c.id]
                        : prev.filter((id) => id !== c.id)
                    )
                  }
                  className="h-4 w-4 accent-blue-700"
                />
                <span>
                  <strong>{c.code}</strong> · {c.name}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap justify-between gap-3 pt-4 border-t border-slate-200">
        <Link
          href="/teacher/exams"
          className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          ← Quay lại danh sách
        </Link>
        {canEdit && (
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? "Đang lưu..." : "Lưu cài đặt"}
          </button>
        )}
      </div>
    </form>
  );
}
