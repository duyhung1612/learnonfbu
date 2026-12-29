import crypto from "crypto";

export type EmailPriority = "HIGH" | "LOW";

export type EmailErrorKind = "QUOTA" | "PERMANENT" | "TEMPORARY";

export const TRANSACTIONAL_HIGH_EVENT_TYPES = new Set<string>([
  "ADMIN_ACCOUNT_CREATED",
  "GOOGLE_FORM_RESEND_CREDENTIALS",
  "GOOGLE_FORM_RECOVERY_402",
  "ACCOUNT_APPROVED",
  "ACCOUNT_LOCKED",
  "ACCOUNT_UNLOCKED",
  "PREMIUM_GRANTED",
  "ACCOUNT_DELETED_TRASH",
  "ACCOUNT_RESTORED",
  "ACCOUNT_PURGED",
  "TEACHER_STUDENT_LIFECYCLE",
  "PASSWORD_RESET_TEMP",
  "ORDER_CREATED",
  "ORDER_CONFIRMED",
  "REGISTRATION_PENDING",
  "PAYMENT_PENDING_APPROVAL",
  "ENROLLMENT_APPROVED",
  "APPROVAL_REJECTED",
  "TOEIC_PAYMENT_INSTRUCTIONS",
  "TOEIC_ACCOUNT_ISSUED",
  "TOEIC_ENROLLED_EXISTING",
  "TOEIC_ALREADY_ENROLLED",
  "SYSTEM_TEST",
]);

export const NOTIFICATION_LOW_EVENT_TYPES = new Set<string>([
  "NEW_EXAM",
  "ONE_ATTEMPT_LEFT",
  "EXPIRING_3_DAYS",
  "ADMIN_NOTICE",
  "PROMO_TOEIC",
]);

export const MAX_EMAIL_RETRIES = 5;

export function getEmailPriority(eventType: string): EmailPriority {
  return NOTIFICATION_LOW_EVENT_TYPES.has(eventType) ? "LOW" : "HIGH";
}

export function isNotificationEmailEvent(eventType: string): boolean {
  return NOTIFICATION_LOW_EVENT_TYPES.has(eventType);
}

function clampEnvInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const num = Number(raw?.trim());
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

/**
 * Mở rộng hạn mức gửi Gmail tạm thời CHỈ trong ngày 22/12/2026 (giờ Việt Nam).
 * Từ 00:00:00 ngày 23/12/2026 (+07:00), hệ thống tự động đóng về mức mặc định an toàn.
 * Lưu ý: trần 480/24h vẫn giữ biên an toàn dưới giới hạn cứng ~500 thư/24h của Gmail cá nhân.
 */
const TEMP_GMAIL_LIMIT_BOOST_START_MS = Date.parse("2026-12-22T00:00:00+07:00");
const TEMP_GMAIL_LIMIT_BOOST_END_MS = Date.parse("2026-12-23T00:00:00+07:00");
const TEMP_GMAIL_DAILY_LIMIT = 480;
const TEMP_GMAIL_HOURLY_LIMIT = 180;
const TEMP_GMAIL_PER_MINUTE_LIMIT = 15;

export function isTempGmailLimitBoostActive(nowMs = Date.now()): boolean {
  return (
    nowMs >= TEMP_GMAIL_LIMIT_BOOST_START_MS &&
    nowMs < TEMP_GMAIL_LIMIT_BOOST_END_MS
  );
}

/**
 * Giới hạn an toàn dưới ngưỡng Gmail cá nhân (~500 thư/24h):
 * - Mặc định: 400/24h (cảnh báo vàng 70% = 280, đỏ & tạm dừng thư thông báo 85% = 340), 60/giờ (thông báo nhường >= 40/giờ), 8/phút (thông báo nhường >= 4/phút).
 * - Tạm mở ngày 22/12/2026 (giờ VN): 480/24h (cảnh báo 336, tạm dừng thông báo 408 để giữ 72 suất cho thư tài khoản/mật khẩu), 180/giờ, 15/phút; tự đóng về mặc định lúc 00:00 23/12/2026.
 */
export function getGmailSafeLimits(nowMs = Date.now()): {
  perMinuteLimit: number;
  lowPerMinuteLimit: number;
  hourlyLimit: number;
  lowHourlyLimit: number;
  dailyLimit: number;
  dailyWarnThreshold: number;
  dailyCriticalThreshold: number;
} {
  const boostActive = isTempGmailLimitBoostActive(nowMs);
  const baseDailyLimit = clampEnvInt(process.env.GMAIL_SAFE_DAILY_LIMIT, 400, 20, 480);
  const baseHourlyLimit = clampEnvInt(process.env.GMAIL_SAFE_HOURLY_LIMIT, 60, 5, 120);
  const basePerMinuteLimit = clampEnvInt(process.env.GMAIL_SAFE_PER_MINUTE, 8, 1, 20);
  const dailyLimit = boostActive
    ? Math.max(baseDailyLimit, TEMP_GMAIL_DAILY_LIMIT)
    : baseDailyLimit;
  const hourlyLimit = boostActive
    ? Math.max(baseHourlyLimit, TEMP_GMAIL_HOURLY_LIMIT)
    : baseHourlyLimit;
  const perMinuteLimit = boostActive
    ? Math.max(basePerMinuteLimit, TEMP_GMAIL_PER_MINUTE_LIMIT)
    : basePerMinuteLimit;
  return {
    perMinuteLimit,
    lowPerMinuteLimit: Math.max(1, Math.floor(perMinuteLimit / 2)),
    hourlyLimit,
    lowHourlyLimit: Math.max(2, Math.floor((hourlyLimit * 2) / 3)),
    dailyLimit,
    dailyWarnThreshold: Math.max(10, Math.floor(dailyLimit * 0.7)),
    dailyCriticalThreshold: Math.max(15, Math.floor(dailyLimit * 0.85)),
  };
}

export type GmailWarningLevel = "ok" | "warn" | "critical" | "blocked";

export function evaluateGmailBudget(params: {
  sent1m: number;
  sent1h: number;
  sent24h: number;
  pendingHighCount: number;
  nowMs?: number;
}): {
  warningLevel: GmailWarningLevel;
  allowHigh: boolean;
  allowLow: boolean;
  dailyLimit: number;
  hourlyLimit: number;
  perMinuteLimit: number;
  reason?: string;
} {
  const limits = getGmailSafeLimits(params.nowMs);
  let warningLevel: GmailWarningLevel = "ok";
  let allowHigh = true;
  let allowLow = true;
  let reason: string | undefined;

  if (params.sent24h >= limits.dailyLimit) {
    warningLevel = "blocked";
    allowHigh = false;
    allowLow = false;
    reason = `Đã đạt ngưỡng an toàn ${params.sent24h}/${limits.dailyLimit} thư trong 24 giờ qua. Tạm xếp hàng chờ để tránh khóa Gmail.`;
  } else if (params.sent1h >= limits.hourlyLimit) {
    warningLevel = "blocked";
    allowHigh = false;
    allowLow = false;
    reason = `Đã đạt ngưỡng an toàn ${params.sent1h}/${limits.hourlyLimit} thư trong 1 giờ qua. Tạm xếp hàng chờ để giảm nhịp gửi.`;
  } else if (params.sent1m >= limits.perMinuteLimit) {
    warningLevel = "critical";
    allowHigh = false;
    allowLow = false;
    reason = `Đã đạt giới hạn nhịp ${params.sent1m}/${limits.perMinuteLimit} thư/phút. Tạm xếp hàng chờ ít giây.`;
  } else if (params.sent24h >= limits.dailyCriticalThreshold) {
    warningLevel = "critical";
    allowLow = false;
    reason = `Sắp chạm giới hạn Gmail (${params.sent24h}/${limits.dailyLimit} thư/24h). Tạm dừng gửi thư thông báo để ưu tiên thư tài khoản/mật khẩu.`;
  } else if (params.sent24h >= limits.dailyWarnThreshold) {
    warningLevel = "warn";
    reason = `Lưu lượng Gmail đang tăng (${params.sent24h}/${limits.dailyLimit} thư/24h). Hệ thống đang giãn nhịp gửi thư thông báo.`;
  }

  if (allowLow && params.pendingHighCount > 0) {
    allowLow = false;
    reason =
      reason ||
      `Đang có ${params.pendingHighCount} thư giao dịch ưu tiên cao chờ gửi. Tạm hoãn thư thông báo.`;
  }
  if (allowLow && params.sent1h >= limits.lowHourlyLimit) {
    allowLow = false;
    reason =
      reason ||
      `Thư thông báo tạm nghỉ ở ${params.sent1h}/${limits.hourlyLimit} thư/giờ để giữ hạn mức cho thư tài khoản/mật khẩu.`;
  }
  if (allowLow && params.sent1m >= limits.lowPerMinuteLimit) {
    allowLow = false;
    reason =
      reason ||
      `Đang giãn nhịp thư thông báo (${params.sent1m}/${limits.lowPerMinuteLimit} thư/phút).`;
  }

  return {
    warningLevel,
    allowHigh,
    allowLow,
    dailyLimit: limits.dailyLimit,
    hourlyLimit: limits.hourlyLimit,
    perMinuteLimit: limits.perMinuteLimit,
    reason,
  };
}

export function isGmailAuthOrLockError(
  errorText: string | null | undefined
): boolean {
  if (!errorText) return false;
  return /534[- ]5\.7\.(?:9|14)|535[- ]5\.7\.8|invalid login|username and password not accepted|application-specific password|please log in via your web browser|account (?:has been )?(?:locked|disabled|suspended)|421[- ]4\.7\.0|454[- ]4\.7\.0|temporary system problem|verification required/i.test(
    errorText
  );
}

export function classifyEmailError(errorText: string | null | undefined): EmailErrorKind {
  if (!errorText) return "TEMPORARY";
  if (
    /550[- ]5\.4\.5|daily (?:user )?sending limit|sending limit exceeded|user[- ]rate limit exceeded|quota exceeded|too many emails per second/i.test(
      errorText
    )
  ) {
    return "QUOTA";
  }
  if (
    /550[- ]5\.1\.(?:1|10)|550[- ]5\.2\.1|554[- ]5\.1\.2|553[- ]5\.1\.3|501[- ]5\.1\.3|user unknown|unknown user|no such user|does not exist|recipient address rejected|recipient not found|mailbox unavailable|mailbox not found|no mailbox here|bad destination mailbox|bad recipient|invalid recipient|invalid address|domain not found|unrouteable address|address rejected|account (?:has been )?disabled/i.test(
      errorText
    )
  ) {
    return "PERMANENT";
  }
  return "TEMPORARY";
}

export function computeEmailRetryDelayMs(retryCount: number, isQuota = false): number {
  if (isQuota) {
    // Khi chạm hạn mức Gmail, chờ dài hơn (30 phút -> 2 giờ -> 6 giờ -> 12 giờ)
    const steps = [30, 120, 360, 720];
    const minutes = steps[Math.min(Math.max(0, retryCount - 1), steps.length - 1)];
    return minutes * 60_000;
  }
  // Lỗi tạm thời: 5 phút -> 15 phút -> 45 phút -> 2 giờ -> 6 giờ
  const steps = [5, 15, 45, 120, 360];
  const minutes = steps[Math.min(Math.max(0, retryCount - 1), steps.length - 1)];
  return minutes * 60_000;
}

const META_PREFIX_REGEX = /^\[r=(\d+)\|n=(\d+)\]\s*/;

export function redactPotentialSecrets(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/(mật khẩu tạm\s*[:=]\s*)\S+/gi, "$1[đã ẩn]")
    .replace(/(password\s*[:=]\s*)\S+/gi, "$1[đã ẩn]");
}

export function formatQueuedErrorDetail(params: {
  retryCount: number;
  nextRetryAtMs: number;
  reason: string;
}): string {
  const safeReason = redactPotentialSecrets(params.reason).replace(/\s+/g, " ").trim();
  const prefix = `[r=${Math.max(0, Math.floor(params.retryCount))}|n=${Math.max(
    0,
    Math.floor(params.nextRetryAtMs)
  )}] `;
  return `${prefix}${safeReason}`.slice(0, 500);
}

export function parseQueuedErrorDetail(raw: string | null | undefined): {
  retryCount: number;
  nextRetryAtMs: number;
  cleanMessage: string;
} {
  if (!raw) return { retryCount: 0, nextRetryAtMs: 0, cleanMessage: "" };
  const match = raw.match(META_PREFIX_REGEX);
  if (!match) {
    return {
      retryCount: 0,
      nextRetryAtMs: 0,
      cleanMessage: redactPotentialSecrets(raw).trim(),
    };
  }
  const retryCount = Number(match[1]) || 0;
  const nextRetryAtMs = Number(match[2]) || 0;
  const cleanMessage = redactPotentialSecrets(raw.slice(match[0].length)).trim();
  return { retryCount, nextRetryAtMs, cleanMessage };
}

function getUnsubscribeSecret(): string {
  const explicit =
    process.env.EMAIL_UNSUBSCRIBE_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    process.env.GMAIL_APP_PASSWORD?.trim();
  if (explicit) return explicit;
  return "learn-on-fbu-dev-unsubscribe-secret";
}

function signUnsubscribePayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getUnsubscribeSecret())
    .update(`fbu_unsub_v1:${payloadB64}`)
    .digest("base64url");
}

export function createUnsubscribeToken(userId: string, email: string): string {
  const payloadJson = JSON.stringify({
    u: userId,
    e: email.trim().toLowerCase(),
  });
  const payloadB64 = Buffer.from(payloadJson, "utf8").toString("base64url");
  const sig = signUnsubscribePayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifyUnsubscribeToken(
  token: string | null | undefined
): { userId: string; email: string } | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;
  const expected = signUnsubscribePayload(payloadB64);
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { u?: unknown; e?: unknown };
    if (typeof parsed.u !== "string" || !parsed.u.trim()) return null;
    if (typeof parsed.e !== "string" || !parsed.e.includes("@")) return null;
    return {
      userId: parsed.u.trim(),
      email: parsed.e.trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

export function sanitizeEmailSubject(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/!{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const CREDENTIAL_HIGH_EVENT_TYPES = new Set<string>([
  "ADMIN_ACCOUNT_CREATED",
  "GOOGLE_FORM_RESEND_CREDENTIALS",
  "GOOGLE_FORM_RECOVERY_402",
]);

/**
 * Sắp xếp và lọc các bản ghi hàng đợi đến hạn gửi:
 * - Luôn ưu tiên HIGH (tạo tài khoản, mật khẩu, duyệt lớp, đơn hàng) trước LOW (bài mới, nhắc hạn).
 * - Trong cùng mức ưu tiên, xử lý cũ nhất trước (FIFO) để không bỏ sót sinh viên chờ lâu.
 * - Bỏ qua các dòng chưa đến nextRetryAtMs hoặc đã vượt số lần thử lại tối đa.
 */
export function selectPrioritizedQueueRows<
  T extends {
    eventType: string;
    errorDetail: string | null;
    createdAt: Date;
    status: string;
  }
>(rows: T[], nowMs: number): T[] {
  const due = rows.filter((row) => {
    const meta = parseQueuedErrorDetail(row.errorDetail);
    if (meta.retryCount >= MAX_EMAIL_RETRIES) return false;
    if (meta.nextRetryAtMs > nowMs) return false;
    return true;
  });

  return due.sort((a, b) => {
    const pa = getEmailPriority(a.eventType) === "HIGH" ? 0 : 1;
    const pb = getEmailPriority(b.eventType) === "HIGH" ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}
