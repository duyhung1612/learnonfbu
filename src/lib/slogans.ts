import type {
  Role,
  SloganAudience,
  SloganPreferenceMode,
  SloganSpeedMode,
} from "@prisma/client";

export type SloganListAudience = "STUDENT" | "TEACHER";

export const PERSONAL_SLOGAN_MIN_LENGTH = 5;
export const PERSONAL_SLOGAN_MAX_LENGTH = 120;

export const SLOGAN_SPEED_OPTIONS: ReadonlyArray<{
  value: SloganSpeedMode;
  label: string;
  desc: string;
  seconds: number | null;
}> = [
  {
    value: "DEFAULT",
    label: "Theo hệ thống",
    desc: "Dùng tốc độ mặc định của Admin",
    seconds: null,
  },
  {
    value: "SLOW",
    label: "Chậm",
    desc: "54 giây / vòng (dễ đọc)",
    seconds: 54,
  },
  {
    value: "NORMAL",
    label: "Vừa",
    desc: "34 giây / vòng (cân bằng)",
    seconds: 34,
  },
  {
    value: "FAST",
    label: "Nhanh",
    desc: "18 giây / vòng (năng động)",
    seconds: 18,
  },
];

export function resolveEffectiveSloganSpeed(
  speedMode: SloganSpeedMode | null | undefined,
  globalSpeedSeconds: number
): number {
  const safeGlobal = Math.min(90, Math.max(12, Math.round(globalSpeedSeconds || 34)));
  const preset = SLOGAN_SPEED_OPTIONS.find((opt) => opt.value === speedMode);
  if (preset && preset.seconds !== null) {
    return preset.seconds;
  }
  return safeGlobal;
}

export interface UserSloganPreferenceDTO {
  enabled: boolean;
  mode: SloganPreferenceMode;
  templateId: string | null;
  customText: string | null;
  speedMode: SloganSpeedMode;
}

export interface UserSloganTemplateOption {
  id: string;
  text: string;
}

export interface UserSloganSettingsBundle {
  globalEnabled: boolean;
  globalSpeedSeconds: number;
  preference: UserSloganPreferenceDTO;
  effectiveEnabled: boolean;
  effectiveSpeedSeconds: number;
  effectiveMessages: string[];
  defaultMessages: string[];
  availableTemplates: UserSloganTemplateOption[];
}

export interface SloganTemplateDTO {
  id: string;
  text: string;
  audience: SloganListAudience;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalizedSloganPayload {
  enabled: boolean;
  globalEnabled?: boolean;
  speedSeconds: number;
  messages: string[];
}

/**
 * Xác định danh sách slogan áp dụng theo vai trò:
 * - Sinh viên & khách chưa đăng nhập -> STUDENT
 * - Giảng viên & Admin -> TEACHER
 */
export function resolveSloganListAudience(
  role?: Role | null
): SloganListAudience {
  if (role === "TEACHER" || role === "ADMIN") {
    return "TEACHER";
  }
  return "STUDENT";
}

export function normalizeStoredSloganAudience(
  audience: SloganAudience
): SloganListAudience {
  return audience === "TEACHER" ? "TEACHER" : "STUDENT";
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\s.-]?){9,13}/;
const VN_SPACED_PHONE_RE = /(?:\+?84|0)(?:[\s._-]*\d){8,10}/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/;
const HTML_TAG_OR_BRACKET_RE = /[<>]/;
const LONG_DIGIT_ID_RE = /\d{6,}/;
const STUDENT_ID_PREFIX_RE =
  /(?:^|[^\p{L}\p{N}])(?:mssv|msv|ma\s*sv|mã\s*sv)\s*[:#-]?\s*(?=[a-z0-9]*\d)[a-z0-9]{4,}(?=$|[^\p{L}\p{N}])/iu;
const ALNUM_ID_RE =
  /\b(?:[a-z]{1,4}\d{5,}|[a-z]\d{2}[a-z]{2,5}\d{2,4}|\d{2}[a-z]{1,4}\d{4,})\b/i;
const URL_PROTOCOL_RE =
  /(?:https?:\/\/|ftp:\/\/|file:\/\/|javascript:|vbscript:|data:|mailto:|tel:|www\.)/i;
const SHORTENER_OR_SOCIAL_DOMAIN_RE =
  /\b(?:bit\.ly|tinyurl\.com|t\.me|zalo\.me|fb\.me|fb\.com|wa\.me|goo\.gl|youtu\.be|is\.gd|cutt\.ly|rb\.gy|shorturl\.at|discord\.gg|telegram\.me)\b/i;
const GENERIC_DOMAIN_RE =
  /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|net|org|vn|edu|gov|io|info|biz|xyz|top|site|online|shop|vip|club|link|click|gg|tk|ml|ga|cf|gq|app|dev|ru|cn|jp|kr|uk|us)(?:\.[a-z]{2,3})?(?=[/?#:\s]|$)/i;

// Các từ/cụm từ xúc phạm, tục tĩu, thù ghét, tự hại hoặc cờ bạc (kiểm tra theo ranh giới từ/cụm từ để tránh chặn nhầm tiếng Việt bình thường)
const OFFENSIVE_ACCENTED_PHRASES: ReadonlyArray<string> = [
  "địt",
  "đéo",
  "đếch",
  "đụ",
  "lồn",
  "cặc",
  "buồi",
  "dái",
  "nứng",
  "chịch",
  "xoạc",
  "đĩ",
  "phò",
  "cave",
  "chó đẻ",
  "con đĩ",
  "thằng chó",
  "con chó",
  "óc chó",
  "súc vật",
  "đồ ngu",
  "thằng ngu",
  "con ngu",
  "ngu lồn",
  "ngu vãi",
  "mất dạy",
  "khốn nạn",
  "vô học",
  "rác rưởi",
  "biến đi",
  "cút đi",
  "câm mồm",
  "im mồm",
  "chết đi",
  "đồ điên",
  "tự tử",
  "tự sát",
  "giết người",
  "đánh chết",
  "hiếp dâm",
  "ấu dâm",
  "ma túy",
  "tài xỉu",
  "lô đề",
  "cá độ",
  "đá gà",
  "cờ bạc",
];

const OFFENSIVE_PLAIN_TOKENS_OR_PHRASES: ReadonlyArray<string> = [
  "dm",
  "đm",
  "đkm",
  "dkm",
  "đcm",
  "dcm",
  "dcmm",
  "cmm",
  "clm",
  "clmm",
  "vcl",
  "vkl",
  "vl",
  "vcc",
  "dmm",
  "đmm",
  "dit",
  "dit me",
  "ditme",
  "du ma",
  "duma",
  "deo",
  "lon",
  "cac",
  "buoi",
  "chich",
  "oc cho",
  "suc vat",
  "cho de",
  "con di",
  "do ngu",
  "thang ngu",
  "con ngu",
  "mat day",
  "khon nan",
  "vo hoc",
  "cam mom",
  "im mom",
  "cut di",
  "chet di",
  "tu tu",
  "tu sat",
  "giet nguoi",
  "hiep dam",
  "au dam",
  "ma tuy",
  "tai xiu",
  "lo de",
  "ca do",
  "co bac",
  "fuck",
  "fucking",
  "fucker",
  "motherfucker",
  "shit",
  "bitch",
  "asshole",
  "bastard",
  "dick",
  "pussy",
  "cock",
  "cunt",
  "whore",
  "slut",
  "faggot",
  "nigger",
  "nigga",
  "retard",
  "rape",
  "kys",
  "kill yourself",
  "porn",
  "hentai",
  "xxx",
  "sex",
  "casino",
];

// Riêng các từ không dấu có thể trùng chữ tiếng Việt lành tính ("lon" -> "lớn", "cac" -> "các", "buoi" -> "buổi")
const STRICT_EXACT_RAW_TOKENS = new Set([
  "dm",
  "đm",
  "đkm",
  "dkm",
  "đcm",
  "dcm",
  "dcmm",
  "cmm",
  "clm",
  "clmm",
  "vcl",
  "vkl",
  "vl",
  "vcc",
  "dmm",
  "đmm",
  "cc",
  "cl",
  "lon",
  "cac",
  "buoi",
  "dit",
  "deo",
  "duma",
  "ditme",
  "fuck",
  "fucking",
  "fucker",
  "motherfucker",
  "shit",
  "bitch",
  "asshole",
  "bastard",
  "dick",
  "pussy",
  "cock",
  "cunt",
  "whore",
  "slut",
  "faggot",
  "nigger",
  "nigga",
  "retard",
  "rape",
  "kys",
  "porn",
  "hentai",
  "xxx",
  "sex",
  "casino",
  "cave",
  "fo",
]);

const OBFUSCATED_SLUR_PATTERNS: ReadonlyArray<RegExp> = [
  /(?:^|[^\p{L}\p{N}])f[._*!\-]*u[._*!\-]*c[._*!\-]*k(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])s[._*!\-]*h[._*!\-]*[i1!][._*!\-]*t(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])b[._*!\-]*[i1!][._*!\-]*t[._*!\-]*c[._*!\-]*h(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])[đd][._*!\-]+m(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])[đd][._*!\-]+[i1!][._*!\-]*t(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])[đd][._*!\-]+[e3][._*!\-]*o(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])v[._*!\-]+c[._*!\-]+l(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])l[._*!\-]*\*[._*!\-]*n(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])c[._*!\-]*\*[._*!\-]*c(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])[đd][._*!\-]*\*[._*!\-]*[tm](?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])f\*ck(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])sh\*t(?=$|[^\p{L}\p{N}])/iu,
  /(?:^|[^\p{L}\p{N}])b\*tch(?=$|[^\p{L}\p{N}])/iu,
];

function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function containsOffensiveContent(clean: string): boolean {
  const lower = clean.toLowerCase().normalize("NFC");
  const spacedLower = ` ${lower.replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

  for (const phrase of OFFENSIVE_ACCENTED_PHRASES) {
    if (spacedLower.includes(` ${phrase} `)) {
      return true;
    }
  }

  const rawTokens = lower.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
  for (const tok of rawTokens) {
    if (STRICT_EXACT_RAW_TOKENS.has(tok)) {
      return true;
    }
  }

  const plainSpaced = ` ${stripVietnameseDiacritics(lower)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
  for (const phrase of OFFENSIVE_PLAIN_TOKENS_OR_PHRASES) {
    if (!phrase.includes(" ")) continue;
    if (plainSpaced.includes(` ${phrase} `)) {
      return true;
    }
  }

  for (const pat of OBFUSCATED_SLUR_PATTERNS) {
    if (pat.test(lower)) {
      return true;
    }
  }

  return false;
}

export function validatePersonalSloganText(
  rawText: string | null | undefined,
  forbiddenTokens: Array<string | null | undefined> = []
): { ok: true; value: string } | { ok: false; error: string } {
  const raw = typeof rawText === "string" ? rawText : "";
  if (CONTROL_CHAR_RE.test(raw)) {
    return {
      ok: false,
      error: "Slogan chứa ký tự điều khiển không hợp lệ. Vui lòng nhập văn bản thông thường.",
    };
  }
  if (HTML_TAG_OR_BRACKET_RE.test(raw)) {
    return {
      ok: false,
      error: "Slogan không được chứa ký tự đặc biệt < hoặc >.",
    };
  }

  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) {
    return {
      ok: false,
      error: "Vui lòng nhập nội dung slogan cá nhân.",
    };
  }
  if (clean.length < PERSONAL_SLOGAN_MIN_LENGTH) {
    return {
      ok: false,
      error: `Slogan cá nhân cần ít nhất ${PERSONAL_SLOGAN_MIN_LENGTH} ký tự.`,
    };
  }
  if (clean.length > PERSONAL_SLOGAN_MAX_LENGTH) {
    return {
      ok: false,
      error: `Slogan cá nhân tối đa ${PERSONAL_SLOGAN_MAX_LENGTH} ký tự để chạy gọn trên thanh tiêu đề.`,
    };
  }
  if (EMAIL_RE.test(clean)) {
    return {
      ok: false,
      error: "Slogan cá nhân không được chứa địa chỉ email/Gmail để bảo vệ thông tin riêng tư.",
    };
  }
  if (PHONE_RE.test(clean) || VN_SPACED_PHONE_RE.test(clean)) {
    return {
      ok: false,
      error: "Slogan cá nhân không được chứa số điện thoại để bảo vệ thông tin riêng tư.",
    };
  }
  if (
    URL_PROTOCOL_RE.test(clean) ||
    SHORTENER_OR_SOCIAL_DOMAIN_RE.test(clean) ||
    GENERIC_DOMAIN_RE.test(clean)
  ) {
    return {
      ok: false,
      error: "Slogan cá nhân không được chứa đường link hoặc tên miền website.",
    };
  }

  const lower = clean.toLowerCase();
  for (const token of forbiddenTokens) {
    const t = (token || "").trim().toLowerCase();
    if (t.length >= 4 && lower.includes(t)) {
      return {
        ok: false,
        error: "Slogan cá nhân không được chứa MSV, email hoặc số điện thoại của bạn.",
      };
    }
  }
  if (
    STUDENT_ID_PREFIX_RE.test(clean) ||
    LONG_DIGIT_ID_RE.test(clean) ||
    ALNUM_ID_RE.test(clean)
  ) {
    return {
      ok: false,
      error: "Slogan cá nhân không được chứa MSV hoặc dãy số định danh dài.",
    };
  }
  if (containsOffensiveContent(clean)) {
    return {
      ok: false,
      error: "Slogan có chứa từ ngữ chưa phù hợp hoặc xúc phạm. Vui lòng viết lời nhắc học tập tích cực hơn.",
    };
  }

  return { ok: true, value: clean };
}

export function sanitizeSloganText(
  text: string,
  forbiddenTokens: Array<string | null | undefined> = []
): string | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (EMAIL_RE.test(clean)) return null;
  if (PHONE_RE.test(clean)) return null;
  const lower = clean.toLowerCase();
  for (const token of forbiddenTokens) {
    const t = (token || "").trim().toLowerCase();
    if (t.length >= 4 && lower.includes(t)) {
      return null;
    }
  }
  return clean;
}

/**
 * Lọc đúng các câu slogan đang bật thuộc danh sách vai trò (STUDENT hoặc TEACHER),
 * giữ nguyên thứ tự sortOrder -> createdAt, bỏ trùng, KHÔNG tự thêm câu cứng khi trống.
 */
export function getActiveSlogansForRole(
  templates: SloganTemplateDTO[],
  role?: Role | null
): string[] {
  const targetAudience = resolveSloganListAudience(role);
  const sorted = templates
    .filter((t) => t.isActive && t.audience === targetAudience)
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    });

  const messages: string[] = [];
  for (const item of sorted) {
    const clean = sanitizeSloganText(item.text);
    if (clean && !messages.includes(clean)) {
      messages.push(clean);
    }
  }
  return messages;
}
