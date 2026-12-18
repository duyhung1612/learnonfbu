export type ClassCardThemePresetId =
  | "normal"
  | "tet"
  | "christmas"
  | "black_friday"
  | "halloween"
  | "mid_autumn"
  | "opening"
  | "summer"
  | "fbu_birthday";

export type ClassCardPatternId =
  | "none"
  | "dots"
  | "grid"
  | "waves"
  | "diagonal"
  | "stars";

export type ClassCardSubjectIconId =
  | "auto"
  | "book"
  | "headphones"
  | "pen"
  | "sparkles"
  | "graduation"
  | "flask"
  | "globe";

export interface ClassCardThemeConfig {
  themeType: ClassCardThemePresetId;
  pastelIndex: number;
  useGradient: boolean;
  coverImageUrl: string | null;
  pattern: ClassCardPatternId;
  subjectIcon: ClassCardSubjectIconId;
  startAt: string | null;
  endAt: string | null;
  updatedAt?: string | null;
}

export type ClassCardScheduleStatus =
  | "always"
  | "active_scheduled"
  | "upcoming"
  | "expired_reverted";

export interface ResolvedClassCardTheme {
  config: ClassCardThemeConfig;
  source: "class" | "global" | "default";
  scheduleStatus: ClassCardScheduleStatus;
  revertedFromThemeType?: ClassCardThemePresetId | null;
  effectiveEndsAt: string | null;
}

export interface ClassCardPastelPalette {
  index: number;
  id: string;
  name: string;
  swatchHex: string;
  bgSolid: string;
  bgGradient: string;
  border: string;
  hoverBorder: string;
  accentHex: string;
  titleColor: string;
  mutedText: string;
  codeBg: string;
  codeText: string;
  codeBorder: string;
  freeBadgeBg: string;
  freeBadgeBorder: string;
  freeBadgeText: string;
  paidBadgeBg: string;
  paidBadgeBorder: string;
  paidBadgeText: string;
  examBadgeBg: string;
  examBadgeBorder: string;
  examBadgeText: string;
  primaryFreeBtnBg: string;
  primaryFreeBtnText: string;
  primaryPaidBtnBg: string;
  primaryPaidBtnText: string;
  secondaryBtnBg: string;
  secondaryBtnBorder: string;
  secondaryBtnText: string;
  dividerColor: string;
  glowColor: string;
  cardShadow: string;
}

export const PASTEL_CLASS_PALETTES: readonly ClassCardPastelPalette[] = [
  {
    index: 0,
    id: "sky",
    name: "Xanh biển nhẹ",
    swatchHex: "#dbeafe",
    bgSolid: "#f4f9ff",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #eff6ff 55%, #e0f2fe 100%)",
    border: "#bfdbfe",
    hoverBorder: "#3b82f6",
    accentHex: "#1d4ed8",
    titleColor: "#0f172a",
    mutedText: "#475569",
    codeBg: "#eff6ff",
    codeText: "#1e40af",
    codeBorder: "#bfdbfe",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fffbeb",
    paidBadgeBorder: "#fde68a",
    paidBadgeText: "#92400e",
    examBadgeBg: "#e0edff",
    examBadgeBorder: "#bfdbfe",
    examBadgeText: "#1e40af",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#1d4ed8",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#cbd5e1",
    secondaryBtnText: "#1e293b",
    dividerColor: "rgba(148, 163, 184, 0.25)",
    glowColor: "rgba(59, 130, 246, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(29, 78, 216, 0.28)",
  },
  {
    index: 1,
    id: "mint",
    name: "Bạc hà dịu",
    swatchHex: "#d1fae5",
    bgSolid: "#f2fcf7",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #ecfdf5 55%, #dcfce7 100%)",
    border: "#a7f3d0",
    hoverBorder: "#10b981",
    accentHex: "#047857",
    titleColor: "#064e3b",
    mutedText: "#065f46",
    codeBg: "#ecfdf5",
    codeText: "#047857",
    codeBorder: "#a7f3d0",
    freeBadgeBg: "#dcfce7",
    freeBadgeBorder: "#86efac",
    freeBadgeText: "#166534",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#d1fae5",
    examBadgeBorder: "#6ee7b7",
    examBadgeText: "#065f46",
    primaryFreeBtnBg: "#047857",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#0f766e",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#6ee7b7",
    secondaryBtnText: "#064e3b",
    dividerColor: "rgba(16, 185, 129, 0.22)",
    glowColor: "rgba(16, 185, 129, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(4, 120, 87, 0.26)",
  },
  {
    index: 2,
    id: "lavender",
    name: "Oải hương",
    swatchHex: "#ede9fe",
    bgSolid: "#f7f5ff",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #f5f3ff 52%, #ede9fe 100%)",
    border: "#ddd6fe",
    hoverBorder: "#8b5cf6",
    accentHex: "#6d28d9",
    titleColor: "#1e1b4b",
    mutedText: "#4c1d95",
    codeBg: "#f5f3ff",
    codeText: "#5b21b6",
    codeBorder: "#ddd6fe",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#ede9fe",
    examBadgeBorder: "#c4b5fd",
    examBadgeText: "#5b21b6",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#6d28d9",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#c4b5fd",
    secondaryBtnText: "#3b0764",
    dividerColor: "rgba(139, 92, 246, 0.22)",
    glowColor: "rgba(139, 92, 246, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(109, 40, 217, 0.26)",
  },
  {
    index: 3,
    id: "rose",
    name: "Hồng phấn",
    swatchHex: "#ffe4e6",
    bgSolid: "#fff5f6",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #fff1f2 52%, #ffe4e6 100%)",
    border: "#fecdd3",
    hoverBorder: "#f43f5e",
    accentHex: "#be123c",
    titleColor: "#4c0519",
    mutedText: "#881337",
    codeBg: "#fff1f2",
    codeText: "#9f1239",
    codeBorder: "#fecdd3",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#ffe4e6",
    examBadgeBorder: "#fda4af",
    examBadgeText: "#9f1239",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#be123c",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#fda4af",
    secondaryBtnText: "#881337",
    dividerColor: "rgba(244, 63, 94, 0.2)",
    glowColor: "rgba(244, 63, 94, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(190, 18, 60, 0.24)",
  },
  {
    index: 4,
    id: "peach",
    name: "Kem đào",
    swatchHex: "#ffedd5",
    bgSolid: "#fff8f1",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #fff7ed 52%, #ffedd5 100%)",
    border: "#fed7aa",
    hoverBorder: "#f97316",
    accentHex: "#c2410c",
    titleColor: "#431407",
    mutedText: "#9a3412",
    codeBg: "#fff7ed",
    codeText: "#9a3412",
    codeBorder: "#fed7aa",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#ffedd5",
    examBadgeBorder: "#fdba74",
    examBadgeText: "#9a3412",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#c2410c",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#fdba74",
    secondaryBtnText: "#7c2d12",
    dividerColor: "rgba(249, 115, 22, 0.22)",
    glowColor: "rgba(249, 115, 22, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(194, 65, 12, 0.24)",
  },
  {
    index: 5,
    id: "butter",
    name: "Vàng bơ",
    swatchHex: "#fef9c3",
    bgSolid: "#fefdf0",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #fefce8 55%, #fef3c7 100%)",
    border: "#fde68a",
    hoverBorder: "#eab308",
    accentHex: "#a16207",
    titleColor: "#422006",
    mutedText: "#854d0e",
    codeBg: "#fefce8",
    codeText: "#854d0e",
    codeBorder: "#fde68a",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#f59e0b",
    paidBadgeText: "#78350f",
    examBadgeBg: "#fef3c7",
    examBadgeBorder: "#fcd34d",
    examBadgeText: "#92400e",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#b45309",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#fcd34d",
    secondaryBtnText: "#78350f",
    dividerColor: "rgba(234, 179, 8, 0.24)",
    glowColor: "rgba(234, 179, 8, 0.18)",
    cardShadow: "0 12px 28px -14px rgba(161, 98, 7, 0.24)",
  },
  {
    index: 6,
    id: "teal",
    name: "Ngọc lam",
    swatchHex: "#ccfbf1",
    bgSolid: "#f2fdfb",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #f0fdfa 55%, #ccfbf1 100%)",
    border: "#99f6e4",
    hoverBorder: "#14b8a6",
    accentHex: "#0f766e",
    titleColor: "#134e4a",
    mutedText: "#115e59",
    codeBg: "#f0fdfa",
    codeText: "#0f766e",
    codeBorder: "#99f6e4",
    freeBadgeBg: "#dcfce7",
    freeBadgeBorder: "#86efac",
    freeBadgeText: "#166534",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#ccfbf1",
    examBadgeBorder: "#5eead4",
    examBadgeText: "#115e59",
    primaryFreeBtnBg: "#0f766e",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#0d9488",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#5eead4",
    secondaryBtnText: "#134e4a",
    dividerColor: "rgba(20, 184, 166, 0.22)",
    glowColor: "rgba(20, 184, 166, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(15, 118, 110, 0.24)",
  },
  {
    index: 7,
    id: "indigo",
    name: "Chàm dịu",
    swatchHex: "#e0e7ff",
    bgSolid: "#f5f7ff",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #eef2ff 55%, #e0e7ff 100%)",
    border: "#c7d2fe",
    hoverBorder: "#6366f1",
    accentHex: "#4338ca",
    titleColor: "#1e1b4b",
    mutedText: "#3730a3",
    codeBg: "#eef2ff",
    codeText: "#3730a3",
    codeBorder: "#c7d2fe",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#e0e7ff",
    examBadgeBorder: "#a5b4fc",
    examBadgeText: "#3730a3",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#4338ca",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#a5b4fc",
    secondaryBtnText: "#312e81",
    dividerColor: "rgba(99, 102, 241, 0.22)",
    glowColor: "rgba(99, 102, 241, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(67, 56, 202, 0.24)",
  },
  {
    index: 8,
    id: "cyan",
    name: "Xanh lơ mát",
    swatchHex: "#cffafe",
    bgSolid: "#f3feff",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #ecfeff 55%, #cffafe 100%)",
    border: "#a5f3fc",
    hoverBorder: "#06b6d4",
    accentHex: "#0e7490",
    titleColor: "#083344",
    mutedText: "#155e75",
    codeBg: "#ecfeff",
    codeText: "#0e7490",
    codeBorder: "#a5f3fc",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#cffafe",
    examBadgeBorder: "#67e8f9",
    examBadgeText: "#155e75",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#0e7490",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#67e8f9",
    secondaryBtnText: "#164e63",
    dividerColor: "rgba(6, 182, 212, 0.22)",
    glowColor: "rgba(6, 182, 212, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(14, 116, 144, 0.24)",
  },
  {
    index: 9,
    id: "fuchsia",
    name: "Tím lan",
    swatchHex: "#fae8ff",
    bgSolid: "#fdf6ff",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #fdf4ff 55%, #fae8ff 100%)",
    border: "#f5d0fe",
    hoverBorder: "#d946ef",
    accentHex: "#a21caf",
    titleColor: "#4a044e",
    mutedText: "#86198f",
    codeBg: "#fdf4ff",
    codeText: "#86198f",
    codeBorder: "#f5d0fe",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#fae8ff",
    examBadgeBorder: "#f0abfc",
    examBadgeText: "#86198f",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#a21caf",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#f0abfc",
    secondaryBtnText: "#701a75",
    dividerColor: "rgba(217, 70, 239, 0.2)",
    glowColor: "rgba(217, 70, 239, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(162, 28, 175, 0.24)",
  },
  {
    index: 10,
    id: "lime",
    name: "Xanh cốm",
    swatchHex: "#ecfccb",
    bgSolid: "#f9fef2",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #f7fee7 55%, #ecfccb 100%)",
    border: "#d9f99d",
    hoverBorder: "#84cc16",
    accentHex: "#4d7c0f",
    titleColor: "#1a2e05",
    mutedText: "#3f6212",
    codeBg: "#f7fee7",
    codeText: "#3f6212",
    codeBorder: "#bef264",
    freeBadgeBg: "#dcfce7",
    freeBadgeBorder: "#86efac",
    freeBadgeText: "#166534",
    paidBadgeBg: "#fef3c7",
    paidBadgeBorder: "#fcd34d",
    paidBadgeText: "#92400e",
    examBadgeBg: "#ecfccb",
    examBadgeBorder: "#bef264",
    examBadgeText: "#3f6212",
    primaryFreeBtnBg: "#15803d",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#4d7c0f",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#ffffff",
    secondaryBtnBorder: "#bef264",
    secondaryBtnText: "#365314",
    dividerColor: "rgba(132, 204, 22, 0.24)",
    glowColor: "rgba(132, 204, 22, 0.16)",
    cardShadow: "0 12px 28px -14px rgba(77, 124, 15, 0.22)",
  },
  {
    index: 11,
    id: "pearl",
    name: "Trắng ngọc trai",
    swatchHex: "#e2e8f0",
    bgSolid: "#ffffff",
    bgGradient: "linear-gradient(145deg, #ffffff 0%, #f8fafc 55%, #eef2f6 100%)",
    border: "#cbd5e1",
    hoverBorder: "#475569",
    accentHex: "#1e293b",
    titleColor: "#0f172a",
    mutedText: "#475569",
    codeBg: "#f1f5f9",
    codeText: "#334155",
    codeBorder: "#cbd5e1",
    freeBadgeBg: "#ecfdf5",
    freeBadgeBorder: "#a7f3d0",
    freeBadgeText: "#047857",
    paidBadgeBg: "#fffbeb",
    paidBadgeBorder: "#fde68a",
    paidBadgeText: "#92400e",
    examBadgeBg: "#eff6ff",
    examBadgeBorder: "#bfdbfe",
    examBadgeText: "#1e40af",
    primaryFreeBtnBg: "#059669",
    primaryFreeBtnText: "#ffffff",
    primaryPaidBtnBg: "#1d4ed8",
    primaryPaidBtnText: "#ffffff",
    secondaryBtnBg: "#f8fafc",
    secondaryBtnBorder: "#cbd5e1",
    secondaryBtnText: "#1e293b",
    dividerColor: "rgba(148, 163, 184, 0.25)",
    glowColor: "rgba(59, 130, 246, 0.14)",
    cardShadow: "0 12px 28px -14px rgba(15, 23, 42, 0.18)",
  },
];

export interface ClassCardThemePresetMeta {
  id: ClassCardThemePresetId;
  label: string;
  shortDesc: string;
  previewGradient: string;
  swatchColors: [string, string, string?];
  badgeText?: string;
}

export const CLASS_CARD_THEME_PRESETS: readonly ClassCardThemePresetMeta[] = [
  {
    id: "normal",
    label: "Theme thường",
    shortDesc: "12 màu pastel, chuyển màu, ảnh bìa, họa tiết, biểu tượng môn",
    previewGradient: "linear-gradient(135deg, #eff6ff 0%, #e0e7ff 100%)",
    swatchColors: ["#dbeafe", "#d1fae5", "#ede9fe"],
  },
  {
    id: "tet",
    label: "Tết",
    shortDesc: "Đỏ vàng, hoa đào mai, bánh chưng, lì xì, pháo giấy, Chúc mừng năm mới",
    previewGradient: "linear-gradient(135deg, #b91c1c 0%, #ef4444 55%, #f59e0b 100%)",
    swatchColors: ["#dc2626", "#facc15", "#fda4af"],
    badgeText: "Chúc mừng năm mới",
  },
  {
    id: "christmas",
    label: "Giáng sinh",
    shortDesc: "Xanh đỏ trắng, cây thông, tuyết rơi trong thẻ, chuông, quà, đèn nhấp nháy",
    previewGradient: "linear-gradient(135deg, #14532d 0%, #dc2626 55%, #fef2f2 100%)",
    swatchColors: ["#15803d", "#dc2626", "#ffffff"],
    badgeText: "Giáng sinh",
  },
  {
    id: "black_friday",
    label: "Black Friday",
    shortDesc: "Đen vàng sang trọng, nhãn giảm giá, tia sét, đếm ngược trực tiếp",
    previewGradient: "linear-gradient(135deg, #090d16 0%, #1f2937 68%, #facc15 100%)",
    swatchColors: ["#090d16", "#facc15", "#f59e0b"],
    badgeText: "BLACK FRIDAY",
  },
  {
    id: "halloween",
    label: "Halloween",
    shortDesc: "Tím cam đen huyền bí, bí ngô, dơi, trăng tròn",
    previewGradient: "linear-gradient(135deg, #1e1035 0%, #4c1d95 58%, #f97316 100%)",
    swatchColors: ["#4c1d95", "#f97316", "#111827"],
    badgeText: "HALLOWEEN",
  },
  {
    id: "mid_autumn",
    label: "Trung thu",
    shortDesc: "Xanh đêm vàng ấm áp, trăng rằm, lồng đèn, thỏ ngọc",
    previewGradient: "linear-gradient(135deg, #0f1738 0%, #1e3a8a 60%, #fbbf24 100%)",
    swatchColors: ["#0f1738", "#fbbf24", "#93c5fd"],
    badgeText: "TRUNG THU",
  },
  {
    id: "opening",
    label: "Khai giảng",
    shortDesc: "Xanh trắng học đường, sách, bút, cờ khai giảng",
    previewGradient: "linear-gradient(135deg, #0369a1 0%, #0ea5e9 55%, #f8fafc 100%)",
    swatchColors: ["#0284c7", "#ffffff", "#38bdf8"],
    badgeText: "KHAI GIẢNG",
  },
  {
    id: "summer",
    label: "Hè",
    shortDesc: "Xanh biển vàng rực rỡ, mặt trời, sóng biển",
    previewGradient: "linear-gradient(135deg, #0284c7 0%, #38bdf8 55%, #fde047 100%)",
    swatchColors: ["#0ea5e9", "#fde047", "#38bdf8"],
    badgeText: "MÙA HÈ",
  },
  {
    id: "fbu_birthday",
    label: "Sinh nhật FBU",
    shortDesc: "Hồng tím rộn ràng, bánh sinh nhật, bóng bay, pháo giấy",
    previewGradient: "linear-gradient(135deg, #db2777 0%, #9333ea 58%, #fbcfe8 100%)",
    swatchColors: ["#ec4899", "#8b5cf6", "#fde047"],
    badgeText: "SINH NHẬT FBU",
  },
];

export const CLASS_CARD_PATTERNS: readonly {
  id: ClassCardPatternId;
  label: string;
}[] = [
  { id: "none", label: "Trơn (Không họa tiết)" },
  { id: "dots", label: "Chấm bi nhẹ" },
  { id: "grid", label: "Ô lưới vở" },
  { id: "waves", label: "Gợn sóng mềm" },
  { id: "diagonal", label: "Sọc chéo tinh tế" },
  { id: "stars", label: "Sao lấp lánh" },
];

export const CLASS_CARD_SUBJECT_ICONS: readonly {
  id: ClassCardSubjectIconId;
  label: string;
}[] = [
  { id: "auto", label: "Tự động theo môn" },
  { id: "book", label: "Sách giáo trình" },
  { id: "headphones", label: "Luyện nghe Audio" },
  { id: "pen", label: "Ngữ pháp & Viết" },
  { id: "sparkles", label: "Ôn tập tổng hợp" },
  { id: "graduation", label: "Luyện thi / Cuối kỳ" },
  { id: "flask", label: "Nghiên cứu (NCKH)" },
  { id: "globe", label: "Tiếng Anh quốc tế" },
];

export const DEFAULT_CLASS_CARD_THEME: ClassCardThemeConfig = {
  themeType: "normal",
  pastelIndex: 11,
  useGradient: false,
  coverImageUrl: null,
  pattern: "dots",
  subjectIcon: "auto",
  startAt: null,
  endAt: null,
  updatedAt: null,
};

export interface ClassCardVisualTokens {
  isDarkCard: boolean;
  cardBackground: string;
  cardBorder: string;
  cardHoverBorder: string;
  cardShadow: string;
  accentHex: string;
  titleColor: string;
  mutedText: string;
  dividerColor: string;
  glowColor: string;
  codeBg: string;
  codeBorder: string;
  codeText: string;
  freeBadgeBg: string;
  freeBadgeBorder: string;
  freeBadgeText: string;
  paidBadgeBg: string;
  paidBadgeBorder: string;
  paidBadgeText: string;
  examBadgeBg: string;
  examBadgeBorder: string;
  examBadgeText: string;
  primaryFreeBtnBg: string;
  primaryFreeBtnText: string;
  primaryPaidBtnBg: string;
  primaryPaidBtnText: string;
  secondaryBtnBg: string;
  secondaryBtnBorder: string;
  secondaryBtnText: string;
  bannerBg: string;
  bannerBorder: string;
  bannerText: string;
  bannerLabel: string | null;
  topAccentBar: string;
}

export function getThemeVisualTokens(
  config: ClassCardThemeConfig
): ClassCardVisualTokens {
  const safeIndex =
    Number.isInteger(config.pastelIndex) &&
    config.pastelIndex >= 0 &&
    config.pastelIndex < PASTEL_CLASS_PALETTES.length
      ? config.pastelIndex
      : 11;

  switch (config.themeType) {
    case "tet":
      return {
        isDarkCard: false,
        cardBackground:
          "linear-gradient(148deg, #fff5f5 0%, #fee2e2 44%, #fef3c7 100%)",
        cardBorder: "#f87171",
        cardHoverBorder: "#dc2626",
        cardShadow: "0 16px 32px -14px rgba(185, 28, 28, 0.34)",
        accentHex: "#b91c1c",
        titleColor: "#7f1d1d",
        mutedText: "#991b1b",
        dividerColor: "rgba(220, 38, 38, 0.24)",
        glowColor: "rgba(250, 204, 21, 0.28)",
        codeBg: "#fef2f2",
        codeBorder: "#fca5a5",
        codeText: "#991b1b",
        freeBadgeBg: "#fef08a",
        freeBadgeBorder: "#eab308",
        freeBadgeText: "#991b1b",
        paidBadgeBg: "#dc2626",
        paidBadgeBorder: "#facc15",
        paidBadgeText: "#fef9c3",
        examBadgeBg: "#fffbeb",
        examBadgeBorder: "#fcd34d",
        examBadgeText: "#991b1b",
        primaryFreeBtnBg: "linear-gradient(90deg, #b91c1c 0%, #dc2626 100%)",
        primaryFreeBtnText: "#fef08a",
        primaryPaidBtnBg: "linear-gradient(90deg, #991b1b 0%, #d97706 100%)",
        primaryPaidBtnText: "#ffffff",
        secondaryBtnBg: "#fffbeb",
        secondaryBtnBorder: "#f59e0b",
        secondaryBtnText: "#991b1b",
        bannerBg: "linear-gradient(90deg, #b91c1c 0%, #dc2626 100%)",
        bannerBorder: "#facc15",
        bannerText: "#fef08a",
        bannerLabel: "Chúc mừng năm mới",
        topAccentBar: "linear-gradient(90deg, #dc2626 0%, #facc15 50%, #dc2626 100%)",
      };
    case "christmas":
      return {
        isDarkCard: false,
        cardBackground:
          "linear-gradient(148deg, #ffffff 0%, #f0fdf4 48%, #fef2f2 100%)",
        cardBorder: "#86efac",
        cardHoverBorder: "#dc2626",
        cardShadow: "0 16px 32px -14px rgba(21, 128, 61, 0.28)",
        accentHex: "#15803d",
        titleColor: "#14532d",
        mutedText: "#166534",
        dividerColor: "rgba(22, 163, 74, 0.22)",
        glowColor: "rgba(220, 38, 38, 0.16)",
        codeBg: "#ffffff",
        codeBorder: "#bbf7d0",
        codeText: "#15803d",
        freeBadgeBg: "#dcfce7",
        freeBadgeBorder: "#4ade80",
        freeBadgeText: "#14532d",
        paidBadgeBg: "#fee2e2",
        paidBadgeBorder: "#f87171",
        paidBadgeText: "#991b1b",
        examBadgeBg: "#ffffff",
        examBadgeBorder: "#fca5a5",
        examBadgeText: "#b91c1c",
        primaryFreeBtnBg: "linear-gradient(90deg, #15803d 0%, #16a34a 100%)",
        primaryFreeBtnText: "#ffffff",
        primaryPaidBtnBg: "linear-gradient(90deg, #b91c1c 0%, #dc2626 100%)",
        primaryPaidBtnText: "#ffffff",
        secondaryBtnBg: "#ffffff",
        secondaryBtnBorder: "#86efac",
        secondaryBtnText: "#14532d",
        bannerBg: "linear-gradient(90deg, #15803d 0%, #dc2626 100%)",
        bannerBorder: "#ffffff",
        bannerText: "#ffffff",
        bannerLabel: "Giáng sinh an lành",
        topAccentBar: "linear-gradient(90deg, #16a34a 0%, #ffffff 50%, #dc2626 100%)",
      };
    case "black_friday":
      return {
        isDarkCard: true,
        cardBackground:
          "linear-gradient(150deg, #090d16 0%, #111827 56%, #1c1917 100%)",
        cardBorder: "#eab308",
        cardHoverBorder: "#facc15",
        cardShadow: "0 18px 36px -14px rgba(0, 0, 0, 0.65)",
        accentHex: "#facc15",
        titleColor: "#f8fafc",
        mutedText: "#cbd5e1",
        dividerColor: "rgba(250, 204, 21, 0.25)",
        glowColor: "rgba(250, 204, 21, 0.22)",
        codeBg: "rgba(250, 204, 21, 0.14)",
        codeBorder: "rgba(250, 204, 21, 0.45)",
        codeText: "#fde047",
        freeBadgeBg: "rgba(250, 204, 21, 0.16)",
        freeBadgeBorder: "#facc15",
        freeBadgeText: "#fef08a",
        paidBadgeBg: "#facc15",
        paidBadgeBorder: "#fde047",
        paidBadgeText: "#090d16",
        examBadgeBg: "rgba(255, 255, 255, 0.09)",
        examBadgeBorder: "rgba(250, 204, 21, 0.45)",
        examBadgeText: "#fde047",
        primaryFreeBtnBg: "linear-gradient(90deg, #facc15 0%, #f59e0b 100%)",
        primaryFreeBtnText: "#090d16",
        primaryPaidBtnBg: "linear-gradient(90deg, #fde047 0%, #eab308 100%)",
        primaryPaidBtnText: "#090d16",
        secondaryBtnBg: "rgba(255, 255, 255, 0.08)",
        secondaryBtnBorder: "rgba(250, 204, 21, 0.55)",
        secondaryBtnText: "#fef08a",
        bannerBg: "#facc15",
        bannerBorder: "#fde047",
        bannerText: "#090d16",
        bannerLabel: "BLACK FRIDAY · GIẢM GIÁ",
        topAccentBar: "linear-gradient(90deg, #090d16 0%, #facc15 50%, #090d16 100%)",
      };
    case "halloween":
      return {
        isDarkCard: true,
        cardBackground:
          "linear-gradient(150deg, #120822 0%, #241142 54%, #1f1215 100%)",
        cardBorder: "#f97316",
        cardHoverBorder: "#fb923c",
        cardShadow: "0 18px 36px -14px rgba(88, 28, 135, 0.55)",
        accentHex: "#fb923c",
        titleColor: "#faf5ff",
        mutedText: "#e9d5ff",
        dividerColor: "rgba(249, 115, 22, 0.28)",
        glowColor: "rgba(249, 115, 22, 0.24)",
        codeBg: "rgba(249, 115, 22, 0.16)",
        codeBorder: "rgba(251, 146, 60, 0.5)",
        codeText: "#fed7aa",
        freeBadgeBg: "rgba(168, 85, 247, 0.26)",
        freeBadgeBorder: "#c084fc",
        freeBadgeText: "#f3e8ff",
        paidBadgeBg: "#ea580c",
        paidBadgeBorder: "#fdba74",
        paidBadgeText: "#ffffff",
        examBadgeBg: "rgba(249, 115, 22, 0.18)",
        examBadgeBorder: "rgba(251, 146, 60, 0.55)",
        examBadgeText: "#ffedd5",
        primaryFreeBtnBg: "linear-gradient(90deg, #ea580c 0%, #f97316 100%)",
        primaryFreeBtnText: "#ffffff",
        primaryPaidBtnBg: "linear-gradient(90deg, #7e22ce 0%, #ea580c 100%)",
        primaryPaidBtnText: "#ffffff",
        secondaryBtnBg: "rgba(255, 255, 255, 0.08)",
        secondaryBtnBorder: "rgba(251, 146, 60, 0.55)",
        secondaryBtnText: "#fed7aa",
        bannerBg: "linear-gradient(90deg, #581c87 0%, #ea580c 100%)",
        bannerBorder: "#fdba74",
        bannerText: "#ffedd5",
        bannerLabel: "Đêm hội Halloween",
        topAccentBar: "linear-gradient(90deg, #581c87 0%, #f97316 50%, #0f172a 100%)",
      };
    case "mid_autumn":
      return {
        isDarkCard: true,
        cardBackground:
          "linear-gradient(150deg, #0b1332 0%, #172554 55%, #1e293b 100%)",
        cardBorder: "#fbbf24",
        cardHoverBorder: "#fde047",
        cardShadow: "0 18px 36px -14px rgba(15, 23, 56, 0.6)",
        accentHex: "#fcd34d",
        titleColor: "#f8fafc",
        mutedText: "#cbd5e1",
        dividerColor: "rgba(251, 191, 36, 0.28)",
        glowColor: "rgba(251, 191, 36, 0.24)",
        codeBg: "rgba(251, 191, 36, 0.14)",
        codeBorder: "rgba(253, 224, 71, 0.45)",
        codeText: "#fde68a",
        freeBadgeBg: "rgba(251, 191, 36, 0.18)",
        freeBadgeBorder: "#fbbf24",
        freeBadgeText: "#fef08a",
        paidBadgeBg: "#f59e0b",
        paidBadgeBorder: "#fef08a",
        paidBadgeText: "#0f172a",
        examBadgeBg: "rgba(59, 130, 246, 0.22)",
        examBadgeBorder: "rgba(251, 191, 36, 0.5)",
        examBadgeText: "#fde68a",
        primaryFreeBtnBg: "linear-gradient(90deg, #d97706 0%, #fbbf24 100%)",
        primaryFreeBtnText: "#0f172a",
        primaryPaidBtnBg: "linear-gradient(90deg, #f59e0b 0%, #fde047 100%)",
        primaryPaidBtnText: "#0f172a",
        secondaryBtnBg: "rgba(255, 255, 255, 0.08)",
        secondaryBtnBorder: "rgba(251, 191, 36, 0.5)",
        secondaryBtnText: "#fef08a",
        bannerBg: "linear-gradient(90deg, #1e3a8a 0%, #d97706 100%)",
        bannerBorder: "#fde047",
        bannerText: "#fef9c3",
        bannerLabel: "Vui Tết Trung thu",
        topAccentBar: "linear-gradient(90deg, #1e3a8a 0%, #fbbf24 50%, #1e3a8a 100%)",
      };
    case "opening":
      return {
        isDarkCard: false,
        cardBackground:
          "linear-gradient(148deg, #ffffff 0%, #e0f2fe 52%, #dbeafe 100%)",
        cardBorder: "#38bdf8",
        cardHoverBorder: "#0284c7",
        cardShadow: "0 14px 30px -14px rgba(2, 132, 199, 0.28)",
        accentHex: "#0369a1",
        titleColor: "#0c4a6e",
        mutedText: "#0369a1",
        dividerColor: "rgba(14, 165, 233, 0.24)",
        glowColor: "rgba(14, 165, 233, 0.18)",
        codeBg: "#ffffff",
        codeBorder: "#7dd3fc",
        codeText: "#0369a1",
        freeBadgeBg: "#ffffff",
        freeBadgeBorder: "#38bdf8",
        freeBadgeText: "#0369a1",
        paidBadgeBg: "#0284c7",
        paidBadgeBorder: "#7dd3fc",
        paidBadgeText: "#ffffff",
        examBadgeBg: "#ffffff",
        examBadgeBorder: "#bae6fd",
        examBadgeText: "#0369a1",
        primaryFreeBtnBg: "linear-gradient(90deg, #0284c7 0%, #2563eb 100%)",
        primaryFreeBtnText: "#ffffff",
        primaryPaidBtnBg: "linear-gradient(90deg, #1d4ed8 0%, #0284c7 100%)",
        primaryPaidBtnText: "#ffffff",
        secondaryBtnBg: "#ffffff",
        secondaryBtnBorder: "#7dd3fc",
        secondaryBtnText: "#0c4a6e",
        bannerBg: "linear-gradient(90deg, #0284c7 0%, #2563eb 100%)",
        bannerBorder: "#bae6fd",
        bannerText: "#ffffff",
        bannerLabel: "Chào năm học mới",
        topAccentBar: "linear-gradient(90deg, #0284c7 0%, #ffffff 50%, #2563eb 100%)",
      };
    case "summer":
      return {
        isDarkCard: false,
        cardBackground:
          "linear-gradient(148deg, #fefce8 0%, #e0f2fe 52%, #bae6fd 100%)",
        cardBorder: "#38bdf8",
        cardHoverBorder: "#f59e0b",
        cardShadow: "0 14px 30px -14px rgba(14, 165, 233, 0.3)",
        accentHex: "#0284c7",
        titleColor: "#0c4a6e",
        mutedText: "#0369a1",
        dividerColor: "rgba(14, 165, 233, 0.24)",
        glowColor: "rgba(250, 204, 21, 0.26)",
        codeBg: "#fef9c3",
        codeBorder: "#fde047",
        codeText: "#92400e",
        freeBadgeBg: "#dcfce7",
        freeBadgeBorder: "#4ade80",
        freeBadgeText: "#166534",
        paidBadgeBg: "#fef08a",
        paidBadgeBorder: "#eab308",
        paidBadgeText: "#854d0e",
        examBadgeBg: "#ffffff",
        examBadgeBorder: "#7dd3fc",
        examBadgeText: "#0284c7",
        primaryFreeBtnBg: "linear-gradient(90deg, #0284c7 0%, #0ea5e9 100%)",
        primaryFreeBtnText: "#ffffff",
        primaryPaidBtnBg: "linear-gradient(90deg, #eab308 0%, #0284c7 100%)",
        primaryPaidBtnText: "#ffffff",
        secondaryBtnBg: "#ffffff",
        secondaryBtnBorder: "#7dd3fc",
        secondaryBtnText: "#0c4a6e",
        bannerBg: "linear-gradient(90deg, #0ea5e9 0%, #eab308 100%)",
        bannerBorder: "#fef08a",
        bannerText: "#ffffff",
        bannerLabel: "Hè rực rỡ cùng FBU",
        topAccentBar: "linear-gradient(90deg, #0ea5e9 0%, #facc15 50%, #38bdf8 100%)",
      };
    case "fbu_birthday":
      return {
        isDarkCard: false,
        cardBackground:
          "linear-gradient(148deg, #fdf2f8 0%, #fae8ff 50%, #ede9fe 100%)",
        cardBorder: "#f472b6",
        cardHoverBorder: "#8b5cf6",
        cardShadow: "0 16px 32px -14px rgba(219, 39, 119, 0.3)",
        accentHex: "#be185d",
        titleColor: "#500724",
        mutedText: "#831843",
        dividerColor: "rgba(236, 72, 153, 0.24)",
        glowColor: "rgba(236, 72, 153, 0.2)",
        codeBg: "#ffffff",
        codeBorder: "#f9a8d4",
        codeText: "#be185d",
        freeBadgeBg: "#fce7f3",
        freeBadgeBorder: "#f472b6",
        freeBadgeText: "#9d174d",
        paidBadgeBg: "#8b5cf6",
        paidBadgeBorder: "#ddd6fe",
        paidBadgeText: "#ffffff",
        examBadgeBg: "#ffffff",
        examBadgeBorder: "#e9d5ff",
        examBadgeText: "#7e22ce",
        primaryFreeBtnBg: "linear-gradient(90deg, #db2777 0%, #9333ea 100%)",
        primaryFreeBtnText: "#ffffff",
        primaryPaidBtnBg: "linear-gradient(90deg, #9333ea 0%, #db2777 100%)",
        primaryPaidBtnText: "#ffffff",
        secondaryBtnBg: "#ffffff",
        secondaryBtnBorder: "#f9a8d4",
        secondaryBtnText: "#831843",
        bannerBg: "linear-gradient(90deg, #ec4899 0%, #8b5cf6 100%)",
        bannerBorder: "#fbcfe8",
        bannerText: "#ffffff",
        bannerLabel: "Chúc mừng sinh nhật FBU",
        topAccentBar: "linear-gradient(90deg, #ec4899 0%, #facc15 50%, #8b5cf6 100%)",
      };
    case "normal":
    default: {
      const p = PASTEL_CLASS_PALETTES[safeIndex];
      return {
        isDarkCard: false,
        cardBackground: config.useGradient ? p.bgGradient : p.bgSolid,
        cardBorder: p.border,
        cardHoverBorder: p.hoverBorder,
        cardShadow: p.cardShadow,
        accentHex: p.accentHex,
        titleColor: p.titleColor,
        mutedText: p.mutedText,
        dividerColor: p.dividerColor,
        glowColor: p.glowColor,
        codeBg: p.codeBg,
        codeBorder: p.codeBorder,
        codeText: p.codeText,
        freeBadgeBg: p.freeBadgeBg,
        freeBadgeBorder: p.freeBadgeBorder,
        freeBadgeText: p.freeBadgeText,
        paidBadgeBg: p.paidBadgeBg,
        paidBadgeBorder: p.paidBadgeBorder,
        paidBadgeText: p.paidBadgeText,
        examBadgeBg: p.examBadgeBg,
        examBadgeBorder: p.examBadgeBorder,
        examBadgeText: p.examBadgeText,
        primaryFreeBtnBg: p.primaryFreeBtnBg,
        primaryFreeBtnText: p.primaryFreeBtnText,
        primaryPaidBtnBg: p.primaryPaidBtnBg,
        primaryPaidBtnText: p.primaryPaidBtnText,
        secondaryBtnBg: p.secondaryBtnBg,
        secondaryBtnBorder: p.secondaryBtnBorder,
        secondaryBtnText: p.secondaryBtnText,
        bannerBg: p.codeBg,
        bannerBorder: p.codeBorder,
        bannerText: p.codeText,
        bannerLabel: null,
        topAccentBar: config.useGradient
          ? `linear-gradient(90deg, ${p.accentHex}, ${p.hoverBorder})`
          : p.hoverBorder,
      };
    }
  }
}

const VALID_THEME_PRESETS = new Set<string>(
  CLASS_CARD_THEME_PRESETS.map((p) => p.id)
);
const VALID_PATTERNS = new Set<string>(CLASS_CARD_PATTERNS.map((p) => p.id));
const VALID_ICONS = new Set<string>(
  CLASS_CARD_SUBJECT_ICONS.map((p) => p.id)
);
const RASTER_DATA_URI_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i;

export function sanitizeClassCardCoverUrl(
  raw: unknown
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 500_000 && RASTER_DATA_URI_RE.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && trimmed.length <= 400) {
    return trimmed;
  }
  if (trimmed.length <= 600) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.toString();
      }
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ts = Date.parse(trimmed);
  if (!Number.isFinite(ts)) return null;
  return new Date(ts).toISOString();
}

export function sanitizeClassCardThemeConfig(
  raw: unknown
): ClassCardThemeConfig | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const themeType: ClassCardThemePresetId =
    typeof obj.themeType === "string" && VALID_THEME_PRESETS.has(obj.themeType)
      ? (obj.themeType as ClassCardThemePresetId)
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
      : 11;
  const useGradient = Boolean(obj.useGradient);
  const coverImageUrl = sanitizeClassCardCoverUrl(obj.coverImageUrl);
  const pattern: ClassCardPatternId =
    typeof obj.pattern === "string" && VALID_PATTERNS.has(obj.pattern)
      ? (obj.pattern as ClassCardPatternId)
      : "dots";
  const subjectIcon: ClassCardSubjectIconId =
    typeof obj.subjectIcon === "string" && VALID_ICONS.has(obj.subjectIcon)
      ? (obj.subjectIcon as ClassCardSubjectIconId)
      : "auto";
  const startAt = normalizeIsoTimestamp(obj.startAt);
  const endAt = normalizeIsoTimestamp(obj.endAt);
  const updatedAt = normalizeIsoTimestamp(obj.updatedAt);

  return {
    themeType,
    pastelIndex,
    useGradient,
    coverImageUrl,
    pattern,
    subjectIcon,
    startAt,
    endAt,
    updatedAt,
  };
}

export function evaluateThemeSchedule(
  config: ClassCardThemeConfig,
  nowMs: number = Date.now()
): ClassCardScheduleStatus {
  const startMs = config.startAt ? Date.parse(config.startAt) : NaN;
  const endMs = config.endAt ? Date.parse(config.endAt) : NaN;
  const hasStart = Number.isFinite(startMs);
  const hasEnd = Number.isFinite(endMs);

  if (!hasStart && !hasEnd) {
    return "always";
  }
  if (hasEnd && nowMs > endMs) {
    return "expired_reverted";
  }
  if (hasStart && nowMs < startMs) {
    return "upcoming";
  }
  return "active_scheduled";
}

export function resolveEffectiveClassCardTheme(params: {
  classTheme?: ClassCardThemeConfig | null;
  globalTheme?: ClassCardThemeConfig | null;
  nowMs?: number;
}): ResolvedClassCardTheme {
  const nowMs = params.nowMs ?? Date.now();
  const classCfg = sanitizeClassCardThemeConfig(params.classTheme);
  const globalCfg = sanitizeClassCardThemeConfig(params.globalTheme);

  const resolveGlobalOrDefault = (): ResolvedClassCardTheme => {
    if (!globalCfg) {
      return {
        config: { ...DEFAULT_CLASS_CARD_THEME },
        source: "default",
        scheduleStatus: "always",
        revertedFromThemeType: null,
        effectiveEndsAt: null,
      };
    }
    const status = evaluateThemeSchedule(globalCfg, nowMs);
    if (status === "expired_reverted") {
      return {
        config: { ...DEFAULT_CLASS_CARD_THEME },
        source: "default",
        scheduleStatus: "expired_reverted",
        revertedFromThemeType: globalCfg.themeType,
        effectiveEndsAt: null,
      };
    }
    if (status === "upcoming") {
      return {
        config: { ...DEFAULT_CLASS_CARD_THEME },
        source: "default",
        scheduleStatus: "upcoming",
        revertedFromThemeType: null,
        effectiveEndsAt: null,
      };
    }
    return {
      config: globalCfg,
      source: "global",
      scheduleStatus: status,
      revertedFromThemeType: null,
      effectiveEndsAt: globalCfg.endAt,
    };
  };

  if (!classCfg) {
    return resolveGlobalOrDefault();
  }

  const classStatus = evaluateThemeSchedule(classCfg, nowMs);
  if (classStatus === "expired_reverted") {
    return {
      config: { ...DEFAULT_CLASS_CARD_THEME },
      source: "default",
      scheduleStatus: "expired_reverted",
      revertedFromThemeType: classCfg.themeType,
      effectiveEndsAt: null,
    };
  }
  if (classStatus === "upcoming") {
    const fallback = resolveGlobalOrDefault();
    return {
      ...fallback,
      scheduleStatus: fallback.source === "global" ? fallback.scheduleStatus : "upcoming",
    };
  }
  return {
    config: classCfg,
    source: "class",
    scheduleStatus: classStatus,
    revertedFromThemeType: null,
    effectiveEndsAt: classCfg.endAt,
  };
}

export function inferClassSubjectIconKey(
  code?: string | null,
  name?: string | null
): Exclude<ClassCardSubjectIconId, "auto"> {
  const hay = `${code || ""} ${name || ""}`.toLowerCase();
  if (/nckh|nghiên cứu/.test(hay)) return "flask";
  if (/nghe|listening|audio/.test(hay)) return "headphones";
  if (/viết|writing|ngữ pháp|grammar/.test(hay)) return "pen";
  if (/chuyên ngành|cntt|công nghệ|tài chính|kế toán/.test(hay)) return "globe";
  if (/thi|cuối kỳ|ktc|mini/.test(hay)) return "graduation";
  if (/từ vựng|ôn tập/.test(hay)) return "sparkles";
  return "book";
}

/**
 * Chuyển ISO UTC sang chuỗi yyyy-MM-ddTHH:mm theo giờ Việt Nam (UTC+7) cho input datetime-local.
 */
export function formatIsoToVnDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const vnDate = new Date(ms + 7 * 60 * 60 * 1000);
  const y = vnDate.getUTCFullYear();
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(vnDate.getUTCDate()).padStart(2, "0");
  const hh = String(vnDate.getUTCHours()).padStart(2, "0");
  const mm = String(vnDate.getUTCMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

/**
 * Chuyển giá trị từ input datetime-local (giờ Việt Nam UTC+7) sang ISO UTC chuẩn.
 */
export function parseVnDatetimeLocalToIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed);
  if (!m) {
    const fallbackMs = Date.parse(trimmed);
    return Number.isFinite(fallbackMs) ? new Date(fallbackMs).toISOString() : null;
  }
  const [, y, mo, d, hh, mm] = m;
  const utcMs = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(hh) - 7,
    Number(mm),
    0
  );
  return Number.isFinite(utcMs) ? new Date(utcMs).toISOString() : null;
}
