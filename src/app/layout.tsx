import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { Be_Vietnam_Pro, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import {
  buildSiteJsonLd,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_KEYWORDS,
  DEFAULT_SITE_TITLE,
  DEFAULT_SOCIAL_IMAGES,
  OG_IMAGE_PATH,
  resolveSiteBaseUrl,
  SITE_NAME,
} from "@/lib/seo";
import { MotionProvider } from "@/components/MotionPrimitives";
import { ToastProvider } from "@/components/ToastProvider";
import { DevToolsGuard } from "@/components/DevToolsGuard";
import { DeferredLayoutEffects } from "@/components/DeferredLayoutEffects";
import { DeferredLayoutOverlays } from "@/components/DeferredLayoutOverlays";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import { ScrollToTopOnRouteChange } from "@/components/ScrollToTopOnRouteChange";
import { ColorThemeProvider } from "@/components/ColorThemeProvider";
import type { ActiveGiftNotification } from "@/components/GiftNotificationCenter";
import { MobileBottomNavSpacer } from "@/components/NavbarClient";
import { Navbar } from "@/components/Navbar";
import { PresenceHeartbeat } from "@/components/PresenceHeartbeat";
import { SessionRevocationListener } from "@/components/SessionRevocationListener";
import {
  AnnouncementBannerStrip,
  AnnouncementProvider,
} from "@/components/AnnouncementCenter";
import { PersonalizedSloganBar } from "@/components/PersonalizedSloganBar";
import { getActiveAnnouncementsForUser } from "@/lib/announcements-server";
import { loadPersonalizedSloganPayload } from "@/lib/slogans-server";
import { getReqLayoutUserSummary } from "@/lib/layout-request-cache";
import {
  AVATAR_ITEM_BY_KEY,
  resolveEffectiveEquippedCharacter,
} from "@/lib/avatar-shop";
import { getAppSettings } from "@/lib/app-settings";
import { getCurrentUser } from "@/lib/auth/session";
import { getCachedSupportClassOptions } from "@/lib/cskh-server";
import {
  COLOR_THEME_COOKIE,
  ColorThemeMode,
  normalizeColorTheme,
} from "@/lib/color-theme";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  fallback: ["system-ui", "-apple-system", "sans-serif"],
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin", "vietnamese"],
  display: "swap",
  preload: false,
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(resolveSiteBaseUrl()),
  title: {
    default: DEFAULT_SITE_TITLE,
    template: `%s — ${SITE_NAME}`,
  },
  description: DEFAULT_SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: DEFAULT_SITE_KEYWORDS,
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: SITE_NAME,
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
    url: "/",
    images: DEFAULT_SOCIAL_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
    images: [OG_IMAGE_PATH],
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/icon.png", sizes: "64x64", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [settings, user, supportClasses, cookieStore, headerStore] = await Promise.all([
    getAppSettings().catch(() => ({
      colorThemeEnabled: true,
      christmasThemeEnabled: true,
      supportEnabled: true,
      supportDisplayName: "CSKH Learn on FBU",
      supportMessengerUrl: "https://www.facebook.com/nguyendhung.1612",
      supportZaloPhone: "0356458178",
      supportBankInfo: "",
      profileCheckEnabled: true,
      profileCheckVersion: 1,
      sloganEnabled: true,
      sloganSpeedSeconds: 34,
    })),
    getCurrentUser().catch(() => null),
    getCachedSupportClassOptions(),
    cookies().catch(() => null),
    headers().catch(() => null),
  ]);
  const nonce = headerStore?.get("x-nonce") ?? undefined;
  const effectiveCharacter = user
    ? resolveEffectiveEquippedCharacter(user.equippedCharacter, user.gender, {
        allowPremiumItems: Boolean(user.isPremium) || user.role !== "STUDENT",
      })
    : null;
  const equippedPetKey = effectiveCharacter?.pet ?? "pet_none";
  const equippedPetItem =
    equippedPetKey !== "pet_none"
      ? AVATAR_ITEM_BY_KEY.get(equippedPetKey) ?? null
      : null;

  const activeProfileCheckVersion = Math.max(
    1,
    settings.profileCheckVersion ?? 1
  );
  const needsProfileCheck = Boolean(
    user &&
      settings.profileCheckEnabled !== false &&
      (user.profileVerifiedVersion ?? 0) < activeProfileCheckVersion
  );

  const [
    layoutSummary,
    announcementPayload,
    sloganPayload,
  ] = await Promise.all([
    user
      ? getReqLayoutUserSummary(user.id, user.role)
      : Promise.resolve({
          notifications: [] as ActiveGiftNotification[],
          unreadPersonalNotificationCount: 0,
          unreadFeedbackReplyCount: 0,
          diligenceSum: 0,
          hasInProgressAttempt: false,
          dueReviewCount: 0,
          averageScore: null,
          adminInboxCount: 0,
          teacherOrderCount: 0,
          bellActionItems: [],
        }),
    user
      ? getActiveAnnouncementsForUser({
          userId: user.id,
          role: user.role,
        }).catch(() => ({ items: [], unreadCount: 0, urgentUnreadIds: [] }))
      : Promise.resolve({ items: [], unreadCount: 0, urgentUnreadIds: [] }),
    loadPersonalizedSloganPayload(
      user
        ? {
            id: user.id,
            role: user.role,
            username: user.username,
            email: user.email,
            phone: user.phone,
            sloganEnabled: user.sloganEnabled,
            sloganMode: user.sloganMode,
            sloganTemplateId: user.sloganTemplateId,
            sloganCustomText: user.sloganCustomText,
            sloganSpeedMode: user.sloganSpeedMode,
          }
        : null
    ).catch(() => ({
      enabled: false,
      globalEnabled: true,
      speedSeconds: 34,
      messages: [],
    })),
  ]);

  const initialNotifications: ActiveGiftNotification[] =
    layoutSummary.notifications;
  const hasInProgressAttempt = layoutSummary.hasInProgressAttempt;
  const unreadFeedbackReplyCount = layoutSummary.unreadFeedbackReplyCount;

  const colorThemeEnabled = settings.colorThemeEnabled !== false;
  const userDbTheme = user ? normalizeColorTheme(user.colorTheme) : null;
  const cookieTheme = cookieStore
    ? normalizeColorTheme(cookieStore.get(COLOR_THEME_COOKIE)?.value)
    : null;
  const hasCookiePreference = Boolean(cookieTheme);
  const hasExplicitPreference = Boolean(cookieTheme || userDbTheme);
  const initialTheme: ColorThemeMode = colorThemeEnabled
    ? cookieTheme || userDbTheme || "LIGHT"
    : "LIGHT";
  // Hiệu ứng chuyển động gắn riêng theo từng tài khoản đang đăng nhập; khi đăng xuất hoặc đổi sang tài khoản khác luôn khôi phục đúng cấu hình của tài khoản đó (mặc định BẬT).
  const reduceMotion = user ? Boolean(user.reduceMotion) : false;
  const serializedSiteJsonLd = JSON.stringify(buildSiteJsonLd()).replace(
    /</g,
    "\\u003c"
  );
  const isStaffRole = user?.role === "TEACHER" || user?.role === "ADMIN";

  return (
    <html
      lang="vi"
      data-scroll-behavior="smooth"
      data-color-theme={initialTheme}
      data-copy-role={isStaffRole ? "staff" : "restricted"}
      data-reduce-motion={reduceMotion ? "true" : undefined}
      className={`${beVietnam.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} h-full antialiased${
        initialTheme === "DARK" ? " dark" : ""
      }`}
    >
      <body
        className={`${
          isStaffRole ? "" : "fbu-copy-locked "
        }min-h-full flex flex-col bg-[var(--background)] text-[var(--foreground)]`}
      >
        <script
          type="application/ld+json"
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: serializedSiteJsonLd }}
        />
        <MotionProvider nonce={nonce} reduceMotion={reduceMotion}>
          <ToastProvider>
            <ColorThemeProvider
              initialTheme={initialTheme}
              hasExplicitPreference={hasExplicitPreference}
              hasCookiePreference={hasCookiePreference}
              initialEnabled={colorThemeEnabled}
            >
              <DevToolsGuard userRole={user?.role ?? null} />
              <ScrollToTopOnRouteChange />
              <ScrollProgressBar />
              <AnnouncementProvider
                userId={user?.id ?? null}
                userRole={user?.role ?? null}
                initialItems={announcementPayload.items}
                initialUnreadFeedbackCount={unreadFeedbackReplyCount}
                initialActionItems={layoutSummary.bellActionItems}
                initialUserNotifications={initialNotifications}
                initialUnreadUserNotificationCount={
                  layoutSummary.unreadPersonalNotificationCount
                }
                needsProfileCheck={needsProfileCheck}
                hasInProgressAttempt={hasInProgressAttempt}
              >
                <Navbar user={user} supportEnabled={Boolean(settings.supportEnabled)} />
                <PersonalizedSloganBar
                  userId={user?.id ?? null}
                  enabled={sloganPayload.enabled}
                  globalEnabled={sloganPayload.globalEnabled ?? true}
                  speedSeconds={sloganPayload.speedSeconds}
                  messages={sloganPayload.messages}
                  isAuthenticated={Boolean(user)}
                />
                <AnnouncementBannerStrip
                  hasInProgressAttempt={hasInProgressAttempt}
                  userRole={user?.role ?? null}
                />
                {children}
                <MobileBottomNavSpacer hasUser={Boolean(user)} />
                <DeferredLayoutOverlays
                  supportConfig={{
                    enabled: settings.supportEnabled,
                    displayName: settings.supportDisplayName,
                    messengerUrl: settings.supportMessengerUrl,
                    zaloPhone: settings.supportZaloPhone,
                    bankInfo: settings.supportBankInfo,
                  }}
                  supportClasses={supportClasses}
                  currentUser={
                    user
                      ? {
                          fullName: user.fullName,
                          username: user.username,
                          role: user.role,
                        }
                      : null
                  }
                  userId={user?.id ?? null}
                  initialNotifications={initialNotifications}
                  profileCheckUser={
                    user
                      ? {
                          id: user.id,
                          role: user.role,
                          fullName: user.fullName,
                          username: user.username,
                        }
                      : null
                  }
                  needsProfileCheck={needsProfileCheck}
                  profileCheckVersion={activeProfileCheckVersion}
                  hasInProgressAttempt={hasInProgressAttempt}
                />
              </AnnouncementProvider>
              <DeferredLayoutEffects
                christmasEnabled={Boolean(settings.christmasThemeEnabled)}
                userId={user?.id ?? null}
                initialPetKey={equippedPetItem?.key ?? "pet_none"}
                initialPetName={equippedPetItem?.name ?? "Thú cưng"}
                initialIsPremiumPet={Boolean(equippedPetItem?.premiumOnly)}
                isPremiumAccount={
                  Boolean(user?.isPremium) || user?.role !== "STUDENT"
                }
                isPremiumUser={Boolean(user?.isPremium)}
                ownerNickname={user?.nickname?.trim() || null}
                currentStreak={user?.currentStreak ?? 0}
                lastStudyDate={user?.lastStudyDate ?? null}
                hasInProgressAttempt={hasInProgressAttempt}
              />
              {user && (
                <>
                  <SessionRevocationListener userId={user.id} />
                  <PresenceHeartbeat
                    userId={user.id}
                    userRole={user.role}
                  />
                </>
              )}
            </ColorThemeProvider>
          </ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
