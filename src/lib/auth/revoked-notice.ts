import type { NextResponse } from "next/server";

export const REVOKED_NOTICE_COOKIE_NAME = "fbu_revoked_notice";
export const REVOKED_NOTICE_MAX_AGE_SECONDS = 180;
export const REVOKED_NOTICE_STORAGE_KEY = "fbu_revoked_notice_v1";
export const SESSION_REVOKED_BROADCAST_CHANNEL = "fbu_session_revoked_v1";
export const SESSION_REVOKED_STORAGE_EVENT_KEY = "fbu_session_revoked_broadcast_v1";

export type RevokedSessionReason =
  | "account_locked"
  | "account_deleted"
  | "session_revoked";

export interface RevokedSessionNotice {
  reason: RevokedSessionReason;
  lockedAt?: string | null;
  lockedUntil?: string | null;
  isPermanentLock?: boolean;
  lockReason?: string | null;
  deletedAt?: string | null;
  purgeAt?: string | null;
  deletedReason?: string | null;
}

function sanitizeIso(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 40) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function sanitizeShortText(raw: unknown, maxLen = 300): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!clean) return null;
  return clean.slice(0, maxLen);
}

export function normalizeRevokedReason(raw: unknown): RevokedSessionReason | null {
  if (
    raw === "account_locked" ||
    raw === "account_deleted" ||
    raw === "session_revoked"
  ) {
    return raw;
  }
  return null;
}

export function sanitizeRevokedNotice(
  input: Partial<RevokedSessionNotice> & { reason?: unknown }
): RevokedSessionNotice | null {
  const reason = normalizeRevokedReason(input.reason);
  if (!reason) return null;
  if (reason === "account_locked") {
    const lockedUntil = sanitizeIso(input.lockedUntil);
    return {
      reason,
      lockedAt: sanitizeIso(input.lockedAt),
      lockedUntil,
      isPermanentLock:
        typeof input.isPermanentLock === "boolean"
          ? input.isPermanentLock
          : !lockedUntil,
      lockReason: sanitizeShortText(input.lockReason),
    };
  }
  if (reason === "account_deleted") {
    return {
      reason,
      deletedAt: sanitizeIso(input.deletedAt),
      purgeAt: sanitizeIso(input.purgeAt),
      deletedReason: sanitizeShortText(input.deletedReason),
    };
  }
  return { reason: "session_revoked" };
}

export function serializeRevokedNotice(notice: RevokedSessionNotice): string {
  const safe = sanitizeRevokedNotice(notice);
  if (!safe) return "";
  return Buffer.from(JSON.stringify(safe), "utf8").toString("base64url");
}

export function parseRevokedNotice(
  raw: string | null | undefined
): RevokedSessionNotice | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const decoded = Buffer.from(trimmed, "base64url").toString("utf8");
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    return sanitizeRevokedNotice(parsed);
  } catch {
    return null;
  }
}

export function attachRevokedNoticeCookie(
  response: NextResponse,
  notice: RevokedSessionNotice
): void {
  const serialized = serializeRevokedNotice(notice);
  if (!serialized) return;
  response.cookies.set(REVOKED_NOTICE_COOKIE_NAME, serialized, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: REVOKED_NOTICE_MAX_AGE_SECONDS,
  });
}

export function clearRevokedNoticeCookie(response: NextResponse): void {
  response.cookies.set(REVOKED_NOTICE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}
