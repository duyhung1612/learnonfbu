"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, GraduationCap, Plus, Users, X } from "lucide-react";
import {
  formatClassDisplayName,
  formatMaterialPriceVnd,
} from "@/lib/class-materials";
import { maskDisplayName, maskStudentCode } from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { AnimatedModal } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";

interface StudentOption {
  id: string;
  fullName: string;
  username: string;
}

interface ClassItem {
  id: string;
  code: string;
  name: string;
  maxCapacity: number;
  isOpen: boolean;
  isPublicOnHome?: boolean;
  materialPurchaseEnabled?: boolean;
  materialPrice?: number | null;
  materialPaymentNote?: string | null;
  teacher: { id: string; fullName: string; username: string } | null;
  students: StudentOption[];
  excludedEnrollmentCount?: number;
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
  allStudents: StudentOption[];
  defaultSingleModulePrice?: number;
}) {
  const defaultBatchPrice = props.defaultSingleModulePrice ?? 20000;
  const [classes, setClasses] = useState<ClassItem[]>(props.initialClasses);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [maxCapacity, setMaxCapacity] = useState(1000);
  const [teacherId, setTeacherId] = useState(props.teachers[0]?.id || "");
  const [loading, setLoading] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editMaxCapacity, setEditMaxCapacity] = useState(1000);
  const [editIsOpen, setEditIsOpen] = useState(true);
  const [editTeacherId, setEditTeacherId] = useState("");
  const [editPurchaseEnabled, setEditPurchaseEnabled] = useState(true);
  const [editMaterialPrice, setEditMaterialPrice] = useState("");
  const [editPaymentNote, setEditPaymentNote] = useState("");
  const [editStudentIds, setEditStudentIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const { masked } = useAdminPiiMask();

  const selectedStudentIdSet = useMemo(() => new Set(editStudentIds), [editStudentIds]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          maxCapacity,
          teacherId: teacherId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Không thể tạo lớp." });
        return;
      }
      setClasses((prev) => [...prev, { ...data.class, students: [] }]);
      setCode("");
      setName("");
      setMaxCapacity(1000);
      setMsg({ type: "ok", text: `Đã tạo lớp ${data.class.code} thành công!` });
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setLoading(false);
    }
  }

  function openEdit(c: ClassItem) {
    setEditingClass(c);
    setEditName(c.name);
    setEditMaxCapacity(c.maxCapacity);
    setEditIsOpen(c.isOpen);
    setEditTeacherId(c.teacher?.id || "");
    setEditPurchaseEnabled(c.materialPurchaseEnabled ?? true);
    setEditMaterialPrice(
      typeof c.materialPrice === "number" && c.materialPrice >= 0
        ? String(c.materialPrice)
        : ""
    );
    setEditPaymentNote(c.materialPaymentNote || "");
    setEditStudentIds(c.students.map((s) => s.id));
    setStudentSearch("");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingClass) return;
    setMsg(null);
    const parsedPrice = editMaterialPrice.trim()
      ? Number(editMaterialPrice.trim())
      : null;
    if (
      parsedPrice !== null &&
      (!Number.isInteger(parsedPrice) || parsedPrice < 0)
    ) {
      setMsg({ type: "err", text: "Giá vào lớp phải là số nguyên VNĐ không âm." });
      return;
    }

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/classes/${editingClass.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          maxCapacity: editMaxCapacity,
          isOpen: editIsOpen,
          teacherId: editTeacherId || null,
          materialPurchaseEnabled: editPurchaseEnabled,
          materialPrice: parsedPrice,
          materialPaymentNote: editPaymentNote.trim() || null,
          studentIds: editStudentIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Không thể cập nhật lớp." });
        return;
      }
      const updated = data.class;
      setClasses((prev) =>
        prev.map((item) => {
          if (item.id !== updated.id) return item;
          const activeStudents: StudentOption[] = updated.enrollments.map(
            (en: { student: StudentOption }) => en.student
          );
          return {
            ...updated,
            students: activeStudents,
            excludedEnrollmentCount: item.excludedEnrollmentCount ?? 0,
            _count: {
              ...updated._count,
              enrollments: activeStudents.length,
            },
          };
        })
      );
      setEditingClass(null);
      setMsg({ type: "ok", text: `Đã cập nhật lớp ${updated.code}.` });
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setSavingEdit(false);
    }
  }

  const MAX_VISIBLE_STUDENT_OPTIONS = 50;
  const studentSearchTerm = studentSearch.trim().toLowerCase();
  const matchingStudents = useMemo(
    () =>
      props.allStudents.filter((s) => {
        if (!studentSearchTerm) return true;
        return (
          s.fullName.toLowerCase().includes(studentSearchTerm) ||
          s.username.toLowerCase().includes(studentSearchTerm)
        );
      }),
    [props.allStudents, studentSearchTerm]
  );

  const visibleStudentOptions = useMemo(() => {
    if (!studentSearchTerm) {
      const selectedList = props.allStudents.filter((s) =>
        selectedStudentIdSet.has(s.id)
      );
      if (selectedList.length >= MAX_VISIBLE_STUDENT_OPTIONS) {
        return selectedList.slice(0, MAX_VISIBLE_STUDENT_OPTIONS);
      }
      const remainingCap = Math.min(
        25,
        MAX_VISIBLE_STUDENT_OPTIONS - selectedList.length
      );
      const unselectedSample = props.allStudents
        .filter((s) => !selectedStudentIdSet.has(s.id))
        .slice(0, remainingCap);
      return [...selectedList, ...unselectedSample];
    }
    return matchingStudents.slice(0, MAX_VISIBLE_STUDENT_OPTIONS);
  }, [
    matchingStudents,
    props.allStudents,
    selectedStudentIdSet,
    studentSearchTerm,
  ]);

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
        <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-5">
          <input
            type="text"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Mã lớp (VD: TA1-K12)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
          />
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên lớp (VD: Tiếng Anh 1 – Nhóm 2)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 sm:col-span-2"
          />
          <input
            type="number"
            min={1}
            max={1000}
            required
            value={maxCapacity}
            onChange={(e) => setMaxCapacity(Number(e.target.value) || 1)}
            placeholder="Sĩ số tối đa"
            title="Sĩ số tối đa"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
          />
          <AnimatedSelect
            ariaLabel="Giảng viên phụ trách"
            size="md"
            value={teacherId}
            onChange={setTeacherId}
            options={[
              { value: "", label: "-- Chưa gán GV --" },
              ...props.teachers.map((t) => ({
                value: t.id,
                label: `${masked ? maskDisplayName(t.fullName) : t.fullName} (${masked ? maskStudentCode(t.username) : t.username})`,
              })),
            ]}
          />
          <div className="sm:col-span-5">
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-900 mb-4">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-blue-700" />
            <h2 className="text-base font-bold">
              Danh sách lớp ({classes.length})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {classes.some((c) => c.isPublicOnHome === false) && (
              <span className="text-xs text-slate-600">
                {classes.filter((c) => c.isPublicOnHome !== false).length} lớp công khai trên Trang chủ ·{" "}
                <strong className="text-amber-700">
                  {classes.filter((c) => c.isPublicOnHome === false).length} lớp chưa công khai
                </strong>{" "}
                (chưa có đề xuất bản hoặc tài liệu mở)
              </span>
            )}
            <AdminPiiMaskToggle />
          </div>
        </div>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-3 whitespace-nowrap">Mã lớp</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Tên lớp</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Giảng viên phụ trách</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Sĩ số</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Giá lớp</th>
                <th className="py-2.5 pr-3 whitespace-nowrap">Bài được giao</th>
                <th className="py-2.5 text-right whitespace-nowrap">Quản lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classes.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="py-3 pr-3 align-middle font-mono text-xs font-bold text-blue-700 whitespace-nowrap">
                    {c.code}
                  </td>
                  <td className="py-3 pr-3 align-middle font-medium text-slate-800 leading-snug">
                    <span>{formatClassDisplayName(c.name, c.code)}</span>
                    {c.isPublicOnHome === false && (
                      <span
                        title="Lớp chưa có bài kiểm tra đã xuất bản hoặc tài liệu hiển thị nên chưa xuất hiện trong danh sách công khai ở Trang chủ"
                        className="ml-2 inline-block whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                      >
                        Chưa công khai
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3 align-middle text-xs text-slate-600 leading-snug">
                    {c.teacher
                      ? `${masked ? maskDisplayName(c.teacher.fullName) : c.teacher.fullName} (${masked ? maskStudentCode(c.teacher.username) : c.teacher.username})`
                      : "Chưa gán"}
                  </td>
                  <td className="py-3 pr-3 align-middle text-xs font-semibold whitespace-nowrap">
                    {c.students.length} / {c.maxCapacity} sinh viên
                    {!c.isOpen && (
                      <span className="ml-1.5 inline-block whitespace-nowrap rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        Đóng
                      </span>
                    )}
                    {Boolean(c.excludedEnrollmentCount && c.excludedEnrollmentCount > 0) && (
                      <div className="mt-0.5 text-[10px] font-normal text-amber-700">
                        (Chưa tính {c.excludedEnrollmentCount} TK không hoạt động/vai trò khác)
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3 align-middle text-xs text-slate-600 whitespace-nowrap">
                    {c.materialPurchaseEnabled === false ? (
                      <span className="text-slate-400">Đã tắt bán</span>
                    ) : c.materialPrice === 0 ? (
                      <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-700">
                        Miễn phí
                      </span>
                    ) : typeof c.materialPrice === "number" &&
                      c.materialPrice > 0 ? (
                      <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-bold text-amber-800">
                        {formatMaterialPriceVnd(c.materialPrice)}
                      </span>
                    ) : (
                      <span className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 font-semibold text-blue-800">
                        {formatMaterialPriceVnd(defaultBatchPrice)} (Mặc định)
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3 align-middle text-xs text-slate-600 whitespace-nowrap">
                    {c._count.examAssignments} bài
                  </td>
                  <td className="py-3 align-middle text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <Users className="h-3.5 w-3.5 shrink-0" />
                      <span>Sửa lớp &amp; xếp SV</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 lg:hidden">
          {classes.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-blue-100 px-2 py-0.5 font-mono text-xs font-bold text-blue-800">
                      {c.code}
                    </span>
                    {!c.isOpen && (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        Đóng
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900 break-words">
                    {formatClassDisplayName(c.name, c.code)}
                  </div>
                </div>
                <div className="shrink-0 text-xs">
                  {c.materialPurchaseEnabled === false ? (
                    <span className="text-slate-400">Đã tắt bán</span>
                  ) : c.materialPrice === 0 ? (
                    <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-700">
                      Miễn phí
                    </span>
                  ) : typeof c.materialPrice === "number" &&
                    c.materialPrice > 0 ? (
                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-bold text-amber-800">
                      {formatMaterialPriceVnd(c.materialPrice)}
                    </span>
                  ) : (
                    <span className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 font-semibold text-blue-800">
                      {formatMaterialPriceVnd(defaultBatchPrice)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                <span>
                  GV:{" "}
                  <strong className="text-slate-800">
                    {c.teacher
                      ? `${masked ? maskDisplayName(c.teacher.fullName) : c.teacher.fullName} (${masked ? maskStudentCode(c.teacher.username) : c.teacher.username})`
                      : "Chưa gán"}
                  </strong>
                </span>
                <span>
                  Sĩ số:{" "}
                  <strong className="text-slate-800">
                    {c.students.length} / {c.maxCapacity} SV
                  </strong>
                </span>
                <span>
                  Bài giao:{" "}
                  <strong className="text-slate-800">
                    {c._count.examAssignments} bài
                  </strong>
                </span>
              </div>

              <button
                type="button"
                onClick={() => openEdit(c)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>Sửa lớp &amp; xếp SV</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      <AnimatedModal
        open={Boolean(editingClass)}
        onClose={() => setEditingClass(null)}
        maxWidthClass="max-w-xl"
      >
        {editingClass && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Quản lý lớp {editingClass.code}
              </h3>
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                aria-label="Đóng hộp thoại chỉnh sửa lớp"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên lớp
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Giảng viên phụ trách
                </label>
                <AnimatedSelect
                  ariaLabel="Giảng viên phụ trách"
                  size="md"
                  value={editTeacherId}
                  onChange={setEditTeacherId}
                  options={[
                    { value: "", label: "-- Chưa gán GV --" },
                    ...props.teachers.map((t) => ({
                      value: t.id,
                      label: `${masked ? maskDisplayName(t.fullName) : t.fullName} (${masked ? maskStudentCode(t.username) : t.username})`,
                    })),
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sĩ số tối đa
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={editMaxCapacity}
                  onChange={(e) =>
                    setEditMaxCapacity(Number(e.target.value) || 1)
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Trạng thái lớp
                </label>
                <AnimatedSelect
                  ariaLabel="Trạng thái lớp"
                  size="md"
                  value={editIsOpen ? "OPEN" : "CLOSED"}
                  onChange={(v) => setEditIsOpen(v === "OPEN")}
                  options={[
                    { value: "OPEN", label: "Đang mở" },
                    { value: "CLOSED", label: "Đã đóng" },
                  ]}
                />
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Giá vào lớp / Tài liệu &amp; Hướng dẫn chuyển khoản
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={editPurchaseEnabled}
                    onChange={(e) => setEditPurchaseEnabled(e.target.checked)}
                    className="h-4 w-4 accent-amber-600"
                  />
                  <span>Mở đăng ký mua trên web</span>
                </label>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Giá gói lớp (VNĐ)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50000000}
                    step={1}
                    value={editMaterialPrice}
                    onChange={(e) => setEditMaterialPrice(e.target.value)}
                    placeholder={`0 = Miễn phí · Trống = Mặc định ${defaultBatchPrice.toLocaleString("vi-VN")}đ`}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Hướng dẫn CK riêng của lớp
                  </label>
                  <input
                    type="text"
                    maxLength={1000}
                    value={editPaymentNote}
                    onChange={(e) => setEditPaymentNote(e.target.value)}
                    placeholder="Trống = dùng STK mặc định trong Cài đặt"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Danh sách sinh viên trong lớp ({editStudentIds.length} đã chọn)
                  {Boolean(editingClass.excludedEnrollmentCount && editingClass.excludedEnrollmentCount > 0) && (
                    <span className="block text-[10.5px] font-normal text-amber-700">
                      Đang tách riêng {editingClass.excludedEnrollmentCount} tài khoản không ở trạng thái SV hoạt động (giữ nguyên dữ liệu, không xóa).
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Tìm tên hoặc MSV..."
                  className="w-full sm:w-auto rounded-lg border border-slate-300 px-2.5 py-1 text-xs outline-none focus:border-blue-600"
                />
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {visibleStudentOptions.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-slate-500">
                    Không tìm thấy sinh viên nào khớp từ khóa.
                  </div>
                ) : (
                  visibleStudentOptions.map((st) => {
                    const checked = selectedStudentIdSet.has(st.id);
                    return (
                      <label
                        key={st.id}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setEditStudentIds((prev) =>
                              e.target.checked
                                ? prev.includes(st.id)
                                  ? prev
                                  : [...prev, st.id]
                                : prev.filter((id) => id !== st.id)
                            )
                          }
                          className="h-4 w-4 accent-blue-700"
                        />
                        <span className="font-mono font-semibold text-slate-800">
                          {masked ? maskStudentCode(st.username) : st.username}
                        </span>
                        <span className="text-slate-700">
                          {masked ? maskDisplayName(st.fullName) : st.fullName}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              {props.allStudents.length > visibleStudentOptions.length && (
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {studentSearchTerm
                    ? `Đang hiển thị ${visibleStudentOptions.length}/${matchingStudents.length} sinh viên khớp — gõ tên hoặc MSV để tìm thêm trong ${props.allStudents.length.toLocaleString("vi-VN")} sinh viên.`
                    : `Đang hiển thị ${visibleStudentOptions.length} mục (ưu tiên sinh viên đã chọn). Gõ tên hoặc MSV để tìm thêm trong ${props.allStudents.length.toLocaleString("vi-VN")} sinh viên.`}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="whitespace-nowrap rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="whitespace-nowrap rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {savingEdit ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        )}
      </AnimatedModal>
    </div>
  );
}
