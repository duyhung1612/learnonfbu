import { redirect } from "next/navigation";
import { getAppSettings } from "@/lib/app-settings";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { getConfiguredSenderEmail } from "@/lib/email-utils";
import { buildPageMetadata } from "@/lib/seo";
import { ForgotPasswordForm } from "@/components/ForgotPasswordForm";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Quên mật khẩu — Cấp lại qua Gmail",
  description:
    "Khôi phục mật khẩu tài khoản Learn on FBU nhanh chóng bằng mã đăng nhập và Gmail đã đăng ký.",
  canonicalPath: "/forgot-password",
  keywords: ["quên mật khẩu Learn on FBU", "cấp lại mật khẩu sinh viên FBU"],
  noIndex: true,
});

export default async function ForgotPasswordPage() {
  const [user, settings] = await Promise.all([
    getCurrentUser(),
    getAppSettings(),
  ]);
  if (user) {
    redirect(getHomePathForRole(user.role));
  }

  return (
    <ForgotPasswordForm
      supportZaloPhone={settings.supportZaloPhone}
      senderEmail={getConfiguredSenderEmail()}
    />
  );
}
