"use client";

import { useId } from "react";
import type { Gender } from "@prisma/client";
import {
  AVATAR_ITEM_BY_KEY,
  AVATAR_PROFILE_BG_STYLES,
  PREMIUM_DEFAULT_PROFILE_BG,
  resolveEffectiveEquippedCharacter,
  type EquippedCharacter,
} from "@/lib/avatar-shop";
import {
  getLeaderboardThemeVisualMeta,
  type LeaderboardPatternId,
  type LeaderboardThemeConfig,
  type LeaderboardThemePresetId,
} from "@/lib/leaderboard-theme";
import { Christmas3DTreeSvg } from "./Christmas3DTreeSvg";

export interface LeaderboardGearEntry {
  slot: "hat" | "hair" | "face" | "outfit" | "pet" | "shoes" | "frame" | "profileBg";
  shortLabel: string;
  itemName: string;
  emoji: string;
  isCustomized: boolean;
}

export function resolveLeaderboardGearSummary(params: {
  equipped?: Partial<EquippedCharacter> | Record<string, string> | null;
  gender?: Gender | "MALE" | "FEMALE";
  isPremium?: boolean;
}): {
  equipped: EquippedCharacter;
  profileBgMeta: { cardClass: string; isDark: boolean; decorEmoji?: string };
  gearChips: LeaderboardGearEntry[];
  petItemName: string | null;
  frameItemName: string | null;
  profileBgName: string;
} {
  const gender: Gender = params.gender === "FEMALE" ? "FEMALE" : "MALE";
  const allowPremium = Boolean(params.isPremium);
  const equipped = resolveEffectiveEquippedCharacter(params.equipped, gender, {
    allowPremiumItems: allowPremium,
  });

  const itemName = (key: string, fallback: string) =>
    AVATAR_ITEM_BY_KEY.get(key)?.name || fallback;

  const profileBgMeta =
    equipped.profileBg === "bg_none" && allowPremium
      ? PREMIUM_DEFAULT_PROFILE_BG
      : AVATAR_PROFILE_BG_STYLES[equipped.profileBg] || AVATAR_PROFILE_BG_STYLES.bg_none;

  const frameName =
    equipped.frame !== "frame_none"
      ? itemName(equipped.frame, "Khung avatar")
      : allowPremium
      ? "Khung Premium Hoàng Gia"
      : null;

  const petName =
    equipped.pet !== "pet_none" ? itemName(equipped.pet, "Thú cưng") : null;

  const profileBgLabel =
    equipped.profileBg === "bg_none" && allowPremium
      ? "Nền Hoàng Gia Premium"
      : itemName(equipped.profileBg, "Nền Thanh Lịch");

  const gearChips: LeaderboardGearEntry[] = [
    {
      slot: "hat",
      shortLabel: "Mũ",
      itemName:
        equipped.hat === "hat_none" ? "Không đội" : itemName(equipped.hat, "Mũ"),
      emoji: "🎩",
      isCustomized: equipped.hat !== "hat_none",
    },
    {
      slot: "hair",
      shortLabel: "Tóc",
      itemName: itemName(equipped.hair, "Tóc mặc định"),
      emoji: "💇",
      isCustomized:
        equipped.hair !== "hair_short" && equipped.hair !== "hair_long",
    },
    {
      slot: "face",
      shortLabel: "Kính/Mặt",
      itemName: itemName(equipped.face, "Mặt Cười Tươi"),
      emoji: "👓",
      isCustomized: equipped.face !== "face_smile",
    },
    {
      slot: "outfit",
      shortLabel: "Áo",
      itemName: itemName(equipped.outfit, "Đồng Phục FBU"),
      emoji: "👕",
      isCustomized: equipped.outfit !== "outfit_fbu",
    },
    {
      slot: "pet",
      shortLabel: "Thú cưng",
      itemName: petName || "Chưa chọn",
      emoji: "🐾",
      isCustomized: Boolean(petName),
    },
    {
      slot: "profileBg",
      shortLabel: "Đồ cá nhân",
      itemName: profileBgLabel,
      emoji: "🌄",
      isCustomized: equipped.profileBg !== "bg_none" || allowPremium,
    },
  ];

  return {
    equipped,
    profileBgMeta,
    gearChips,
    petItemName: petName,
    frameItemName: frameName,
    profileBgName: profileBgLabel,
  };
}

export function formatScoreVi(val: number): string {
  return val.toLocaleString("vi-VN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function formatLeaderboardScoreParts(val: number): {
  valueText: string;
  unitText: string;
  isException999: boolean;
} {
  const isException999 = val > 10;
  return {
    valueText: formatScoreVi(val),
    unitText: isException999 ? "điểm" : "/ 10",
    isException999,
  };
}

const STAGE_PARTICLE_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function StagePatternOverlay({
  pattern,
  uid,
  isDarkStage,
}: {
  pattern: LeaderboardPatternId;
  uid: string;
  isDarkStage: boolean;
}) {
  if (pattern === "none") return null;

  const strokeColor = isDarkStage ? "rgba(255,255,255,0.12)" : "rgba(30,64,175,0.09)";

  return (
    <svg
      aria-hidden="true"
      data-testid="leaderboard-stage-pattern"
      data-pattern={pattern}
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <defs>
        {pattern === "dots" && (
          <pattern id={`lb-pat-dots-${uid}`} width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="1.5" fill={strokeColor} />
          </pattern>
        )}
        {pattern === "grid" && (
          <pattern id={`lb-pat-grid-${uid}`} width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke={strokeColor} strokeWidth="1" />
          </pattern>
        )}
        {pattern === "waves" && (
          <pattern id={`lb-pat-waves-${uid}`} width="48" height="20" patternUnits="userSpaceOnUse">
            <path
              d="M0 10 Q 12 3 24 10 T 48 10"
              fill="none"
              stroke={strokeColor}
              strokeWidth="1.25"
            />
          </pattern>
        )}
        {pattern === "diagonal" && (
          <pattern
            id={`lb-pat-diag-${uid}`}
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <line x1="0" y1="0" x2="0" y2="16" stroke={strokeColor} strokeWidth="1.4" />
          </pattern>
        )}
        {pattern === "stars" && (
          <pattern id={`lb-pat-stars-${uid}`} width="36" height="36" patternUnits="userSpaceOnUse">
            <path
              d="M18 6 L20 13 L27 15 L20 17 L18 24 L16 17 L9 15 L16 13 Z"
              fill={strokeColor}
            />
          </pattern>
        )}
      </defs>
      <rect
        width="100%"
        height="100%"
        fill={`url(#lb-pat-${pattern === "diagonal" ? "diag" : pattern}-${uid})`}
      />
    </svg>
  );
}

function BlossomCluster({
  cx,
  cy,
  scale = 1,
  variant = "peach",
}: {
  cx: number;
  cy: number;
  scale?: number;
  variant?: "peach" | "apricot";
}) {
  const outer = variant === "peach" ? "#fb7185" : "#facc15";
  const inner = variant === "peach" ? "#fecdd3" : "#fef08a";
  const stamen = variant === "peach" ? "#fde047" : "#dc2626";
  const r = 10 * scale;
  const dist = 8.5 * scale;
  return (
    <g transform={`translate(${cx} ${cy})`}>
      {[0, 72, 144, 216, 288].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        return (
          <circle
            key={deg}
            cx={Math.cos(rad) * dist}
            cy={Math.sin(rad) * dist}
            r={r}
            fill={outer}
            opacity="0.92"
          />
        );
      })}
      <circle cx="0" cy="0" r={r * 0.65} fill={inner} />
      <circle cx="0" cy="0" r={r * 0.35} fill={stamen} />
    </g>
  );
}

function StudentCampusHorizonSvg({ uid }: { uid: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1120 380"
      preserveAspectRatio="xMidYMax slice"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <defs>
        <radialGradient id={`lb-sun-aura-${uid}`} cx="50%" cy="18%" r="58%">
          <stop offset="0%" stopColor="#fde047" stopOpacity="0.72" />
          <stop offset="48%" stopColor="#7dd3fc" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`lb-campus-hall-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#2563eb" stopOpacity="0.14" />
        </linearGradient>
      </defs>

      <rect width="1120" height="380" fill={`url(#lb-sun-aura-${uid})`} />

      {/* Mây trắng bồng bềnh & ánh nắng trên bầu trời khuôn viên */}
      <g fill="#ffffff" fillOpacity="0.86">
        <ellipse cx="135" cy="52" rx="58" ry="17" />
        <ellipse cx="172" cy="45" rx="34" ry="12" />
        <ellipse cx="975" cy="56" rx="62" ry="18" />
        <ellipse cx="936" cy="49" rx="34" ry="12" />
        <ellipse cx="388" cy="42" rx="44" ry="13" />
        <ellipse cx="732" cy="42" rx="44" ry="13" />
      </g>

      {/* Huy hiệu tri thức nổi ở hai góc trên & giữa các khe bục */}
      <g
        transform="translate(26 62) rotate(-10)"
        fill="#1d4ed8"
        fillOpacity="0.22"
        stroke="#1d4ed8"
        strokeOpacity="0.38"
        strokeWidth="2"
      >
        <polygon points="28,6 56,18 28,30 0,18" />
        <path d="M12,24 V36 C12,41 44,41 44,36 V24" />
        <line x1="52" y1="19" x2="52" y2="39" />
      </g>

      <g
        transform="translate(1030 62) rotate(10)"
        fill="#0284c7"
        fillOpacity="0.22"
        stroke="#0369a1"
        strokeOpacity="0.38"
        strokeWidth="2"
      >
        <path d="M4,12 C16,7 26,9 32,15 C38,9 48,7 60,12 V42 C48,37 38,39 32,45 C26,39 16,37 4,42 Z" />
        <line x1="32" y1="15" x2="32" y2="45" />
      </g>

      {/* Sao vàng quanh khu vực Hạng 1 & hai khe bục */}
      <g fill="#f59e0b" fillOpacity="0.65">
        <path d="M560 18 L565 29 L576 33 L565 37 L560 48 L555 37 L544 33 L555 29 Z" />
        <path d="M362 66 L366 74 L374 77 L366 80 L362 88 L358 80 L350 77 L358 74 Z" />
        <path d="M758 66 L762 74 L770 77 L762 80 L758 88 L754 80 L746 77 L754 74 Z" />
      </g>

      {/* Quần thể Giảng đường Đại học FBU nâng cao để luôn lộ mái & cửa sổ phía trên */}
      <g fill={`url(#lb-campus-hall-${uid})`}>
        {/* Hai dãy nhà cánh cao rõ ở rìa trái/phải */}
        <rect x="34" y="138" width="236" height="196" rx="10" />
        <rect x="850" y="138" width="236" height="196" rx="10" />
        {/* Mái nhọn & giảng đường trung tâm */}
        <polygon points="334,116 560,48 786,116" />
        <rect x="352" y="116" width="416" height="218" rx="10" />
      </g>

      {/* Cửa sổ giảng đường sáng ấm */}
      <g fill="#ffffff" fillOpacity="0.68">
        <rect x="368" y="128" width="24" height="36" rx="4" />
        <rect x="728" y="128" width="24" height="36" rx="4" />

        <rect x="52" y="156" width="22" height="28" rx="4" />
        <rect x="88" y="156" width="22" height="28" rx="4" />
        <rect x="124" y="156" width="22" height="28" rx="4" />

        <rect x="974" y="156" width="22" height="28" rx="4" />
        <rect x="1010" y="156" width="22" height="28" rx="4" />
        <rect x="1046" y="156" width="22" height="28" rx="4" />
      </g>

      {/* Hàng cây xanh khuôn viên hai bên sân */}
      <g fill="#10b981" fillOpacity="0.32">
        <circle cx="28" cy="272" r="44" />
        <circle cx="76" cy="296" r="32" />
        <circle cx="1092" cy="272" r="44" />
        <circle cx="1044" cy="296" r="32" />
      </g>

      {/* Thảm cỏ & sân lễ vinh danh phía dưới bục */}
      <path
        d="M0 326 Q560 300 1120 326 L1120 380 L0 380 Z"
        fill="#2563eb"
        fillOpacity="0.18"
      />
    </svg>
  );
}

function SeasonalLeaderboardArtSvg({
  themeType,
  uid,
  reducedMotion,
}: {
  themeType: LeaderboardThemePresetId;
  uid: string;
  reducedMotion: boolean;
}) {
  if (themeType === "normal") {
    return <StudentCampusHorizonSvg uid={uid} />;
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1120 380"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {themeType === "tet" && (
        <g>
          <circle cx="120" cy="86" r="110" fill="#facc15" opacity="0.18" />
          <circle cx="1000" cy="96" r="120" fill="#fde047" opacity="0.16" />
          {/* Cành đào & hoa mai hai bên sân khấu */}
          <path
            d="M 0 58 C 95 72, 170 112, 260 96 C 310 86, 355 54, 412 68"
            fill="none"
            stroke="#451a03"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M 1120 48 C 1010 74, 930 118, 845 92 C 795 78, 750 56, 705 70"
            fill="none"
            stroke="#451a03"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <BlossomCluster cx={68} cy={66} scale={1.35} variant="peach" />
          <BlossomCluster cx={175} cy={98} scale={1.2} variant="apricot" />
          <BlossomCluster cx={275} cy={90} scale={1.1} variant="peach" />
          <BlossomCluster cx={392} cy={64} scale={0.95} variant="apricot" />
          <BlossomCluster cx={1048} cy={64} scale={1.4} variant="peach" />
          <BlossomCluster cx={935} cy={98} scale={1.25} variant="apricot" />
          <BlossomCluster cx={832} cy={88} scale={1.1} variant="peach" />
          <BlossomCluster cx={720} cy={68} scale={0.92} variant="apricot" />
          {/* Lồng đèn đỏ & bao lì xì dưới góc */}
          <g transform="translate(36 266) rotate(-10)">
            <rect width="46" height="62" rx="7" fill="#b91c1c" stroke="#facc15" strokeWidth="2.5" />
            <path d="M 0 18 L 23 32 L 46 18" fill="none" stroke="#facc15" strokeWidth="2.2" />
            <circle cx="23" cy="42" r="9" fill="#facc15" />
          </g>
          <g transform="translate(1018 272) rotate(8)">
            <rect width="54" height="52" rx="7" fill="#15803d" stroke="#14532d" strokeWidth="2.5" />
            <line x1="27" y1="0" x2="27" y2="52" stroke="#fef08a" strokeWidth="3" />
            <line x1="0" y1="26" x2="54" y2="26" stroke="#fef08a" strokeWidth="3" />
          </g>
        </g>
      )}

      {themeType === "christmas" && (
        <g>
          {/* Dây đèn màu Giáng sinh */}
          <path
            d="M 0 24 Q 280 56 560 22 T 1120 26"
            fill="none"
            stroke="rgba(254, 240, 138, 0.55)"
            strokeWidth="2.5"
          />
          {[80, 190, 310, 440, 560, 680, 810, 930, 1040].map((lx, idx) => (
            <circle
              key={lx}
              cx={lx}
              cy={idx % 2 === 0 ? 34 : 26}
              r="6"
              fill={idx % 3 === 0 ? "#fde047" : idx % 3 === 1 ? "#ef4444" : "#38bdf8"}
              className={
                reducedMotion
                  ? undefined
                  : `${
                      idx % 3 === 0
                        ? "fbu-tree-bulb-gold"
                        : idx % 3 === 1
                        ? "fbu-tree-bulb-red"
                        : "fbu-tree-bulb-blue"
                    } fbu-tree-bulb-delay-${(idx % 3) as 0 | 1 | 2}`
              }
            />
          ))}
          {/* Đồi tuyết dưới chân bục */}
          <path
            d="M 0 326 Q 280 296 560 324 T 1120 318 L 1120 380 L 0 380 Z"
            fill="rgba(255, 255, 255, 0.25)"
          />
        </g>
      )}

      {themeType === "black_friday" && (
        <g>
          {/* Luồng spotlight VIP sân khấu */}
          <polygon points="180,0 380,0 520,380 40,380" fill="#facc15" opacity="0.1" />
          <polygon points="740,0 940,0 1080,380 600,380" fill="#fde047" opacity="0.1" />
          <circle cx="560" cy="140" r="180" fill="#f59e0b" opacity="0.14" />
          {/* Tia sét vàng kim hai bên */}
          <polygon
            points="92,48 48,136 86,136 58,218 134,116 94,116"
            fill="#facc15"
            opacity="0.72"
          />
          <polygon
            points="1028,48 984,136 1022,136 994,218 1070,116 1030,116"
            fill="#facc15"
            opacity="0.72"
          />
        </g>
      )}

      {themeType === "halloween" && (
        <g>
          {/* Trăng cam tròn lớn */}
          <circle cx="965" cy="96" r="76" fill="#fb923c" opacity="0.28" />
          <circle cx="965" cy="96" r="56" fill="#fed7aa" opacity="0.88" />
          {/* Mạng nhện góc trên trái */}
          <g stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" fill="none">
            <line x1="0" y1="0" x2="145" y2="52" />
            <line x1="0" y1="0" x2="110" y2="112" />
            <line x1="0" y1="0" x2="48" y2="146" />
            <path d="M 48 18 Q 38 42 18 48" />
            <path d="M 98 35 Q 78 82 32 98" />
          </g>
          {/* Đàn dơi */}
          <g fill="#0f172a" opacity="0.85">
            <path d="M 220 74 Q 238 54 254 72 Q 270 54 288 74 Q 266 79 254 91 Q 242 79 220 74 Z" />
            <path d="M 790 62 Q 804 46 818 60 Q 832 46 846 62 Q 828 66 818 76 Q 808 66 790 62 Z" />
          </g>
          {/* Bí ngô phát sáng */}
          <g transform="translate(34 258)">
            <rect x="38" y="0" width="9" height="15" rx="3" fill="#22c55e" />
            <ellipse cx="42" cy="46" rx="38" ry="32" fill="#ea580c" stroke="#fdba74" strokeWidth="2" />
            <ellipse cx="42" cy="46" rx="22" ry="32" fill="#f97316" />
            <polygon points="24,35 35,41 22,45" fill="#fef08a" />
            <polygon points="60,35 49,41 62,45" fill="#fef08a" />
            <path d="M 24 58 Q 42 70 60 58" fill="none" stroke="#fef08a" strokeWidth="3.5" strokeLinecap="round" />
          </g>
        </g>
      )}

      {themeType === "mid_autumn" && (
        <g>
          {/* Trăng rằm vàng & thỏ ngọc */}
          <circle cx="935" cy="96" r="88" fill="#fbbf24" opacity="0.16" />
          <circle cx="935" cy="96" r="56" fill="#fef08a" opacity="0.92" />
          <path
            d="M 920 118 C 922 100 934 94 945 101 C 945 84 953 79 956 89 C 956 102 948 118 934 120 Z"
            fill="#d97706"
            opacity="0.48"
          />
          {/* Lồng đèn treo hai bên */}
          <g transform="translate(64 0)">
            <line x1="24" y1="0" x2="24" y2="38" stroke="#fde047" strokeWidth="2.4" />
            <ellipse cx="24" cy="70" rx="24" ry="29" fill="#dc2626" stroke="#facc15" strokeWidth="2.4" />
            <line x1="24" y1="99" x2="24" y2="132" stroke="#fde047" strokeWidth="2.2" />
          </g>
          <g transform="translate(1018 0)">
            <line x1="24" y1="0" x2="24" y2="44" stroke="#fde047" strokeWidth="2.4" />
            <ellipse cx="24" cy="76" rx="24" ry="29" fill="#f59e0b" stroke="#fef08a" strokeWidth="2.4" />
            <line x1="24" y1="105" x2="24" y2="140" stroke="#fde047" strokeWidth="2.2" />
          </g>
          <path
            d="M 0 326 Q 280 296 560 326 T 1120 318 L 1120 380 L 0 380 Z"
            fill="rgba(251, 191, 36, 0.16)"
          />
        </g>
      )}

      {themeType === "opening" && (
        <g>
          <StudentCampusHorizonSvg uid={uid} />
          {/* Cờ khai giảng nhiều màu */}
          <path d="M 0 18 Q 280 62 560 22 T 1120 18" fill="none" stroke="#0284c7" strokeWidth="2" opacity="0.4" />
          {[90, 170, 250, 870, 950, 1030].map((fx, i) => (
            <polygon
              key={fx}
              points={`${fx},28 ${fx + 28},28 ${fx + 14},54`}
              fill={i % 3 === 0 ? "#ef4444" : i % 3 === 1 ? "#facc15" : "#0ea5e9"}
              opacity="0.72"
            />
          ))}
        </g>
      )}

      {themeType === "summer" && (
        <g>
          <circle cx="965" cy="78" r="52" fill="#facc15" opacity="0.88" />
          <circle cx="965" cy="78" r="82" fill="#fde047" opacity="0.28" />
          <path
            d="M 0 314 Q 160 282 320 314 T 640 314 T 960 314 T 1120 306 L 1120 380 L 0 380 Z"
            fill="#0ea5e9"
            opacity="0.22"
          />
          <path
            d="M 0 338 Q 160 312 320 338 T 640 338 T 960 338 T 1120 332 L 1120 380 L 0 380 Z"
            fill="#0284c7"
            opacity="0.25"
          />
        </g>
      )}

      {themeType === "fbu_birthday" && (
        <g>
          {/* Bóng bay & bánh sinh nhật nhẹ góc */}
          <g opacity="0.85">
            <ellipse cx="78" cy="88" rx="24" ry="31" fill="#ec4899" />
            <ellipse cx="122" cy="68" rx="22" ry="29" fill="#8b5cf6" />
            <path d="M 78 119 Q 72 162 84 198" stroke="#be185d" strokeWidth="2" fill="none" />
            <path d="M 122 97 Q 128 152 114 192" stroke="#6d28d9" strokeWidth="2" fill="none" />
            <ellipse cx="998" cy="74" rx="24" ry="31" fill="#f43f5e" />
            <ellipse cx="1044" cy="96" rx="22" ry="29" fill="#facc15" />
            <path d="M 998 105 Q 992 156 1006 196" stroke="#be185d" strokeWidth="2" fill="none" />
            <path d="M 1044 125 Q 1048 164 1036 202" stroke="#d97706" strokeWidth="2" fill="none" />
          </g>
        </g>
      )}
    </svg>
  );
}

export function LeaderboardStageWrapper({
  config,
  bannerBadgeSlot,
  headerRightSlot,
  reducedMotion = false,
  compactPreview = false,
  children,
}: {
  config: LeaderboardThemeConfig;
  bannerBadgeSlot?: React.ReactNode;
  headerRightSlot?: React.ReactNode;
  reducedMotion?: boolean;
  compactPreview?: boolean;
  children: React.ReactNode;
}) {
  const uid = useId().replace(/:/g, "");
  const visual = getLeaderboardThemeVisualMeta(config);
  const showParticles =
    config.animatedEffects &&
    !reducedMotion &&
    (visual.themeType === "christmas" ||
      visual.themeType === "tet" ||
      visual.themeType === "fbu_birthday");
  const isSnow = visual.themeType === "christmas";
  const particleVariantCls =
    visual.themeType === "tet" ? "fbu-pt-tet" : "fbu-pt-birthday";

  return (
    <div
      data-testid="leaderboard-podium-glow-frame"
      data-lb-theme={visual.themeType}
      data-lb-glow={config.glowBorder ? "true" : "false"}
      className={visual.outerBorderClassName}
    >
      <div
        data-testid="leaderboard-podium-stage"
        className={`${visual.stageClassName} ${
          compactPreview ? "px-3 py-4 sm:px-4 sm:py-5" : "px-3.5 py-5 sm:px-6 sm:py-6"
        }`}
      >
        {/* Nền ẩn bên dưới theo theme (mặc định là nền sinh viên đại học FBU, không bao giờ trơn) */}
        <SeasonalLeaderboardArtSvg
          themeType={visual.themeType}
          uid={uid}
          reducedMotion={reducedMotion || !config.animatedEffects}
        />

        {/* Lớp họa tiết SVG Admin chọn */}
        <StagePatternOverlay
          pattern={config.pattern}
          uid={uid}
          isDarkStage={visual.isDarkStage}
        />

        {/* Cây thông 3D trang trí nổi bật hai góc & không che thẻ (ẩn trên màn nhỏ để chữ luôn thoáng) */}
        {visual.themeType === "christmas" && !compactPreview && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-11 left-2 z-20 hidden h-32 w-28 drop-shadow-lg lg:block"
            >
              <Christmas3DTreeSvg
                reducedMotion={reducedMotion || !config.animatedEffects}
              />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-11 right-2 z-20 hidden h-32 w-28 drop-shadow-lg lg:block"
            >
              <Christmas3DTreeSvg
                reducedMotion={reducedMotion || !config.animatedEffects}
              />
            </div>
          </>
        )}

        {/* Hạt tuyết / pháo giấy lễ hội chỉ nằm trong sân khấu Bảng Phong Thần */}
        {showParticles && (
          <div
            aria-hidden="true"
            data-testid="leaderboard-stage-particles"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
          >
            {(compactPreview
              ? STAGE_PARTICLE_INDICES.slice(0, 5)
              : STAGE_PARTICLE_INDICES
            ).map((idx) =>
              isSnow ? (
                <span
                  key={idx}
                  className={`fbu-card-snow fbu-card-particle-base fbu-pt-snow-shape fbu-pt-${idx} select-none leading-none`}
                >
                  ❄
                </span>
              ) : (
                <span
                  key={idx}
                  className={`fbu-card-confetti fbu-card-particle-base fbu-pt-confetti-shape ${particleVariantCls} fbu-pt-${idx}`}
                />
              )
            )}
          </div>
        )}

        {/* Dải nhãn trên cùng của Sân khấu Bảng Phong Thần */}
        <div className="relative z-10 mb-4 flex flex-wrap items-center justify-between gap-2">
          <div
            data-testid="leaderboard-stage-banner-label"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-extrabold ${visual.bannerClassName}`}
          >
            {bannerBadgeSlot}
            <span>{visual.bannerText}</span>
          </div>
          {headerRightSlot && (
            <div className="flex flex-wrap items-center gap-2">
              {headerRightSlot}
            </div>
          )}
        </div>

        {/* Nội dung Top 3 bục vinh danh */}
        <div className="relative z-10">{children}</div>
      </div>
    </div>
  );
}
