import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import { getCachedHomePublicData } from "@/lib/home-public-data";
import {
  buildPageMetadata,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_KEYWORDS,
  DEFAULT_SITE_TITLE,
} from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import { HomeClient } from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: DEFAULT_SITE_TITLE,
  absoluteTitle: true,
  description: DEFAULT_SITE_DESCRIPTION,
  canonicalPath: "/",
  keywords: DEFAULT_SITE_KEYWORDS,
});

export default async function HomePage() {
  const [user, publicData, settings] = await Promise.all([
    getCurrentUser(),
    getCachedHomePublicData(),
    getAppSettings(),
  ]);
  const targetHref = user ? getHomePathForRole(user.role) : null;

  const prefillBuyer = user
    ? {
        username: user.username,
        fullName: user.fullName,
        studentCode: user.role === "STUDENT" ? user.username : "",
        email: user.email ?? null,
      }
    : null;

  const footerCourseNames = publicData.classes
    .map((cls) => cls.name?.trim() || cls.code)
    .filter(Boolean);
  const footerSummary =
    footerCourseNames.length > 0
      ? footerCourseNames.join(", ")
      : "Đầy đủ các học phần Tiếng Anh & chuyên ngành FBU";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <HomeClient
        targetHref={targetHref}
        topThreeHero={publicData.topThreeHero}
        liveStats={publicData.liveStats}
        classes={publicData.classes}
        activeBatch={publicData.activeBatch}
        prefillBuyer={prefillBuyer}
        premiumEnabled={settings.premiumEnabled}
        supportContact={{
          messengerUrl: settings.supportMessengerUrl,
          zaloPhone: settings.supportZaloPhone,
          bankInfo: settings.supportBankInfo,
        }}
      />

      <footer className="mt-auto border-t border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-500 leading-relaxed">
        Learn on FBU (learnonfbu) · Ôn tiếng Anh FBU miễn phí — {footerSummary}
      </footer>
    </div>
  );
}
