"use client";

import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";

export function InlineStudentOrderCell(props: {
  classId: string;
  studentId: string;
  studentOrder: number | null;
  displayOrder: number;
  maxCapacity: number;
  canEdit: boolean;
  onSaved: (newOrder: number | null, message: string) => void;
  onError: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(
    props.studentOrder !== null ? String(props.studentOrder) : ""
  );
  const [saving, setSaving] = useState(false);

  function startEdit() {
    setValue(
      props.studentOrder !== null
        ? String(props.studentOrder)
        : String(props.displayOrder)
    );
    setEditing(true);
  }

  async function handleSave() {
    if (saving) return;
    const trimmed = value.trim();
    const nextOrder = trimmed === "" ? null : Number(trimmed);

    if (
      nextOrder !== null &&
      (!Number.isInteger(nextOrder) ||
        nextOrder < 1 ||
        nextOrder > props.maxCapacity)
    ) {
      props.onError(
        `STT phải là số nguyên từ 1 đến ${props.maxCapacity} (hoặc để trống để bỏ gán).`
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(
        `/api/teacher/classes/${props.classId}/students`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: props.studentId,
            studentOrder: nextOrder,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        props.onError(data.error || "Không thể cập nhật STT.");
        return;
      }
      setEditing(false);
      props.onSaved(data.studentOrder, data.message || "Đã cập nhật STT.");
    } catch {
      props.onError("Lỗi kết nối máy chủ khi lưu STT.");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          title={
            props.studentOrder !== null
              ? `Thứ tự danh sách: ${props.displayOrder} · STT đã đăng ký: ${props.studentOrder}`
              : "Đánh số thứ tự liên tục trong lớp"
          }
          className="font-semibold text-slate-800"
        >
          {props.displayOrder}
        </span>
        {props.studentOrder !== null && (
          <span
            title={`STT tự đăng ký: #${props.studentOrder}`}
            className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700"
          >
            ĐK #{props.studentOrder}
          </span>
        )}
        {props.canEdit && (
          <button
            type="button"
            onClick={startEdit}
            title="Sửa STT"
            aria-label="Sửa STT"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-blue-700"
          >
            <Pencil className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1">
      <input
        type="number"
        min={1}
        max={props.maxCapacity}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void handleSave();
          } else if (e.key === "Escape") {
            setEditing(false);
          }
        }}
        placeholder="Trống"
        className="w-16 rounded-lg border border-blue-400 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-blue-100"
      />
      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        title="Lưu STT"
        aria-label="Lưu STT"
        className="rounded bg-emerald-600 p-1 text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        <Check className="h-3 w-3" />
      </button>
      <button
        type="button"
        disabled={saving}
        onClick={() => setEditing(false)}
        title="Hủy"
        aria-label="Hủy sửa STT"
        className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
