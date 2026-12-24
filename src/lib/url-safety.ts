/**
 * Helpers kiểm tra và làm sạch URL theo chuẩn OWASP (chống XSS URI scheme và SSRF nội bộ).
 */

function isPrivateOrReservedIpv4(ipv4: string): boolean {
  const parts = ipv4.split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map((part) => Number(part));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

/**
 * Chặn các hostname loopback, link-local, metadata cloud hoặc dải IP nội bộ (SSRF).
 */
export function isDisallowedExternalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    return true;
  }

  if (
    host === "::1" ||
    host === "::" ||
    host === "0:0:0:0:0:0:0:1" ||
    host === "0:0:0:0:0:0:0:0" ||
    /^fe[89ab][0-9a-f]:/i.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host)
  ) {
    return true;
  }

  if (host.startsWith("::ffff:")) {
    const mapped = host.slice("::ffff:".length);
    if (!mapped.includes(".") || isPrivateOrReservedIpv4(mapped)) {
      return true;
    }
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return isPrivateOrReservedIpv4(host);
  }

  // Chặn hostname đơn (không có dấu chấm) hoặc dạng IP viết gọn (hex/integer)
  if (!host.includes(".") && !host.includes(":")) {
    return true;
  }

  return false;
}

/**
 * Chỉ chấp nhận URL http(s) công khai, không nhúng thông tin đăng nhập (user:pass@host)
 * và không trỏ vào localhost hay dải mạng nội bộ.
 */
export function isSafeExternalHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (isDisallowedExternalHostname(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Kiểm tra pageUrl lưu trong góp ý/báo lỗi: chỉ chấp nhận đường dẫn nội bộ (`/path...`,
 * không phải `//...`) hoặc URL `http(s)://` hợp lệ (chặn `javascript:`, `data:`, `vbscript:`...).
 */
export function isSafeDisplayPageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;

  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.startsWith("/\\");
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const AUTH_REDIRECT_EXCLUDED_PREFIXES = [
  "/login",
  "/register",
  "/forgot-password",
  "/forbidden",
  "/api",
];

function isPathMatchingPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Làm sạch đường dẫn chuyển hướng nội bộ sau đăng nhập (chống Open Redirect).
 * Chỉ chấp nhận đường dẫn bắt đầu bằng đúng 1 dấu `/` thuộc cùng origin,
 * không chứa ký tự điều khiển hoặc backslash, và không trỏ về trang auth/API.
 */
export function sanitizeInternalRedirectPath(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  if (trimmed.includes("\\")) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://internal.local");
  } catch {
    return null;
  }
  if (parsed.origin !== "https://internal.local") return null;

  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  if (
    !decodedPathname.startsWith("/") ||
    decodedPathname.startsWith("//") ||
    decodedPathname.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(decodedPathname)
  ) {
    return null;
  }

  const lowerPath = decodedPathname.toLowerCase();
  if (AUTH_REDIRECT_EXCLUDED_PREFIXES.some((p) => isPathMatchingPrefix(lowerPath, p))) {
    return null;
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

/**
 * Kiểm tra đường dẫn quay lại sau đăng nhập đồng thời bảo đảm khớp quyền vai trò
 * để không đẩy người dùng sang trang 403 (/forbidden).
 */
export function sanitizePostLoginRedirect(
  rawUrl: unknown,
  role: "ADMIN" | "TEACHER" | "STUDENT"
): string | null {
  const safePath = sanitizeInternalRedirectPath(rawUrl);
  if (!safePath) return null;

  let decodedPath: string;
  try {
    const parsed = new URL(safePath, "https://internal.local");
    decodedPath = decodeURIComponent(parsed.pathname).toLowerCase();
  } catch {
    return null;
  }

  if (isPathMatchingPrefix(decodedPath, "/admin") && role !== "ADMIN") {
    return null;
  }
  if (
    isPathMatchingPrefix(decodedPath, "/teacher") &&
    role !== "TEACHER" &&
    role !== "ADMIN"
  ) {
    return null;
  }
  if (isPathMatchingPrefix(decodedPath, "/student") && role !== "STUDENT") {
    return null;
  }

  return safePath;
}
