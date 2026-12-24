import { redirect } from "next/navigation";
import { getAppSettings } from "@/lib/app-settings";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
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
  searchParams: Promise<{ next?: string }>;
}) {
  const [user, settings, sp] = await Promise.all([
    getCurrentUser().catch((err) => {
      console.error("[LoginPage] Không thể đọc phiên đăng nhập tạm thời:", err);
      return null;
    }),
    getAppSettings(),
    searchParams,
  ]);
  const nextPath = sanitizeInternalRedirectPath(sp.next);
  if (user) {
    redirect(
      user.mustChangePassword
        ? "/account/password"
        : sanitizePostLoginRedirect(nextPath, user.role) ??
            getHomePathForRole(user.role)
    );
  }

  return (
    <LoginFormClient
      supportZaloPhone={settings.supportZaloPhone}
      senderEmail={getConfiguredSenderEmail()}
      nextPath={nextPath}
    />
  );
}
