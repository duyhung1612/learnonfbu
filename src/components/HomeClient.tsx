"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  Compass,
  Crown,
  FileSpreadsheet,
  Flame,
  Headphones,
  Lock,
  Sparkles,
  Trophy,
  UploadCloud,
} from "lucide-react";
import { UX_EASE } from "./MotionPrimitives";
import { AccountDropdownButton } from "./AccountDropdownButton";

export interface PublicHomeLeaderboardRow {
  rank: number;
  fullName: string;
  classes: string[];
  examAvgScore: number;
  submittedAttemptsCount: number;
  accuracyPercent: number;
  diligencePoints: number;
  currentStreak: number;
}

const CORE_FEATURES = [
  {
    title: "Upload file tạo đề đa định dạng",
    desc: "Chỉ cần 1 file Word (.docx), PDF, PowerPoint hoặc Excel — hệ thống tự tách đủ 4 phần Trắc nghiệm, Tự luận, Nghe và Matching.",
    badge: "Word · PDF · PPTX · Excel",
    icon: UploadCloud,
    cardBg: "from-blue-50 via-white to-sky-50/70",
    borderCls: "border-blue-200 hover:border-blue-400",
    iconBox: "bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-blue-200/80",
    badgeCls: "bg-blue-100 text-blue-800",
  },
  {
    title: "Chấm tự động & Chốt điểm Tự luận",
    desc: "Trắc nghiệm, Nghe, Matching chấm chuẩn theo từng phần (tổng 10đ). Tự luận được đối chiếu sơ bộ và chờ giảng viên chốt điểm chính thức.",
    badge: "Chính xác · Lưu tự động",
    icon: CheckCircle2,
    cardBg: "from-emerald-50 via-white to-teal-50/70",
    borderCls: "border-emerald-200 hover:border-emerald-400",
    iconBox: "bg-gradient-to-br from-emerald-600 to-teal-500 text-white shadow-emerald-200/80",
    badgeCls: "bg-emerald-100 text-emerald-800",
  },
  {
    title: "Luyện Nghe tối đa 2 lượt & Matching 2 cột",
    desc: "Bộ phát Audio khóa chống tua/tải và giới hạn đúng 2 lượt nghe chuẩn phòng thi. Phần Matching 2 cột xáo trộn định nghĩa chống chọn trùng.",
    badge: "Audio 2 lượt · Nối cặp",
    icon: Headphones,
    cardBg: "from-amber-50 via-white to-orange-50/70",
    borderCls: "border-amber-200 hover:border-amber-400",
    iconBox: "bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-amber-200/80",
    badgeCls: "bg-amber-100 text-amber-900",
  },
  {
    title: "Bảng Phong Thần & Cây Tri Thức",
    desc: "Tích Điểm Chăm mỗi ngày, giữ chuỗi học tập liên tục, ôn thẻ chống quên và tranh Top 3 nhận Bằng khen online hàng tháng.",
    badge: "Bảng Phong Thần · Xu Chăm",
    icon: Trophy,
    cardBg: "from-indigo-50 via-white to-violet-50/70",
    borderCls: "border-indigo-200 hover:border-indigo-400",
    iconBox: "bg-gradient-to-br from-indigo-600 to-violet-500 text-white shadow-indigo-200/80",
    badgeCls: "bg-indigo-100 text-indigo-800",
  },
];

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "Giảng viên upload đề & giao lớp",
    desc: "Tải lên 1 file đề duy nhất, chỉnh sửa nhanh câu lỗi, gắn audio cho câu Nghe (nếu có), phân bổ điểm 10đ và chọn lớp học phần.",
    accent: "text-blue-700 bg-blue-100 border-blue-200",
    dot: "bg-blue-600",
  },
  {
    num: "02",
    title: "Sinh viên ôn luyện & thi trực tuyến",
    desc: "Làm bài theo chế độ Ôn tập (xem giải thích ngay) hoặc Kiểm tra có đếm giờ, tự động lưu đáp án từng giây kể cả khi mạng chập chờn.",
    accent: "text-emerald-700 bg-emerald-100 border-emerald-200",
    dot: "bg-emerald-600",
  },
  {
    num: "03",
    title: "Thống kê điểm & xếp hạng thi đua",
    desc: "Xem phổ điểm chi tiết, xuất bảng điểm Excel/PDF, cập nhật tức thì lên Bảng Phong Thần và nuôi lớn Cây Tri Thức mỗi ngày.",
    accent: "text-amber-800 bg-amber-100 border-amber-200",
    dot: "bg-amber-500",
  },
];

function HeroIllustration({ prefersReduced }: { prefersReduced: boolean | null }) {
  const floatTransition = (delay = 0, duration = 3.8) =>
    prefersReduced
      ? undefined
      : {
          duration,
          delay,
          repeat: Infinity,
          repeatType: "mirror" as const,
          ease: "easeInOut" as const,
        };

  return (
    <div className="relative mx-auto w-full max-w-[440px] select-none" aria-hidden="true">
      {/* Glow nền rực rỡ */}
      <div className="absolute -inset-3 rounded-3xl bg-gradient-to-tr from-sky-400/25 via-amber-300/20 to-emerald-400/25 blur-2xl" />

      <div className="relative rounded-3xl border border-white/25 bg-white/12 p-5 backdrop-blur-md shadow-2xl">
        {/* Card nổi 1: Điểm 10/10 */}
        <motion.div
          animate={prefersReduced ? undefined : { y: [-3, 4] }}
          transition={floatTransition(0, 3.4)}
          className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-white/30 bg-white/95 px-4 py-2.5 text-slate-900 shadow-lg"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
              <Crown className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Bảng Phong Thần FBU
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Top 1 · +5đ cộng học phần
              </div>
            </div>
          </div>
          <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-black text-emerald-800">
            10 / 10đ
          </span>
        </motion.div>

        {/* Hình minh họa SVG chủ đạo: Sách tiếng Anh + Tai nghe + Huy hiệu A+ */}
        <div className="rounded-2xl bg-gradient-to-br from-sky-50 via-white to-indigo-50 p-4 shadow-inner">
          <svg
            viewBox="0 0 360 205"
            className="w-full h-auto"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Vòng tròn trang trí nền */}
            <circle cx="180" cy="105" r="78" fill="#E0F2FE" />
            <circle cx="288" cy="48" r="22" fill="#FEF3C7" />
            <circle cx="72" cy="148" r="18" fill="#D1FAE5" />

            {/* Tai nghe học Nghe (Listening 2 lượt) */}
            <path
              d="M116 96C116 60.6538 144.654 32 180 32C215.346 32 244 60.6538 244 96"
              stroke="#1D4ED8"
              strokeWidth="9"
              strokeLinecap="round"
            />
            <rect x="102" y="84" width="22" height="44" rx="10" fill="#2563EB" />
            <rect x="236" y="84" width="22" height="44" rx="10" fill="#2563EB" />
            <rect x="107" y="92" width="8" height="28" rx="4" fill="#93C5FD" />
            <rect x="245" y="92" width="8" height="28" rx="4" fill="#93C5FD" />

            {/* Cuốn sách mở ở trung tâm */}
            <path
              d="M90 130C90 123 96 118 104 118H176V176H104C96 176 90 171 90 164V130Z"
              fill="#FFFFFF"
              stroke="#1E40AF"
              strokeWidth="4"
            />
            <path
              d="M270 130C270 123 264 118 256 118H184V176H256C264 176 270 171 270 164V130Z"
              fill="#FFFFFF"
              stroke="#1E40AF"
              strokeWidth="4"
            />
            <path d="M180 118V178" stroke="#1E40AF" strokeWidth="4" strokeLinecap="round" />
            {/* Dòng chữ trên trang trái */}
            <rect x="108" y="132" width="50" height="6" rx="3" fill="#3B82F6" />
            <rect x="108" y="144" width="42" height="5" rx="2.5" fill="#93C5FD" />
            <rect x="108" y="155" width="46" height="5" rx="2.5" fill="#CBD5E1" />
            {/* Đánh dấu xanh + matching trên trang phải */}
            <rect x="198" y="132" width="52" height="6" rx="3" fill="#10B981" />
            <rect x="198" y="144" width="44" height="5" rx="2.5" fill="#6EE7B7" />
            <rect x="198" y="155" width="48" height="5" rx="2.5" fill="#F59E0B" />

            {/* Ngôi sao vàng lấp lánh */}
            <path
              d="M180 56L185 70L199 75L185 80L180 94L175 80L161 75L175 70L180 56Z"
              fill="#F59E0B"
            />
            <circle cx="290" cy="48" r="8" fill="#F59E0B" />
            <circle cx="72" cy="148" r="7" fill="#10B981" />
          </svg>
        </div>

        {/* 2 Chip thông số động phía dưới minh họa */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 text-slate-900">
          <motion.div
            animate={prefersReduced ? undefined : { y: [2, -3] }}
            transition={floatTransition(0.4, 3.6)}
            className="flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 shadow-md"
          >
            <Flame className="h-4 w-4 shrink-0 text-orange-600" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-slate-900">
                Chuỗi &amp; Xu Chăm
              </div>
              <div className="truncate text-[10px] font-semibold text-amber-800">
                100% miễn phí · Thi đua
              </div>
            </div>
          </motion.div>

          <motion.div
            animate={prefersReduced ? undefined : { y: [-2, 3] }}
            transition={floatTransition(0.8, 4.1)}
            className="flex items-center gap-2 rounded-xl border border-blue-200/80 bg-blue-50 px-3 py-2 shadow-md"
          >
            <BookOpen className="h-4 w-4 shrink-0 text-blue-700" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-slate-900">
                4 Phần trong 1 file
              </div>
              <div className="truncate text-[10px] font-semibold text-blue-800">
                MCQ · Tự luận · Nghe · Match
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

export function HomeClient({
  targetHref,
  publicLeaderboard = [],
  leaderboardLabel = "",
}: {
  targetHref: string | null;
  publicLeaderboard?: PublicHomeLeaderboardRow[];
  leaderboardLabel?: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <main className="flex-1 overflow-x-hidden">
      {/* 1. HERO RỰC RỠ & MINH HỌA SINH ĐỘNG */}
      <section className="relative overflow-hidden bg-gradient-to-br from-blue-900 via-blue-700 to-indigo-700 text-white">
        {/* Điểm nhấn ánh sáng trang trí */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl"
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-10">
          <div>
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-xs font-bold text-amber-200 backdrop-blur-xs">
                <Lock className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>Hệ thống học &amp; kiểm tra Tiếng Anh nội bộ FBU</span>
              </span>
            </div>

            <div className="mt-4">
              <h1 className="text-3xl font-black tracking-tight text-white sm:text-5xl">
                Learn on{" "}
                <span className="bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-300 bg-clip-text text-transparent">
                  FBU
                </span>
              </h1>
              <div className="mt-2 h-1.5 w-28 rounded-full bg-gradient-to-r from-amber-400 to-emerald-400" />
            </div>

            <div className="mt-4">
              <p className="max-w-xl text-sm leading-relaxed text-blue-50 sm:text-base">
                Nền tảng ôn tập &amp; kiểm tra tiếng Anh thông minh dành riêng cho giảng viên và sinh viên FBU. Chỉ cần <strong>1 file đề</strong> (Word, PDF, PowerPoint hoặc Excel), hệ thống tự động tách 4 phần, tạo bài thi chống gian lận, chấm điểm tức thì và xếp hạng trên <strong>Bảng Phong Thần</strong>.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {targetHref ? (
                <Link
                  href={targetHref}
                  className="ux-sheen-btn group inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-950/20 transition-all hover:bg-amber-300 active:scale-[0.97]"
                >
                  <BookOpenCheck className="h-4 w-4 shrink-0" />
                  <span>Vào khu vực làm việc của tôi</span>
                  <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              ) : (
                <AccountDropdownButton variant="hero" />
              )}

              <Link
                href="/study-method"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-500/20 px-4 py-3 text-xs font-bold text-emerald-100 transition-colors hover:bg-emerald-500/30"
              >
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span>Cách học tiếng Anh</span>
              </Link>
              <Link
                href="/guide"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-4 py-3 text-xs font-semibold text-blue-100 transition-colors hover:bg-white/10"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>Mẫu file đề</span>
              </Link>
            </div>
          </div>

          <div>
            <HeroIllustration prefersReduced={prefersReduced} />
          </div>
        </div>
      </section>

      {/* 2. 4 THẺ TÍNH NĂNG CHÍNH — MỖI THẺ MỘT MÀU & ICON RIÊNG */}
      <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-blue-800">
              <Sparkles className="h-3 w-3" />
              4 Điểm mạnh cốt lõi
            </span>
            <h2 className="mt-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
              Trọn bộ công cụ ôn tập &amp; thi tiếng Anh trên Learn on FBU
            </h2>
          </div>
          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-800">
            Thang điểm 10 · 4 phần chuẩn hóa
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CORE_FEATURES.map((feat, idx) => {
            const IconComp = feat.icon;
            return (
              <motion.article
                key={feat.title}
                initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{
                  duration: 0.28,
                  delay: idx * 0.06,
                  ease: UX_EASE,
                }}
                className={`group flex flex-col justify-between rounded-2xl border bg-gradient-to-br p-5 shadow-sm transition-all duration-200 hover:-translate-y-1.5 hover:shadow-lg ${feat.cardBg} ${feat.borderCls}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl shadow-md transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 ${feat.iconBox}`}
                    >
                      <IconComp className="h-5 w-5" />
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${feat.badgeCls}`}
                    >
                      #{idx + 1}
                    </span>
                  </div>

                  <h3 className="mt-4 text-base font-extrabold leading-snug text-slate-900">
                    {feat.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                    {feat.desc}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200/70">
                  <span
                    className={`inline-block rounded-lg px-2.5 py-1 text-[11px] font-bold ${feat.badgeCls}`}
                  >
                    {feat.badge}
                  </span>
                </div>
              </motion.article>
            );
          })}
        </div>
      </section>

      {/* 3. QUY TRÌNH 3 BƯỚC RÕ RÀNG */}
      <section className="border-y border-slate-200/80 bg-gradient-to-r from-slate-100/80 via-blue-50/40 to-emerald-50/40 py-8 sm:py-10">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                Quy trình 3 bước liền mạch
              </h2>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                Từ lúc giảng viên tải lên file đề đến khi sinh viên hoàn thành bài và ghi danh Bảng Phong Thần.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-700 border border-slate-200 shadow-2xs">
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Xuất bảng điểm .xlsx &amp; in PDF
            </span>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {WORKFLOW_STEPS.map((st, idx) => (
              <motion.div
                key={st.num}
                initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{
                  duration: 0.26,
                  delay: idx * 0.08,
                  ease: UX_EASE,
                }}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-1 hover:shadow-md"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-black ${st.accent}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                    Bước {st.num}
                  </span>
                </div>
                <h3 className="mt-3 text-base font-bold text-slate-900">
                  {st.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  {st.desc}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. BẢNG PHONG THẦN THỰC TẾ TRÊN TRANG CHỦ (XEM CÔNG KHAI KHI CHƯA ĐĂNG NHẬP) */}
      {!targetHref && (
        <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
          <div className="rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-blue-50/60 p-6 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-bold uppercase text-amber-900">
                  <Crown className="h-3.5 w-3.5 text-amber-600" />
                  Dữ liệu thực tế từ hệ thống {leaderboardLabel ? `· ${leaderboardLabel}` : ""}
                </span>
                <h2 className="mt-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
                  Bảng Phong Thần — Top học sinh tiêu biểu
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Xếp hạng theo Điểm TB tất cả lần làm đã chốt điểm → số lần làm → tỷ lệ đúng → Điểm Chăm → chuỗi ngày.
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-bold text-amber-900 shadow-2xs transition-colors hover:bg-amber-50"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-600" />
                <span>Đăng nhập để xem chi tiết</span>
              </Link>
            </div>

            {publicLeaderboard.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-dashed border-amber-200 bg-white/80 p-6 text-center text-sm text-slate-600">
                Chưa có dữ liệu điểm chốt trong kỳ này.
              </div>
            ) : (
              <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="py-3 pl-4 pr-3 whitespace-nowrap">Hạng</th>
                      <th className="py-3 pr-4 whitespace-nowrap">Học sinh</th>
                      <th className="py-3 pr-3 whitespace-nowrap">Lớp</th>
                      <th className="py-3 pr-3 whitespace-nowrap">Điểm TB</th>
                      <th className="py-3 pr-3 whitespace-nowrap">Số lần làm</th>
                      <th className="py-3 pr-3 whitespace-nowrap">Tỷ lệ đúng</th>
                      <th className="py-3 pr-3 whitespace-nowrap">Chuỗi</th>
                      <th className="py-3 pr-4 text-right whitespace-nowrap">Điểm Chăm</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {publicLeaderboard.map((row) => (
                      <tr key={`${row.rank}-${row.fullName}`} className="hover:bg-amber-50/30">
                        <td className="py-3 pl-4 pr-3 font-extrabold whitespace-nowrap">
                          {row.rank <= 3 ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-black ${
                                row.rank === 1
                                  ? "bg-amber-400 text-slate-950"
                                  : row.rank === 2
                                  ? "bg-slate-200 text-slate-800"
                                  : "bg-orange-200 text-orange-950"
                              }`}
                            >
                              #{row.rank}
                            </span>
                          ) : (
                            <span className="text-slate-600">#{row.rank}</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-bold text-slate-900 whitespace-nowrap">
                          {row.fullName}
                        </td>
                        <td className="py-3 pr-3 text-slate-600 whitespace-nowrap">
                          {row.classes.length > 0 ? row.classes.join(", ") : "Chưa xếp lớp"}
                        </td>
                        <td className="py-3 pr-3 font-extrabold text-blue-700 tabular-nums whitespace-nowrap">
                          {row.submittedAttemptsCount > 0 ? `${row.examAvgScore}/10` : "—"}
                        </td>
                        <td className="py-3 pr-3 text-slate-700 tabular-nums whitespace-nowrap">
                          {row.submittedAttemptsCount} lượt
                        </td>
                        <td className="py-3 pr-3 text-slate-700 tabular-nums whitespace-nowrap">
                          {row.submittedAttemptsCount > 0 ? `${row.accuracyPercent}%` : "—"}
                        </td>
                        <td className="py-3 pr-3 font-bold text-orange-600 tabular-nums whitespace-nowrap">
                          🔥 {row.currentStreak} ngày
                        </td>
                        <td className="py-3 pr-4 text-right font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                          {row.diligencePoints}đ
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
