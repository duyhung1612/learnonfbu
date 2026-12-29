import { z } from "zod";

export const MAX_STORED_TAB_SWITCH_LOGS = 100;

export const ALLOWED_TAB_SWITCH_REASONS = new Set([
  "Chuyển tab / thu nhỏ trình duyệt",
  "Rời cửa sổ / chuyển ứng dụng",
  "Chuyển sang tab khác / thu nhỏ trình duyệt",
  "Rời khỏi cửa sổ trình duyệt",
  "Cố mở công cụ kiểm tra (F12 / xem mã nguồn)",
  "Cố in / xuất PDF đề thi",
  "Thoát trang / đóng tab",
  "Mất kết nối mạng",
  "Rời trang làm bài",
  "Rời tab / cửa sổ",
]);

/**
 * Chuẩn hóa lý do rời trang về danh sách chuỗi an toàn cố định.
 * Tuyệt đối không lưu tên tab, URL hoặc tiêu đề trang khác.
 */
export function normalizeTabSwitchReason(raw: string | undefined | null): string {
  const trimmed = (raw || "").trim();
  if (ALLOWED_TAB_SWITCH_REASONS.has(trimmed)) {
    return trimmed;
  }
  return "Rời tab / cửa sổ";
}

export const tabSwitchEventSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  leftAt: z.string().trim().min(1).max(60),
  returnedAt: z.string().trim().min(1).max(60).nullable().optional(),
  durationSeconds: z.number().int().min(0).max(86400).nullable().optional(),
  reason: z.string().max(100).optional(),
});

export type IncomingTabSwitchEvent = z.infer<typeof tabSwitchEventSchema>;

export interface TabSwitchEventEntry {
  id: string;
  leftAt: string;
  returnedAt: string | null;
  durationSeconds: number | null;
  reason: string;
  attemptNumber?: number;
}

export interface TabSwitchSummary {
  events: TabSwitchEventEntry[];
  count: number;
  totalDurationSeconds: number;
  unreturnedCount: number;
}

function parseIsoMs(raw: unknown): number | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

function clampMs(ms: number, minMs: number, maxMs: number): number {
  return Math.min(Math.max(ms, minMs), maxMs);
}

/**
 * Đọc và chuẩn hóa dữ liệu `Attempt.tabSwitchLogs` (tương thích cả định dạng cũ `{ at, reason }`
 * lẫn định dạng mới `{ id, leftAt, returnedAt, durationSeconds, reason }`).
 */
export function normalizeTabSwitchLogs(raw: unknown): TabSwitchEventEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: TabSwitchEventEntry[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;

    const leftMs = parseIsoMs(rec.leftAt ?? rec.at);
    if (leftMs === null) continue;

    const returnedMsRaw = parseIsoMs(rec.returnedAt);
    const returnedMs =
      returnedMsRaw !== null && returnedMsRaw >= leftMs ? returnedMsRaw : null;

    let durationSeconds: number | null = null;
    const storedDuration =
      typeof rec.durationSeconds === "number" &&
      Number.isFinite(rec.durationSeconds) &&
      rec.durationSeconds >= 0
        ? Math.min(86400, Math.round(rec.durationSeconds))
        : null;
    if (returnedMs !== null) {
      const diffSeconds = Math.max(0, Math.round((returnedMs - leftMs) / 1000));
      // Bảo toàn durationSeconds nếu bản ghi cũ từng bị kẹp mốc giờ (returnedAt ≈ leftAt)
      durationSeconds =
        diffSeconds === 0 && storedDuration !== null && storedDuration > 0
          ? storedDuration
          : diffSeconds;
    } else if (storedDuration !== null) {
      durationSeconds = storedDuration;
    }

    const rawId = typeof rec.id === "string" ? rec.id.trim() : "";
    const id = rawId || `legacy_${leftMs}_${i}`;

    entries.push({
      id,
      leftAt: new Date(leftMs).toISOString(),
      returnedAt: returnedMs !== null ? new Date(returnedMs).toISOString() : null,
      durationSeconds,
      reason: normalizeTabSwitchReason(
        typeof rec.reason === "string" ? rec.reason : undefined
      ),
    });
  }

  entries.sort((a, b) => Date.parse(a.leftAt) - Date.parse(b.leftAt));
  return entries;
}

/**
 * Gộp các sự kiện rời/quay lại tab gửi kèm từ trình duyệt vào nhật ký đang lưu trong DB:
 * - Khử trùng theo `id` (hoặc theo mốc `leftAt` gần nhau ≤ 2s nếu thiếu `id`).
 * - Cập nhật bổ sung `returnedAt` + `durationSeconds` nếu sự kiện trước đó mới chỉ gửi trạng thái đang rời.
 * - Giới hạn tối đa 100 sự kiện mới nhất để JSON luôn gọn nhẹ.
 */
export function mergeTabSwitchLogs(params: {
  existingRaw: unknown;
  existingCount: number;
  incoming: IncomingTabSwitchEvent[];
  minMs?: number;
  maxMs?: number;
}): {
  logs: TabSwitchEventEntry[];
  count: number;
  totalDurationSeconds: number;
  changed: boolean;
} {
  const existing = normalizeTabSwitchLogs(params.existingRaw);
  const byIndex = [...existing];
  const minMs = params.minMs ?? 0;
  const maxMs = params.maxMs ?? Date.now() + 15_000;
  let changed = false;

  for (let i = 0; i < params.incoming.length; i++) {
    const inc = params.incoming[i];
    const rawLeftMs = parseIsoMs(inc.leftAt);
    if (rawLeftMs === null) continue;
    const rawReturnedMs = parseIsoMs(inc.returnedAt ?? undefined);
    const hasValidRawOrder =
      rawReturnedMs !== null && rawReturnedMs >= rawLeftMs;
    const rawDiffSec = hasValidRawOrder
      ? Math.max(0, Math.round((rawReturnedMs - rawLeftMs) / 1000))
      : null;
    const incomingDurSec =
      typeof inc.durationSeconds === "number" &&
      Number.isFinite(inc.durationSeconds) &&
      inc.durationSeconds >= 0
        ? Math.min(86400, Math.round(inc.durationSeconds))
        : null;
    const maxWindowSec =
      minMs > 0 ? Math.max(0, Math.round((maxMs - minMs) / 1000)) : 86400;
    const desiredDurSec =
      rawDiffSec !== null || incomingDurSec !== null
        ? Math.min(86400, maxWindowSec, Math.max(rawDiffSec ?? 0, incomingDurSec ?? 0))
        : null;

    let leftMs =
      minMs > 0 ? clampMs(rawLeftMs, minMs, maxMs) : Math.min(rawLeftMs, maxMs);

    let returnedMs: number | null = null;
    if (rawReturnedMs !== null) {
      returnedMs =
        minMs > 0
          ? clampMs(rawReturnedMs, minMs, maxMs)
          : Math.min(rawReturnedMs, maxMs);
      if (returnedMs < leftMs) {
        returnedMs = leftMs;
      }
      // Nếu đồng hồ thiết bị sinh viên bị lệch so với server khiến kẹp biên làm hiệu (returnedAt - leftAt) về 0s,
      // dịch mốc trong phạm vi hợp lệ [minMs, maxMs] để giữ đúng thời lượng rời thực tế.
      if (
        desiredDurSec !== null &&
        desiredDurSec > 0 &&
        Math.round((returnedMs - leftMs) / 1000) < desiredDurSec
      ) {
        const desiredMs = desiredDurSec * 1000;
        if (leftMs <= minMs + 1000) {
          returnedMs = Math.min(maxMs, leftMs + desiredMs);
        } else {
          leftMs = Math.max(minMs, returnedMs - desiredMs);
        }
        if (returnedMs < leftMs) {
          returnedMs = leftMs;
        }
      }
    }

    let durationSeconds: number | null = null;
    if (returnedMs !== null) {
      const clampedDiffSec = Math.max(
        0,
        Math.round((returnedMs - leftMs) / 1000)
      );
      durationSeconds =
        desiredDurSec !== null && desiredDurSec > clampedDiffSec
          ? desiredDurSec
          : clampedDiffSec;
    } else if (incomingDurSec !== null) {
      const maxAllowed = Math.max(0, Math.round((maxMs - leftMs) / 1000));
      durationSeconds = Math.min(86400, maxAllowed, incomingDurSec);
    }

    const reason = normalizeTabSwitchReason(inc.reason);
    const id = (inc.id || "").trim() || `evt_${leftMs}_${i}`;

    const matchIdx = byIndex.findIndex((item) => {
      if (item.id === id) return true;
      const itemLeftMs = Date.parse(item.leftAt);
      return (
        Math.abs(itemLeftMs - leftMs) <= 2000 &&
        item.reason === reason
      );
    });

    if (matchIdx >= 0) {
      const prev = byIndex[matchIdx];
      const nextReturnedAt =
        returnedMs !== null ? new Date(returnedMs).toISOString() : prev.returnedAt;
      const nextDuration =
        returnedMs !== null
          ? durationSeconds
          : prev.durationSeconds !== null
          ? prev.durationSeconds
          : durationSeconds;
      const shouldUpgradeReason =
        prev.reason === "Rời cửa sổ / chuyển ứng dụng" &&
        reason === "Chuyển tab / thu nhỏ trình duyệt";
      const upgraded =
        (prev.returnedAt === null && nextReturnedAt !== null) ||
        (prev.durationSeconds === null && nextDuration !== null) ||
        (nextDuration !== null &&
          prev.durationSeconds !== null &&
          nextDuration > prev.durationSeconds) ||
        shouldUpgradeReason;
      if (upgraded) {
        byIndex[matchIdx] = {
          ...prev,
          returnedAt: nextReturnedAt,
          durationSeconds: nextDuration,
          reason: shouldUpgradeReason ? reason : prev.reason || reason,
        };
        changed = true;
      }
    } else {
      byIndex.push({
        id,
        leftAt: new Date(leftMs).toISOString(),
        returnedAt: returnedMs !== null ? new Date(returnedMs).toISOString() : null,
        durationSeconds,
        reason,
      });
      changed = true;
    }
  }

  byIndex.sort((a, b) => Date.parse(a.leftAt) - Date.parse(b.leftAt));
  const addedCount = Math.max(0, byIndex.length - existing.length);
  const trimmed = byIndex.slice(-MAX_STORED_TAB_SWITCH_LOGS);
  const totalDurationSeconds = trimmed.reduce(
    (sum, item) => sum + (item.durationSeconds ?? 0),
    0
  );
  const nextCount = Math.max(params.existingCount + addedCount, trimmed.length);

  return {
    logs: trimmed,
    count: nextCount,
    totalDurationSeconds,
    changed: changed || nextCount !== params.existingCount,
  };
}

/**
 * Chốt toàn bộ các mốc thoát trang/rời tab đang mở (`returnedAt === null`) khi sinh viên quay lại làm bài.
 */
export function closeOpenTabLeaveEvents(params: {
  existingRaw: unknown;
  existingCount: number;
  returnedAtMs: number;
  minMs?: number;
}): {
  logs: TabSwitchEventEntry[];
  count: number;
  changed: boolean;
  closedCount: number;
} {
  const existing = normalizeTabSwitchLogs(params.existingRaw);
  const safeReturnMs = Math.max(params.minMs ?? 0, params.returnedAtMs);
  let closedCount = 0;

  const updated = existing.map((ev) => {
    if (ev.returnedAt !== null) return ev;
    const leftMs = parseIsoMs(ev.leftAt);
    if (leftMs === null) return ev;
    const actualReturnMs = Math.max(leftMs, safeReturnMs);
    const durationSeconds = Math.max(0, Math.round((actualReturnMs - leftMs) / 1000));
    closedCount += 1;
    return {
      ...ev,
      returnedAt: new Date(actualReturnMs).toISOString(),
      durationSeconds,
    };
  });

  const nextCount = Math.max(params.existingCount, updated.length);
  return {
    logs: updated,
    count: nextCount,
    changed: closedCount > 0,
    closedCount,
  };
}

export function summarizeTabSwitchLogs(
  raw: unknown,
  fallbackCount = 0
): TabSwitchSummary {
  const events = normalizeTabSwitchLogs(raw);
  let totalDurationSeconds = 0;
  let unreturnedCount = 0;
  for (const ev of events) {
    if (ev.durationSeconds !== null) {
      totalDurationSeconds += ev.durationSeconds;
    }
    if (ev.returnedAt === null) {
      unreturnedCount += 1;
    }
  }
  return {
    events,
    count: Math.max(fallbackCount, events.length),
    totalDurationSeconds,
    unreturnedCount,
  };
}

export function formatTabLeaveDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return "Chưa ghi nhận quay lại";
  }
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const remS = s % 60;
  if (h > 0) {
    return `${h}g ${String(m).padStart(2, "0")}p ${String(remS).padStart(2, "0")}s`;
  }
  return `${m}p ${String(remS).padStart(2, "0")}s`;
}

export function formatTabLeaveDurationVerbose(
  seconds: number | null | undefined
): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return "Chưa ghi nhận quay lại";
  }
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} giây`;
  return `${formatTabLeaveDuration(s)} (${s} giây)`;
}

export function formatTabSummaryDuration(params: {
  totalDurationSeconds: number;
  count: number;
  eventCount: number;
  unreturnedCount: number;
  verbose?: boolean;
}): string {
  const { totalDurationSeconds, count, eventCount, unreturnedCount, verbose } =
    params;
  if (
    totalDurationSeconds <= 0 &&
    count > 0 &&
    (eventCount === 0 || unreturnedCount >= eventCount)
  ) {
    return "Chưa ghi nhận";
  }
  return verbose
    ? formatTabLeaveDurationVerbose(totalDurationSeconds)
    : formatTabLeaveDuration(totalDurationSeconds);
}

export function formatTabEventTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}
