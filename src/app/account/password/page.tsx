import { requireUser } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Đổi mật khẩu",
  description: "Cập nhật mật khẩu bảo vệ tài khoản Learn on FBU.",
  canonicalPath: "/account/password",
  noIndex: true,
});

export default async function ChangePasswordPage() {
  const user = await requireUser({ allowForcePasswordChange: true });

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-10">
        <ChangePasswordForm
          username={user.username}
          fullName={user.fullName}
          role={user.role}
          isDefaultPassword={user.isDefaultPassword}
          mustChangePassword={user.mustChangePassword}
          phone={user.phone}
          email={user.email}
          mustCompleteProfile={user.mustCompleteProfile}
        />
      </main>
    </div>
  );
}
