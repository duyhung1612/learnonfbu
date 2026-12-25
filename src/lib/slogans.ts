import type {
  Role,
  SloganAudience,
  SloganCategory,
  SloganPreferenceMode,
  SloganSpeedMode,
} from "@prisma/client";
import { TOEIC_PROMO_SLOGAN_TEXT } from "@/lib/toeic-order-shared";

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
  rawText: string;
  resolvedText: string;
  category: SloganCategory;
  categoryLabel: string;
  eventLabel: string | null;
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

export const SLOGAN_CATEGORY_OPTIONS: Array<{
  value: SloganCategory;
  label: string;
}> = [
  { value: "WELCOME", label: "Chào mừng / Mặc định" },
  { value: "GUEST", label: "Khách chưa đăng nhập" },
  { value: "STUDY", label: "Nhắc học phần / Lớp" },
  { value: "STREAK", label: "Giữ chuỗi ngày học" },
  { value: "PROGRESS", label: "Tiến độ học tập" },
  { value: "PENDING", label: "Bài chưa làm" },
  { value: "WEAK_AREA", label: "Phần còn yếu" },
  { value: "EVENT", label: "Dịp lễ / Sự kiện" },
];

export const SLOGAN_AUDIENCE_OPTIONS: Array<{
  value: SloganAudience;
  label: string;
}> = [
  { value: "ALL", label: "Tất cả tài khoản" },
  { value: "STUDENT", label: "Sinh viên" },
  { value: "TEACHER", label: "Giáo viên" },
  { value: "GUEST", label: "Khách chưa đăng nhập" },
];

export const SLOGAN_PLACEHOLDERS: Array<{ token: string; desc: string }> = [
  { token: "{ten}", desc: "Tên gọi ngắn (không kèm MSV/email/SĐT)" },
  { token: "{hoc_phan}", desc: "Tên học phần / lớp đang học (tự luân phiên)" },
  { token: "{chuoi}", desc: "Số ngày học liên tiếp thực tế (chỉ hiện khi > 0)" },
  { token: "{tien_do}", desc: "Số bài đã xong/tổng giao (vd: 3/5)" },
  { token: "{so_bai_chua_lam}", desc: "Số bài kiểm tra chưa làm thực tế" },
  { token: "{so_the_on}", desc: "Số thẻ ôn tập đến hạn hôm nay" },
  { token: "{phan_yeu}", desc: "Dạng câu hỏi còn yếu (từ bài sai thực tế)" },
  { token: "{su_kien}", desc: "Tên dịp lễ / sự kiện (nếu đặt)" },
];

export const DEFAULT_GUEST_SLOGANS = [
  TOEIC_PROMO_SLOGAN_TEXT,
  "Chào mừng bạn đến với Learn on FBU — nền tảng luyện tập và kiểm tra trực tuyến dành cho sinh viên FBU!",
  "Học mỗi ngày một chút, vững vàng kiến thức cho mọi kỳ thi cùng Learn on FBU.",
];

export interface SloganTemplateDTO {
  id: string;
  text: string;
  category: SloganCategory;
  audience: SloganAudience;
  eventLabel: string | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalizedSloganContext {
  isAuthenticated: boolean;
  role?: Role;
  fullName?: string;
  username?: string;
  courses: string[];
  currentStreak: number;
  completedExamsCount: number;
  assignedExamsCount: number;
  pendingExamsCount: number;
  dueReviewCount: number;
  weakAreaLabel: string | null;
}

export interface PersonalizedSloganPayload {
  enabled: boolean;
  globalEnabled?: boolean;
  speedSeconds: number;
  messages: string[];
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

// Riêng các từ không dấu có thể trùng chữ tiếng Việt lành tính ("lon" -> "lớn", "cac" -> "các", "buoi" -> "buổi", "dit" -> hiền hơn, "dm" -> hiếm)
// Ta chỉ khớp dạng không dấu khi CHÍNH XÁC chữ không dấu đó trong bản gốc (KHÔNG bỏ dấu cho nhóm nhạy cảm này).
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

  // 1. Cụm từ / từ có dấu tiếng Việt chính xác
  for (const phrase of OFFENSIVE_ACCENTED_PHRASES) {
    if (spacedLower.includes(` ${phrase} `)) {
      return true;
    }
  }

  // 2. Token ngắn/chữ cái nguyên bản (KHÔNG strip dấu để không chặn nhầm "lớn", "các", "buổi")
  const rawTokens = lower.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
  for (const tok of rawTokens) {
    if (STRICT_EXACT_RAW_TOKENS.has(tok)) {
      return true;
    }
  }

  // 3. Cụm từ nhiều chữ (so khớp cả có dấu & bỏ dấu để chặn kiểu viết không dấu cố tình)
  const plainSpaced = ` ${stripVietnameseDiacritics(lower)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
  for (const phrase of OFFENSIVE_PLAIN_TOKENS_OR_PHRASES) {
    if (!phrase.includes(" ")) continue;
    if (plainSpaced.includes(` ${phrase} `)) {
      return true;
    }
  }

  // 4. Các mẫu che ký tự cố ý (f*ck, d*m, v.c.l, l*n, ...)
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

export function extractShortDisplayName(fullName: string | null | undefined): string {
  const clean = (fullName || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  if (EMAIL_RE.test(clean) || PHONE_RE.test(clean)) return "";
  const parts = clean.split(" ").filter(Boolean);
  const last = parts[parts.length - 1] ?? "";
  // Tránh trả về MSSV hoặc chuỗi có nhiều số
  if (!last || /\d{3,}/.test(last) || last.length > 24) return "";
  return last;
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

export function isSloganTemplateActiveAt(
  tpl: Pick<SloganTemplateDTO, "isActive" | "startsAt" | "endsAt">,
  nowMs: number = Date.now()
): boolean {
  if (!tpl.isActive) return false;
  if (tpl.startsAt) {
    const startMs = Date.parse(tpl.startsAt);
    if (Number.isFinite(startMs) && startMs > nowMs) return false;
  }
  if (tpl.endsAt) {
    const endMs = Date.parse(tpl.endsAt);
    if (Number.isFinite(endMs) && endMs <= nowMs) return false;
  }
  return true;
}

function templateMatchesAudience(
  audience: SloganAudience,
  ctx: PersonalizedSloganContext
): boolean {
  if (!ctx.isAuthenticated) {
    return audience === "GUEST";
  }
  if (audience === "GUEST") return false;
  if (audience === "ALL") return true;
  if (ctx.role === "STUDENT") return audience === "STUDENT";
  if (ctx.role === "TEACHER") return audience === "TEACHER";
  // Admin chỉ nhận mẫu ALL (đã xử lý phía trên)
  return false;
}

function resolveTemplateWithData(
  rawText: string,
  data: {
    ten: string;
    hocPhan: string;
    chuoi: number;
    completedExamsCount: number;
    assignedExamsCount: number;
    pendingExamsCount: number;
    dueReviewCount: number;
    weakAreaLabel: string | null;
    eventLabel: string | null;
    forbiddenTokens: string[];
  }
): string | null {
  let text = rawText;

  if (text.includes("{ten}")) {
    if (!data.ten) return null;
    text = text.replaceAll("{ten}", data.ten);
  }
  if (text.includes("{hoc_phan}")) {
    if (!data.hocPhan) return null;
    text = text.replaceAll("{hoc_phan}", data.hocPhan);
  }
  if (text.includes("{chuoi}")) {
    if (data.chuoi <= 0) return null;
    text = text.replaceAll("{chuoi}", String(data.chuoi));
  }
  if (text.includes("{tien_do}")) {
    if (data.assignedExamsCount <= 0) return null;
    text = text.replaceAll(
      "{tien_do}",
      `${data.completedExamsCount}/${data.assignedExamsCount}`
    );
  }
  if (text.includes("{so_bai_chua_lam}")) {
    if (data.pendingExamsCount <= 0) return null;
    text = text.replaceAll("{so_bai_chua_lam}", String(data.pendingExamsCount));
  }
  if (text.includes("{so_the_on}")) {
    if (data.dueReviewCount <= 0) return null;
    text = text.replaceAll("{so_the_on}", String(data.dueReviewCount));
  }
  if (text.includes("{phan_yeu}")) {
    if (!data.weakAreaLabel) return null;
    text = text.replaceAll("{phan_yeu}", data.weakAreaLabel);
  }
  if (text.includes("{su_kien}")) {
    if (!data.eventLabel) return null;
    text = text.replaceAll("{su_kien}", data.eventLabel);
  }

  // Không để sót biến chưa thay thế
  if (/\{[a-z_]+\}/i.test(text)) return null;

  return sanitizeSloganText(text, data.forbiddenTokens);
}

/**
 * Tạo danh sách slogan chạy ngang cá nhân hóa từ dữ liệu thật của từng tài khoản.
 * Tuyệt đối không bịa số liệu, không chèn Gmail/SĐT/MSSV, tự luân phiên nhiều học phần.
 */
export function buildPersonalizedSlogans(
  templates: SloganTemplateDTO[],
  ctx: PersonalizedSloganContext,
  nowMs: number = Date.now()
): string[] {
  const activeTemplates = templates
    .filter((t) => isSloganTemplateActiveAt(t, nowMs))
    .filter((t) => templateMatchesAudience(t.audience, ctx))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const forbiddenTokens = [ctx.username || ""].filter((t) => t.length >= 4);

  if (!ctx.isAuthenticated) {
    const guestMsgs: string[] = [];
    for (const tpl of activeTemplates) {
      const sanitized = resolveTemplateWithData(tpl.text, {
        ten: "",
        hocPhan: "",
        chuoi: 0,
        completedExamsCount: 0,
        assignedExamsCount: 0,
        pendingExamsCount: 0,
        dueReviewCount: 0,
        weakAreaLabel: null,
        eventLabel: tpl.eventLabel,
        forbiddenTokens: [],
      });
      if (sanitized && !guestMsgs.includes(sanitized)) {
        guestMsgs.push(sanitized);
      }
    }
    if (guestMsgs.length > 0 && !guestMsgs.includes(TOEIC_PROMO_SLOGAN_TEXT)) {
      guestMsgs.unshift(TOEIC_PROMO_SLOGAN_TEXT);
    }
    return guestMsgs.length > 0 ? guestMsgs.slice(0, 6) : DEFAULT_GUEST_SLOGANS;
  }

  const ten = extractShortDisplayName(ctx.fullName);
  const uniqueCourses = Array.from(
    new Set(ctx.courses.map((c) => c.trim()).filter(Boolean))
  ).filter((c) => sanitizeSloganText(c, forbiddenTokens) !== null);

  const results: string[] = [];
  const pushUnique = (msg: string | null) => {
    if (msg && !results.includes(msg)) {
      results.push(msg);
    }
  };

  // 1. Ưu tiên mẫu sự kiện / dịp lễ đang diễn ra
  for (const tpl of activeTemplates.filter((t) => t.category === "EVENT")) {
    pushUnique(
      resolveTemplateWithData(tpl.text, {
        ten,
        hocPhan: uniqueCourses[0] || "",
        chuoi: ctx.currentStreak,
        completedExamsCount: ctx.completedExamsCount,
        assignedExamsCount: ctx.assignedExamsCount,
        pendingExamsCount: ctx.pendingExamsCount,
        dueReviewCount: ctx.dueReviewCount,
        weakAreaLabel: ctx.weakAreaLabel,
        eventLabel: tpl.eventLabel,
        forbiddenTokens,
      })
    );
  }
  if (ctx.role !== "ADMIN" && !results.includes(TOEIC_PROMO_SLOGAN_TEXT)) {
    results.push(TOEIC_PROMO_SLOGAN_TEXT);
  }

  // 2. Luân phiên qua từng học phần đang học/giảng dạy
  const courseBoundTemplates = activeTemplates.filter(
    (t) =>
      t.category === "STUDY" ||
      t.category === "STREAK" ||
      t.category === "PENDING"
  );
  if (uniqueCourses.length > 0 && courseBoundTemplates.length > 0) {
    // Đưa thêm mẫu theo từng học phần để tài khoản học nhiều môn thấy luân phiên rõ ràng
    for (let cIdx = 0; cIdx < Math.min(uniqueCourses.length, 4); cIdx++) {
      const course = uniqueCourses[cIdx];
      let addedForCourse = false;
      for (const tpl of courseBoundTemplates) {
        if (!tpl.text.includes("{hoc_phan}")) continue;
        const msg = resolveTemplateWithData(tpl.text, {
          ten,
          hocPhan: course,
          chuoi: ctx.currentStreak,
          completedExamsCount: ctx.completedExamsCount,
          assignedExamsCount: ctx.assignedExamsCount,
          pendingExamsCount: ctx.pendingExamsCount,
          dueReviewCount: ctx.dueReviewCount,
          weakAreaLabel: ctx.weakAreaLabel,
          eventLabel: tpl.eventLabel,
          forbiddenTokens,
        });
        if (msg && !results.includes(msg)) {
          pushUnique(msg);
          addedForCourse = true;
          break;
        }
      }
      if (!addedForCourse) {
        const studyFallback = courseBoundTemplates.find(
          (t) => t.category === "STUDY" && t.text.includes("{hoc_phan}")
        );
        if (studyFallback) {
          pushUnique(
            resolveTemplateWithData(studyFallback.text, {
              ten,
              hocPhan: course,
              chuoi: ctx.currentStreak,
              completedExamsCount: ctx.completedExamsCount,
              assignedExamsCount: ctx.assignedExamsCount,
              pendingExamsCount: ctx.pendingExamsCount,
              dueReviewCount: ctx.dueReviewCount,
              weakAreaLabel: ctx.weakAreaLabel,
              eventLabel: studyFallback.eventLabel,
              forbiddenTokens,
            })
          );
        }
      }
    }
  }

  // 3. Bổ sung slogan theo dữ liệu thật (chuỗi ngày, tiến độ, bài chưa làm, phần còn yếu)
  const dataTemplates = activeTemplates.filter((t) =>
    ["STREAK", "WEAK_AREA", "PENDING", "PROGRESS", "STUDY"].includes(t.category)
  );
  for (const tpl of dataTemplates) {
    if (results.length >= 6) break;
    pushUnique(
      resolveTemplateWithData(tpl.text, {
        ten,
        hocPhan: uniqueCourses[0] || "",
        chuoi: ctx.currentStreak,
        completedExamsCount: ctx.completedExamsCount,
        assignedExamsCount: ctx.assignedExamsCount,
        pendingExamsCount: ctx.pendingExamsCount,
        dueReviewCount: ctx.dueReviewCount,
        weakAreaLabel: ctx.weakAreaLabel,
        eventLabel: tpl.eventLabel,
        forbiddenTokens,
      })
    );
  }
  if (ctx.role !== "ADMIN" && !results.includes(TOEIC_PROMO_SLOGAN_TEXT)) {
    results.push(TOEIC_PROMO_SLOGAN_TEXT);
  }

  // 4. Nếu chưa có dữ liệu tiến độ, dùng slogan chào mừng / giới thiệu Learn on FBU
  if (results.length < 2) {
    for (const tpl of activeTemplates.filter((t) => t.category === "WELCOME")) {
      if (results.length >= 4) break;
      pushUnique(
        resolveTemplateWithData(tpl.text, {
          ten,
          hocPhan: uniqueCourses[0] || "",
          chuoi: ctx.currentStreak,
          completedExamsCount: ctx.completedExamsCount,
          assignedExamsCount: ctx.assignedExamsCount,
          pendingExamsCount: ctx.pendingExamsCount,
          dueReviewCount: ctx.dueReviewCount,
          weakAreaLabel: ctx.weakAreaLabel,
          eventLabel: tpl.eventLabel,
          forbiddenTokens,
        })
      );
    }
  }

  if (results.length === 0) {
    const safeWelcome = ten
      ? sanitizeSloganText(
          `Chào mừng ${ten} đến với Learn on FBU — học mỗi ngày một chút, vững vàng kiến thức!`,
          forbiddenTokens
        )
      : null;
    return [safeWelcome || DEFAULT_GUEST_SLOGANS[0]];
  }

  return results.slice(0, 6);
}

/**
 * Tạo danh sách mẫu slogan của Admin đã được lọc theo vai trò/thời gian và thay sẵn dữ liệu thật
 * để từng tài khoản xem trước và chọn làm slogan chạy cá nhân.
 */
export function buildUserSloganTemplateOptions(
  templates: SloganTemplateDTO[],
  ctx: PersonalizedSloganContext,
  nowMs: number = Date.now()
): UserSloganTemplateOption[] {
  if (!ctx.isAuthenticated) return [];
  const activeTemplates = templates
    .filter((t) => isSloganTemplateActiveAt(t, nowMs))
    .filter((t) => templateMatchesAudience(t.audience, ctx))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const forbiddenTokens = [ctx.username || ""].filter((t) => t.length >= 4);
  const ten = extractShortDisplayName(ctx.fullName);
  const uniqueCourses = Array.from(
    new Set(ctx.courses.map((c) => c.trim()).filter(Boolean))
  ).filter((c) => sanitizeSloganText(c, forbiddenTokens) !== null);

  const options: UserSloganTemplateOption[] = [];
  for (const tpl of activeTemplates) {
    const resolvedText = resolveTemplateWithData(tpl.text, {
      ten,
      hocPhan: uniqueCourses[0] || "",
      chuoi: ctx.currentStreak,
      completedExamsCount: ctx.completedExamsCount,
      assignedExamsCount: ctx.assignedExamsCount,
      pendingExamsCount: ctx.pendingExamsCount,
      dueReviewCount: ctx.dueReviewCount,
      weakAreaLabel: ctx.weakAreaLabel,
      eventLabel: tpl.eventLabel,
      forbiddenTokens,
    });
    if (!resolvedText) continue;
    const categoryLabel =
      SLOGAN_CATEGORY_OPTIONS.find((c) => c.value === tpl.category)?.label ??
      tpl.category;
    options.push({
      id: tpl.id,
      rawText: tpl.text,
      resolvedText,
      category: tpl.category,
      categoryLabel,
      eventLabel: tpl.eventLabel,
    });
  }
  return options;
}
