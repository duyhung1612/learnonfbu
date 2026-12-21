import { Role } from "@prisma/client";

/** Khoảng thời gian không hoạt động trước khi tự chuyển Offline (10 phút — khớp nhịp heartbeat 7 phút & cập nhật nền qua SSR/autosave, không bị nhấp nháy Offline). */
export const ONLINE_WINDOW_MS = 10 * 60 * 1000;

/** Quản trị viên đang mở máy làm việc có cửa sổ duy trì Online 15 phút (trừ khi bấm Đăng xuất). */
export const ADMIN_ONLINE_WINDOW_MS = 15 * 60 * 1000;

export function sanitizePresencePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .split("#")[0]
    .split("?")[0]
    .trim();
  if (!cleaned || !cleaned.startsWith("/")) return null;
  return cleaned.slice(0, 160);
}

export function isUserOnline(
  lastActiveAt: Date | string | null | undefined,
  lastOfflineAt?: Date | string | null,
  nowMs: number = Date.now(),
  role?: Role | string | null
): boolean {
  if (!lastActiveAt) return false;
  const activeMs =
    lastActiveAt instanceof Date
      ? lastActiveAt.getTime()
      : new Date(lastActiveAt).getTime();
  if (!Number.isFinite(activeMs)) return false;

  const windowMs = role === "ADMIN" ? ADMIN_ONLINE_WINDOW_MS : ONLINE_WINDOW_MS;
  if (nowMs - activeMs > windowMs) {
    return false;
  }

  if (lastOfflineAt) {
    const offlineMs =
      lastOfflineAt instanceof Date
        ? lastOfflineAt.getTime()
        : new Date(lastOfflineAt).getTime();
    if (Number.isFinite(offlineMs) && offlineMs >= activeMs) {
      return false;
    }
  }

  return true;
}
