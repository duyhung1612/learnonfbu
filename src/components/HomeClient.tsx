"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  BookOpenCheck,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  UploadCloud,
} from "lucide-react";

const HERO_CONTAINER = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.08 },
  },
};

const HERO_ITEM = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: "easeOut" as const } },
};

const STEPS = [
  {
    title: "1. Giáo viên upload tài liệu",
    desc: "Tải file Word (.docx), PDF (.pdf), PowerPoint (.pptx) hoặc Excel (.xlsx/.csv) — hệ thống tự tách câu hỏi, đáp án và giải thích mà không cần gõ lại từng câu.",
    iconBg: "bg-blue-100 text-blue-700",
    icon: "upload" as const,
  },
  {
    title: "2. Học sinh làm bài tập trung",
    desc: "Đăng nhập bằng mã sinh viên, làm bài theo chế độ Ôn tập (xem giải thích ngay) hoặc Kiểm tra (có đồng hồ đếm ngược, tự lưu đáp án và tự nộp khi hết giờ).",
    iconBg: "bg-emerald-100 text-emerald-700",
    icon: "check" as const,
  },
  {
    title: "3. Thống kê điểm & thời gian",
    desc: "Chấm điểm tự động ngay khi nộp. Giáo viên và Quản trị viên xem chi tiết điểm, thời gian làm bài, tỉ lệ đúng sai từng câu của từng sinh viên.",
    iconBg: "bg-amber-100 text-amber-700",
    icon: "sheet" as const,
  },
];

function renderStepIcon(kind: "upload" | "check" | "sheet") {
  switch (kind) {
    case "upload":
      return <UploadCloud className="h-5 w-5" />;
    case "check":
      return <CheckCircle2 className="h-5 w-5" />;
    case "sheet":
      return <FileSpreadsheet className="h-5 w-5" />;
  }
}

export function HomeClient({ targetHref }: { targetHref: string | null }) {
  const prefersReduced = useReducedMotion();

  return (
    <main className="flex-1">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <motion.div
            variants={HERO_CONTAINER}
            initial={prefersReduced ? false : "hidden"}
            animate="show"
            className="max-w-3xl"
          >
            <motion.div variants={HERO_ITEM}>
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                <Lock className="h-3.5 w-3.5" />
                <span>Hệ thống nội bộ FBU · Tài khoản theo mã sinh viên</span>
              </div>
            </motion.div>

            <motion.h1
              variants={HERO_ITEM}
              className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl"
            >
              Learn on FBU
            </motion.h1>

            <motion.p
              variants={HERO_ITEM}
              className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base"
            >
              Website ôn tập và kiểm tra tiếng Anh dành riêng cho giảng viên và
              sinh viên FBU. Giảng viên chỉ cần tải lên file đề có sẵn (Word,
              PDF, PowerPoint hoặc Excel) — hệ thống tự động tạo bài kiểm tra,
              chấm điểm và hiển thị giải thích chi tiết cho từng câu.
            </motion.p>

            <motion.div variants={HERO_ITEM} className="mt-5 flex flex-wrap gap-3">
              {targetHref ? (
                <Link
                  href={targetHref}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                >
                  <BookOpenCheck className="h-4 w-4" />
                  <span>Vào khu vực làm việc của tôi</span>
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                  >
                    <span>Đăng nhập</span>
                  </Link>
                  <Link
                    href="/register"
                    className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-5 py-2.5 text-sm font-semibold text-blue-800 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97]"
                  >
                    <span>Đăng ký tài khoản</span>
                  </Link>
                </>
              )}
            </motion.div>
          </motion.div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-7">
        <motion.h2
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="text-lg font-bold text-slate-900"
        >
          Quy trình hoạt động chính
        </motion.h2>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {STEPS.map((st, idx) => (
            <motion.div
              key={st.title}
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{
                duration: 0.24,
                delay: idx * 0.08,
                ease: "easeOut",
              }}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md"
            >
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${st.iconBg}`}
              >
                {renderStepIcon(st.icon)}
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 sm:text-base">
                {st.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                {st.desc}
              </p>
            </motion.div>
          ))}
        </div>
      </section>
    </main>
  );
}
