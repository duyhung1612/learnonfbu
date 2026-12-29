"use client";

import { LineMaskReveal } from "./MotionPrimitives";

export function TeacherClassesHeader() {
  return (
    <div>
      <LineMaskReveal>
        <h1 className="text-2xl font-bold text-slate-900">
          Quản lý lớp học phần
        </h1>
      </LineMaskReveal>
      <LineMaskReveal delay={0.05} className="mt-1">
        <p className="text-sm text-slate-600">
          Tạo lớp học phần, giới hạn sĩ số tối đa, đóng/mở lớp và thêm, xóa hoặc chuyển sinh viên giữa các lớp.
        </p>
      </LineMaskReveal>
    </div>
  );
}
