import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { getAppSettings } from "@/lib/app-settings";
import { getCurrentUser, getSessionUserLite } from "@/lib/auth/session";
import {
  COLOR_THEME_COOKIE,
  ColorThemeMode,
  normalizeColorTheme,
} from "@/lib/color-theme";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

const patchThemeSchema = z.object({
  colorTheme: z.enum(["LIGHT", "DARK", "EYE_CARE"]),
});

export async function GET() {
  const [settings, user, cookieStore] = await Promise.all([
    getAppSettings(),
    getCurrentUser().catch(() => null),
    cookies().catch(() => null),
  ]);

  const cookieTheme = cookieStore
    ? normalizeColorTheme(cookieStore.get(COLOR_THEME_COOKIE)?.value)
    : null;
  const userDbTheme = user ? normalizeColorTheme(user.colorTheme) : null;
  const resolvedTheme: ColorThemeMode | null = settings.colorThemeEnabled
    ? cookieTheme || userDbTheme
    : "LIGHT";

  return NextResponse.json(
    {
      christmasThemeEnabled: settings.christmasThemeEnabled,
      colorThemeEnabled: settings.colorThemeEnabled,
      userColorTheme: resolvedTheme,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: Request) {
  const settings = await getAppSettings();
  if (!settings.colorThemeEnabled) {
    const res = NextResponse.json(
      {
        colorTheme: "LIGHT" as ColorThemeMode,
        disabled: true,
        error: "Tính năng đổi chế độ màu hiện đang tạm tắt bởi quản trị viên.",
      },
      { status: 200 }
    );
    res.cookies.set(COLOR_THEME_COOKIE, "LIGHT", {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 365,
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  const body = await request.json().catch(() => null);
  const parsed = patchThemeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Chế độ màu không hợp lệ." },
      { status: 400 }
    );
  }

  const nextTheme: ColorThemeMode = parsed.data.colorTheme;
  const user = await getSessionUserLite().catch(() => null);

  if (user) {
    await prisma.user
      .update({
        where: { id: user.id },
        data: { colorTheme: nextTheme },
      })
      .catch(() => {});
  }

  const response = NextResponse.json(
    { colorTheme: nextTheme },
    { headers: { "Cache-Control": "no-store" } }
  );
  response.cookies.set(COLOR_THEME_COOKIE, nextTheme, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
