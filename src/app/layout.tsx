import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { MotionProvider } from "@/components/MotionPrimitives";
import { ToastProvider } from "@/components/ToastProvider";
import { DevToolsGuard } from "@/components/DevToolsGuard";
import { ChristmasThemeLayer } from "@/components/ChristmasThemeLayer";
import { ColorThemeProvider } from "@/components/ColorThemeProvider";
import { getAppSettings } from "@/lib/app-settings";
import { getCurrentUser } from "@/lib/auth/session";
import {
  COLOR_THEME_COOKIE,
  ColorThemeMode,
  normalizeColorTheme,
} from "@/lib/color-theme";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin", "vietnamese"],
});

export const metadata: Metadata = {
  title: "Learn on FBU — Hệ thống Ôn tập & Kiểm tra Tiếng Anh",
  description:
    "Nền tảng tạo bài kiểm tra tiếng Anh tự động từ tài liệu Word, Excel, PDF, PowerPoint dành cho giảng viên và sinh viên FBU.",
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
  const [settings, user, cookieStore, headerStore] = await Promise.all([
    getAppSettings().catch(() => ({
      colorThemeEnabled: true,
      christmasThemeEnabled: true,
    })),
    getCurrentUser().catch(() => null),
    cookies().catch(() => null),
    headers().catch(() => null),
  ]);
  const nonce = headerStore?.get("x-nonce") ?? undefined;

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

  return (
    <html
      lang="vi"
      data-color-theme={initialTheme}
      className={`${beVietnam.variable} ${jetbrainsMono.variable} h-full antialiased${
        initialTheme === "DARK" ? " dark" : ""
      }`}
    >
      <body className="min-h-full flex flex-col bg-[var(--background)] text-[var(--foreground)]">
        <MotionProvider nonce={nonce}>
          <ToastProvider>
            <ColorThemeProvider
              initialTheme={initialTheme}
              hasExplicitPreference={hasExplicitPreference}
              hasCookiePreference={hasCookiePreference}
              initialEnabled={colorThemeEnabled}
            >
              <DevToolsGuard />
              <ChristmasThemeLayer />
              {children}
            </ColorThemeProvider>
          </ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
