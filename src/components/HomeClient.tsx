"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import type { ClassCardThemeConfig } from "@/lib/class-card-theme";
import type { HomeActiveBatchSummary } from "@/lib/home-public-data";
import { AvatarCharacter, StyledUserName } from "./AvatarCharacter";
import { StudentNickname } from "./StudentNickname";
import { PremiumBenefitsCard } from "./PremiumBenefitsCard";
import {
  HomeClassesSection,
  type HomeClassesSupportContact,
  type PrefillBuyerInfo,
} from "./HomeClassesSection";
import {
  NewYearHeroBadge,
  NewYearHeroFireworks,
  useNewYearCelebrationPhase,
} from "./NewYearHeroFireworks";
import { prefetchRouteOnce, scheduleIdlePrefetch } from "@/lib/route-prefetch";

export interface HeroTopThreeItem {
  rank: 1 | 2 | 3;
  fullName: string;
  nickname?: string | null;
  nicknameColor?: string | null;
  nicknameSparkle?: boolean;
  nicknameIcon?: string | null;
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
  onPrefetchLeaderboard,
}: {
  items: HeroTopThreeItem[];
  onPrefetchLeaderboard?: () => void;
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
          onMouseEnter={onPrefetchLeaderboard}
          onFocus={onPrefetchLeaderboard}
          className="fbu-char-float mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/40 bg-white/95 px-2.5 py-2 text-slate-900 shadow-lg transition hover:bg-white sm:px-4 sm:py-2.5"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
              <Crown className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
            <span className="font-display text-xs font-bold text-slate-900 sm:text-sm">
              Bảng Phong Thần FBU
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-bold text-blue-700 sm:text-xs">
            <span>Xem chi tiết</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </span>
        </Link>

        {/* Bục vinh danh Top 3 thật với nền khuôn viên sinh viên sáng đẹp */}
        <div
          data-testid="home-podium-stage"
          className="relative overflow-hidden rounded-2xl border border-sky-200/80 bg-gradient-to-b from-sky-100 via-blue-50 to-amber-50/90 px-2.5 pt-4 pb-3 shadow-inner sm:px-4 sm:pt-5 sm:pb-3.5"
        >
          {/* Nền khuôn viên đại học / sinh viên (SVG nhẹ, sắc nét, không rối chữ) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 480 280"
            preserveAspectRatio="xMidYMax slice"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <linearGradient id="fbu-campus-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#dbeafe" stopOpacity="0.95" />
                <stop offset="58%" stopColor="#eff6ff" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#fef3c7" stopOpacity="0.72" />
              </linearGradient>
              <radialGradient id="fbu-rank1-aura" cx="50%" cy="32%" r="42%">
                <stop offset="0%" stopColor="#fde68a" stopOpacity="0.85" />
                <stop offset="55%" stopColor="#fef08a" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#fef08a" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="fbu-hall-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.12" />
              </linearGradient>
            </defs>

            <rect width="480" height="280" fill="url(#fbu-campus-sky)" />
            <rect width="480" height="280" fill="url(#fbu-rank1-aura)" />

            {/* Mây nhẹ trên bầu trời */}
            <g fill="#ffffff" fillOpacity="0.78">
              <ellipse cx="78" cy="36" rx="34" ry="11" />
              <ellipse cx="98" cy="33" rx="22" ry="9" />
              <ellipse cx="402" cy="40" rx="36" ry="11" />
              <ellipse cx="380" cy="36" rx="20" ry="8" />
            </g>

            {/* Biểu tượng sinh viên tinh tế: mũ tốt nghiệp (trái) & sách mở (phải) */}
            <g
              transform="translate(26 20) rotate(-10)"
              fill="#2563eb"
              fillOpacity="0.18"
              stroke="#1d4ed8"
              strokeOpacity="0.24"
              strokeWidth="1.5"
            >
              <polygon points="18,4 36,12 18,20 0,12" />
              <path d="M8,16 V24 C8,27 28,27 28,24 V16" />
              <line x1="34" y1="13" x2="34" y2="25" />
            </g>
            <g
              transform="translate(416 20) rotate(8)"
              fill="#0284c7"
              fillOpacity="0.16"
              stroke="#0369a1"
              strokeOpacity="0.24"
              strokeWidth="1.5"
            >
              <path d="M2,8 C10,5 16,6 20,10 C24,6 30,5 38,8 V26 C30,23 24,24 20,28 C16,24 10,23 2,26 Z" />
              <line x1="20" y1="10" x2="20" y2="28" />
            </g>

            {/* Ngôi sao lấp lánh nhẹ quanh vị trí Quán quân */}
            <g fill="#f59e0b" fillOpacity="0.45">
              <path d="M240 16 L242 22 L248 24 L242 26 L240 32 L238 26 L232 24 L238 22 Z" />
              <path d="M182 32 L183.5 36 L187.5 37.5 L183.5 39 L182 43 L180.5 39 L176.5 37.5 L180.5 36 Z" />
              <path d="M298 30 L299.5 34 L303.5 35.5 L299.5 37 L298 41 L296.5 37 L292.5 35.5 L296.5 34 Z" />
            </g>

            {/* Hình bóng giảng đường đại học FBU phía chân trời */}
            <g fill="url(#fbu-hall-grad)">
              {/* Dãy nhà cánh trái & phải */}
              <rect x="28" y="158" width="118" height="82" rx="4" />
              <rect x="334" y="158" width="118" height="82" rx="4" />
              {/* Tòa nhà trung tâm có mái tam giác học thuật */}
              <polygon points="154,142 240,106 326,142" />
              <rect x="160" y="142" width="160" height="98" rx="4" />
            </g>
            {/* Ô cửa sổ & cột sảnh giảng đường */}
            <g fill="#ffffff" fillOpacity="0.48">
              <rect x="184" y="154" width="14" height="30" rx="2" />
              <rect x="210" y="154" width="14" height="30" rx="2" />
              <rect x="256" y="154" width="14" height="30" rx="2" />
              <rect x="282" y="154" width="14" height="30" rx="2" />
              <rect x="46" y="172" width="14" height="18" rx="2" />
              <rect x="70" y="172" width="14" height="18" rx="2" />
              <rect x="94" y="172" width="14" height="18" rx="2" />
              <rect x="372" y="172" width="14" height="18" rx="2" />
              <rect x="396" y="172" width="14" height="18" rx="2" />
              <rect x="420" y="172" width="14" height="18" rx="2" />
            </g>
            {/* Hàng cây xanh khuôn viên hai bên */}
            <g fill="#34d399" fillOpacity="0.28">
              <circle cx="22" cy="212" r="24" />
              <circle cx="48" cy="222" r="18" />
              <circle cx="458" cy="212" r="24" />
              <circle cx="432" cy="222" r="18" />
            </g>
            {/* Thảm sân trường cong dịu ở chân bục */}
            <path
              d="M0 242 Q240 226 480 242 L480 280 L0 280 Z"
              fill="#93c5fd"
              fillOpacity="0.2"
            />
          </svg>

          <div className="relative z-10 grid grid-cols-3 items-end gap-2 sm:gap-3">
            {orderedPodium.map((slot) => {
              const isFirst = slot.rank === 1;
              const isSecond = slot.rank === 2;
              const stepHeight = isFirst
                ? "h-[96px] sm:h-[108px] bg-gradient-to-t from-amber-500 via-yellow-400 to-amber-300 border-t-2 border-yellow-100 text-amber-950 rounded-t-2xl shadow-md"
                : isSecond
                ? "h-[68px] sm:h-[76px] bg-gradient-to-t from-slate-400 via-slate-300 to-slate-200 border-t-2 border-white text-slate-900 rounded-t-xl shadow-sm"
                : "h-[52px] sm:h-[58px] bg-gradient-to-t from-orange-500 via-orange-400 to-orange-300 border-t-2 border-orange-100 text-white rounded-t-xl shadow-sm";
              const badgeCls = isFirst
                ? "bg-amber-600/95 text-white ring-1 ring-amber-200/80 shadow-sm px-2 py-1 text-[10px] sm:px-2.5 sm:text-xs"
                : isSecond
                ? "bg-slate-600/95 text-white ring-1 ring-white/50 shadow-xs px-1.5 py-0.5 text-[10px] sm:px-2 sm:text-[11px]"
                : "bg-orange-600/95 text-white ring-1 ring-orange-200/60 shadow-xs px-1.5 py-0.5 text-[10px] sm:px-2 sm:text-[11px]";
              const avatarHaloCls = isFirst
                ? "bg-gradient-to-b from-amber-100/95 via-white/95 to-amber-50/90 ring-2 ring-amber-300/90 shadow-[0_6px_18px_rgba(245,158,11,0.34)]"
                : isSecond
                ? "bg-white/95 ring-2 ring-slate-300/90 shadow-[0_4px_12px_rgba(100,116,139,0.2)]"
                : "bg-orange-50/95 ring-2 ring-orange-300/85 shadow-[0_4px_12px_rgba(249,115,22,0.2)]";

              return (
                <div
                  key={slot.rank}
                  className="flex min-w-0 flex-col items-center text-center"
                >
                  <div className="mb-1.5 flex flex-col items-center justify-end">
                    {isFirst && (
                      <Crown
                        aria-hidden="true"
                        className="mb-0.5 h-6 w-6 fill-amber-400 text-amber-600 drop-shadow-xs"
                      />
                    )}
                    <div
                      className={`relative flex items-end justify-center rounded-full px-2 pt-1.5 pb-1 ${
                        isFirst ? "h-[74px] w-[74px]" : "h-[66px] w-[66px]"
                      } ${avatarHaloCls}`}
                    >
                      <div className={isFirst ? "scale-[1.06]" : ""}>
                        <AvatarCharacter
                          gender={slot.gender}
                          equipped={slot.equippedCharacter}
                          size="sm"
                          isPremium={slot.isPremium}
                        />
                      </div>
                    </div>
                  </div>
                  <div
                    className="fbu-hero-podium-nameplate mb-2 flex min-h-[2.65rem] w-full flex-col items-center justify-center gap-0.5 rounded-xl border border-white/85 bg-white/95 px-1 py-1 text-center text-[11px] font-bold leading-snug text-slate-900 shadow-2xs backdrop-blur-xs sm:min-h-[2.75rem] sm:px-1.5 sm:text-xs"
                    title={slot.nickname ? `${slot.fullName} · ${slot.nickname}` : slot.fullName}
                  >
                    <StyledUserName
                      name={slot.fullName}
                      effectKey={slot.equippedCharacter?.nameEffect}
                      isPremium={slot.isPremium}
                      showPremiumBadge={Boolean(slot.isPremium)}
                      badgeSize="xs"
                      className="justify-center text-center break-words [text-wrap:balance]"
                    />
                    {slot.nickname && (
                      <StudentNickname
                        nickname={slot.nickname}
                        nicknameColor={slot.nicknameColor}
                        nicknameSparkle={slot.nicknameSparkle}
                        nicknameIcon={slot.nicknameIcon}
                        isPremium={slot.isPremium}
                        compact
                        className="max-w-full"
                      />
                    )}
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
            className="relative z-10 h-1.5 w-full rounded-full bg-gradient-to-r from-slate-300/90 via-amber-300/80 to-orange-300/80"
          />
        </div>
      </div>
    </div>
  );
}

export function HomeClient({
  serverNowMs,
  targetHref,
  viewerRole = null,
  topThreeHero = [],
  liveStats,
  classes = [],
  activeBatch,
  globalCardTheme = null,
  enrolledClassIds = [],
  pendingClassIds = [],
  expiredClassIds = [],
  managedClassIds = [],
  prefillBuyer = null,
  premiumEnabled = false,
  supportContact,
}: {
  serverNowMs?: number;
  targetHref: string | null;
  viewerRole?: "ADMIN" | "TEACHER" | "STUDENT" | null;
  topThreeHero?: HeroTopThreeItem[];
  liveStats?: HomeLiveStats;
  classes?: PublicClassShowcaseItem[];
  activeBatch?: HomeActiveBatchSummary;
  globalCardTheme?: ClassCardThemeConfig | null;
  enrolledClassIds?: string[];
  pendingClassIds?: string[];
  expiredClassIds?: string[];
  managedClassIds?: string[];
  prefillBuyer?: PrefillBuyerInfo | null;
  premiumEnabled?: boolean;
  supportContact?: HomeClassesSupportContact;
}) {
  const router = useRouter();
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const newYearPhase = useNewYearCelebrationPhase(serverNowMs);
  const isNewYearActive = newYearPhase === "active";

  useEffect(() => {
    if (!targetHref) return;
    return scheduleIdlePrefetch(router, [targetHref], 220);
  }, [router, targetHref]);

  return (
    <main className="flex-1 overflow-x-hidden">
      {/* 1. HERO RỰC RỠ & MINH HỌA SINH ĐỘNG */}
      <section
        ref={heroSectionRef}
        data-testid="home-hero-section"
        className="relative overflow-hidden bg-gradient-to-br from-blue-900 via-blue-700 to-indigo-700 text-white"
      >
        {/* Điểm nhấn ánh sáng trang trí nhẹ (GPU-friendly radial gradient) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.22)_0%,transparent_70%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 h-88 w-88 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.18)_0%,transparent_70%)]"
        />
        <NewYearHeroFireworks
          active={isNewYearActive}
          heroRef={heroSectionRef}
        />

        <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[1.06fr_0.94fr] lg:gap-10">
          <div>
            <div>
              <NewYearHeroBadge active={isNewYearActive} />
              <h1 className="font-display text-3xl font-extrabold tracking-normal [word-spacing:0.08em] text-white sm:text-4xl lg:text-5xl leading-[1.1]">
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
                    {
                      label: "Sinh viên",
                      value: liveStats.studentCount,
                      hint: "Tài khoản sinh viên đang hoạt động (không tính tài khoản thử), đồng bộ với Bảng Phong Thần",
                    },
                    { label: "Giảng viên", value: liveStats.teacherCount, hint: undefined },
                    {
                      label: "Học phần",
                      value: liveStats.moduleCount ?? liveStats.examCount,
                      hint: undefined,
                    },
                    {
                      label: "Lượt đã nộp",
                      value: liveStats.submittedAttemptCount,
                      hint: undefined,
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      title={stat.hint}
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
                  onMouseEnter={() => prefetchRouteOnce(router, targetHref)}
                  onFocus={() => prefetchRouteOnce(router, targetHref)}
                  onTouchStart={() => prefetchRouteOnce(router, targetHref)}
                  className="ux-sheen-btn group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-950/20 hover:bg-amber-300 active:scale-[0.97] sm:w-auto"
                >
                  <BookOpenCheck className="h-4 w-4 shrink-0" />
                  <span>Vào khu vực làm việc của tôi</span>
                  <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              </div>
            )}
          </div>

          <div>
            <HeroTopThreePodium
              items={topThreeHero}
              onPrefetchLeaderboard={() => prefetchRouteOnce(router, "/leaderboard")}
            />
          </div>
        </div>
      </section>

      {/* 2. DANH SÁCH HỌC PHẦN ĐANG BÁN & LỚP HỌC PHẦN */}
      <HomeClassesSection
        classes={classes}
        activeBatch={activeBatch}
        globalCardTheme={globalCardTheme}
        newYearPhase={newYearPhase}
        enrolledClassIds={enrolledClassIds}
        pendingClassIds={pendingClassIds}
        expiredClassIds={expiredClassIds}
        managedClassIds={managedClassIds}
        viewerRole={viewerRole}
        prefillBuyer={prefillBuyer}
        supportContact={supportContact}
      />

      {/* 3. 4 THẺ TÍNH NĂNG CHÍNH — MỖI THẺ MỘT MÀU & ICON RIÊNG */}
      <section className="fbu-below-fold mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            Điểm nổi bật trên Learn on FBU
          </h2>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
          {CORE_FEATURES.map((feat) => {
            const IconComp = feat.icon;
            return (
              <article
                key={feat.title}
                className={`group flex h-full flex-col rounded-2xl border bg-gradient-to-br p-3.5 shadow-xs transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-4 ${feat.cardBg} ${feat.borderCls}`}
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
        <section className="fbu-below-fold mx-auto w-full max-w-7xl px-4 pb-6 sm:px-6 sm:pb-8">
          <PremiumBenefitsCard variant="public-home" />
        </section>
      )}

      {/* 3. QUY TRÌNH 3 BƯỚC RÕ RÀNG */}
      <section className="fbu-below-fold border-y border-slate-200/80 bg-gradient-to-r from-slate-100/80 via-blue-50/40 to-emerald-50/40 py-6 sm:py-8">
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
