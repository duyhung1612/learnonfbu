import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/jwt";

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function isSameOriginBrowserRequest(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const candidates = [
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim(),
    request.headers.get("host"),
    request.nextUrl.host,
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

  if (pathname.startsWith("/api/")) {
    if (MUTATING_METHODS.has(request.method) && !isSameOriginBrowserRequest(request)) {
      return NextResponse.json(
        { error: "Yêu cầu cross-origin không được phép." },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("reason", "auth_required");
    return NextResponse.redirect(loginUrl);
  }

  if (session.role) {
    if (pathname.startsWith("/admin") && session.role !== "ADMIN") {
      return NextResponse.redirect(new URL("/forbidden", request.url));
    }
    if (
      pathname.startsWith("/teacher") &&
      session.role !== "TEACHER" &&
      session.role !== "ADMIN"
    ) {
      return NextResponse.redirect(new URL("/forbidden", request.url));
    }
    if (pathname.startsWith("/student") && session.role !== "STUDENT") {
      return NextResponse.redirect(new URL("/forbidden", request.url));
    }
  }

  const res = NextResponse.next();
  res.headers.set("Cache-Control", "private, no-store, max-age=0");
  return res;
}

export const config = {
  matcher: [
    "/teacher/:path*",
    "/student/:path*",
    "/admin/:path*",
    "/account/:path*",
    "/profile/:path*",
    "/leaderboard/:path*",
    "/feedback/:path*",
    "/media/:path*",
    "/api/:path*",
  ],
};
