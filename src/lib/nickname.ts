export const NICKNAME_MAX_LENGTH = 20;
export const STANDARD_NICKNAME_COOLDOWN_DAYS = 7;
export const PREMIUM_NICKNAME_COOLDOWN_DAYS = 1;
export const STANDARD_NICKNAME_COOLDOWN_MS =
  STANDARD_NICKNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
export const PREMIUM_NICKNAME_COOLDOWN_MS =
  PREMIUM_NICKNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export const NICKNAME_COLORS = [
  { key: "default", label: "Mặc định", textClass: "text-amber-900", swatchClass: "bg-slate-400" },
  { key: "gold", label: "Vàng kim", textClass: "fbu-nick-gold", swatchClass: "bg-amber-500" },
  { key: "sky", label: "Xanh biển", textClass: "fbu-nick-sky", swatchClass: "bg-sky-500" },
  { key: "emerald", label: "Xanh ngọc", textClass: "fbu-nick-emerald", swatchClass: "bg-emerald-500" },
  { key: "rose", label: "Hồng ruby", textClass: "fbu-nick-rose", swatchClass: "bg-rose-500" },
  { key: "violet", label: "Tím hoàng gia", textClass: "fbu-nick-violet", swatchClass: "bg-violet-500" },
  { key: "sunset", label: "Hoàng hôn", textClass: "fbu-nick-sunset", swatchClass: "bg-orange-500" },
] as const;

export type NicknameColorKey = (typeof NICKNAME_COLORS)[number]["key"];

export const NICKNAME_ICONS = [
  { key: "", label: "Không", emoji: "" },
  { key: "star", label: "Ngôi sao", emoji: "⭐" },
  { key: "crown", label: "Vương miện", emoji: "👑" },
  { key: "sparkles", label: "Lấp lánh", emoji: "✨" },
  { key: "flame", label: "Ngọn lửa", emoji: "🔥" },
  { key: "gem", label: "Kim cương", emoji: "💎" },
  { key: "bolt", label: "Tia chớp", emoji: "⚡" },
  { key: "heart", label: "Trái tim", emoji: "💖" },
  { key: "book", label: "Sách", emoji: "📘" },
] as const;

export type NicknameIconKey = (typeof NICKNAME_ICONS)[number]["key"];

const NICKNAME_COLOR_MAP = new Map<string, (typeof NICKNAME_COLORS)[number]>(
  NICKNAME_COLORS.map((c) => [c.key, c])
);
const NICKNAME_ICON_MAP = new Map<string, (typeof NICKNAME_ICONS)[number]>(
  NICKNAME_ICONS.map((i) => [i.key, i])
);

export function sanitizeNicknameColor(raw: unknown): NicknameColorKey {
  if (typeof raw === "string" && NICKNAME_COLOR_MAP.has(raw)) {
    return raw as NicknameColorKey;
  }
  return "default";
}

export function sanitizeNicknameIcon(raw: unknown): NicknameIconKey {
  if (typeof raw === "string" && NICKNAME_ICON_MAP.has(raw)) {
    return raw as NicknameIconKey;
  }
  return "";
}

export function getNicknameColorMeta(key: string | null | undefined) {
  return NICKNAME_COLOR_MAP.get(key || "default") ?? NICKNAME_COLORS[0];
}

export function getNicknameIconEmoji(key: string | null | undefined): string {
  return NICKNAME_ICON_MAP.get(key || "")?.emoji ?? "";
}

export interface NicknameDisplayStyle {
  nickname: string | null;
  color: NicknameColorKey;
  sparkle: boolean;
  icon: NicknameIconKey;
}

export function resolveEffectiveNicknameStyle(params: {
  nickname: string | null | undefined;
  nicknameColor?: string | null;
  nicknameSparkle?: boolean | null;
  nicknameIcon?: string | null;
  isPremium?: boolean;
}): NicknameDisplayStyle {
  const clean = typeof params.nickname === "string" ? params.nickname.trim() : "";
  if (!clean) {
    return { nickname: null, color: "default", sparkle: false, icon: "" };
  }
  if (!params.isPremium) {
    return { nickname: clean, color: "default", sparkle: false, icon: "" };
  }
  return {
    nickname: clean,
    color: sanitizeNicknameColor(params.nicknameColor),
    sparkle: Boolean(params.nicknameSparkle),
    icon: sanitizeNicknameIcon(params.nicknameIcon),
  };
}

function foldVietnameseForCheck(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

function normalizeObfuscation(folded: string): string {
  return folded
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/@/g, "a");
}

function stripSeparators(input: string): string {
  return input.replace(/[\s._\-()]+/g, "");
}

// Danh sách từ khóa cấm mạo danh vai trò hệ thống / nhà trường
const IMPERSONATION_SUBSTRINGS = [
  "administrator",
  "learnonfbu",
  "learn on fbu",
  "fbuofficial",
  "official",
  "moderator",
  "quantrivien",
  "quan tri vien",
  "quan tri",
  "giangvien",
  "giang vien",
  "giaovien",
  "giao vien",
  "thaygiao",
  "thay giao",
  "cogiao",
  "co giao",
  "hieutruong",
  "hieu truong",
  "truongkhoa",
  "truong khoa",
  "phongdaotao",
  "phong dao tao",
  "bangiamhieu",
  "ban giam hieu",
  "hethong",
  "he thong",
  "chinhthuc",
  "chinh thuc",
  "chamsockhachhang",
  "cham soc khach hang",
  "hotro",
  "ho tro",
  "support",
  "lecturer",
  "teacher",
];

const IMPERSONATION_WORDS = [
  "admin",
  "adm",
  "qtv",
  "mod",
  "cskh",
  "staff",
  "system",
  "gv",
  "boss",
  "owner",
  "founder",
  "ceo",
  "supporter",
];

// Danh sách từ tục / phản cảm KHÔNG gây trùng với từ tiếng Việt có dấu lành tính
// (VD: KHÔNG chặn "lớn", "ngủ", "các", "cỏ", "đi", "bưởi", "mèo", "cúc", "phúc", "đức")
const PROFANITY_WORDS = [
  "dm",
  "dmm",
  "dkm",
  "dcmm",
  "dcm",
  "vl",
  "vcl",
  "vkl",
  "vcc",
  "cc",
  "cl",
  "cmm",
  "cmn",
  "clm",
  "clmm",
  "ml",
  "djt",
  "diem",
  "cave",
  "chich",
  "xoac",
  "buscu",
  "bucu",
  "sux",
  "shit",
  "fuck",
  "fck",
  "fuk",
  "bitch",
  "dick",
  "cock",
  "pussy",
  "cunt",
  "whore",
  "slut",
  "asshole",
  "bastard",
  "retard",
  "nigger",
  "nigga",
  "porn",
  "sex",
  "hentai",
  "xxx",
  "occho",
  "chode",
  "matday",
  "khonnan",
  "sucvat",
  "concho",
  "thangcho",
  "condien",
];

// Kiểm tra nguyên văn chữ thường (giữ dấu tiếng Việt) để phân biệt rõ từ tục với từ lành tính
const PROFANITY_RAW_EXACT_WORDS = [
  "dit",
  "du",
  "deo",
  "lon",
  "cac",
  "buoi",
  "ngu",
  "địt",
  "đụ",
  "đéo",
  "lồn",
  "cặc",
  "buồi",
  "đĩ",
  "điếm",
  "đm",
  "đmm",
  "đkm",
  "đcm",
];

// Chặn cụm từ tục có dấu hoặc ghép chặt không gây nhầm tên người Việt ("Phúc", "Cúc", "Hải", "Đức", "Ngọc"...)
const PROFANITY_RAW_SUBSTRINGS = [
  "địt",
  "đụ",
  "đéo",
  "lồn",
  "cặc",
  "buồi",
  "đĩ",
  "điếm",
  "đm",
  "đmm",
  "đkm",
  "đcm",
  "óc chó",
  "mất dạy",
  "khốn nạn",
  "súc vật",
  "chó đẻ",
  "con chó",
  "thằng chó",
  "con điên",
  "bú cu",
  "bú lồn",
  "mẹ mày",
  "bố mày",
  "đjt",
  "vãi lồn",
  "vãi cặc",
  "ditme",
  "dume",
  "duma",
  "vailon",
  "vailol",
  "vaicac",
  "concac",
  "cailon",
  "cailol",
  "buoil",
  "fucking",
  "motherfucker",
  "asshole",
  "bullshit",
  "occho",
  "sucvat",
  "matday",
  "khonnan",
  "chode",
  "thangcho",
  "concho",
  "condien",
  "bucu",
  "buscu",
  "dumamay",
  "ditmemay",
  "conmemay",
];

// Riêng "cô" chỉ chặn khi ghép với từ mạo danh vai trò giảng viên để tránh chặn tên/biệt danh vô hại như "Cỏ Xanh", "Cô Đơn"
const TEACHER_TITLE_IMPER_RE =
  /\b(?:thay|co)\s*(?:giao|gv|admin|fbu|tieng\s*anh|anh|han|trung|day|lop)\b/i;

const CONTACT_SUBSTRINGS = [
  "gmail",
  "gmai",
  "gmall",
  "email",
  "e-mail",
  "yahoo",
  "outlook",
  "hotmail",
  "icloud",
  "protonmail",
  "http",
  "https",
  "www",
  "zalome",
  "bitly",
  "tinyurl",
  "facebook",
  "fbcom",
  "tiktok",
  "instagram",
  "telegram",
  "discord",
  "youtube",
  "tme/",
];

const DOMAIN_RE =
  /(?:^|[\s(])(?:[a-z0-9-]+\.)+(?:com|vn|net|org|io|me|edu|gov|info|xyz|gg|cc|tk|ml|ga|cf|co|ly|tv|app|dev|ai|shop|store|online|site|club|live|be|gl|ru|cn)(?:$|[\s/.,;:)!?])/i;

const DISGUISED_DOT_DOMAIN_RE =
  /\b(?:[a-z0-9-]{2,})\s*(?:\(dot\)|\[dot\]|\s+cham\s+)\s*(?:com|vn|net|org|io|me|edu|xyz|info)\b/i;

const ALLOWED_CHARS_RE = /^[\p{L}\p{N}\p{M}\s._-]+$/u;
const EXCESSIVE_COMBINING_RE = /\p{M}{3,}/u;
const ZERO_WIDTH_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;

export interface NicknameValidationResult {
  ok: boolean;
  value: string | null;
  error?: string;
}

/**
 * Kiểm tra biệt danh sinh viên (tối đa 20 ký tự, được phép bỏ trống):
 * - Chặn SĐT (kể cả chèn dấu chấm/cách/gạch ngang/+84)
 * - Chặn Gmail / email / @ / link / tên miền / MXH
 * - Chặn từ tục tiếng Việt & tiếng Anh (không chặn nhầm tên thường như Phúc, Cúc, Đức, Mèo...)
 * - Chặn mạo danh Admin / Giảng viên / CSKH / tên & mã tài khoản giảng viên/Admin thật trong hệ thống
 */
export function validateStudentNickname(
  rawInput: string | null | undefined,
  options?: { staffIdentifiers?: Array<{ fullName?: string | null; username?: string | null }> }
): NicknameValidationResult {
  if (rawInput === null || rawInput === undefined) {
    return { ok: true, value: null };
  }

  const cleaned = String(rawInput)
    .normalize("NFKC")
    .replace(ZERO_WIDTH_RE, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return { ok: true, value: null };
  }

  const charCount = Array.from(cleaned).length;
  if (charCount > NICKNAME_MAX_LENGTH) {
    return {
      ok: false,
      value: null,
      error: `Biệt danh tối đa ${NICKNAME_MAX_LENGTH} ký tự (hiện có ${charCount} ký tự).`,
    };
  }

  if (charCount < 2) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh cần ít nhất 2 ký tự (hoặc bỏ trống).",
    };
  }

  if (cleaned.includes("@")) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh không được chứa Gmail, email hoặc ký tự @.",
    };
  }

  if (/[:\/\\]|https?:/i.test(cleaned)) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh không được chứa đường dẫn hoặc link.",
    };
  }

  if (EXCESSIVE_COMBINING_RE.test(cleaned) || !ALLOWED_CHARS_RE.test(cleaned)) {
    return {
      ok: false,
      value: null,
      error:
        "Biệt danh chỉ gồm chữ cái, số, khoảng trắng và dấu . _ - (không dùng ký tự lạ hoặc biểu tượng).",
    };
  }

  // 1. Chặn số điện thoại / dãy số liên hệ dài (>= 7 chữ số sau khi bỏ khoảng trắng, dấu chấm, gạch ngang, +)
  const digitsOnly = cleaned.replace(/\D/g, "");
  if (digitsOnly.length >= 7) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh không được chứa số điện thoại hoặc dãy số dài.",
    };
  }
  if (/(?:\+?84|0)(?:[\s.\-()]*\d){6,}/.test(cleaned)) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh không được chứa số điện thoại.",
    };
  }

  const rawLower = cleaned.toLowerCase();
  const folded = foldVietnameseForCheck(cleaned);
  const leet = normalizeObfuscation(folded);
  const compactFolded = stripSeparators(folded);
  const compactLeet = stripSeparators(leet);
  const words = folded
    .split(/[^a-z0-9]+/)
    .map((w) => w.trim())
    .filter(Boolean);
  const leetWords = leet
    .split(/[^a-z0-9]+/)
    .map((w) => w.trim())
    .filter(Boolean);

  // 2. Chặn Gmail / email / link / tên miền / mạng xã hội
  if (
    DOMAIN_RE.test(folded) ||
    DISGUISED_DOT_DOMAIN_RE.test(folded) ||
    /(?:zalo|fb|tele|ig|tiktok)\.me/i.test(folded)
  ) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh không được chứa link hoặc tên miền website.",
    };
  }
  for (const term of CONTACT_SUBSTRINGS) {
    const compactTerm = stripSeparators(term);
    if (compactFolded.includes(compactTerm) || compactLeet.includes(compactTerm)) {
      return {
        ok: false,
        value: null,
        error: "Biệt danh không được chứa Gmail, email, link hoặc mạng xã hội.",
      };
    }
  }
  // Chặn số điện thoại kèm từ khóa zalo/lh/call/sđt
  if (
    words.some((w) => w === "zalo" || w === "sdt" || w === "dt") &&
    digitsOnly.length >= 4
  ) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh không được chứa thông tin liên hệ.",
    };
  }

  // 3. Chặn từ tục tiếng Việt & tiếng Anh (phân biệt dấu tiếng Việt tránh chặn nhầm)
  const rawWords = rawLower
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => w.trim())
    .filter(Boolean);
  for (const exactBad of PROFANITY_RAW_EXACT_WORDS) {
    if (rawWords.includes(exactBad)) {
      return {
        ok: false,
        value: null,
        error: "Biệt danh chứa từ ngữ không phù hợp. Vui lòng chọn tên lịch sự hơn.",
      };
    }
  }
  for (const badRaw of PROFANITY_RAW_SUBSTRINGS) {
    if (rawLower.includes(badRaw)) {
      return {
        ok: false,
        value: null,
        error: "Biệt danh chứa từ ngữ không phù hợp. Vui lòng chọn tên lịch sự hơn.",
      };
    }
    const compactBad = stripSeparators(foldVietnameseForCheck(badRaw));
    if (compactBad.length >= 4 && (compactFolded.includes(compactBad) || compactLeet.includes(compactBad))) {
      return {
        ok: false,
        value: null,
        error: "Biệt danh chứa từ ngữ không phù hợp. Vui lòng chọn tên lịch sự hơn.",
      };
    }
  }

  for (const badWord of PROFANITY_WORDS) {
    if (words.includes(badWord) || leetWords.includes(badWord)) {
      return {
        ok: false,
        value: null,
        error: "Biệt danh chứa từ ngữ không phù hợp. Vui lòng chọn tên lịch sự hơn.",
      };
    }
  }
  // Chặn biến thể cố tình thay số/ký tự cho "l0n", "d1t", "c4c"
  if (rawWords.some((w) => /^l[0@o]n$|^d[1!i]t$|^c[4@a]c$/.test(w))) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh chứa từ ngữ không phù hợp. Vui lòng chọn tên lịch sự hơn.",
    };
  }

  // 4. Chặn mạo danh vai trò hệ thống / Admin / Giảng viên
  if (TEACHER_TITLE_IMPER_RE.test(folded)) {
    return {
      ok: false,
      value: null,
      error: "Biệt danh không được mạo danh giảng viên, Admin hoặc hệ thống.",
    };
  }
  for (const term of IMPERSONATION_SUBSTRINGS) {
    const compactTerm = stripSeparators(term);
    if (
      compactFolded.includes(compactTerm) ||
      compactLeet.includes(compactTerm)
    ) {
      return {
        ok: false,
        value: null,
        error: "Biệt danh không được mạo danh giảng viên, Admin hoặc hệ thống.",
      };
    }
  }
  for (const word of IMPERSONATION_WORDS) {
    if (words.includes(word) || leetWords.includes(word)) {
      return {
        ok: false,
        value: null,
        error: "Biệt danh không được mạo danh giảng viên, Admin hoặc hệ thống.",
      };
    }
  }

  // 5. Chặn trùng tên thật / username của giảng viên và Admin trong hệ thống
  const staffIdentifiers = options?.staffIdentifiers ?? [];
  for (const staff of staffIdentifiers) {
    const staffUsername = (staff.username || "").trim();
    if (staffUsername.length >= 3) {
      const compactU = stripSeparators(foldVietnameseForCheck(staffUsername));
      if (compactU.length >= 3 && (compactFolded === compactU || compactFolded.includes(compactU))) {
        return {
          ok: false,
          value: null,
          error: "Biệt danh không được trùng mã tài khoản giảng viên/Admin.",
        };
      }
    }

    const staffName = (staff.fullName || "").trim();
    if (!staffName) continue;
    const foldedStaff = foldVietnameseForCheck(staffName);
    const compactStaff = stripSeparators(foldedStaff);
    if (compactStaff.length >= 4 && compactFolded.includes(compactStaff)) {
      return {
        ok: false,
        value: null,
        error: "Biệt danh không được chứa tên giảng viên hoặc Admin.",
      };
    }

    const nameParts = foldedStaff.split(/\s+/).filter(Boolean);
    if (nameParts.length >= 2) {
      // Chặn ghép 2 chữ cuối của tên giảng viên/Admin (VD: "duyhung", "thay duyhung") để chống mạo danh
      const lastTwo = nameParts.slice(-2).join("");
      if (lastTwo.length >= 6 && compactFolded.includes(lastTwo)) {
        return {
          ok: false,
          value: null,
          error: "Biệt danh không được chứa tên giảng viên hoặc Admin.",
        };
      }
      const lastOne = nameParts[nameParts.length - 1];
      if (
        lastOne.length >= 2 &&
        words.some((w) => w === "thay" || w === "co" || w === "gv" || w === "admin") &&
        words.includes(lastOne)
      ) {
        return {
          ok: false,
          value: null,
          error: "Biệt danh không được mạo danh giảng viên hoặc Admin.",
        };
      }
    }
  }

  return { ok: true, value: cleaned };
}

export function getNicknameCooldownMs(isPremium: boolean): number {
  return isPremium
    ? PREMIUM_NICKNAME_COOLDOWN_MS
    : STANDARD_NICKNAME_COOLDOWN_MS;
}

export function checkNicknameCooldown(params: {
  nicknameUpdatedAt: Date | string | null | undefined;
  isPremium: boolean;
  now?: Date;
}): {
  canChange: boolean;
  nextAllowedAt: Date | null;
  remainingMs: number;
  cooldownDays: number;
  message: string | null;
} {
  const cooldownDays = params.isPremium
    ? PREMIUM_NICKNAME_COOLDOWN_DAYS
    : STANDARD_NICKNAME_COOLDOWN_DAYS;
  const cooldownMs = getNicknameCooldownMs(params.isPremium);

  if (!params.nicknameUpdatedAt) {
    return {
      canChange: true,
      nextAllowedAt: null,
      remainingMs: 0,
      cooldownDays,
      message: null,
    };
  }

  const lastMs = new Date(params.nicknameUpdatedAt).getTime();
  if (!Number.isFinite(lastMs)) {
    return {
      canChange: true,
      nextAllowedAt: null,
      remainingMs: 0,
      cooldownDays,
      message: null,
    };
  }

  const nowMs = (params.now ?? new Date()).getTime();
  const nextMs = lastMs + cooldownMs;
  const remainingMs = Math.max(0, nextMs - nowMs);
  if (remainingMs <= 0) {
    return {
      canChange: true,
      nextAllowedAt: null,
      remainingMs: 0,
      cooldownDays,
      message: null,
    };
  }

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  const waitParts: string[] = [];
  if (days > 0) waitParts.push(`${days} ngày`);
  if (hours > 0) waitParts.push(`${hours} giờ`);
  if (days === 0 && hours === 0 && mins > 0) waitParts.push(`${mins} phút`);

  const tierText = params.isPremium
    ? "Tài khoản Premium đổi biệt danh tối đa 1 lần/ngày"
    : "Sinh viên thường đổi biệt danh tối đa 1 lần/7 ngày";

  return {
    canChange: false,
    nextAllowedAt: new Date(nextMs),
    remainingMs,
    cooldownDays,
    message: `${tierText}. Bạn có thể đổi lại sau ${waitParts.join(" ") || "ít phút"}.`,
  };
}
