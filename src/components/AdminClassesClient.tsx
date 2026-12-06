"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, GraduationCap, Plus } from "lucide-react";

interface ClassItem {
  id: string;
  code: string;
  name: string;
  teacher: { id: string; fullName: string; username: string } | null;
  _count: { enrollments: number; examAssignments: number };
}

interface TeacherOption {
  id: string;
  fullName: string;
  username: string;
}

export function AdminClassesClient(props: {
  initialClasses: ClassItem[];
  teachers: TeacherOption[];
}) {
  const [classes, setClasses] = useState<ClassItem[]>(props.initialClasses);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [teacherId, setTeacherId] = useState(props.teachers[0]?.id || "");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, name, teacherId: teacherId || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Không thể tạo lớp." });
        return;
      }
      setClasses((prev) => [...prev, data.class]);
      setCode("");
      setName("");
      setMsg({ type: "ok", text: `Đã tạo lớp ${data.class.code} thành công!` });
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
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

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-slate-900">
          <Plus className="h-5 w-5 text-blue-700" />
          <h2 className="text-base font-bold">Thêm lớp học mới</h2>
        </div>
        <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Mã lớp (VD: TA-K13)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
          />
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên lớp (VD: Tiếng Anh K13)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 sm:col-span-2"
          />
          <select
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
          >
            <option value="">-- Chưa gán GV --</option>
            {props.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName} ({t.username})
              </option>
            ))}
          </select>
          <div className="sm:col-span-4">
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {loading ? "Đang tạo..." : "Tạo lớp học"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-slate-900 mb-4">
          <GraduationCap className="h-5 w-5 text-blue-700" />
          <h2 className="text-base font-bold">
            Danh sách lớp ({classes.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Mã lớp</th>
                <th className="py-2.5 pr-4">Tên lớp</th>
                <th className="py-2.5 pr-4">Giáo viên phụ trách</th>
                <th className="py-2.5 pr-4">Sĩ số</th>
                <th className="py-2.5">Số bài được giao</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classes.map((c) => (
                <tr key={c.id}>
                  <td className="py-3 pr-4 font-mono text-xs font-bold text-blue-700">
                    {c.code}
                  </td>
                  <td className="py-3 pr-4 font-medium text-slate-800">
                    {c.name}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    {c.teacher
                      ? `${c.teacher.fullName} (${c.teacher.username})`
                      : "Chưa gán"}
                  </td>
                  <td className="py-3 pr-4 text-xs font-semibold">
                    {c._count.enrollments} học sinh
                  </td>
                  <td className="py-3 text-xs text-slate-600">
                    {c._count.examAssignments} bài
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
