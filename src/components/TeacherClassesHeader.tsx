"use client";

import { motion, useReducedMotion } from "framer-motion";

export function TeacherClassesHeader() {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
    >
      <h1 className="text-2xl font-bold text-slate-900">
        Quản lý lớp học phần
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Tạo lớp học phần, giới hạn sĩ số tối đa, đóng/mở lớp và thêm, xóa hoặc chuyển học sinh giữa các lớp.
      </p>
    </motion.div>
  );
}
