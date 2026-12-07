import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/jwt";

export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("reason", "auth_required");
    return NextResponse.redirect(loginUrl);
  }

  const { pathname } = request.nextUrl;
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

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/teacher/:path*",
    "/student/:path*",
    "/admin/:path*",
    "/account/:path*",
  ],
};
