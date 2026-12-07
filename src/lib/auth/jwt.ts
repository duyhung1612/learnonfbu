import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "fbu_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 ngày

let devFallbackSecret: string | null = null;

function getSecretKey(): Uint8Array {
  const envSecret = process.env.AUTH_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return new TextEncoder().encode(envSecret);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET chưa được cấu hình ở môi trường production.");
  }
  if (!devFallbackSecret) {
    devFallbackSecret = "learn-on-fbu-dev-only-secret-key-change-in-env";
  }
  return new TextEncoder().encode(devFallbackSecret);
}

export type SessionRole = "ADMIN" | "TEACHER" | "STUDENT";

export interface SessionPayload {
  userId: string;
  tokenVersion: number;
  role?: SessionRole;
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    tokenVersion: payload.tokenVersion,
    ...(payload.role ? { role: payload.role } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.userId === "string" &&
      typeof payload.tokenVersion === "number"
    ) {
      const role =
        payload.role === "ADMIN" ||
        payload.role === "TEACHER" ||
        payload.role === "STUDENT"
          ? payload.role
          : undefined;
      return {
        userId: payload.userId,
        tokenVersion: payload.tokenVersion,
        ...(role ? { role } : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}
