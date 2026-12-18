import {
  CLASS_CARD_PATTERNS,
  CLASS_CARD_THEME_PRESETS,
  PASTEL_CLASS_PALETTES,
  evaluateThemeSchedule,
  formatIsoToVnDatetimeLocal,
  parseVnDatetimeLocalToIso,
  type ClassCardPatternId,
  type ClassCardScheduleStatus,
  type ClassCardThemePresetId,
} from "./class-card-theme";

export type LeaderboardThemePresetId = ClassCardThemePresetId;
export type LeaderboardPatternId = ClassCardPatternId;

export {
  CLASS_CARD_PATTERNS as LEADERBOARD_PATTERNS,
  PASTEL_CLASS_PALETTES as LEADERBOARD_PASTEL_PALETTES,
  evaluateThemeSchedule,
  formatIsoToVnDatetimeLocal,
  parseVnDatetimeLocalToIso,
};

export interface LeaderboardThemeConfig {
  themeType: LeaderboardThemePresetId;
  pastelIndex: number;
  useGradient: boolean;
  pattern: LeaderboardPatternId;
  glowBorder: boolean;
  animatedEffects: boolean;
  customBannerLabel: string | null;
  startAt: string | null;
  endAt: string | null;
  updatedAt?: string | null;
}

export interface ResolvedLeaderboardTheme {
  config: LeaderboardThemeConfig;
  source: "admin" | "default";
  scheduleStatus: ClassCardScheduleStatus;
  revertedFromThemeType?: LeaderboardThemePresetId | null;
  effectiveEndsAt: string | null;
}

export const DEFAULT_LEADERBOARD_THEME: LeaderboardThemeConfig = {
  themeType: "normal",
  pastelIndex: 0,
  useGradient: true,
  pattern: "stars",
  glowBorder: true,
  animatedEffects: true,
  customBannerLabel: null,
  startAt: null,
  endAt: null,
  updatedAt: null,
};

export interface LeaderboardThemePresetMeta {
  id: LeaderboardThemePresetId;
  label: string;
  shortDesc: string;
  defaultBannerLabel: string;
  previewGradient: string;
  swatchColors: [string, string, string?];
  isDarkStage: boolean;
}

const LEADERBOARD_BANNER_LABELS: Record<LeaderboardThemePresetId, string> = {
  normal: "Bảng Phong Thần FBU · Tỏa sáng tri thức",
  tet: "Tết Nguyên Đán · Chúc mừng năm mới FBU",
  christmas: "Giáng sinh an lành · Bảng Phong Thần Noel",
  black_friday: "BLACK FRIDAY · VINH DANH RỰC RỠ",
  halloween: "Đêm hội Halloween · Bảng Phong Thần",
  mid_autumn: "Vui Tết Trung thu · Trăng rằm FBU",
  opening: "Chào năm học mới · Khai giảng rực rỡ",
  summer: "Mùa hè rực rỡ · Bứt phá cùng FBU",
  fbu_birthday: "Chúc mừng Sinh nhật Learn on FBU",
};

const LEADERBOARD_DESC_MAP: Record<LeaderboardThemePresetId, string> = {
  normal: "Nền khuôn viên sinh viên FBU tươi sáng, tùy chọn 12 màu pastel & sao lấp lánh",
  tet: "Nền đỏ vàng, hoa đào hoa mai, bánh chưng, lì xì & pháo hoa giấy rộn ràng",
  christmas: "Nền xanh đỏ Giáng sinh, cây thông 3D, tuyết rơi nhẹ, đèn nhấp nháy & hộp quà",
  black_friday: "Nền đen ánh vàng kim sang trọng, tia sét, đèn rọi sân khấu & viền phát sáng",
  halloween: "Nền tím cam huyền bí, trăng tròn, bí ngô phát sáng, đàn dơi & mạng nhện",
  mid_autumn: "Nền xanh đêm vàng trăng rằm, thỏ ngọc, lồng đèn treo & mây thu sao sáng",
  opening: "Nền xanh trắng học đường, sách mở, bút & cờ khai giảng năm học mới",
  summer: "Nền xanh biển nắng vàng, mặt trời rực rỡ, sóng biển & hải âu",
  fbu_birthday: "Nền hồng tím sinh nhật, bánh kem nến sáng, bóng bay & pháo giấy chúc mừng",
};

const DARK_STAGE_PRESETS = new Set<LeaderboardThemePresetId>([
  "black_friday",
  "halloween",
  "mid_autumn",
]);

export const LEADERBOARD_THEME_PRESETS: readonly LeaderboardThemePresetMeta[] =
  CLASS_CARD_THEME_PRESETS.map((p) => ({
    id: p.id,
    label: p.id === "normal" ? "Mặc định (Nền sinh viên)" : p.label,
    shortDesc: LEADERBOARD_DESC_MAP[p.id],
    defaultBannerLabel: LEADERBOARD_BANNER_LABELS[p.id],
    previewGradient: p.previewGradient,
    swatchColors: p.swatchColors,
    isDarkStage: DARK_STAGE_PRESETS.has(p.id),
  }));

const VALID_THEME_PRESETS = new Set<string>(
  LEADERBOARD_THEME_PRESETS.map((p) => p.id)
);
const VALID_PATTERNS = new Set<string>(CLASS_CARD_PATTERNS.map((p) => p.id));

function normalizeIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ts = Date.parse(trimmed);
  if (!Number.isFinite(ts)) return null;
  return new Date(ts).toISOString();
}

export function sanitizeLeaderboardThemeConfig(
  raw: unknown
): LeaderboardThemeConfig | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const themeType: LeaderboardThemePresetId =
    typeof obj.themeType === "string" && VALID_THEME_PRESETS.has(obj.themeType)
      ? (obj.themeType as LeaderboardThemePresetId)
      : "normal";

  const rawPastel =
    typeof obj.pastelIndex === "number"
      ? obj.pastelIndex
      : Number(obj.pastelIndex);
  const pastelIndex =
    Number.isFinite(rawPastel) &&
    rawPastel >= 0 &&
    rawPastel < PASTEL_CLASS_PALETTES.length
      ? Math.round(rawPastel)
      : DEFAULT_LEADERBOARD_THEME.pastelIndex;

  const useGradient =
    typeof obj.useGradient === "boolean" ? obj.useGradient : true;

  const pattern: LeaderboardPatternId =
    typeof obj.pattern === "string" && VALID_PATTERNS.has(obj.pattern)
      ? (obj.pattern as LeaderboardPatternId)
      : DEFAULT_LEADERBOARD_THEME.pattern;

  const glowBorder =
    typeof obj.glowBorder === "boolean" ? obj.glowBorder : true;
  const animatedEffects =
    typeof obj.animatedEffects === "boolean" ? obj.animatedEffects : true;

  const rawBanner =
    typeof obj.customBannerLabel === "string"
      ? obj.customBannerLabel.trim().slice(0, 60)
      : "";
  const customBannerLabel = rawBanner || null;

  const startAt = normalizeIsoTimestamp(obj.startAt);
  const endAt = normalizeIsoTimestamp(obj.endAt);
  const updatedAt = normalizeIsoTimestamp(obj.updatedAt);

  return {
    themeType,
    pastelIndex,
    useGradient,
    pattern,
    glowBorder,
    animatedEffects,
    customBannerLabel,
    startAt,
    endAt,
    updatedAt,
  };
}

export function resolveEffectiveLeaderboardTheme(params: {
  config?: LeaderboardThemeConfig | null;
  nowMs?: number;
}): ResolvedLeaderboardTheme {
  const nowMs = params.nowMs ?? Date.now();
  const cfg = sanitizeLeaderboardThemeConfig(params.config);
  if (!cfg) {
    return {
      config: { ...DEFAULT_LEADERBOARD_THEME },
      source: "default",
      scheduleStatus: "always",
      revertedFromThemeType: null,
      effectiveEndsAt: null,
    };
  }

  const scheduleStatus = evaluateThemeSchedule(
    {
      themeType: cfg.themeType,
      pastelIndex: cfg.pastelIndex,
      useGradient: cfg.useGradient,
      coverImageUrl: null,
      pattern: cfg.pattern,
      subjectIcon: "auto",
      startAt: cfg.startAt,
      endAt: cfg.endAt,
      updatedAt: cfg.updatedAt,
    },
    nowMs
  );

  if (scheduleStatus === "expired_reverted") {
    return {
      config: { ...DEFAULT_LEADERBOARD_THEME },
      source: "default",
      scheduleStatus: "expired_reverted",
      revertedFromThemeType: cfg.themeType,
      effectiveEndsAt: null,
    };
  }

  if (scheduleStatus === "upcoming") {
    return {
      config: { ...DEFAULT_LEADERBOARD_THEME },
      source: "default",
      scheduleStatus: "upcoming",
      revertedFromThemeType: null,
      effectiveEndsAt: null,
    };
  }

  return {
    config: cfg,
    source: "admin",
    scheduleStatus,
    revertedFromThemeType: null,
    effectiveEndsAt: cfg.endAt,
  };
}

export interface LeaderboardThemeVisualMeta {
  themeType: LeaderboardThemePresetId;
  stageClassName: string;
  outerBorderClassName: string;
  bannerClassName: string;
  bannerText: string;
  isDarkStage: boolean;
  podiumTrimClassRank1: string;
  podiumTrimClassRank2: string;
  podiumTrimClassRank3: string;
}

export function getLeaderboardThemeVisualMeta(
  config: LeaderboardThemeConfig
): LeaderboardThemeVisualMeta {
  const themeType = config.themeType;
  const safePastel =
    Number.isInteger(config.pastelIndex) &&
    config.pastelIndex >= 0 &&
    config.pastelIndex < PASTEL_CLASS_PALETTES.length
      ? config.pastelIndex
      : 0;

  const isDarkStage = DARK_STAGE_PRESETS.has(themeType);
  const bannerText =
    config.customBannerLabel?.trim() || LEADERBOARD_BANNER_LABELS[themeType];

  const outerBorderClassName = config.glowBorder
    ? `fbu-lb-glow-wrap fbu-lb-glow-${themeType}`
    : "fbu-lb-plain-wrap";

  const stageClassName = [
    "fbu-lb-stage",
    `fbu-lb-theme-${themeType}`,
    themeType === "normal" ? `fbu-lb-pastel-${safePastel}` : "",
    themeType === "normal" && config.useGradient ? "fbu-lb-gradient" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const bannerClassMap: Record<LeaderboardThemePresetId, string> = {
    normal:
      "border-blue-300/90 bg-white/95 text-blue-900 shadow-sm",
    tet: "border-amber-300 bg-gradient-to-r from-red-700 via-red-600 to-amber-600 text-amber-100 shadow-md",
    christmas:
      "border-emerald-200 bg-gradient-to-r from-emerald-700 via-green-700 to-red-600 text-white shadow-md",
    black_friday:
      "border-amber-400 bg-gradient-to-r from-slate-950 via-zinc-900 to-amber-950 text-amber-300 shadow-md",
    halloween:
      "border-orange-300 bg-gradient-to-r from-purple-900 via-violet-900 to-orange-600 text-orange-100 shadow-md",
    mid_autumn:
      "border-amber-300 bg-gradient-to-r from-blue-950 via-indigo-900 to-amber-600 text-amber-100 shadow-md",
    opening:
      "border-sky-300 bg-gradient-to-r from-sky-700 to-blue-600 text-white shadow-md",
    summer:
      "border-amber-200 bg-gradient-to-r from-sky-600 to-amber-500 text-white shadow-md",
    fbu_birthday:
      "border-pink-200 bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-md",
  };

  return {
    themeType,
    stageClassName,
    outerBorderClassName,
    bannerClassName: bannerClassMap[themeType],
    bannerText,
    isDarkStage,
    podiumTrimClassRank1: "fbu-lb-pedestal-1",
    podiumTrimClassRank2: "fbu-lb-pedestal-2",
    podiumTrimClassRank3: "fbu-lb-pedestal-3",
  };
}
