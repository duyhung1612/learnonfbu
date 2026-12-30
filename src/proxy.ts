import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/jwt";
import { extractClientIp } from "@/lib/client-ip";
import { buildContentSecurityPolicy } from "@/lib/security-csp";
import { sanitizeInternalRedirectPath } from "@/lib/url-safety";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

const PUBLIC_API_EXACT_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/register",
  "/api/auth/forgot-password",
  "/api/theme",
  "/api/payments/momo/create",
]);

const PUBLIC_API_PREFIXES = [
  "/api/public/",
  "/api/cron/",
  "/api/webhooks/",
  "/api/payments/webhook/",
  "/api/payments/momo/ipn",
];

function isExternalWebhookOrCronPath(pathname: string): boolean {
  return (
    pathname.startsWith("/api/payments/webhook/") ||
    pathname === "/api/payments/momo/ipn" ||
    pathname.startsWith("/api/cron/") ||
    pathname.startsWith("/api/webhooks/") ||
    pathname === "/api/public/email-unsubscribe"
  );
}

const PROTECTED_PAGE_PREFIXES = [
  "/student",
  "/teacher",
  "/admin",
  "/account",
  "/profile",
  "/feedback",
  "/media",
  "/notifications",
];

function isPublicApiPath(pathname: string): boolean {
  if (PUBLIC_API_EXACT_PATHS.has(pathname)) return true;
  return PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isProtectedPagePath(pathname: string): boolean {
  return PROTECTED_PAGE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function buildPageCspHeader(nonce: string): string {
  return buildContentSecurityPolicy({ nonce });
}

function getConfiguredSiteHost(): string | null {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : "");
  if (!raw) return null;
  try {
    return new URL(raw).host.toLowerCase();
  } catch {
    return null;
  }
}

function isSameOriginBrowserRequest(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const configuredHost = getConfiguredSiteHost();
  const candidates = [
    request.nextUrl.host,
    request.headers.get("host"),
    configuredHost,
  ]
    .filter((h): h is string => Boolean(h))
    .map((h) => h.toLowerCase());

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      return candidates.includes(originHost);
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      const refererHost = new URL(refererHeader).host.toLowerCase();
      return candidates.includes(refererHost);
    } catch {
      return false;
    }
  }

  return true;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (pathname.startsWith("/api/")) {
    if (
      MUTATING_METHODS.has(request.method) &&
      !isExternalWebhookOrCronPath(pathname) &&
      !isSameOriginBrowserRequest(request)
    ) {
      return NextResponse.json(
        { error: "Yêu cầu cross-origin không được phép." },
        { status: 403 }
      );
    }

    const clientIp = extractClientIp(request);
    if (clientIp && clientIp !== "unknown") {
      // Trần bảo vệ flood IP thô trong bộ nhớ cục bộ (1200 req/phút/IP ≈ 20 req/giây): không gọi Redis ở mọi API thường để tránh chậm & hết hạn mức; các API nhạy cảm tự gọi consumeDistributedRateLimit riêng.
      const ipShield = consumeLocalMemoryRateLimit({
        key: `api_ip_flood:${clientIp}`,
        maxRequests: 1200,
        windowMs: 60_000,
      });
      if (!ipShield.allowed) {
        return burstRateLimitResponse(
          "Hệ thống ghi nhận lưu lượng bất thường từ địa chỉ mạng này. Vui lòng thử lại sau ít giây.",
          ipShield.retryAfterSeconds
        );
      }
    }

    const hasAdminNoticeSecretHeader =
      pathname === "/api/admin/send-notice-email" &&
      Boolean(request.headers.get("x-admin-notice-secret")?.trim());

    const isPublicReadOnlyApi =
      (request.method === "GET" || request.method === "HEAD") &&
      pathname === "/api/leaderboard";

    if (!isPublicApiPath(pathname) && !isPublicReadOnlyApi && !hasAdminNoticeSecretHeader) {
      const session = token ? await verifySessionToken(token) : null;
      if (!session) {
        return NextResponse.json(
          { error: "Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn." },
          { status: 401, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (session.role) {
        if (pathname.startsWith("/api/admin") && session.role !== "ADMIN") {
          return NextResponse.json(
            { error: "Bạn không có quyền thực hiện thao tác quản trị." },
            { status: 403 }
          );
        }
        if (
          (pathname.startsWith("/api/teacher") ||
            pathname.startsWith("/api/files")) &&
          session.role !== "TEACHER" &&
          session.role !== "ADMIN"
        ) {
          return NextResponse.json(
            { error: "Bạn không có quyền truy cập tài nguyên giảng viên." },
            { status: 403 }
          );
        }
        if (pathname.startsWith("/api/student") && session.role !== "STUDENT") {
          return NextResponse.json(
            { error: "Chỉ tài khoản sinh viên mới được truy cập endpoint này." },
            { status: 403 }
          );
        }
      }
    }

    return NextResponse.next();
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const cspHeader = buildPageCspHeader(nonce);

  if (isProtectedPagePath(pathname)) {
    const session = token ? await verifySessionToken(token) : null;

    if (!session) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("reason", "auth_required");
      const safeNext = sanitizeInternalRedirectPath(
        `${pathname}${request.nextUrl.search}`
      );
      if (safeNext) {
        loginUrl.searchParams.set("next", safeNext);
      }
      const redirectRes = NextResponse.redirect(loginUrl);
      redirectRes.headers.set("Content-Security-Policy", cspHeader);
      redirectRes.headers.set("Cache-Control", "private, no-store, max-age=0");
      redirectRes.headers.set("Pragma", "no-cache");
      return redirectRes;
    }

    if (session.role) {
      if (pathname.startsWith("/admin") && session.role !== "ADMIN") {
        const forbiddenRes = NextResponse.redirect(
          new URL("/forbidden", request.url)
        );
        forbiddenRes.headers.set("Content-Security-Policy", cspHeader);
        forbiddenRes.headers.set("Cache-Control", "private, no-store, max-age=0");
        forbiddenRes.headers.set("Pragma", "no-cache");
        return forbiddenRes;
      }
      if (
        pathname.startsWith("/teacher") &&
        session.role !== "TEACHER" &&
        session.role !== "ADMIN"
      ) {
        const forbiddenRes = NextResponse.redirect(
          new URL("/forbidden", request.url)
        );
        forbiddenRes.headers.set("Content-Security-Policy", cspHeader);
        forbiddenRes.headers.set("Cache-Control", "private, no-store, max-age=0");
        forbiddenRes.headers.set("Pragma", "no-cache");
        return forbiddenRes;
      }
      if (pathname.startsWith("/student") && session.role !== "STUDENT") {
        const forbiddenRes = NextResponse.redirect(
          new URL("/forbidden", request.url)
        );
        forbiddenRes.headers.set("Content-Security-Policy", cspHeader);
        forbiddenRes.headers.set("Cache-Control", "private, no-store, max-age=0");
        forbiddenRes.headers.set("Pragma", "no-cache");
        return forbiddenRes;
      }
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", cspHeader);
  requestHeaders.set("x-fbu-current-path", `${pathname}${request.nextUrl.search}`);

  const res = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  res.headers.set("Content-Security-Policy", cspHeader);
  // Đảm bảo HTML trang động (kể cả trang khách chưa đăng nhập có thanh slogan & nonce CSP) luôn tải mới ngay lần mở đầu sau deploy/đăng xuất.
  res.headers.set(
    "Cache-Control",
    isProtectedPagePath(pathname)
      ? "private, no-store, max-age=0"
      : "private, no-cache, no-store, must-revalidate, max-age=0"
  );
  if (pathname === "/login" || pathname === "/forgot-password") {
    res.headers.set("X-Robots-Tag", "noindex, follow");
  } else if (pathname === "/forbidden" || pathname.startsWith("/login/")) {
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    if (pathname.startsWith("/login/")) {
      res.headers.set("Referrer-Policy", "no-referrer");
    }
  }
  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|apple-icon\\.png|robots\\.txt|sitemap\\.xml|google[a-zA-Z0-9]+\\.html|templates/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)",
  ],
};
