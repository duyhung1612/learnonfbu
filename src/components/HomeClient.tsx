"use client";

import Link from "next/link";
import type { Gender } from "@prisma/client";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Crown,
  Layers,
  Trophy,
  UploadCloud,
} from "lucide-react";
import type { PublicClassShowcaseItem } from "@/lib/class-materials";
import type { HomeActiveBatchSummary } from "@/lib/home-public-data";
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
    title: "Tạo đề đa định dạng",
    desc: "Hỗ trợ Word, PDF, PowerPoint, Excel; tự chia 5 phần chuẩn.",
    icon: UploadCloud,
    cardBg: "from-blue-50 via-white to-sky-50/70",
    borderCls: "border-blue-200 hover:border-blue-400",
    iconBox: "bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-blue-200/80",
  },
  {
    title: "Chấm điểm tức thì",
    desc: "Tự chấm trắc nghiệm, bài đọc, nghe, nối cặp theo thang 10 điểm.",
    icon: CheckCircle2,
    cardBg: "from-emerald-50 via-white to-teal-50/70",
    borderCls: "border-emerald-200 hover:border-emerald-400",
    iconBox: "bg-gradient-to-br from-emerald-600 to-teal-500 text-white shadow-emerald-200/80",
  },
  {
    title: "Đủ 5 dạng bài tiếng Anh",
    desc: "Trắc nghiệm, tự luận, nghe, nối cặp xáo trộn và đọc hiểu trong cùng một đề.",
    icon: Layers,
    cardBg: "from-amber-50 via-white to-orange-50/70",
    borderCls: "border-amber-200 hover:border-amber-400",
    iconBox: "bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-amber-200/80",
  },
  {
    title: "Bảng Phong Thần",
    desc: "Tích điểm chăm, giữ chuỗi ngày học và xếp hạng Top 3 mỗi tháng.",
    icon: Trophy,
    cardBg: "from-indigo-50 via-white to-violet-50/70",
    borderCls: "border-indigo-200 hover:border-indigo-400",
    iconBox: "bg-gradient-to-br from-indigo-600 to-violet-500 text-white shadow-indigo-200/80",
  },
];

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "Giảng viên tạo đề & giao lớp",
    desc: "Tải file đề, gắn audio và mở cho lớp học phần.",
    accent: "text-blue-700 bg-blue-100 border-blue-200",
    dot: "bg-blue-600",
  },
  {
    num: "02",
    title: "Sinh viên ôn luyện & thi online",
    desc: "Ôn tập xem giải thích ngay hoặc thi tính giờ, tự lưu bài.",
    accent: "text-emerald-700 bg-emerald-100 border-emerald-200",
    dot: "bg-emerald-600",
  },
  {
    num: "03",
    title: "Xem điểm & xếp hạng",
    desc: "Chấm điểm tức thì, xuất bảng điểm và lên Bảng Phong Thần.",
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
    <div className="relative mx-auto w-full max-w-[490px] select-none">
      {/* Glow nền nhẹ bằng radial gradient (không tốn GPU blur filter) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 rounded-3xl bg-[radial-gradient(circle_at_30%_30%,rgba(56,189,248,0.22),rgba(251,191,36,0.18)_50%,transparent_75%)]"
      />

      <div className="relative rounded-3xl border border-white/25 bg-white/14 p-3.5 backdrop-blur-xs shadow-2xl sm:p-5">
        {/* Thẻ tiêu đề gọn (không lộ điểm số/lớp/MSSV) + link sang Bảng Phong Thần */}
        <Link
          href="/leaderboard"
          className="fbu-char-float mb-3.5 flex items-center justify-between gap-2 rounded-2xl border border-white/40 bg-white/95 px-3 py-2 text-slate-900 shadow-lg transition hover:bg-white sm:px-4 sm:py-2.5"
        >
          <span className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
              <Crown className="h-4 w-4" />
            </span>
            <span className="font-display whitespace-nowrap text-[13px] font-bold text-slate-900 sm:text-sm">
              Bảng Phong Thần FBU
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-bold text-blue-700 sm:text-xs">
            <span>Xem chi tiết</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </span>
        </Link>

        {/* Bục vinh danh Top 3 thật (chỉ hiển thị Hạng + Họ và tên + Nhân vật) */}
        <div className="rounded-2xl bg-gradient-to-br from-sky-50 via-white to-indigo-50 px-2.5 pt-4 pb-3 shadow-inner sm:px-4 sm:pt-5 sm:pb-3.5">
          <div className="grid grid-cols-3 items-end gap-2 sm:gap-3">
            {orderedPodium.map((slot) => {
              const isFirst = slot.rank === 1;
              const isSecond = slot.rank === 2;
              const stepHeight = isFirst
                ? "h-[92px] sm:h-[104px] bg-gradient-to-t from-amber-500 via-yellow-400 to-amber-300 border-t-2 border-amber-200 text-amber-950 rounded-t-2xl shadow-sm"
                : isSecond
                ? "h-[66px] sm:h-[74px] bg-gradient-to-t from-slate-400 via-slate-300 to-slate-200 border-t-2 border-slate-100 text-slate-900 rounded-t-xl shadow-xs"
                : "h-[50px] sm:h-[56px] bg-gradient-to-t from-orange-500 via-orange-400 to-orange-300 border-t-2 border-orange-200 text-white rounded-t-xl shadow-xs";
              const badgeCls = isFirst
                ? "bg-amber-600/95 text-white ring-1 ring-amber-200/70 shadow-sm px-2.5 py-1 text-[11px] sm:text-xs"
                : isSecond
                ? "bg-slate-600/95 text-white ring-1 ring-white/40 shadow-xs px-2 py-0.5 text-[11px]"
                : "bg-orange-600/95 text-white ring-1 ring-orange-200/50 shadow-xs px-2 py-0.5 text-[11px]";

              return (
                <div
                  key={slot.rank}
                  className="flex min-w-0 flex-col items-center text-center"
                >
                  <div className="mb-1 flex flex-col items-center justify-end">
                    {isFirst && (
                      <Crown
                        aria-hidden="true"
                        className="mb-0.5 h-5 w-5 fill-amber-400 text-amber-500 drop-shadow-xs"
                      />
                    )}
                    <div
                      className={`flex h-16 items-end justify-center ${
                        isFirst
                          ? "drop-shadow-[0_4px_10px_rgba(245,158,11,0.3)]"
                          : ""
                      }`}
                    >
                      <AvatarCharacter
                        gender={slot.gender}
                        equipped={slot.equippedCharacter}
                        size="sm"
                        isPremium={slot.isPremium}
                      />
                    </div>
                  </div>
                  <div
                    className="mb-2 flex min-h-[2.6rem] w-full items-end justify-center px-0.5 text-center text-[11px] font-bold leading-snug text-slate-900 sm:min-h-[2.75rem] sm:px-1 sm:text-xs"
                    title={slot.fullName}
                  >
                    <StyledUserName
                      name={slot.fullName}
                      effectKey={slot.equippedCharacter?.nameEffect}
                      isPremium={slot.isPremium}
                      showPremiumBadge={Boolean(slot.isPremium)}
                      badgeSize="xs"
                      className="justify-center text-center break-words [text-wrap:balance]"
                    />
                  </div>
                  <div
                    className={`fbu-pedestal flex w-full items-center justify-center rounded-b-sm font-black ${
                      isFirst ? "fbu-gold-shine" : ""
                    } ${stepHeight}`}
                  >
                    <span
                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full font-extrabold ${badgeCls}`}
                    >
                      {isFirst ? (
                        <Crown className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Trophy className="h-3 w-3 shrink-0" />
                      )}
                      {`Hạng ${slot.rank}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="h-1.5 w-full rounded-full bg-slate-200/80"
          />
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

        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[1.06fr_0.94fr] lg:gap-10">
          <div>
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl leading-[1.1]">
                Learn on{" "}
                <span className="fbu-text-shimmer bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-300 bg-clip-text text-transparent">
                  FBU
                </span>
              </h1>
              <div className="mt-2 h-1 w-24 rounded-full bg-gradient-to-r from-amber-400 to-emerald-400" />
            </div>

            <div className="mt-3.5">
              <p className="max-w-xl text-sm leading-relaxed text-blue-50 sm:text-[15px]">
                <strong className="font-semibold text-white">
                  Learn on FBU
                </strong>
                ,{" "}
                <strong className="font-semibold text-amber-200">
                  nền tảng ôn tiếng Anh dành cho sinh viên FBU
                </strong>
                , luyện tập đầy đủ trắc nghiệm, tự luận, nghe, nối và đọc, chấm
                điểm tức thì, xem đáp án và lời giải chi tiết.
              </p>
            </div>

            {liveStats && (
              <div className="mt-4 max-w-xl">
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
                      <div className="font-display text-lg font-extrabold tabular-nums text-white sm:text-xl">
                        {stat.value.toLocaleString("vi-VN")}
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
          </div>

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
      <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            Điểm nổi bật trên Learn on FBU
          </h2>
        </div>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {CORE_FEATURES.map((feat) => {
            const IconComp = feat.icon;
            return (
              <article
                key={feat.title}
                className={`group flex flex-col rounded-2xl border bg-gradient-to-br p-4 shadow-xs transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md ${feat.cardBg} ${feat.borderCls}`}
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl shadow-sm transition-transform duration-200 group-hover:scale-105 ${feat.iconBox}`}
                >
                  <IconComp className="h-4 w-4" />
                </div>

                <h3 className="mt-3 font-display text-sm font-bold leading-snug text-slate-900 sm:text-[15px]">
                  {feat.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {feat.desc}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3B. QUYỀN LỢI TÀI KHOẢN PREMIUM VS SINH VIÊN THƯỜNG (chỉ hiển thị khi admin bật chế độ Premium) */}
      {premiumEnabled && (
        <section className="mx-auto w-full max-w-7xl px-4 pb-6 sm:px-6 sm:pb-8">
          <PremiumBenefitsCard variant="public-home" />
        </section>
      )}

      {/* 3. QUY TRÌNH 3 BƯỚC RÕ RÀNG */}
      <section className="border-y border-slate-200/80 bg-gradient-to-r from-slate-100/80 via-blue-50/40 to-emerald-50/40 py-6 sm:py-8">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              Quy trình 3 bước
            </h2>
          </div>

          <div className="mt-4 grid gap-3.5 md:grid-cols-3">
            {WORKFLOW_STEPS.map((st) => (
              <div
                key={st.num}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${st.accent}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                    Bước {st.num}
                  </span>
                </div>
                <h3 className="mt-2.5 font-display text-sm font-bold text-slate-900 sm:text-[15px]">
                  {st.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {st.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
