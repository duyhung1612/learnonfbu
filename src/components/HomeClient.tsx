"use client";

import Link from "next/link";
import type { Gender } from "@prisma/client";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Crown,
  FileSpreadsheet,
  Headphones,
  Lock,
  Sparkles,
  Trophy,
  UploadCloud,
} from "lucide-react";
import type { PublicClassShowcaseItem } from "@/lib/class-materials";
import type { HomeActiveBatchSummary } from "@/lib/home-public-data";
import { CountUpNumber, UX_EASE, UX_STD } from "./MotionPrimitives";
import { AvatarCharacter, StyledUserName } from "./AvatarCharacter";
import { PremiumBenefitsCard } from "./PremiumBenefitsCard";
import {
  HomeClassesSection,
  type HomeClassesSupportContact,
  type PrefillBuyerInfo,
} from "./HomeClassesSection";

export interface HeroTopThreeItem {
  rank: 1 | 2 | 3;
  fullName: string;
  gender: Gender;
  isPremium?: boolean;
  equippedCharacter?: Record<string, string> | null;
}

export interface HomeLiveStats {
  studentCount: number;
  teacherCount: number;
  examCount: number;
  moduleCount?: number;
  submittedAttemptCount: number;
}

const CORE_FEATURES = [
  {
    title: "Upload file tạo đề đa định dạng",
    desc: "Chỉ cần 1 file Word (.docx), PDF, PowerPoint hoặc Excel — duyệt và chuẩn hóa đủ 5 phần Trắc nghiệm, Bài đọc, Tự luận, Nghe và Matching.",
    badge: "Word · PDF · PPTX · Excel",
    icon: UploadCloud,
    cardBg: "from-blue-50 via-white to-sky-50/70",
    borderCls: "border-blue-200 hover:border-blue-400",
    iconBox: "bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-blue-200/80",
    badgeCls: "bg-blue-100 text-blue-800",
  },
  {
    title: "Chấm tự động & Chốt điểm Tự luận",
    desc: "Trắc nghiệm, Bài đọc, Nghe, Matching chấm chuẩn theo từng phần (tổng 10đ). Tự luận được đối chiếu sơ bộ và chờ giảng viên chốt điểm chính thức.",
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

function HeroTopThreePodium({
  items,
}: {
  items: HeroTopThreeItem[];
}) {
  const slotFor = (rank: 1 | 2 | 3): HeroTopThreeItem =>
    items.find((x) => x.rank === rank) || {
      rank,
      fullName: "Đang cập nhật",
      gender: "MALE",
      equippedCharacter: null,
    };

  const orderedPodium = [slotFor(2), slotFor(1), slotFor(3)];

  return (
    <div className="relative mx-auto w-full max-w-[460px] select-none">
      {/* Glow nền nhẹ bằng radial gradient (không tốn GPU blur filter) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 rounded-3xl bg-[radial-gradient(circle_at_30%_30%,rgba(56,189,248,0.22),rgba(251,191,36,0.16)_50%,transparent_75%)]"
      />

      <div className="relative rounded-3xl border border-white/25 bg-white/12 p-4 backdrop-blur-xs shadow-2xl sm:p-5">
        {/* Thẻ tiêu đề gọn (không lộ điểm số/lớp/MSSV) + link sang Bảng Phong Thần */}
        <Link
          href="/leaderboard"
          className="fbu-char-float mb-3 flex items-center justify-between gap-2.5 rounded-2xl border border-white/30 bg-white/95 px-4 py-2 text-slate-900 shadow-lg transition hover:bg-white"
        >
          <span className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
              <Crown className="h-4 w-4" />
            </span>
            <span className="text-sm font-extrabold text-slate-900">
              Bảng Phong Thần FBU
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700">
            <span>Xem chi tiết</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        {/* Bục vinh danh Top 3 thật (chỉ hiển thị Hạng + Họ và tên + Nhân vật) */}
        <div className="rounded-2xl bg-gradient-to-br from-sky-50 via-white to-indigo-50 px-3 pt-4 pb-3 shadow-inner">
          <div className="grid grid-cols-3 items-end gap-2">
            {orderedPodium.map((slot) => {
              const isFirst = slot.rank === 1;
              const isSecond = slot.rank === 2;
              const stepHeight = isFirst
                ? "h-16 bg-gradient-to-t from-amber-500 via-yellow-400 to-amber-300 text-amber-950"
                : isSecond
                ? "h-12 bg-gradient-to-t from-slate-400 via-slate-300 to-slate-200 text-slate-900"
                : "h-9 bg-gradient-to-t from-orange-500 via-orange-400 to-orange-300 text-white";
              const badgeCls = isFirst
                ? "bg-amber-500 text-white"
                : isSecond
                ? "bg-slate-600 text-white"
                : "bg-orange-600 text-white";

              return (
                <motion.div
                  key={slot.rank}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.28,
                    delay: isFirst ? 0.16 : isSecond ? 0.08 : 0.02,
                    ease: UX_STD,
                  }}
                  className="flex min-w-0 flex-col items-center text-center"
                >
                  <div className="mb-1 flex items-center justify-center">
                    <AvatarCharacter
                      gender={slot.gender}
                      equipped={slot.equippedCharacter}
                      size="sm"
                      isPremium={slot.isPremium}
                    />
                  </div>
                  <div
                    className="mb-1.5 flex min-h-[2rem] w-full items-end justify-center px-0.5 text-[11px] font-bold leading-snug text-slate-900 sm:text-xs"
                    title={slot.fullName}
                  >
                    <StyledUserName
                      name={slot.fullName}
                      effectKey={slot.equippedCharacter?.nameEffect}
                      isPremium={slot.isPremium}
                      showPremiumBadge={Boolean(slot.isPremium)}
                      badgeSize="xs"
                      className="line-clamp-2 break-words justify-center"
                    />
                  </div>
                  <div
                    className={`fbu-pedestal flex w-full items-center justify-center rounded-t-xl font-black shadow-xs ${
                      isFirst ? "fbu-gold-shine" : ""
                    } ${stepHeight}`}
                  >
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-extrabold shadow-2xs ${badgeCls}`}
                    >
                      {isFirst ? (
                        <Crown className="h-3 w-3 shrink-0" />
                      ) : (
                        <Trophy className="h-3 w-3 shrink-0" />
                      )}
                      {`Hạng ${slot.rank}`}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HomeClient({
  targetHref,
  topThreeHero = [],
  liveStats,
  classes = [],
  activeBatch,
  prefillBuyer = null,
  premiumEnabled = false,
  supportContact,
}: {
  targetHref: string | null;
  topThreeHero?: HeroTopThreeItem[];
  liveStats?: HomeLiveStats;
  classes?: PublicClassShowcaseItem[];
  activeBatch?: HomeActiveBatchSummary;
  prefillBuyer?: PrefillBuyerInfo | null;
  premiumEnabled?: boolean;
  supportContact?: HomeClassesSupportContact;
}) {
  const readyClassLabels = classes
    .filter((c) => c.materials.length > 0 || c.examPreviews.length > 0)
    .map((c) => c.name?.trim() || c.code)
    .filter(Boolean);
  const heroCourseSummary =
    readyClassLabels.length > 0
      ? readyClassLabels.join(", ")
      : "Tiếng Anh 1–5, Tiếng Anh chuyên ngành và các lớp ôn tập FBU";
  return (
    <main className="flex-1 overflow-x-hidden">
      {/* 1. HERO RỰC RỠ & MINH HỌA SINH ĐỘNG */}
      <section className="relative overflow-hidden bg-gradient-to-br from-blue-900 via-blue-700 to-indigo-700 text-white">
        {/* Điểm nhấn ánh sáng trang trí nhẹ (GPU-friendly radial gradient) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.22)_0%,transparent_70%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 h-88 w-88 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.18)_0%,transparent_70%)]"
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[1.08fr_0.92fr] lg:gap-8">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, ease: UX_STD }}
          >
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-xs font-bold text-amber-200 backdrop-blur-xs">
                <Lock className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>Hệ thống học &amp; kiểm tra Tiếng Anh nội bộ FBU</span>
              </span>
            </div>

            <div className="mt-4">
              <h1 className="text-3xl font-black tracking-tight text-white sm:text-5xl">
                Learn on{" "}
                <span className="fbu-text-shimmer bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-300 bg-clip-text text-transparent">
                  FBU
                </span>
              </h1>
              <div className="mt-2 h-1.5 w-28 rounded-full bg-gradient-to-r from-amber-400 to-emerald-400" />
            </div>

            <div className="mt-4">
              <p className="max-w-xl text-sm leading-relaxed text-blue-50 sm:text-base">
                <strong>Learn on FBU (learnonfbu)</strong> — nền tảng{" "}
                <strong>ôn tiếng Anh FBU miễn phí</strong> gồm{" "}
                <strong>
                  {readyClassLabels.length > 0
                    ? `${readyClassLabels.length} học phần đang mở`
                    : "đầy đủ các học phần"}
                </strong>{" "}
                ({heroCourseSummary}). Luyện trắc nghiệm, bài đọc, nghe chuẩn 2 lượt, chấm điểm tức thì và xếp hạng trên{" "}
                <Link
                  href="/leaderboard"
                  className="font-bold underline decoration-amber-300 underline-offset-2 hover:text-amber-200"
                >
                  Bảng Phong Thần
                </Link>
                .
              </p>
            </div>

            {liveStats && (
              <div className="mt-5 max-w-xl">
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-blue-100">
                  Số liệu thực tế từ hệ thống
                </div>
                <div
                  data-testid="home-live-stats"
                  className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                >
                  {[
                    { label: "Sinh viên", value: liveStats.studentCount },
                    { label: "Giảng viên", value: liveStats.teacherCount },
                    {
                      label: "Học phần",
                      value: liveStats.moduleCount ?? liveStats.examCount,
                    },
                    { label: "Lượt đã nộp", value: liveStats.submittedAttemptCount },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-center backdrop-blur-xs transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-white/15"
                    >
                      <div className="text-lg font-black tabular-nums text-white sm:text-xl">
                        <CountUpNumber value={stat.value} durationMs={550} />
                      </div>
                      <div className="text-[11px] font-medium text-blue-100">
                        {stat.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {targetHref && (
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href={targetHref}
                  className="ux-sheen-btn group inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-950/20 hover:bg-amber-300 active:scale-[0.97]"
                >
                  <BookOpenCheck className="h-4 w-4 shrink-0" />
                  <span>Vào khu vực làm việc của tôi</span>
                  <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              </div>
            )}
          </motion.div>

          <div>
            <HeroTopThreePodium items={topThreeHero} />
          </div>
        </div>
      </section>

      {/* 2. DANH SÁCH HỌC PHẦN ĐANG BÁN & LỚP HỌC PHẦN */}
      <HomeClassesSection
        classes={classes}
        activeBatch={activeBatch}
        prefillBuyer={prefillBuyer}
        supportContact={supportContact}
      />

      {/* 3. 4 THẺ TÍNH NĂNG CHÍNH — MỖI THẺ MỘT MÀU & ICON RIÊNG */}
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
            Thang điểm 10 · 5 phần chuẩn hóa
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CORE_FEATURES.map((feat, idx) => {
            const IconComp = feat.icon;
            return (
              <motion.article
                key={feat.title}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={{ y: -5 }}
                viewport={{ once: true, amount: 0.08 }}
                transition={{
                  duration: 0.22,
                  delay: idx * 0.04,
                  ease: UX_EASE,
                }}
                className={`group flex flex-col justify-between rounded-2xl border bg-gradient-to-br p-5 shadow-sm transition-[border-color,box-shadow] duration-200 hover:shadow-lg ${feat.cardBg} ${feat.borderCls}`}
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

      {/* 3B. QUYỀN LỢI TÀI KHOẢN PREMIUM VS SINH VIÊN THƯỜNG (chỉ hiển thị khi admin bật chế độ Premium) */}
      {premiumEnabled && (
        <section className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6 sm:pb-10">
          <PremiumBenefitsCard variant="public-home" />
        </section>
      )}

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
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={{ y: -4 }}
                viewport={{ once: true, amount: 0.08 }}
                transition={{
                  duration: 0.22,
                  delay: idx * 0.05,
                  ease: UX_EASE,
                }}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-[border-color,box-shadow] duration-200 hover:shadow-md"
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
    </main>
  );
}
