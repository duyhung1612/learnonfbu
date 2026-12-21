import {
  getVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";

export const STANDARD_STUDENT_DAILY_MAX_ATTEMPTS = 2;
export const PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS = 10;

export function resolveStudentEffectiveMaxAttempts(params: {
  baseMaxAttempts?: number | null;
  extraAttempts?: number | null;
  isPremium: boolean;
}): number {
  return params.isPremium
    ? PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS
    : STANDARD_STUDENT_DAILY_MAX_ATTEMPTS;
}

export function resolveStudentDailyMaxAttempts(isPremium: boolean): number {
  return resolveStudentEffectiveMaxAttempts({ isPremium });
}

export function getVietnamDayBoundsUtc(now: Date = new Date()): {
  dateKey: string;
  startUtc: Date;
  nextDayStartUtc: Date;
} {
  const dateKey = getVietnamDateKey(now);
  const nextDateKey = shiftVietnamDateKey(dateKey, 1);
  return {
    dateKey,
    startUtc: new Date(`${dateKey}T00:00:00+07:00`),
    nextDayStartUtc: new Date(`${nextDateKey}T00:00:00+07:00`),
  };
}

export function formatVietnamResetShortDate(input: Date | string): string {
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return "";
  const dateKey = getVietnamDateKey(dt);
  const [, mm, dd] = dateKey.split("-");
  return mm && dd ? `${dd}/${mm}` : dateKey;
}

export function formatVietnamResetLabel(input: Date | string): string {
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return "00:00 ngày mai (giờ Việt Nam)";
  const dateKey = getVietnamDateKey(dt);
  const [yyyy, mm, dd] = dateKey.split("-");
  if (!yyyy || !mm || !dd) return "00:00 ngày mai (giờ Việt Nam)";
  return `00:00 ngày ${dd}/${mm}/${yyyy} (giờ Việt Nam)`;
}

export function formatDailyRemainingText(
  remainingToday: number,
  dailyMaxAttempts: number
): string {
  const safeRemaining = Math.max(0, Math.floor(remainingToday));
  return `Còn ${safeRemaining}/${dailyMaxAttempts} lượt hôm nay`;
}

export function isAttemptInVietnamDay(
  attempt: { startedAt: Date | string; deletedAt?: Date | string | null },
  bounds: { startUtc: Date; nextDayStartUtc: Date }
): boolean {
  if (attempt.deletedAt) return false;
  const dt =
    attempt.startedAt instanceof Date
      ? attempt.startedAt
      : new Date(attempt.startedAt);
  if (Number.isNaN(dt.getTime())) return false;
  return dt >= bounds.startUtc && dt < bounds.nextDayStartUtc;
}

export interface DailyAttemptSummary {
  dateKey: string;
  startUtc: Date;
  nextDayStartUtc: Date;
  dailyMaxAttempts: number;
  usedToday: number;
  remainingToday: number;
  exhaustedToday: boolean;
  overLimitToday: boolean;
}

export function summarizeDailyAttempts(params: {
  attempts: Array<{
    startedAt: Date | string;
    deletedAt?: Date | string | null;
    status: string;
  }>;
  baseMaxAttempts?: number | null;
  extraAttempts?: number | null;
  isPremium: boolean;
  now?: Date;
}): DailyAttemptSummary {
  const bounds = getVietnamDayBoundsUtc(params.now);
  const dailyMaxAttempts = resolveStudentEffectiveMaxAttempts({
    baseMaxAttempts: params.baseMaxAttempts,
    extraAttempts: params.extraAttempts,
    isPremium: params.isPremium,
  });
  const usedToday = params.attempts.filter((a) =>
    isAttemptInVietnamDay(a, bounds)
  ).length;
  const remainingToday = Math.max(0, dailyMaxAttempts - usedToday);
  const hasActiveAttempt = params.attempts.some(
    (a) => !a.deletedAt && a.status === "IN_PROGRESS"
  );
  const overLimitToday = usedToday > dailyMaxAttempts;
  const exhaustedToday = usedToday >= dailyMaxAttempts && !hasActiveAttempt;

  return {
    dateKey: bounds.dateKey,
    startUtc: bounds.startUtc,
    nextDayStartUtc: bounds.nextDayStartUtc,
    dailyMaxAttempts,
    usedToday,
    remainingToday,
    exhaustedToday,
    overLimitToday,
  };
}

export function formatDailyExhaustedMessage(
  usedToday: number,
  dailyMaxAttempts: number,
  nextDayStartUtc?: Date | string
): string {
  const resetText = nextDayStartUtc
    ? formatVietnamResetLabel(nextDayStartUtc)
    : "00:00 ngày mai (giờ Việt Nam)";
  if (usedToday > dailyMaxAttempts) {
    return `Bạn đã làm ${usedToday}/${dailyMaxAttempts} lượt hôm nay (vượt giới hạn mới ${dailyMaxAttempts} lượt/ngày/bài) nên không thể làm thêm hôm nay. Lượt làm bài sẽ tự động reset lúc ${resetText}, không cộng dồn lượt chưa dùng.`;
  }
  return `Bạn đã dùng hết ${usedToday}/${dailyMaxAttempts} lượt làm bài hôm nay. Lượt làm bài sẽ tự động reset lúc ${resetText}, không cộng dồn lượt chưa dùng.`;
}
