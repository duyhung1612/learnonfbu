import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "@/lib/app-settings";
import { getUserPurgeDate } from "@/lib/user-trash";
import { sanitizeInternalRedirectPath } from "@/lib/url-safety";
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

const TRANSIENT_PRISMA_CODES = new Set([
  "P1001",
  "P1002",
  "P1008",
  "P1017",
  "P2024",
  "P2034",
]);

function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  if (TRANSIENT_PRISMA_CODES.has(code)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /ECONNRESET|ETIMEDOUT|ECONNREFUSED|socket hang up|connection terminated|can't reach database server|server has closed the connection|closed while state was/i.test(
    msg
  );
}

async function findSessionUserWithRetry(userId: string) {
  const query = () =>
    prisma.user.findUnique({
      where: { id: userId },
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
        premiumGrantedAt: true,
        premiumExpiresAt: true,
        lockedAt: true,
        lockedUntil: true,
        lockReason: true,
        deletedAt: true,
        deletedReason: true,
        isTestAccount: true,
        nickname: true,
        nicknameUpdatedAt: true,
        nicknameColor: true,
        nicknameSparkle: true,
        nicknameIcon: true,
        preferredShuffleQuestions: true,
        preferredShuffleChoices: true,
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
    });

  try {
    return await query();
  } catch (err) {
    if (!isTransientDbError(err)) {
      console.error("[Session] Lỗi truy vấn tài khoản phiên đăng nhập:", err);
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
    try {
      return await query();
    } catch (retryErr) {
      console.error(
        "[Session] Lỗi truy vấn tài khoản phiên đăng nhập sau khi thử lại:",
        retryErr
      );
      throw retryErr;
    }
  }
}

const PRESENCE_TOUCH_INTERVAL_MS = 4 * 60 * 1000;
const globalPresenceTouchState = globalThis as unknown as {
  __fbuPresenceTouchAt?: Map<string, number>;
};

function getPresenceTouchMap(): Map<string, number> {
  if (!globalPresenceTouchState.__fbuPresenceTouchAt) {
    globalPresenceTouchState.__fbuPresenceTouchAt = new Map<string, number>();
  }
  return globalPresenceTouchState.__fbuPresenceTouchAt;
}

/**
 * Cập nhật `lastActiveAt` chạy nền (qua `after`) có giãn cách 4 phút trong bộ nhớ isolate
 * để người dùng đang học/làm bài luôn giữ trạng thái Online mà không cần bắn riêng API heartbeat liên tục.
 */
export function schedulePresenceTouch(
  userId: string,
  knownLastActiveAt?: Date | null,
  knownLastOfflineAt?: Date | null
): void {
  const now = Date.now();
  const touchMap = getPresenceTouchMap();
  const lastMemTouch = touchMap.get(userId) ?? 0;
  if (now - lastMemTouch < PRESENCE_TOUCH_INTERVAL_MS && knownLastOfflineAt === null) {
    return;
  }
  const dbActiveMs = knownLastActiveAt?.getTime() ?? 0;
  if (
    knownLastActiveAt &&
    knownLastOfflineAt === null &&
    now - dbActiveMs < PRESENCE_TOUCH_INTERVAL_MS
  ) {
    touchMap.set(userId, dbActiveMs);
    return;
  }

  if (touchMap.size > 4000) {
    touchMap.clear();
  }
  touchMap.set(userId, now);

  const updatePresence = () =>
    prisma.user
      .update({
        where: { id: userId },
        data: { lastActiveAt: new Date(now), lastOfflineAt: null },
        select: { id: true },
      })
      .catch(() => null);
  try {
    after(updatePresence);
  } catch {
    void updatePresence();
  }
}

async function findSessionUserLiteWithRetry(userId: string) {
  const query = () =>
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        lockedAt: true,
        lockedUntil: true,
        lockReason: true,
        deletedAt: true,
        deletedReason: true,
        mustChangePassword: true,
        mustCompleteProfile: true,
        tokenVersion: true,
        lastActiveAt: true,
        lastOfflineAt: true,
      },
    });

  try {
    return await query();
  } catch (err) {
    if (!isTransientDbError(err)) {
      console.error("[Session] Lỗi truy vấn phiên rút gọn:", err);
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
    return query();
  }
}

export type SessionRevokedReason =
  | "account_locked"
  | "account_deleted"
  | "session_revoked";

export interface SessionCheckResult<T> {
  user: T | null;
  revokedReason: SessionRevokedReason | null;
  lockedAt?: string | null;
  lockReason?: string | null;
  lockedUntil?: string | null;
  isPermanentLock?: boolean;
  deletedAt?: string | null;
  purgeAt?: string | null;
  deletedReason?: string | null;
}

function classifyInvalidSessionUser(
  user: {
    status: string;
    deletedAt: Date | null;
    deletedReason?: string | null;
    lockedAt?: Date | null;
    lockedUntil?: Date | null;
    lockReason?: string | null;
    tokenVersion: number;
  } | null,
  expectedTokenVersion: number
): Omit<SessionCheckResult<never>, "user"> | null {
  if (!user) {
    return { revokedReason: "account_deleted" };
  }
  if (user.deletedAt) {
    return {
      revokedReason: "account_deleted",
      deletedAt: user.deletedAt.toISOString(),
      purgeAt: getUserPurgeDate(user.deletedAt).toISOString(),
      deletedReason: user.deletedReason ?? null,
    };
  }
  if (user.status === "LOCKED") {
    const expired = Boolean(
      user.lockedUntil && user.lockedUntil.getTime() <= Date.now()
    );
    if (!expired) {
      return {
        revokedReason: "account_locked",
        lockedAt: user.lockedAt ? user.lockedAt.toISOString() : null,
        lockReason: user.lockReason ?? null,
        lockedUntil: user.lockedUntil ? user.lockedUntil.toISOString() : null,
        isPermanentLock: !user.lockedUntil,
      };
    }
    return { revokedReason: "session_revoked" };
  }
  if (user.status !== "ACTIVE" || user.tokenVersion !== expectedTokenVersion) {
    return { revokedReason: "session_revoked" };
  }
  return null;
}

export const getSessionUserLiteWithStatus = cache(
  async (): Promise<
    SessionCheckResult<{
      id: string;
      username: string;
      email: string | null;
      phone: string | null;
      role: Role;
      status: "ACTIVE";
      mustChangePassword: boolean;
      mustCompleteProfile: boolean;
      lastActiveAt: Date | null;
      lastOfflineAt: Date | null;
    }>
  > => {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return { user: null, revokedReason: null };

    const payload = await verifySessionToken(token);
    if (!payload) return { user: null, revokedReason: null };

    const user = await findSessionUserLiteWithRetry(payload.userId);
    const invalid = classifyInvalidSessionUser(user, payload.tokenVersion);
    if (invalid || !user) {
      return {
        user: null,
        revokedReason: invalid?.revokedReason ?? "session_revoked",
        lockedAt: invalid?.lockedAt ?? null,
        lockReason: invalid?.lockReason ?? null,
        lockedUntil: invalid?.lockedUntil ?? null,
        isPermanentLock: invalid?.isPermanentLock,
        deletedAt: invalid?.deletedAt ?? null,
        purgeAt: invalid?.purgeAt ?? null,
        deletedReason: invalid?.deletedReason ?? null,
      };
    }

    return {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        phone: user.phone,
        role: user.role,
        status: "ACTIVE",
        mustChangePassword: user.mustChangePassword,
        mustCompleteProfile: user.mustCompleteProfile,
        lastActiveAt: user.lastActiveAt,
        lastOfflineAt: user.lastOfflineAt,
      },
      revokedReason: null,
    };
  }
);

export const getSessionUserLite = cache(async () => {
  const res = await getSessionUserLiteWithStatus();
  return res.user;
});

export type SessionUserLite = NonNullable<
  Awaited<ReturnType<typeof getSessionUserLite>>
>;

export const getCurrentUserWithStatus = cache(async () => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return {
      user: null,
      revokedReason: null as SessionRevokedReason | null,
      lockedAt: null as string | null,
      lockReason: null as string | null,
      lockedUntil: null as string | null,
      isPermanentLock: undefined as boolean | undefined,
      deletedAt: null as string | null,
      purgeAt: null as string | null,
      deletedReason: null as string | null,
    };
  }

  const payload = await verifySessionToken(token);
  if (!payload) {
    return {
      user: null,
      revokedReason: null as SessionRevokedReason | null,
      lockedAt: null as string | null,
      lockReason: null as string | null,
      lockedUntil: null as string | null,
      isPermanentLock: undefined as boolean | undefined,
      deletedAt: null as string | null,
      purgeAt: null as string | null,
      deletedReason: null as string | null,
    };
  }

  const [user, appSettings] = await Promise.all([
    findSessionUserWithRetry(payload.userId),
    getAppSettings().catch(() => null),
  ]);

  const invalid = classifyInvalidSessionUser(user, payload.tokenVersion);
  if (invalid || !user) {
    return {
      user: null,
      revokedReason: invalid?.revokedReason ?? ("session_revoked" as SessionRevokedReason),
      lockedAt: invalid?.lockedAt ?? null,
      lockReason: invalid?.lockReason ?? null,
      lockedUntil: invalid?.lockedUntil ?? null,
      isPermanentLock: invalid?.isPermanentLock,
      deletedAt: invalid?.deletedAt ?? null,
      purgeAt: invalid?.purgeAt ?? null,
      deletedReason: invalid?.deletedReason ?? null,
    };
  }

  // Tự ghi nhận hoạt động nền cho mọi vai trò khi mở trang, giảm mạnh số lần gọi /api/presence/heartbeat
  schedulePresenceTouch(user.id, user.lastActiveAt, user.lastOfflineAt);

  const nowSession = new Date();
  const premiumExpired = Boolean(
    user.isPremium &&
      user.premiumExpiresAt &&
      user.premiumExpiresAt.getTime() <= nowSession.getTime()
  );
  if (premiumExpired) {
    const clearExpiredPremium = () =>
      prisma.user
        .updateMany({
          where: {
            id: user.id,
            isPremium: true,
            premiumExpiresAt: { not: null, lte: nowSession },
          },
          data: {
            isPremium: false,
            premiumExpiresAt: null,
          },
        })
        .catch(() => null);
    try {
      after(clearExpiredPremium);
    } catch {
      void clearExpiredPremium();
    }
  }

  const {
    tokenVersion: _tv,
    lastActiveAt: _la,
    lastOfflineAt: _lo,
    deletedAt: _da,
    deletedReason: _dr,
    lockedAt: _lat,
    lockedUntil: _lu,
    lockReason: _lr,
    ...safeUser
  } = user;
  void _tv;
  void _la;
  void _lo;
  void _da;
  void _dr;
  void _lat;
  void _lu;
  void _lr;
  return {
    user: {
      ...safeUser,
      isPremium: Boolean(
        appSettings?.premiumEnabled && safeUser.isPremium && !premiumExpired
      ),
      premiumExpiresAt: premiumExpired ? null : safeUser.premiumExpiresAt,
    },
    revokedReason: null as SessionRevokedReason | null,
    lockedAt: null as string | null,
    lockReason: null as string | null,
    lockedUntil: null as string | null,
    isPermanentLock: undefined as boolean | undefined,
    deletedAt: null as string | null,
    purgeAt: null as string | null,
    deletedReason: null as string | null,
  };
});

export const getCurrentUser = cache(async () => {
  const res = await getCurrentUserWithStatus();
  return res.user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export async function requireUser(options?: {
  allowForcePasswordChange?: boolean;
}): Promise<CurrentUser> {
  const { user, revokedReason } = await getCurrentUserWithStatus();
  if (!user) {
    const headerStore = await headers();
    const currentPath = sanitizeInternalRedirectPath(
      headerStore.get("x-fbu-current-path")
    );
    if (revokedReason) {
      redirect(
        currentPath
          ? `/auth/revoked?reason=${encodeURIComponent(revokedReason)}&next=${encodeURIComponent(currentPath)}`
          : `/auth/revoked?reason=${encodeURIComponent(revokedReason)}`
      );
    }
    redirect(
      currentPath
        ? `/login?reason=auth_required&next=${encodeURIComponent(currentPath)}`
        : "/login?reason=auth_required"
    );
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
