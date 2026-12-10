import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "fbu_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 ngày

const globalForJwtDevSecret = globalThis as typeof globalThis & {
  __fbuDevJwtSecret?: string;
};

function generateEphemeralDevSecret(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function getSecretKey(): Uint8Array {
  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return new TextEncoder().encode(envSecret);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "AUTH_SECRET chưa được cấu hình hoặc ngắn hơn 32 ký tự ở môi trường production."
    );
  }
  if (!globalForJwtDevSecret.__fbuDevJwtSecret) {
    globalForJwtDevSecret.__fbuDevJwtSecret = generateEphemeralDevSecret();
  }
  return new TextEncoder().encode(globalForJwtDevSecret.__fbuDevJwtSecret);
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
