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
  questionCount: number;
  attemptCount: number;
  resultsHref: string;
}

const VN_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const VN_DISPLAY_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export function getThirtyDaysAgoDate(): Date {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  now.setDate(now.getDate() - 29);
  return now;
}

export function buildDailySubmissionSeries(
  attempts: Array<{ submittedAt: Date | null }>,
  days = 30
): DailySubmissionPoint[] {
  const countMap = new Map<string, number>();

  for (const a of attempts) {
    if (!a.submittedAt) continue;
    const key = VN_FORMATTER.format(a.submittedAt);
    countMap.set(key, (countMap.get(key) || 0) + 1);
  }

  const series: DailySubmissionPoint[] = [];
  const today = new Date();
  for (let offset = days - 1; offset >= 0; offset--) {
    const dt = new Date(today.getTime() - offset * 24 * 60 * 60 * 1000);
    const key = VN_FORMATTER.format(dt);
    const [, mm, dd] = key.split("-");
    series.push({
      dateKey: key,
      label: `${dd}/${mm}`,
      fullDate: VN_DISPLAY_FORMATTER.format(dt),
      count: countMap.get(key) || 0,
    });
  }

  return series;
}

export function truncateExamTitle(title: string, maxLen = 24): string {
  const clean = title.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}
