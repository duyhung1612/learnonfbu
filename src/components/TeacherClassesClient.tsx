"use client";

import { useState } from "react";
import Link from "next/link";
import { UserStatus } from "@prisma/client";
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  GraduationCap,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { InlineStudentOrderCell } from "./InlineStudentOrderCell";
import { withDisplayOrders } from "@/lib/student-order";

export interface AvailableStudentOption {
  id: string;
  fullName: string;
  username: string;
  status: UserStatus;
}

export interface ClassStudentSummary extends AvailableStudentOption {
  studentOrder: number | null;
}

export interface CourseClassItem {
  id: string;
  code: string;
  name: string;
  teacherId: string | null;
  maxCapacity: number;
  isOpen: boolean;
  teacher: { id: string; fullName: string; username: string } | null;
  examCount: number;
  students: ClassStudentSummary[];
}

const STUDENT_STATUS_BADGE: Record<UserStatus, { label: string; cls: string }> = {
  ACTIVE: { label: "Hoạt động", cls: "bg-emerald-100 text-emerald-800" },
  PENDING: { label: "Chờ duyệt", cls: "bg-amber-100 text-amber-800" },
  LOCKED: { label: "Đã khóa", cls: "bg-red-100 text-red-800" },
};

export function TeacherClassesClient(props: {
  initialClasses: CourseClassItem[];
  allStudents: AvailableStudentOption[];
  currentUserId: string;
  isAdmin: boolean;
}) {
  const [classes, setClasses] = useState<CourseClassItem[]>(props.initialClasses);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Form tạo lớp mới
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newMaxCapacity, setNewMaxCapacity] = useState(60);
  const [newIsOpen, setNewIsOpen] = useState(true);
  const [creating, setCreating] = useState(false);

  // Chỉnh sửa lớp
  const [editingClass, setEditingClass] = useState<CourseClassItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editMaxCapacity, setEditMaxCapacity] = useState(60);
  const [editIsOpen, setEditIsOpen] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Xóa lớp (xác nhận trực tiếp khi lớp trống)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Quản lý học sinh trong lớp (mở bằng modal theo classId)
  const [managingClassId, setManagingClassId] = useState<string | null>(null);
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentIdToAdd, setSelectedStudentIdToAdd] = useState("");
  const [addStudentOrder, setAddStudentOrder] = useState("");
  const [transferTargets, setTransferTargets] = useState<Record<string, string>>({});
  const [busyStudentAction, setBusyStudentAction] = useState<string | null>(null);
  const [modalErr, setModalErr] = useState("");

  const managingClass =
    classes.find((c) => c.id === managingClassId) || null;

  function canManage(cls: CourseClassItem) {
    return (
      props.isAdmin ||
      cls.teacherId === props.currentUserId ||
      cls.teacherId === null
    );
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setBanner(null);
    setCreating(true);
    try {
      const res = await fetch("/api/teacher/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newCode,
          name: newName,
          maxCapacity: newMaxCapacity,
          isOpen: newIsOpen,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Không thể tạo lớp học phần.",
        });
        return;
      }

      const created: CourseClassItem = {
        id: data.class.id,
        code: data.class.code,
        name: data.class.name,
        teacherId: data.class.teacherId,
        maxCapacity: data.class.maxCapacity,
        isOpen: data.class.isOpen,
        teacher: data.class.teacher,
        examCount: data.class._count?.examAssignments ?? 0,
        students: [],
      };
      setClasses((prev) =>
        [...prev, created].sort((a, b) => a.code.localeCompare(b.code))
      );
      setNewCode("");
      setNewName("");
      setNewMaxCapacity(60);
      setNewIsOpen(true);
      setBanner({
        type: "ok",
        text: data.message || `Đã tạo lớp học phần ${created.code}.`,
      });
    } catch {
      setBanner({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(cls: CourseClassItem) {
    setEditingClass(cls);
    setEditName(cls.name);
    setEditMaxCapacity(cls.maxCapacity);
    setEditIsOpen(cls.isOpen);
    setBanner(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingClass || savingEdit) return;
    setBanner(null);
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/teacher/classes/${editingClass.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          maxCapacity: editMaxCapacity,
          isOpen: editIsOpen,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Không thể cập nhật lớp học phần.",
        });
        return;
      }

      const updated: CourseClassItem = {
        id: data.class.id,
        code: data.class.code,
        name: data.class.name,
        teacherId: data.class.teacherId,
        maxCapacity: data.class.maxCapacity,
        isOpen: data.class.isOpen,
        teacher: data.class.teacher,
        examCount: data.class._count?.examAssignments ?? editingClass.examCount,
        students: data.class.students ?? editingClass.students,
      };
      setClasses((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setEditingClass(null);
      setBanner({
        type: "ok",
        text: data.message || `Đã cập nhật lớp học phần ${updated.code}.`,
      });
    } catch {
      setBanner({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setSavingEdit(false);
    }
  }

  function handleRequestDelete(cls: CourseClassItem) {
    setBanner(null);
    if (cls.students.length > 0) {
      setBanner({
        type: "err",
        text: `Lớp ${cls.code} hiện còn ${cls.students.length} học sinh. Vui lòng chuyển hết học sinh sang lớp khác trước khi xóa lớp.`,
      });
      return;
    }
    setConfirmDeleteId(cls.id);
  }

  async function handleConfirmDelete(cls: CourseClassItem) {
    if (deletingId) return;
    setBanner(null);
    setDeletingId(cls.id);
    try {
      const res = await fetch(`/api/teacher/classes/${cls.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Không thể xóa lớp học phần.",
        });
        return;
      }
      setClasses((prev) => prev.filter((item) => item.id !== cls.id));
      setConfirmDeleteId(null);
      setBanner({
        type: "ok",
        text: data.message || `Đã xóa lớp học phần ${cls.code}.`,
      });
    } catch {
      setBanner({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setDeletingId(null);
    }
  }

  function openStudentManager(cls: CourseClassItem) {
    setManagingClassId(cls.id);
    setStudentSearch("");
    setSelectedStudentIdToAdd("");
    setAddStudentOrder("");
    setModalErr("");
  }

  async function handleAddStudent() {
    if (!managingClass || !selectedStudentIdToAdd || busyStudentAction) return;
    setModalErr("");
    setBusyStudentAction("add");
    try {
      const orderValue = addStudentOrder.trim()
        ? Number(addStudentOrder.trim())
        : null;
      const res = await fetch(
        `/api/teacher/classes/${managingClass.id}/students`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "add",
            studentId: selectedStudentIdToAdd,
            studentOrder: orderValue,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setModalErr(data.error || "Không thể thêm học sinh vào lớp.");
        return;
      }

      const addedStudent = data.student as ClassStudentSummary;
      setClasses((prev) =>
        prev.map((cls) =>
          cls.id === managingClass.id
            ? {
                ...cls,
                students: [...cls.students, addedStudent],
              }
            : cls
        )
      );
      setSelectedStudentIdToAdd("");
      setAddStudentOrder("");
      setBanner({ type: "ok", text: data.message });
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  async function handleRemoveStudent(student: ClassStudentSummary) {
    if (!managingClass || busyStudentAction) return;
    setModalErr("");
    setBusyStudentAction(`remove:${student.id}`);
    try {
      const res = await fetch(
        `/api/teacher/classes/${managingClass.id}/students`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ studentId: student.id }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setModalErr(data.error || "Không thể xóa học sinh khỏi lớp.");
        return;
      }

      setClasses((prev) =>
        prev.map((cls) =>
          cls.id === managingClass.id
            ? {
                ...cls,
                students: cls.students.filter((st) => st.id !== student.id),
              }
            : cls
        )
      );
      setBanner({ type: "ok", text: data.message });
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  async function handleTransferStudent(student: ClassStudentSummary) {
    if (!managingClass || busyStudentAction) return;
    const targetClassId = transferTargets[student.id];
    if (!targetClassId) {
      setModalErr(`Vui lòng chọn lớp đích để chuyển cho ${student.fullName}.`);
      return;
    }

    setModalErr("");
    setBusyStudentAction(`transfer:${student.id}`);
    try {
      const res = await fetch(
        `/api/teacher/classes/${managingClass.id}/students`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "transfer",
            studentId: student.id,
            targetClassId,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setModalErr(data.error || "Không thể chuyển lớp cho học sinh.");
        return;
      }

      setClasses((prev) =>
        prev.map((cls) => {
          if (cls.id === managingClass.id) {
            return {
              ...cls,
              students: cls.students.filter((st) => st.id !== student.id),
            };
          }
          if (cls.id === targetClassId) {
            const exists = cls.students.some((st) => st.id === student.id);
            return {
              ...cls,
              students: exists
                ? cls.students
                : [...cls.students, { ...student, studentOrder: null }],
            };
          }
          return cls;
        })
      );
      setTransferTargets((prev) => {
        const next = { ...prev };
        delete next[student.id];
        return next;
      });
      setBanner({ type: "ok", text: data.message });
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  const enrolledIdsInModal = new Set(
    managingClass?.students.map((st) => st.id) || []
  );
  const candidateStudents = props.allStudents.filter((st) => {
    if (enrolledIdsInModal.has(st.id)) return false;
    const q = studentSearch.trim().toLowerCase();
    return (
      !q ||
      st.fullName.toLowerCase().includes(q) ||
      st.username.toLowerCase().includes(q)
    );
  });

  const targetClassesForModal = managingClass
    ? classes.filter((c) => c.id !== managingClass.id && canManage(c))
    : [];

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role={banner.type === "err" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Tạo lớp học phần mới */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-slate-900">
          <Plus className="h-5 w-5 text-blue-700" />
          <h2 className="text-base font-bold">Tạo lớp học phần mới</h2>
        </div>

        <form onSubmit={handleCreateClass} className="mt-4 grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mã lớp *
            </label>
            <input
              type="text"
              required
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Ví dụ: DTA204902"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-500 outline-none focus:border-blue-600"
            />
          </div>

          <div className="sm:col-span-5">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tên lớp học phần *
            </label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ví dụ: Tiếng Anh Tổng Quát K12 – Nhóm 2"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-blue-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Sĩ số tối đa *
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              required
              value={newMaxCapacity}
              onChange={(e) => setNewMaxCapacity(Number(e.target.value) || 1)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Trạng thái
            </label>
            <select
              value={newIsOpen ? "OPEN" : "CLOSED"}
              onChange={(e) => setNewIsOpen(e.target.value === "OPEN")}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
            >
              <option value="OPEN">Đang mở</option>
              <option value="CLOSED">Đã đóng</option>
            </select>
          </div>

          <div className="sm:col-span-12">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              <span>{creating ? "Đang tạo..." : "Tạo lớp học phần"}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Danh sách lớp học phần */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-slate-900">
            <GraduationCap className="h-5 w-5 text-blue-700" />
            <h2 className="text-base font-bold">
              Danh sách lớp học phần ({classes.length})
            </h2>
          </div>
          <Link
            href="/teacher/students"
            className="text-xs font-semibold text-blue-700 hover:underline"
          >
            Xem danh sách học sinh theo lớp →
          </Link>
        </div>

        {classes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Chưa có lớp học phần nào.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">STT</th>
                  <th className="py-2.5 pr-4">Mã lớp</th>
                  <th className="py-2.5 pr-4">Tên lớp học phần</th>
                  <th className="py-2.5 pr-4">Sĩ số</th>
                  <th className="py-2.5 pr-4">Trạng thái</th>
                  <th className="py-2.5 pr-4">Bài giao</th>
                  <th className="py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classes.map((cls, idx) => {
                  const isFull = cls.students.length >= cls.maxCapacity;
                  const editable = canManage(cls);
                  return (
                    <tr key={cls.id}>
                      <td className="py-3 pr-4 text-xs font-semibold text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs font-bold text-blue-700">
                        {cls.code}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900">{cls.name}</div>
                        <div className="text-[11px] text-slate-500">
                          Phụ trách:{" "}
                          {cls.teacher
                            ? `${cls.teacher.fullName} (${cls.teacher.username})`
                            : "Chưa gán"}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold">
                        <span
                          className={
                            isFull ? "text-red-700" : "text-slate-800"
                          }
                        >
                          {cls.students.length} / {cls.maxCapacity}
                        </span>
                        {isFull && (
                          <span className="ml-1.5 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                            Đủ sĩ số
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold">
                        {cls.isOpen ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                            Đang mở
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-slate-700">
                            Đã đóng
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {cls.examCount} bài
                      </td>
                      <td className="py-3 text-right">
                        {!editable ? (
                          <span className="text-xs text-slate-400">
                            Chỉ GV phụ trách
                          </span>
                        ) : confirmDeleteId === cls.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === cls.id}
                              onClick={() => handleConfirmDelete(cls)}
                              className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              {deletingId === cls.id
                                ? "Đang xóa..."
                                : "Xác nhận xóa"}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === cls.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openStudentManager(cls)}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              <Users className="h-3.5 w-3.5" />
                              <span>Học sinh</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(cls)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Sửa</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDelete(cls)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal sửa thông tin lớp */}
      {editingClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Chỉnh sửa lớp {editingClass.code}
              </h3>
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tên lớp học phần *
              </label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Sĩ số tối đa *
                </label>
                <input
                  type="number"
                  min={Math.max(1, editingClass.students.length)}
                  max={1000}
                  required
                  value={editMaxCapacity}
                  onChange={(e) =>
                    setEditMaxCapacity(Number(e.target.value) || 1)
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Hiện có: {editingClass.students.length} HS
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Trạng thái lớp
                </label>
                <select
                  value={editIsOpen ? "OPEN" : "CLOSED"}
                  onChange={(e) => setEditIsOpen(e.target.value === "OPEN")}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
                >
                  <option value="OPEN">Đang mở</option>
                  <option value="CLOSED">Đã đóng</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {savingEdit ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal quản lý học sinh trong lớp */}
      {managingClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Học sinh lớp {managingClass.code} — {managingClass.name}
                </h3>
                <p className="text-xs text-slate-600">
                  Sĩ số:{" "}
                  <strong
                    className={
                      managingClass.students.length >= managingClass.maxCapacity
                        ? "text-red-700"
                        : "text-slate-900"
                    }
                  >
                    {managingClass.students.length} / {managingClass.maxCapacity}
                  </strong>{" "}
                  · Trạng thái:{" "}
                  <strong>
                    {managingClass.isOpen ? "Đang mở" : "Đã đóng"}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManagingClassId(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalErr && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{modalErr}</span>
              </div>
            )}

            {/* Thêm học sinh vào lớp */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <UserPlus className="h-4 w-4 text-blue-700" />
                  Thêm học sinh vào lớp {managingClass.code}
                </span>
                {managingClass.students.length >= managingClass.maxCapacity && (
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
                    Lớp đã đủ sĩ số
                  </span>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-12">
                <div className="relative sm:col-span-4">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Lọc theo MSSV hoặc họ tên..."
                    className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs outline-none focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-4">
                  <select
                    value={selectedStudentIdToAdd}
                    onChange={(e) => setSelectedStudentIdToAdd(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                  >
                    <option value="">
                      -- Chọn học sinh cần thêm ({candidateStudents.length} phù hợp) --
                    </option>
                    {candidateStudents.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.username} — {st.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <input
                    type="number"
                    min={1}
                    max={managingClass.maxCapacity}
                    value={addStudentOrder}
                    onChange={(e) => setAddStudentOrder(e.target.value)}
                    placeholder="STT (tùy chọn)"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="button"
                    disabled={
                      !selectedStudentIdToAdd || busyStudentAction === "add"
                    }
                    onClick={handleAddStudent}
                    className="w-full rounded-xl bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    {busyStudentAction === "add" ? "Đang thêm..." : "+ Thêm"}
                  </button>
                </div>
              </div>
            </div>

            {/* Danh sách học sinh hiện có trong lớp */}
            <div className="mt-4 flex-1 overflow-y-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">STT</th>
                    <th className="px-3 py-2.5">MSSV</th>
                    <th className="px-3 py-2.5">Họ và tên</th>
                    <th className="px-3 py-2.5">Trạng thái</th>
                    <th className="px-3 py-2.5">Chuyển sang lớp khác</th>
                    <th className="px-3 py-2.5 text-right">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {managingClass.students.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-6 text-center text-xs text-slate-500"
                      >
                        Lớp học phần này chưa có học sinh nào.
                      </td>
                    </tr>
                  ) : (
                    withDisplayOrders(managingClass.students).map((st) => {
                      const stBadge = STUDENT_STATUS_BADGE[st.status];
                      const busyTransfer =
                        busyStudentAction === `transfer:${st.id}`;
                      const busyRemove =
                        busyStudentAction === `remove:${st.id}`;
                      return (
                        <tr key={st.id}>
                          <td className="px-3 py-2.5 text-xs">
                            <InlineStudentOrderCell
                              classId={managingClass.id}
                              studentId={st.id}
                              studentOrder={st.studentOrder}
                              displayOrder={st.displayOrder}
                              maxCapacity={managingClass.maxCapacity}
                              canEdit={canManage(managingClass)}
                              onSaved={(newOrder, message) => {
                                setClasses((prev) =>
                                  prev.map((cls) =>
                                    cls.id === managingClass.id
                                      ? {
                                          ...cls,
                                          students: cls.students.map((item) =>
                                            item.id === st.id
                                              ? { ...item, studentOrder: newOrder }
                                              : item
                                          ),
                                        }
                                      : cls
                                  )
                                );
                                setModalErr("");
                                setBanner({ type: "ok", text: message });
                              }}
                              onError={(errText) => setModalErr(errText)}
                            />
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-900">
                            {st.username}
                          </td>
                          <td className="px-3 py-2.5 text-xs font-medium text-slate-800">
                            {st.fullName}
                          </td>
                          <td className="px-3 py-2.5 text-xs font-semibold">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${stBadge.cls}`}
                            >
                              {stBadge.label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1.5">
                              <select
                                value={transferTargets[st.id] || ""}
                                onChange={(e) =>
                                  setTransferTargets((prev) => ({
                                    ...prev,
                                    [st.id]: e.target.value,
                                  }))
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs outline-none focus:border-blue-600"
                              >
                                <option value="">-- Chọn lớp --</option>
                                {targetClassesForModal.map((tc) => (
                                  <option key={tc.id} value={tc.id}>
                                    {tc.code} ({tc.students.length}/
                                    {tc.maxCapacity}
                                    {!tc.isOpen ? " · Đóng" : ""})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!transferTargets[st.id] || busyTransfer}
                                onClick={() => handleTransferStudent(st)}
                                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                              >
                                <ArrowRightLeft className="h-3 w-3" />
                                <span>
                                  {busyTransfer ? "Đang chuyển..." : "Chuyển"}
                                </span>
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              disabled={busyRemove}
                              onClick={() => handleRemoveStudent(st)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              <span>
                                {busyRemove ? "Đang xóa..." : "Xóa khỏi lớp"}
                              </span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
