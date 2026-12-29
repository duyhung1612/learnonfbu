import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  getCurrentUserWithStatus,
  getHomePathForRole,
} from "@/lib/auth/session";
import {
  REVOKED_NOTICE_COOKIE_NAME,
  attachRevokedNoticeCookie,
  normalizeRevokedReason,
  parseRevokedNotice,
} from "@/lib/auth/revoked-notice";
import { sanitizeInternalRedirectPath } from "@/lib/url-safety";

export const dynamic = "force-dynamic";

function buildRelativeRedirect(locationPath: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: locationPath,
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
    },
  });
}

export async function GET(request: NextRequest) {
  const check = await getCurrentUserWithStatus();
  const safeNext = sanitizeInternalRedirectPath(
    request.nextUrl.searchParams.get("next")
  );

  // Nếu phiên thực tế vẫn hợp lệ (ví dụ mở nhầm đường dẫn), đưa về đúng trang chủ vai trò
  if (check.user) {
    return buildRelativeRedirect(
      safeNext || getHomePathForRole(check.user.role)
    );
  }

  const existingNotice = parseRevokedNotice(
    request.cookies.get(REVOKED_NOTICE_COOKIE_NAME)?.value
  );

  const reason =
    check.revokedReason ||
    existingNotice?.reason ||
    normalizeRevokedReason(request.nextUrl.searchParams.get("reason")) ||
    "session_revoked";

  const loginParams = new URLSearchParams();
  loginParams.set("reason", reason);
  if (safeNext) {
    loginParams.set("next", safeNext);
  }

  const response = buildRelativeRedirect(`/login?${loginParams.toString()}`);
  response.headers.set("X-Auth-Revoked", reason);

  // Xóa sạch cookie phiên cũ ngay trên trình duyệt
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });

  // Chỉ ghi đè cookie thông báo khi đọc trực tiếp được trạng thái từ phiên cũ;
  // nếu Next.js gọi lại lần 2 sau khi đã xóa fbu_session ở lượt 1 thì giữ nguyên chi tiết đã lưu.
  if (check.revokedReason === "account_locked") {
    attachRevokedNoticeCookie(response, {
      reason: "account_locked",
      lockedAt: check.lockedAt ?? null,
      lockedUntil: check.lockedUntil ?? null,
      isPermanentLock:
        check.isPermanentLock !== undefined
          ? check.isPermanentLock
          : !check.lockedUntil,
      lockReason: check.lockReason ?? null,
    });
  } else if (check.revokedReason === "account_deleted") {
    attachRevokedNoticeCookie(response, {
      reason: "account_deleted",
      deletedAt: check.deletedAt ?? null,
      purgeAt: check.purgeAt ?? null,
      deletedReason: check.deletedReason ?? null,
    });
  } else if (check.revokedReason === "session_revoked") {
    attachRevokedNoticeCookie(response, { reason: "session_revoked" });
  } else if (existingNotice && existingNotice.reason === reason) {
    attachRevokedNoticeCookie(response, existingNotice);
  }

  return response;
}
