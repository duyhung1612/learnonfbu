import {
  getVietnamDateKey,
  shiftVietnamDateKey,
} from "@/lib/dashboard-analytics";

export const STANDARD_STUDENT_DAILY_MAX_ATTEMPTS = 5;
export const PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS = 20;

export function resolveStudentEffectiveMaxAttempts(params: {
  baseMaxAttempts?: number | null;
  extraAttempts?: number | null;
  isPremium: boolean;
}): number {
  const tierFloor = params.isPremium
    ? PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS
    : STANDARD_STUDENT_DAILY_MAX_ATTEMPTS;
  const teacherBase =
    typeof params.baseMaxAttempts === "number" &&
    Number.isFinite(params.baseMaxAttempts)
      ? Math.max(0, Math.floor(params.baseMaxAttempts))
      : 0;
  const validExtra =
    typeof params.extraAttempts === "number" &&
    Number.isFinite(params.extraAttempts)
      ? Math.max(0, Math.floor(params.extraAttempts))
      : 0;
  return Math.max(teacherBase, tierFloor) + validExtra;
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
  const exhaustedToday = usedToday >= dailyMaxAttempts && !hasActiveAttempt;

  return {
    dateKey: bounds.dateKey,
    startUtc: bounds.startUtc,
    nextDayStartUtc: bounds.nextDayStartUtc,
    dailyMaxAttempts,
    usedToday,
    remainingToday,
    exhaustedToday,
  };
}

export function formatDailyExhaustedMessage(
  usedToday: number,
  dailyMaxAttempts: number
): string {
  return `Bạn đã dùng hết ${usedToday}/${dailyMaxAttempts} lượt làm bài hôm nay. Lượt làm bài sẽ tự động reset vào 00:00 ngày mai (giờ Việt Nam, không cộng dồn lượt thừa), hẹn bạn mai làm tiếp nhé!`;
}
