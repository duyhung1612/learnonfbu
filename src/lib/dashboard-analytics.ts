export interface DailySubmissionPoint {
  dateKey: string;
  label: string;
  fullDate: string;
  count: number;
}

export interface LatestExamChartItem {
  id: string;
  title: string;
  shortTitle: string;
  shareCode: string;
  isDuplicateTitle: boolean;
  questionCount: number;
  attemptCount: number;
  testAttemptCount: number;
  resultsHref: string;
}

export const MAX_CUSTOM_RANGE_DAYS = 90;

const VN_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Converts a Date to "YYYY-MM-DD" in Asia/Ho_Chi_Minh timezone.
 */
export function getVietnamDateKey(date: Date): string {
  return VN_FORMATTER.format(date);
}

/**
 * Returns today's calendar date string ("YYYY-MM-DD") in Asia/Ho_Chi_Minh timezone.
 */
export function getTodayVietnamDateKey(): string {
  return getVietnamDateKey(new Date());
}

/**
 * Validates strictly formatted "YYYY-MM-DD" calendar dates (e.g., rejects 2026-02-30).
 */
export function isValidDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Shifts a "YYYY-MM-DD" date key by deltaDays cleanly in calendar days.
 */
export function shiftVietnamDateKey(
  dateKey: string,
  deltaDays: number
): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Inclusive calendar day count between fromKey and toKey (both "YYYY-MM-DD").
 */
export function diffInclusiveDays(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const [ty, tm, td] = toKey.split("-").map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000) + 1;
}

export function formatDisplayDateFromKey(dateKey: string): string {
  const [yyyy, mm, dd] = dateKey.split("-");
  if (!yyyy || !mm || !dd) return dateKey;
  return `${dd}/${mm}/${yyyy}`;
}

export function getThirtyDaysAgoDate(): Date {
  const todayKey = getTodayVietnamDateKey();
  const startKey = shiftVietnamDateKey(todayKey, -29);
  return new Date(`${startKey}T00:00:00.000+07:00`);
}

export function buildDailySubmissionSeriesForRange(
  attempts: Array<{ submittedAt: Date | null }>,
  fromKey: string,
  toKey: string
): DailySubmissionPoint[] {
  const countMap = new Map<string, number>();

  for (const a of attempts) {
    if (!a.submittedAt) continue;
    const key = VN_FORMATTER.format(a.submittedAt);
    countMap.set(key, (countMap.get(key) || 0) + 1);
  }

  const totalDays = Math.min(
    Math.max(diffInclusiveDays(fromKey, toKey), 1),
    MAX_CUSTOM_RANGE_DAYS
  );
  const series: DailySubmissionPoint[] = [];

  for (let i = 0; i < totalDays; i++) {
    const key = shiftVietnamDateKey(fromKey, i);
    const [yyyy, mm, dd] = key.split("-");
    series.push({
      dateKey: key,
      label: `${dd}/${mm}`,
      fullDate: `${dd}/${mm}/${yyyy}`,
      count: countMap.get(key) || 0,
    });
  }

  return series;
}

export function buildDailySubmissionSeriesFromCounts(
  countMap: Map<string, number>,
  days = 30
): DailySubmissionPoint[] {
  const todayKey = getTodayVietnamDateKey();
  const fromKey = shiftVietnamDateKey(todayKey, -(days - 1));
  const totalDays = Math.min(Math.max(days, 1), MAX_CUSTOM_RANGE_DAYS);
  const series: DailySubmissionPoint[] = [];

  for (let i = 0; i < totalDays; i++) {
    const key = shiftVietnamDateKey(fromKey, i);
    const [yyyy, mm, dd] = key.split("-");
    series.push({
      dateKey: key,
      label: `${dd}/${mm}`,
      fullDate: `${dd}/${mm}/${yyyy}`,
      count: countMap.get(key) || 0,
    });
  }

  return series;
}

export function buildDailySubmissionSeries(
  attempts: Array<{ submittedAt: Date | null }>,
  days = 30
): DailySubmissionPoint[] {
  const todayKey = getTodayVietnamDateKey();
  const fromKey = shiftVietnamDateKey(todayKey, -(days - 1));
  return buildDailySubmissionSeriesForRange(attempts, fromKey, todayKey);
}

export function truncateExamTitle(title: string, maxLen = 45): string {
  const clean = title.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function buildLatestExamChartItems(
  exams: Array<{
    id: string;
    title: string;
    shareCode: string;
    _count: { questions: number; attempts: number };
  }>,
  testAttemptsByExamId: Record<string, number> = {}
): LatestExamChartItem[] {
  const fullCounts = new Map<string, number>();
  for (const e of exams) {
    const norm = e.title.trim().toLowerCase();
    fullCounts.set(norm, (fullCounts.get(norm) || 0) + 1);
  }

  return exams.map((e) => {
    const cleanTitle = e.title.trim();
    const isDuplicateTitle = (fullCounts.get(cleanTitle.toLowerCase()) || 0) > 1;
    const baseShort = truncateExamTitle(cleanTitle, 45);
    const shortTitle = isDuplicateTitle
      ? `${truncateExamTitle(cleanTitle, 32)} (${e.shareCode})`
      : baseShort;
    return {
      id: e.id,
      title: cleanTitle,
      shortTitle,
      shareCode: e.shareCode,
      isDuplicateTitle,
      questionCount: e._count.questions,
      attemptCount: e._count.attempts,
      testAttemptCount: testAttemptsByExamId[e.id] ?? 0,
      resultsHref: `/teacher/exams/${e.id}/results`,
    };
  });
}

export function buildMostAttemptedExamItems(
  exams: Array<{
    id: string;
    title: string;
    shareCode: string;
    createdAt: Date;
    _count: { questions: number; attempts: number };
  }>,
  limit = 5,
  testAttemptsByExamId: Record<string, number> = {}
): LatestExamChartItem[] {
  const sorted = [...exams].sort((a, b) => {
    if (b._count.attempts !== a._count.attempts) {
      return b._count.attempts - a._count.attempts;
    }
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  return buildLatestExamChartItems(sorted.slice(0, limit), testAttemptsByExamId);
}
