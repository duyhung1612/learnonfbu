import { requireRole } from "@/lib/auth/session";
import {
  getAppSettings,
  getProfileCheckCampaignStats,
} from "@/lib/app-settings";
import { buildPageMetadata } from "@/lib/seo";
import { AppSettingsClient } from "@/components/AppSettingsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Cài đặt Hệ thống",
  description:
    "Cấu hình chung, CSKH, giao diện thẻ lớp & Bảng Phong Thần, kiểm tra Email và bảo vệ Google Form.",
  canonicalPath: "/admin/settings",
  noIndex: true,
});

export default async function AdminSettingsPage() {
  await requireRole(["ADMIN"]);
  const settings = await getAppSettings();
  const profileCheckStats = await getProfileCheckCampaignStats(
    settings.profileCheckVersion
  );

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-7 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">
              Cài đặt Hệ thống
            </h1>
          </div>
        </div>

        <AppSettingsClient
          initialSettings={settings}
          initialProfileCheckStats={profileCheckStats}
        />
      </main>
    </div>
  );
}
