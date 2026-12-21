const CHUNK_RELOAD_STORAGE_KEY = "fbu_chunk_reload_at";
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : "";
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
      ? error
      : String(error);
  const hay = `${name} ${message}`.toLowerCase();
  return (
    hay.includes("chunkloaderror") ||
    hay.includes("failed to load chunk") ||
    hay.includes("loading chunk") ||
    hay.includes("loading css chunk") ||
    hay.includes("failed to fetch dynamically imported module") ||
    hay.includes("error loading dynamically imported module")
  );
}

/**
 * Tự động tải lại trang đúng 1 lần trong mỗi 30 giây khi trình duyệt đang giữ
 * mã HTML/JS cũ sau khi deploy (tránh kẹt ở chunk cũ hoặc lặp vô hạn).
 */
export function tryAutoRecoverChunkError(error: unknown): boolean {
  if (typeof window === "undefined" || !isChunkLoadError(error)) return false;
  try {
    const lastRaw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastAt = lastRaw ? Number(lastRaw) : 0;
    const now = Date.now();
    if (Number.isFinite(lastAt) && now - lastAt < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Nếu sessionStorage bị chặn vẫn thử reload một lần qua URL hiện tại
  }
  hardReloadCurrentPage();
  return true;
}

export function hardReloadCurrentPage(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("_v", String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}
