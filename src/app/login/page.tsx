import { redirect } from "next/navigation";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { LoginFormClient } from "./LoginFormClient";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect(
      user.mustChangePassword
        ? "/account/password"
        : getHomePathForRole(user.role)
    );
  }

  return <LoginFormClient />;
}
