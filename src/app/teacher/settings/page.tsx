import { requireRole } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import { Navbar } from "@/components/Navbar";
import { AppSettingsClient } from "@/components/AppSettingsClient";

export const dynamic = "force-dynamic";

export default async function TeacherSettingsPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);
  const settings = await getAppSettings();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Cấu hình Bảng Phong Thần, Lời cô &amp; Premium
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Giáo viên chủ động chỉnh mức điểm cộng Top 1/2/3, Lời cô gửi các em và công tắc giới hạn Premium (mặc định TẮT).
          </p>
        </div>

        <AppSettingsClient initialSettings={settings} />
      </main>
    </div>
  );
}
