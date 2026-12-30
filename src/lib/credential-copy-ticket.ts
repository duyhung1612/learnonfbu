import crypto from "crypto";
import { prisma } from "@/lib/db/prisma";
import { verifyPassword } from "@/lib/auth/password";

const DEFAULT_TTL_DAYS = 7;

function getEncryptionKey(): Buffer {
  const secret =
    process.env.AUTH_SECRET?.trim() || "learnonfbu-dev-fallback-credential-copy-key-32b";
  return crypto
    .createHash("sha256")
    .update(`fbu_cred_copy_v1:${secret}`)
    .digest();
}

function hashTicketToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function encryptPasswordValue(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptPasswordValue(payload: string): string | null {
  try {
    const parts = payload.split(".");
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const data = Buffer.from(parts[2], "base64url");
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      iv
    );
    decipher.setAuthTag(tag);
    const out = Buffer.concat([decipher.update(data), decipher.final()]);
    return out.toString("utf8");
  } catch {
    return null;
  }
}

export function cleanCredentialValue(raw: string | null | undefined): string {
  return (raw || "")
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    .replace(/\u00A0/g, " ")
    .trim();
}

/**
 * Tạo vé copy tài khoản/mật khẩu an toàn (token ngẫu nhiên, KHÔNG đưa mật khẩu lên URL).
 * Mật khẩu được mã hóa AES-256-GCM trong DB và tự hết hạn sau 7 ngày hoặc ngay khi đổi mật khẩu.
 */
export async function createCredentialCopyTicket(params: {
  baseUrl: string;
  userId?: string | null;
  username: string;
  password?: string | null;
  passwordLabel?: string;
  ttlDays?: number;
}): Promise<string | null> {
  const cleanUser = cleanCredentialValue(params.username);
  if (!cleanUser) return null;

  const cleanPass = params.password ? cleanCredentialValue(params.password) : "";
  const rawToken = crypto.randomBytes(24).toString("base64url");
  const tokenHash = hashTicketToken(rawToken);
  const ttlDays = Math.min(14, Math.max(1, params.ttlDays ?? DEFAULT_TTL_DAYS));
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

  try {
    await prisma.credentialCopyTicket.create({
      data: {
        tokenHash,
        userId: params.userId || null,
        username: cleanUser,
        encryptedPass: cleanPass ? encryptPasswordValue(cleanPass) : null,
        passwordLabel: params.passwordLabel?.trim() || "Mật khẩu tạm",
        expiresAt,
      },
    });
    const base = params.baseUrl.replace(/\/+$/, "");
    return `${base}/login/copy?t=${encodeURIComponent(rawToken)}`;
  } catch {
    return null;
  }
}

export type ResolvedCredentialTicket =
  | {
      ok: true;
      username: string;
      password: string | null;
      passwordLabel: string;
      expiresAt: string;
    }
  | {
      ok: false;
      reason: "INVALID" | "EXPIRED" | "PASSWORD_CHANGED" | "ACCOUNT_UNAVAILABLE";
      username?: string;
    };

export async function resolveCredentialCopyTicket(
  rawToken: string | null | undefined
): Promise<ResolvedCredentialTicket> {
  const token = (rawToken || "").trim();
  if (!token || token.length < 16 || token.length > 128) {
    return { ok: false, reason: "INVALID" };
  }

  const tokenHash = hashTicketToken(token);
  const row = await prisma.credentialCopyTicket
    .findUnique({
      where: { tokenHash },
      select: {
        userId: true,
        username: true,
        encryptedPass: true,
        passwordLabel: true,
        expiresAt: true,
      },
    })
    .catch(() => null);

  if (!row) {
    return { ok: false, reason: "INVALID" };
  }

  if (row.expiresAt.getTime() <= Date.now()) {
    return { ok: false, reason: "EXPIRED", username: row.username };
  }

  const decryptedPass = row.encryptedPass
    ? decryptPasswordValue(row.encryptedPass)
    : null;

  if (row.encryptedPass && !decryptedPass) {
    return { ok: false, reason: "INVALID" };
  }

  if (row.userId) {
    const user = await prisma.user
      .findUnique({
        where: { id: row.userId },
        select: {
          username: true,
          passwordHash: true,
          status: true,
          deletedAt: true,
        },
      })
      .catch(() => null);

    if (!user || user.deletedAt || user.status === "REJECTED") {
      return { ok: false, reason: "ACCOUNT_UNAVAILABLE" };
    }

    if (decryptedPass) {
      const stillCurrent = await verifyPassword(
        decryptedPass,
        user.passwordHash
      ).catch(() => false);
      if (!stillCurrent) {
        return {
          ok: false,
          reason: "PASSWORD_CHANGED",
          username: user.username,
        };
      }
    }

    return {
      ok: true,
      username: user.username,
      password: decryptedPass,
      passwordLabel: row.passwordLabel,
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  return {
    ok: true,
    username: row.username,
    password: decryptedPass,
    passwordLabel: row.passwordLabel,
    expiresAt: row.expiresAt.toISOString(),
  };
}
