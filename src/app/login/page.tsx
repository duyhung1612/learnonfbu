import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAppSettings } from "@/lib/app-settings";
import {
  getCurrentUserWithStatus,
  getHomePathForRole,
} from "@/lib/auth/session";
import {
  REVOKED_NOTICE_COOKIE_NAME,
  normalizeRevokedReason,
  parseRevokedNotice,
  type RevokedSessionNotice,
} from "@/lib/auth/revoked-notice";
import { getConfiguredSenderEmail } from "@/lib/email-utils";
import {
  sanitizeInternalRedirectPath,
  sanitizePostLoginRedirect,
} from "@/lib/url-safety";
import { LoginFormClient } from "./LoginFormClient";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const [sessionStatus, settings, sp, cookieStore] = await Promise.all([
    getCurrentUserWithStatus().catch((err) => {
      console.error("[LoginPage] Không thể đọc phiên đăng nhập tạm thời:", err);
      return {
        user: null,
        revokedReason: null,
        lockedAt: null,
        lockedUntil: null,
        lockReason: null,
        isPermanentLock: undefined,
        deletedAt: null,
        purgeAt: null,
        deletedReason: null,
      };
    }),
    getAppSettings(),
    searchParams,
    cookies().catch(() => null),
  ]);

  const user = sessionStatus.user;
  const nextPath = sanitizeInternalRedirectPath(sp.next);
  if (user) {
    redirect(
      user.mustChangePassword
        ? "/account/password"
        : sanitizePostLoginRedirect(nextPath, user.role) ??
            getHomePathForRole(user.role)
    );
  }

  const queryReason = normalizeRevokedReason(sp.reason);
  const cookieNotice = parseRevokedNotice(
    cookieStore?.get(REVOKED_NOTICE_COOKIE_NAME)?.value
  );

  let initialRevokedNotice: RevokedSessionNotice | null = null;
  if (
    cookieNotice &&
    (!queryReason || cookieNotice.reason === queryReason)
  ) {
    initialRevokedNotice = cookieNotice;
  } else if (sessionStatus.revokedReason === "account_locked") {
    initialRevokedNotice = {
      reason: "account_locked",
      lockedAt: sessionStatus.lockedAt ?? null,
      lockedUntil: sessionStatus.lockedUntil ?? null,
      isPermanentLock:
        sessionStatus.isPermanentLock !== undefined
          ? sessionStatus.isPermanentLock
          : !sessionStatus.lockedUntil,
      lockReason: sessionStatus.lockReason ?? null,
    };
  } else if (sessionStatus.revokedReason === "account_deleted") {
    initialRevokedNotice = {
      reason: "account_deleted",
      deletedAt: sessionStatus.deletedAt ?? null,
      purgeAt: sessionStatus.purgeAt ?? null,
      deletedReason: sessionStatus.deletedReason ?? null,
    };
  } else if (sessionStatus.revokedReason === "session_revoked") {
    initialRevokedNotice = { reason: "session_revoked" };
  }

  return (
    <LoginFormClient
      supportZaloPhone={settings.supportZaloPhone}
      senderEmail={getConfiguredSenderEmail()}
      nextPath={nextPath}
      initialRevokedNotice={initialRevokedNotice}
    />
  );
}
