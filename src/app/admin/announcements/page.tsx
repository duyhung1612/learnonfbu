import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { prisma } from "@/lib/db/prisma";
import {
  getAppSettings,
  getProfileCheckCampaignStats,
  getProfileCheckState,
} from "@/lib/app-settings";
import {
  getAdminAnnouncementsWithStats,
  getAvailableAnnouncementSubjects,
} from "@/lib/announcements-server";
import { getAllSloganTemplatesForAdmin } from "@/lib/slogans-server";
import { AdminAnnouncementsClient } from "@/components/AdminAnnouncementsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Thông báo & Slogan",
  description:
    "Quản lý thông báo toàn web, thống kê lượt đọc, đợt kiểm tra thông tin cá nhân và 2 danh sách slogan chạy ngang cho sinh viên và giảng viên.",
  canonicalPath: "/admin/announcements",
  noIndex: true,
});

export default async function AdminAnnouncementsPage() {
  await requireRole(["ADMIN"]);

  const [
    announcements,
    classes,
    subjects,
    profileCheckState,
    slogans,
    settings,
  ] = await Promise.all([
    getAdminAnnouncementsWithStats(),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, moduleGroup: true },
    }),
    getAvailableAnnouncementSubjects(),
    getProfileCheckState(),
    getAllSloganTemplatesForAdmin(),
    getAppSettings(),
  ]);

  const profileStats = await getProfileCheckCampaignStats(
    profileCheckState.version
  );

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-7 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">
            Thông báo &amp; Slogan
          </h1>
          <p className="text-sm text-slate-600">
            Đăng thông báo một lần cho toàn bộ web, từng vai trò, từng lớp hoặc
            từng học phần; theo dõi lượt đọc và quản lý 2 danh sách slogan chạy
            ngang cho sinh viên và giảng viên.
          </p>
        </div>

        <AdminAnnouncementsClient
          initialAnnouncements={announcements}
          classes={classes}
          subjects={subjects}
          initialProfileCheck={{
            enabled: profileCheckState.enabled,
            version: profileCheckState.version,
            startedAt: profileCheckState.startedAt,
            ...profileStats,
          }}
          initialSlogans={slogans}
          initialSloganEnabled={settings.sloganEnabled}
          initialSloganSpeedSeconds={settings.sloganSpeedSeconds}
        />
      </main>
    </div>
  );
}
