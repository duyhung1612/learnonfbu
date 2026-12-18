import { Settings } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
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

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-0.5 text-[11px] font-bold text-blue-800">
              <Settings className="h-3.5 w-3.5" />
              <span>Quản trị hệ thống Learn on FBU</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">
              Cài đặt Hệ thống
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
              Quản lý cấu hình chung &amp; CSKH, tùy biến giao diện thẻ lớp &amp; Bảng Phong Thần, và kiểm tra kết nối Email / Google Form theo từng nhóm chức năng.
            </p>
          </div>
        </div>

        <AppSettingsClient initialSettings={settings} />
      </main>
    </div>
  );
}
