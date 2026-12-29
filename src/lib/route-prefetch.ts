"use client";

type PrefetchRouter = {
  prefetch: (href: string) => void;
};

const PREFETCH_COOLDOWN_MS = 25_000;
const MAX_CACHE_ENTRIES = 100;
const prefetchedAtMap = new Map<string, number>();

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

function shouldSkipPrefetch(): boolean {
  if (typeof window === "undefined") return true;
  const nav = window.navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  const conn = nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType === "2g" || conn.effectiveType === "slow-2g") {
    return true;
  }
  return false;
}

const PROTECTED_ROUTE_PREFIXES = [
  "/student",
  "/teacher",
  "/admin",
  "/account",
  "/profile",
  "/feedback",
  "/media",
];

function isProtectedDynamicRoute(pathname: string): boolean {
  const pathOnly = pathname.split("?")[0]?.split("#")[0] || "";
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`)
  );
}

function normalizeHref(href: string): string | null {
  const clean = href.trim();
  if (!clean.startsWith("/") || clean.startsWith("//")) return null;
  if (isProtectedDynamicRoute(clean)) return null;
  return clean;
}

/**
 * Tải trước 1 route Next.js với bộ nhớ chống lặp 25 giây và tôn trọng chế độ tiết kiệm dữ liệu.
 * Chỉ dùng `router.prefetch`, không phát sinh request `/api/` nào.
 */
export function prefetchRouteOnce(
  router: PrefetchRouter,
  href: string | null | undefined,
  ttlMs = PREFETCH_COOLDOWN_MS
): void {
  if (!href || shouldSkipPrefetch()) return;
  const normalized = normalizeHref(href);
  if (!normalized) return;

  const now = Date.now();
  const lastAt = prefetchedAtMap.get(normalized);
  if (lastAt !== undefined && now - lastAt < ttlMs) {
    return;
  }

  if (prefetchedAtMap.size >= MAX_CACHE_ENTRIES) {
    const firstKey = prefetchedAtMap.keys().next().value;
    if (typeof firstKey === "string") {
      prefetchedAtMap.delete(firstKey);
    }
  }
  prefetchedAtMap.set(normalized, now);

  try {
    router.prefetch(normalized);
  } catch {
    // Bỏ qua nếu router chưa sẵn sàng hoặc trình duyệt hủy prefetch
  }
}

/**
 * Lên lịch tải trước tối đa vài trang hay vào tiếp theo khi trình duyệt rảnh.
 * Trả về hàm hủy để gọi trong cleanup của `useEffect`.
 */
export function scheduleIdlePrefetch(
  router: PrefetchRouter,
  hrefs: Array<string | null | undefined>,
  delayMs = 250
): () => void {
  if (shouldSkipPrefetch()) return () => {};
  const unique: string[] = [];
  for (const h of hrefs) {
    if (!h) continue;
    const norm = normalizeHref(h);
    if (norm && !unique.includes(norm)) {
      unique.push(norm);
    }
  }
  if (unique.length === 0) return () => {};

  let cancelled = false;
  let idleId: number | undefined;

  const run = () => {
    if (cancelled) return;
    for (const target of unique) {
      prefetchRouteOnce(router, target);
    }
  };

  const timerId = window.setTimeout(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(run, { timeout: 1200 });
    } else {
      run();
    }
  }, delayMs);

  return () => {
    cancelled = true;
    if (timerId !== undefined) window.clearTimeout(timerId);
    const win = window as Window & { cancelIdleCallback?: (id: number) => void };
    if (idleId !== undefined && typeof win.cancelIdleCallback === "function") {
      win.cancelIdleCallback(idleId);
    }
  };
}
