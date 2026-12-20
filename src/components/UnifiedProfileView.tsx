import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { loadPersonalProfileViewData } from "@/lib/student-profile-summary";
import { StudentProfileClient } from "@/components/StudentProfileClient";
import { PremiumBadge } from "@/components/PremiumBadge";

export async function UnifiedProfileView() {
  const user = await requireUser();
  const isStudent = user.role === "STUDENT";
  const profileData = await loadPersonalProfileViewData({
    userId: user.id,
    role: user.role,
  });

  return (
    <div
      className={`flex-1 flex flex-col w-full min-w-0 max-w-full ${
        profileData.user.isPremium
          ? "fbu-premium-page-bg fbu-premium-starry-snow"
          : "bg-slate-50"
      }`}
    >
      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 pt-5 pb-8 sm:px-6 sm:py-8 space-y-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="min-w-0 break-words text-xl sm:text-2xl font-bold text-slate-900">
              {isStudent
                ? "Trang cá nhân & Nhân vật sinh viên"
                : profileData.user.role === "TEACHER"
                ? "Trang cá nhân & Nhân vật Giảng viên"
                : "Trang cá nhân & Nhân vật Quản trị viên"}
            </h1>
            {profileData.user.isPremium && <PremiumBadge size="md" />}
          </div>
        </div>

        <Suspense
          fallback={
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
              Đang tải thông tin cá nhân...
            </div>
          }
        >
          <StudentProfileClient
            user={profileData.user}
            initialShop={profileData.shop}
            initialSloganSettings={profileData.sloganSettings}
            managedExamsCount={profileData.managedExamsCount}
            progress={profileData.progress}
            myRank={profileData.myRank}
            awards={profileData.awards}
            recentAttempts={profileData.recentAttempts}
          />
        </Suspense>
      </main>
    </div>
  );
}
