export type ColorThemeMode = "LIGHT" | "DARK" | "EYE_CARE";

export const COLOR_THEME_COOKIE = "fbu_color_theme";
export const COLOR_THEME_STORAGE_KEY = "fbu_color_theme_v1";

export const COLOR_THEME_ORDER: ColorThemeMode[] = ["LIGHT", "DARK", "EYE_CARE"];

export const COLOR_THEME_META: Record<
  ColorThemeMode,
  {
    label: string;
    shortLabel: string;
    desc: string;
    nextHint: string;
  }
> = {
  LIGHT: {
    label: "Sáng (Tiêu chuẩn)",
    shortLabel: "Sáng",
    desc: "Nền trắng sáng chuẩn mực mặc định",
    nextHint: "Chuyển sang chế độ Tối",
  },
  DARK: {
    label: "Tối (Dark)",
    shortLabel: "Tối",
    desc: "Nền tối chống chói ban đêm",
    nextHint: "Chuyển sang chế độ Bảo vệ mắt",
  },
  EYE_CARE: {
    label: "Bảo vệ mắt",
    shortLabel: "Bảo vệ mắt",
    desc: "Tông giấy ngà ấm dịu mắt",
    nextHint: "Quay lại chế độ Sáng",
  },
};

export function normalizeColorTheme(raw: unknown): ColorThemeMode | null {
  if (typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  if (upper === "LIGHT" || upper === "DARK" || upper === "EYE_CARE") {
    return upper;
  }
  return null;
}

export function getNextColorTheme(current: ColorThemeMode): ColorThemeMode {
  const idx = COLOR_THEME_ORDER.indexOf(current);
  if (idx === -1) return "DARK";
  return COLOR_THEME_ORDER[(idx + 1) % COLOR_THEME_ORDER.length];
}
