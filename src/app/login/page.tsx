import { redirect } from "next/navigation";
import { getAppSettings } from "@/lib/app-settings";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { LoginFormClient } from "./LoginFormClient";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const [user, settings] = await Promise.all([
    getCurrentUser(),
    getAppSettings(),
  ]);
  if (user) {
    redirect(
      user.mustChangePassword
        ? "/account/password"
        : getHomePathForRole(user.role)
    );
  }

  return <LoginFormClient supportZaloPhone={settings.supportZaloPhone} />;
}
