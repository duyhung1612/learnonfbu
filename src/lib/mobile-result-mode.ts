export const STUDENT_RESULT_PATH_RE = /^\/student\/attempts\/[^/]+\/result\/?$/;

const MOBILE_UA_RE =
  /Zalo|ZaloTheme|iPhone|iPod|iPad|Android|Mobile|CriOS|FxiOS|Windows Phone/i;

export function isStudentResultPath(pathname?: string | null): boolean {
  if (!pathname) return false;
  return STUDENT_RESULT_PATH_RE.test(pathname);
}

export function isMobileUserAgent(userAgent?: string | null): boolean {
  if (!userAgent) return false;
  return MOBILE_UA_RE.test(userAgent);
}

export function isMobileViewportClient(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof navigator !== "undefined" && isMobileUserAgent(navigator.userAgent)) {
    return true;
  }
  if (window.innerWidth < 1024) {
    return true;
  }
  return Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);
}
