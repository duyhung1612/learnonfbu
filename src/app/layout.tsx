import type { Metadata } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { MotionProvider } from "@/components/MotionPrimitives";
import { ToastProvider } from "@/components/ToastProvider";
import { ChristmasThemeLayer } from "@/components/ChristmasThemeLayer";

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
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icon.png", sizes: "64x64", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${beVietnam.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <MotionProvider>
          <ToastProvider>
            <ChristmasThemeLayer />
            {children}
          </ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
