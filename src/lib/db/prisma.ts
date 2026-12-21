import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Tối ưu connection pooling cho môi trường Vercel Serverless + Supabase PgBouncer:
 * chỉ bổ sung connection_limit=3 & pool_timeout=15 khi dùng PgBouncer (pgbouncer=true hoặc cổng 6543)
 * và chưa được cấu hình sẵn trong DATABASE_URL, tránh giữ thừa kết nối và giảm độ trễ mở pool.
 */
function resolvePooledDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    const isPgBouncer =
      parsed.searchParams.get("pgbouncer") === "true" ||
      parsed.port === "6543" ||
      parsed.hostname.includes("pooler.supabase.com");
    if (!isPgBouncer) return raw;
    if (!parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    if (!parsed.searchParams.has("connection_limit")) {
      parsed.searchParams.set("connection_limit", "3");
    }
    if (!parsed.searchParams.has("pool_timeout")) {
      parsed.searchParams.set("pool_timeout", "15");
    }
    return parsed.toString();
  } catch {
    return raw;
  }
}

const runtimeDatabaseUrl = resolvePooledDatabaseUrl();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(runtimeDatabaseUrl
      ? { datasources: { db: { url: runtimeDatabaseUrl } } }
      : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

globalForPrisma.prisma = prisma;
