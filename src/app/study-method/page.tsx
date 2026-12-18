import { getCurrentUser } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import { buildPageMetadata } from "@/lib/seo";
import { StudyMethodClient } from "@/components/StudyMethodClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Cách học tiếng Anh hiệu quả (9 thói quen vàng)",
  description:
    "Phương pháp luyện nghe, nói, từ vựng và ôn tập chống quên với 9 thói quen vàng giúp sinh viên FBU học tiếng Anh tiến bộ bền vững mỗi ngày.",
  canonicalPath: "/study-method",
  keywords: [
    "cách học tiếng Anh hiệu quả",
    "9 thói quen vàng học tiếng Anh",
    "học tiếng Anh FBU",
    "Learn on FBU",
  ],
});

export default async function StudyMethodPage() {
  const [user, settings] = await Promise.all([
    getCurrentUser(),
    getAppSettings(),
  ]);

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Cách học tiếng Anh hiệu quả (9 thói quen vàng)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Phương pháp luyện nghe, nói, từ vựng và ôn tập chống quên giúp sinh viên FBU tiến bộ bền vững mỗi ngày.
          </p>
        </div>

        <StudyMethodClient
          initialTeacherNote={settings.teacherNote}
          canEditNote={user?.role === "TEACHER" || user?.role === "ADMIN"}
        />
      </main>
    </div>
  );
}
