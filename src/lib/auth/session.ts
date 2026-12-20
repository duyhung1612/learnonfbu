import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "@/lib/app-settings";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  type SessionPayload,
  createSessionToken,
  verifySessionToken,
} from "./jwt";

export {
  SESSION_COOKIE_NAME,
  type SessionPayload,
  createSessionToken,
  verifySessionToken,
};

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await createSessionToken(payload);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    priority: "high",
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

export const getCurrentUser = cache(async () => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const [user, appSettings] = await Promise.all([
    prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        fullName: true,
        username: true,
        email: true,
        phone: true,
        major: true,
        mustCompleteProfile: true,
        profileVerifiedVersion: true,
        profileVerifiedAt: true,
        reduceMotion: true,
        sloganEnabled: true,
        sloganMode: true,
        sloganTemplateId: true,
        sloganCustomText: true,
        sloganSpeedMode: true,
        role: true,
        status: true,
        gender: true,
        isDefaultPassword: true,
        mustChangePassword: true,
        colorTheme: true,
        tokenVersion: true,
        avatarUrl: true,
        equippedCharacter: true,
        isPremium: true,
        isTestAccount: true,
        currentStreak: true,
        longestStreak: true,
        lastStudyDate: true,
        spentVirtualCoins: true,
        premiumBonusCoins: true,
        adminBonusCoins: true,
        lastActiveAt: true,
        lastOfflineAt: true,
        createdAt: true,
      },
    }),
    getAppSettings().catch(() => null),
  ]);

  if (!user) return null;
  if (user.status !== "ACTIVE") return null;
  if (user.tokenVersion !== payload.tokenVersion) return null;

  if (user.role === "ADMIN") {
    const lastActiveMs = user.lastActiveAt?.getTime() ?? 0;
    if (
      !user.lastActiveAt ||
      user.lastOfflineAt !== null ||
      Date.now() - lastActiveMs >= 5 * 60 * 1000
    ) {
      const updatePresence = () =>
        prisma.user
          .update({
            where: { id: user.id },
            data: { lastActiveAt: new Date(), lastOfflineAt: null },
            select: { id: true },
          })
          .catch(() => null);
      try {
        after(updatePresence);
      } catch {
        void updatePresence();
      }
    }
  }

  const {
    tokenVersion: _tv,
    lastActiveAt: _la,
    lastOfflineAt: _lo,
    ...safeUser
  } = user;
  void _tv;
  void _la;
  void _lo;
  return {
    ...safeUser,
    isPremium: Boolean(appSettings?.premiumEnabled && safeUser.isPremium),
  };
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export async function requireUser(options?: {
  allowForcePasswordChange?: boolean;
}): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?reason=auth_required");
  }
  if (user.mustChangePassword && !options?.allowForcePasswordChange) {
    redirect("/account/password?force=1");
  }
  // Tài khoản cấp từ đơn mua khách còn thiếu SĐT/Gmail: bắt bổ sung trước khi vào học.
  // Chỉ áp dụng khi cờ mustCompleteProfile bật, sinh viên tự đăng ký không bị ảnh hưởng.
  if (
    user.mustCompleteProfile &&
    (!user.phone || !user.email) &&
    !options?.allowForcePasswordChange
  ) {
    redirect("/account/password?force=1&complete=1");
  }
  return user;
}

export async function requireRole(
  allowedRoles: Role[],
  options?: { allowForcePasswordChange?: boolean }
): Promise<CurrentUser> {
  const user = await requireUser(options);
  if (!allowedRoles.includes(user.role)) {
    redirect("/forbidden");
  }
  return user;
}

export function getHomePathForRole(role: Role): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "TEACHER":
      return "/teacher";
    case "STUDENT":
    default:
      return "/student";
  }
}
