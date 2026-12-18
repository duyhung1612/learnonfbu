import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { getAppSettings } from "@/lib/app-settings";
import { Navbar } from "@/components/Navbar";
import { AppSettingsClient } from "@/components/AppSettingsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Cài đặt Giảng viên & Premium",
  description: "Cấu hình tiện ích giảng dạy và quyền lợi Premium trên Learn on FBU.",
  canonicalPath: "/teacher/settings",
  noIndex: true,
});

export default async function TeacherSettingsPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const settings = await getAppSettings();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Cấu hình Bảng Phong Thần &amp; Lời cô
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Giáo viên chủ động chỉnh mức điểm cộng Top 1/2/3 trên Bảng Phong Thần và Lời cô gửi các em (cấu hình hệ thống &amp; CSKH do Quản trị viên quản lý).
          </p>
        </div>

        <AppSettingsClient
          initialSettings={settings}
          isAdmin={user.role === "ADMIN"}
        />
      </main>
    </div>
  );
}
