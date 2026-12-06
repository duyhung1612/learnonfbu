"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
  UploadCloud,
  Users,
} from "lucide-react";
import { LineMaskReveal, UX_EASE, UX_SPRING } from "./MotionPrimitives";

const HIGHLIGHTS = [
  {
    title: "2 chế độ linh hoạt",
    desc: "Ôn tập xem đáp án & giải thích tức thì, hoặc Kiểm tra tính giờ nộp tự động.",
    icon: "mode" as const,
    color: "bg-blue-50 text-blue-700 border-blue-100",
  },
  {
    title: "Tự động lưu từng câu",
    desc: "Đáp án được đồng bộ liên tục trong lúc làm bài, hạn chế mất dữ liệu khi rớt mạng.",
    icon: "shield" as const,
    color: "bg-emerald-50 text-emerald-700 border-emerald-100",
  },
  {
    title: "Thống kê & Xuất PDF / Excel",
    desc: "Biểu đồ lượt nộp theo ngày, phổ điểm chi tiết, xuất bảng điểm .xlsx hoặc in PDF.",
    icon: "chart" as const,
    color: "bg-indigo-50 text-indigo-700 border-indigo-100",
  },
  {
    title: "Quản lý lớp học phần",
    desc: "Phân lớp rõ ràng, duyệt đăng ký nhanh và đánh STT sinh viên liên tục 1..N.",
    icon: "users" as const,
    color: "bg-amber-50 text-amber-700 border-amber-100",
  },
];

function renderHighlightIcon(kind: "mode" | "shield" | "chart" | "users") {
  switch (kind) {
    case "mode":
      return <BookOpenCheck className="h-4 w-4" />;
    case "shield":
      return <ShieldCheck className="h-4 w-4" />;
    case "chart":
      return <BarChart3 className="h-4 w-4" />;
    case "users":
      return <Users className="h-4 w-4" />;
  }
}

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
          <div className="max-w-3xl">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.24, ease: UX_SPRING }}
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                <Lock className="h-3.5 w-3.5" />
                <span>Hệ thống nội bộ FBU · Tài khoản theo mã sinh viên</span>
              </div>
            </motion.div>

            {/* #237 Line-by-line mask reveal + underline sketch */}
            <div className="mt-3">
              <LineMaskReveal delay={0.05}>
                <h1 className="inline-block text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                  Learn on FBU
                  <motion.span
                    initial={prefersReduced ? false : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.4, delay: 0.22, ease: UX_EASE }}
                    className="mt-1 block h-1 w-24 origin-left rounded-full bg-gradient-to-r from-blue-700 to-blue-400"
                  />
                </h1>
              </LineMaskReveal>
            </div>

            <LineMaskReveal delay={0.12} className="mt-2.5">
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                Website ôn tập và kiểm tra tiếng Anh dành riêng cho giảng viên và
                sinh viên FBU. Giảng viên chỉ cần tải lên file đề có sẵn (Word,
                PDF, PowerPoint hoặc Excel) — hệ thống tự động tạo bài kiểm tra,
                chấm điểm và hiển thị giải thích chi tiết cho từng câu.
              </p>
            </LineMaskReveal>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: 0.18, ease: UX_EASE }}
              className="mt-5 flex flex-wrap gap-3"
            >
              {targetHref ? (
                <Link
                  href={targetHref}
                  className="ux-sheen-btn group inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 active:scale-[0.97]"
                >
                  <BookOpenCheck className="h-4 w-4" />
                  <span>Vào khu vực làm việc của tôi</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="ux-sheen-btn group inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 active:scale-[0.97]"
                  >
                    <span>Đăng nhập</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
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
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-7">
        <div className="inline-block">
          <motion.h2
            initial={prefersReduced ? false : { opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.24, ease: UX_EASE }}
            className="text-lg font-bold text-slate-900"
          >
            Quy trình hoạt động chính
          </motion.h2>
          <motion.div
            initial={prefersReduced ? false : { scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.35, delay: 0.1, ease: UX_EASE }}
            className="mt-1 h-0.5 w-16 origin-left rounded-full bg-blue-600/80"
          />
        </div>

        {/* #251 Staggered scroll-in feature cards with spring icon pop */}
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {STEPS.map((st, idx) => (
            <motion.div
              key={st.title}
              initial={prefersReduced ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{
                duration: 0.26,
                delay: idx * 0.08,
                ease: UX_EASE,
              }}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-blue-200 hover:shadow-md"
            >
              <motion.div
                initial={prefersReduced ? false : { scale: 0.65, opacity: 0 }}
                whileInView={{ scale: 1, opacity: 1 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: 0.28,
                  delay: idx * 0.08 + 0.08,
                  ease: UX_SPRING,
                }}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 ${st.iconBg}`}
              >
                {renderStepIcon(st.icon)}
              </motion.div>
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

      <section className="mx-auto w-full max-w-6xl px-4 pb-8 pt-1 sm:px-6 sm:pb-10">
        <div className="rounded-2xl border border-slate-200/90 bg-white/90 p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                Tính năng nổi bật trên Learn on FBU
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                Thiết kế tối ưu cho việc ôn luyện, tổ chức kiểm tra trực tuyến và theo dõi tiến độ từng lớp học phần.
              </p>
            </div>
            <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              Word · PDF · PPTX · Excel
            </span>
          </div>

          <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {HIGHLIGHTS.map((item, idx) => (
              <motion.div
                key={item.title}
                initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{
                  duration: 0.22,
                  delay: idx * 0.05,
                  ease: UX_EASE,
                }}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:border-blue-200 hover:bg-white"
              >
                <div
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${item.color}`}
                >
                  {renderHighlightIcon(item.icon)}
                </div>
                <h3 className="mt-2.5 text-sm font-bold text-slate-900">
                  {item.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {item.desc}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
