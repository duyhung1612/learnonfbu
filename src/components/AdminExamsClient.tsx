"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart3, Edit, UserPlus, X } from "lucide-react";

interface CollabItem {
  id: string;
  teacherId: string;
  canEdit: boolean;
  teacher: { id: string; fullName: string; username: string };
}

interface AdminExamRow {
  id: string;
  title: string;
  subject: string;
  shareCode: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  creator: { id: string; fullName: string; username: string };
  allowedClasses: Array<{ class: { code: string } }>;
  collaborators: CollabItem[];
  _count: { questions: number; attempts: number };
}

interface TeacherOption {
  id: string;
  fullName: string;
  username: string;
}

export function AdminExamsClient(props: {
  initialExams: AdminExamRow[];
  teachers: TeacherOption[];
}) {
  const [exams, setExams] = useState<AdminExamRow[]>(props.initialExams);
  const [activeExam, setActiveExam] = useState<AdminExamRow | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function openShareModal(exam: AdminExamRow) {
    setActiveExam(exam);
    const available = props.teachers.filter(
      (t) =>
        t.id !== exam.creator.id &&
        !exam.collaborators.some((c) => c.teacherId === t.id)
    );
    setSelectedTeacherId(available[0]?.id || "");
    setCanEdit(false);
    setError("");
  }

  async function handleAddCollaborator(e: React.FormEvent) {
    e.preventDefault();
    if (!activeExam || !selectedTeacherId) return;
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/exams/${activeExam.id}/collaborators`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherId: selectedTeacherId, canEdit }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể chia sẻ quyền.");
        return;
      }

      const updateExam = (ex: AdminExamRow): AdminExamRow => ({
        ...ex,
        collaborators: [
          ...ex.collaborators.filter((c) => c.teacherId !== selectedTeacherId),
          data.collaborator,
        ],
      });

      setExams((prev) =>
        prev.map((ex) => (ex.id === activeExam.id ? updateExam(ex) : ex))
      );
      setActiveExam((prev) => (prev ? updateExam(prev) : null));
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveCollaborator(examId: string, teacherId: string) {
    const res = await fetch(
      `/api/admin/exams/${examId}/collaborators?teacherId=${encodeURIComponent(
        teacherId
      )}`,
      { method: "DELETE" }
    );
    if (!res.ok) return;

    const strip = (ex: AdminExamRow): AdminExamRow => ({
      ...ex,
      collaborators: ex.collaborators.filter((c) => c.teacherId !== teacherId),
    });

    setExams((prev) => prev.map((ex) => (ex.id === examId ? strip(ex) : ex)));
    setActiveExam((prev) => (prev && prev.id === examId ? strip(prev) : prev));
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
          <tr>
            <th className="py-2.5 pr-4">Tên bài</th>
            <th className="py-2.5 pr-4">Giáo viên tạo</th>
            <th className="py-2.5 pr-4">GV được chia sẻ</th>
            <th className="py-2.5 pr-4">Lớp áp dụng</th>
            <th className="py-2.5 pr-4">Câu / Lượt</th>
            <th className="py-2.5 pr-4">Trạng thái</th>
            <th className="py-2.5 text-right">Thao tác</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {exams.map((e) => (
            <tr key={e.id}>
              <td className="py-3 pr-4 font-semibold text-slate-900">
                {e.title}
                <div className="text-xs font-normal text-slate-500">
                  {e.subject} · Mã: {e.shareCode}
                </div>
              </td>
              <td className="py-3 pr-4 text-xs text-slate-700">
                {e.creator.fullName} ({e.creator.username})
              </td>
              <td className="py-3 pr-4 text-xs text-slate-600">
                {e.collaborators.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {e.collaborators.map((c) => (
                      <span
                        key={c.id}
                        className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {c.teacher.username} ({c.canEdit ? "Sửa" : "Xem"})
                      </span>
                    ))}
                  </div>
                ) : (
                  "—"
                )}
              </td>
              <td className="py-3 pr-4 text-xs text-slate-600">
                {e.allowedClasses.length > 0
                  ? e.allowedClasses.map((c) => c.class.code).join(", ")
                  : "Theo HS / Chưa gán"}
              </td>
              <td className="py-3 pr-4 text-xs">
                {e._count.questions} câu · {e._count.attempts} lượt
              </td>
              <td className="py-3 pr-4 text-xs font-semibold">
                {e.status === "PUBLISHED" ? (
                  <span className="text-emerald-700">Đã xuất bản</span>
                ) : e.status === "DRAFT" ? (
                  <span className="text-amber-700">Nháp</span>
                ) : (
                  <span className="text-slate-600">Đã đóng</span>
                )}
              </td>
              <td className="py-3 text-right">
                <div className="inline-flex flex-wrap justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openShareModal(e)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Chia sẻ GV
                  </button>
                  <Link
                    href={`/teacher/exams/${e.id}/edit`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Edit className="h-3.5 w-3.5" />
                    Sửa
                  </Link>
                  <Link
                    href={`/teacher/exams/${e.id}/results`}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    Kết quả
                  </Link>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {activeExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Cấp quyền giáo viên khác xem/sửa bài
              </h3>
              <button
                type="button"
                onClick={() => setActiveExam(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Bài: <strong>{activeExam.title}</strong> · GV tạo:{" "}
              {activeExam.creator.fullName}
            </p>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleAddCollaborator} className="space-y-3">
              <select
                value={selectedTeacherId}
                onChange={(e) => setSelectedTeacherId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
              >
                <option value="">-- Chọn giáo viên để cấp quyền --</option>
                {props.teachers
                  .filter((t) => t.id !== activeExam.creator.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.username})
                    </option>
                  ))}
              </select>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={canEdit}
                  onChange={(e) => setCanEdit(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Cho phép chỉnh sửa bài (nếu bỏ chọn = chỉ xem kết quả)</span>
              </label>

              <button
                type="submit"
                disabled={saving || !selectedTeacherId}
                className="w-full rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {saving ? "Đang lưu..." : "Cấp quyền giáo viên"}
              </button>
            </form>

            {activeExam.collaborators.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Giáo viên đang được cấp quyền:
                </div>
                <div className="space-y-1.5">
                  {activeExam.collaborators.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span>
                        <strong>{c.teacher.fullName}</strong> ({c.teacher.username}) —{" "}
                        {c.canEdit ? "Xem & Sửa" : "Chỉ xem kết quả"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleRemoveCollaborator(activeExam.id, c.teacherId)
                        }
                        className="text-red-600 hover:underline font-medium"
                      >
                        Thu hồi
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
