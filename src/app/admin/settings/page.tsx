import { requireRole } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import { AppSettingsClient } from "@/components/AppSettingsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Cài đặt Hệ thống",
  description: "Cấu hình hệ thống, chế độ giao diện, Bảng Phong Thần và nhật ký Google Form.",
  canonicalPath: "/admin/settings",
  noIndex: true,
});

export default async function AdminSettingsPage() {
  const user = await requireRole(["ADMIN"]);
  const settings = await getAppSettings();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Cấu hình Hệ thống &amp; Chế độ Premium
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Bật/tắt chế độ giới hạn Premium (mặc định tắt — không thu tiền), điều chỉnh điểm cộng Top 3 Bảng Phong Thần và Lời nhắn gửi học sinh.
          </p>
        </div>

        <AppSettingsClient initialSettings={settings} />
      </main>
    </div>
  );
}
