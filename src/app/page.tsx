import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import { isEnrollmentExpired } from "@/lib/batch-queries";
import { prisma } from "@/lib/db/prisma";
import { getHomePublicDataWithLivePricing } from "@/lib/home-public-data";
import {
  buildPageMetadata,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_KEYWORDS,
  DEFAULT_SITE_TITLE,
} from "@/lib/seo";
import { HomeClient } from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: DEFAULT_SITE_TITLE,
  absoluteTitle: true,
  description: DEFAULT_SITE_DESCRIPTION,
  canonicalPath: "/",
  keywords: DEFAULT_SITE_KEYWORDS,
});

async function loadHomePublicDataWithRetry() {
  try {
    return await getHomePublicDataWithLivePricing();
  } catch (err) {
    console.warn("[HomePage] Lỗi tải dữ liệu trang chủ, thử lại lần 2:", err);
    await new Promise((resolve) => setTimeout(resolve, 150));
    return getHomePublicDataWithLivePricing();
  }
}

export default async function HomePage() {
  const user = await getCurrentUser().catch((err) => {
    console.error("[HomePage] Không thể đọc phiên đăng nhập tạm thời:", err);
    return null;
  });
  const now = new Date();
  const [publicData, settings, studentEnrollments, managedRows] = await Promise.all([
    loadHomePublicDataWithRetry(),
    getAppSettings().catch((err) => {
      console.error("[HomePage] Không thể đọc cấu hình hệ thống tạm thời:", err);
      return {
        colorThemeEnabled: true,
        christmasThemeEnabled: true,
        premiumEnabled: false,
        classCardThemeGlobal: null,
        supportMessengerUrl: "https://www.facebook.com/nguyendhung.1612",
        supportZaloPhone: "0356458178",
        supportBankInfo: "",
      };
    }),
    user?.role === "STUDENT"
      ? prisma.classEnrollment.findMany({
          where: { studentId: user.id },
          select: {
            classId: true,
            approvalStatus: true,
            expiresAt: true,
            batch: { select: { endsAt: true, isActive: true } },
          },
        })
      : Promise.resolve(null),
    user?.role === "TEACHER"
      ? prisma.class.findMany({
          where: { teacherId: user.id },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);
  const targetHref = user ? getHomePathForRole(user.role) : null;

  const enrolledClassIds: string[] = [];
  const pendingClassIds: string[] = [];
  const expiredClassIds: string[] = [];
  if (studentEnrollments) {
    for (const enr of studentEnrollments) {
      if (enr.approvalStatus === "APPROVED") {
        if (isEnrollmentExpired(enr, now)) {
          expiredClassIds.push(enr.classId);
        } else {
          enrolledClassIds.push(enr.classId);
        }
      } else if (enr.approvalStatus === "PENDING") {
        pendingClassIds.push(enr.classId);
      }
    }
  }
  const managedClassIds = managedRows ? managedRows.map((c) => c.id) : [];

  const prefillBuyer = user
    ? {
        username: user.username,
        fullName: user.fullName,
        studentCode: user.role === "STUDENT" ? user.username : "",
        email: user.email ?? null,
      }
    : null;

  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <HomeClient
        targetHref={targetHref}
        viewerRole={user?.role ?? null}
        topThreeHero={publicData.topThreeHero}
        liveStats={publicData.liveStats}
        classes={publicData.classes}
        activeBatch={publicData.activeBatch}
        globalCardTheme={settings.classCardThemeGlobal ?? publicData.globalCardTheme}
        enrolledClassIds={enrolledClassIds}
        pendingClassIds={pendingClassIds}
        expiredClassIds={expiredClassIds}
        managedClassIds={managedClassIds}
        prefillBuyer={prefillBuyer}
        premiumEnabled={settings.premiumEnabled}
        supportContact={{
          messengerUrl: settings.supportMessengerUrl,
          zaloPhone: settings.supportZaloPhone,
          bankInfo: settings.supportBankInfo,
        }}
      />

      <footer className="mt-auto border-t border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-500 leading-relaxed">
        Tạo bởi Nguyễn Duy Hưng, Viện Công nghệ thông tin, FBU.
      </footer>
    </div>
  );
}
