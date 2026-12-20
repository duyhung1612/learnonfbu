import type { Role, SloganAudience, SloganCategory } from "@prisma/client";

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
  { token: "{ten}", desc: "Tên gọi ngắn (không kèm MSSV/email/SĐT)" },
  { token: "{hoc_phan}", desc: "Tên học phần / lớp đang học (tự luân phiên)" },
  { token: "{chuoi}", desc: "Số ngày học liên tiếp thực tế (chỉ hiện khi > 0)" },
  { token: "{tien_do}", desc: "Số bài đã xong/tổng giao (vd: 3/5)" },
  { token: "{so_bai_chua_lam}", desc: "Số bài kiểm tra chưa làm thực tế" },
  { token: "{so_the_on}", desc: "Số thẻ ôn tập đến hạn hôm nay" },
  { token: "{phan_yeu}", desc: "Dạng câu hỏi còn yếu (từ bài sai thực tế)" },
  { token: "{su_kien}", desc: "Tên dịp lễ / sự kiện (nếu đặt)" },
];

export const DEFAULT_GUEST_SLOGANS = [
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
  speedSeconds: number;
  messages: string[];
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\s.-]?){9,13}/;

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
