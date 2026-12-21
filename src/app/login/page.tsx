import { redirect } from "next/navigation";
import { getAppSettings } from "@/lib/app-settings";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { getConfiguredSenderEmail } from "@/lib/email-utils";
import { LoginFormClient } from "./LoginFormClient";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const [user, settings] = await Promise.all([
    getCurrentUser().catch((err) => {
      console.error("[LoginPage] Không thể đọc phiên đăng nhập tạm thời:", err);
      return null;
    }),
    getAppSettings(),
  ]);
  if (user) {
    redirect(
      user.mustChangePassword
        ? "/account/password"
        : getHomePathForRole(user.role)
    );
  }

  return (
    <LoginFormClient
      supportZaloPhone={settings.supportZaloPhone}
      senderEmail={getConfiguredSenderEmail()}
    />
  );
}
