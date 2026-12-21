import { MaterialOrderStatus, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { extractEmailFromContact } from "@/lib/email-utils";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
  getVietnamDayBoundsUtc,
  resolveStudentDailyMaxAttempts,
  resolveStudentEffectiveMaxAttempts,
} from "@/lib/daily-attempts";

export {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
  getVietnamDayBoundsUtc,
  resolveStudentDailyMaxAttempts,
  resolveStudentEffectiveMaxAttempts,
};

type DbClient = PrismaClient | Prisma.TransactionClient;

export const DEFAULT_BATCH_PRICING = {
  singleModulePrice: 20000,
  bundle2ModulesPrice: 40000,
  bundle2MinPrice: 35000,
  bundle2MaxPrice: 40000,
  extraAttemptsPrice: 15000,
  extraAttemptsCount: 3,
  defaultDurationDays: 20,
} as const;

export interface ActiveSaleBatchInfo {
  id: string;
  code: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
  singleModulePrice: number;
  bundle2ModulesPrice: number;
  extraAttemptsPrice: number;
  extraAttemptsCount: number;
  isActive: boolean;
}

export function inferModuleTag(code: string, name: string): string {
  const upper = `${code} ${name}`.toUpperCase();
  if (upper.includes("TQ") || upper.includes("TRUNG QUOC") || upper.includes("TRUNG QUỐC")) {
    if (upper.includes("TA2") || upper.includes("TIẾNG ANH 2")) {
      return "TA2 - NNTQ (Tài liệu riêng)";
    }
    return "NNTQ (Tài liệu riêng)";
  }
  if (upper.includes("CN01") || upper.includes("TIẾNG ANH 4")) {
    return "TA4 / Chuyên ngành 1";
  }
  if (upper.includes("CN02") || upper.includes("TIẾNG ANH 5")) {
    return "TA chuyên ngành 2";
  }
  if (upper.includes("CN-CNTT") || upper.includes("CN CNTT") || upper.includes("DTA2049")) {
    return "TA chuyên ngành";
  }
  if (upper.includes("DTA0407") || upper.includes("TIẾNG ANH 1") || /\bTA1\b/.test(upper)) {
    return "TA1";
  }
  if (upper.includes("DTA0408") || upper.includes("TIẾNG ANH 2") || /\bTA2\b/.test(upper)) {
    return "TA2";
  }
  if (upper.includes("DTA0409") || upper.includes("TIẾNG ANH 3") || /\bTA3\b/.test(upper)) {
    return "TA3";
  }
  return "TA chuyên ngành / Khác";
}

export async function getActiveSaleBatch(
  db: DbClient = prisma
): Promise<ActiveSaleBatchInfo> {
  const now = new Date();
  const active = await db.saleBatch.findFirst({
    where: {
      isActive: true,
      endsAt: { gt: now },
    },
    orderBy: [{ endsAt: "desc" }, { createdAt: "desc" }],
  });

  if (active) {
    return active;
  }

  const latestAny = await db.saleBatch.findFirst({
    orderBy: { createdAt: "desc" },
  });
  if (latestAny) {
    return latestAny;
  }

  const endsAt = new Date(
    now.getTime() + DEFAULT_BATCH_PRICING.defaultDurationDays * 24 * 60 * 60 * 1000
  );
  const code = `DOT-${now.getFullYear()}${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${Math.floor(100 + Math.random() * 900)}`;

  return db.saleBatch.create({
    data: {
      code,
      name: `Đợt ôn thi Tiếng Anh ${now.getMonth() + 1}/${now.getFullYear()}`,
      startsAt: now,
      endsAt,
      singleModulePrice: DEFAULT_BATCH_PRICING.singleModulePrice,
      bundle2ModulesPrice: DEFAULT_BATCH_PRICING.bundle2ModulesPrice,
      extraAttemptsPrice: DEFAULT_BATCH_PRICING.extraAttemptsPrice,
      extraAttemptsCount: DEFAULT_BATCH_PRICING.extraAttemptsCount,
      isActive: true,
    },
  });
}

function buildActiveExtraAttemptWhere(
  studentId: string,
  now: Date
): Prisma.StudentExamExtraAttemptWhereInput {
  return {
    studentId,
    order: { status: MaterialOrderStatus.CONFIRMED },
    OR: [{ batchId: null }, { batch: { endsAt: { gt: now } } }],
  };
}

export async function getStudentExtraAttemptsMap(
  studentId: string,
  examIds?: string[],
  db: DbClient = prisma,
  now: Date = new Date()
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (examIds && examIds.length === 0) return map;

  const grouped = await db.studentExamExtraAttempt.groupBy({
    by: ["examId"],
    where: {
      ...buildActiveExtraAttemptWhere(studentId, now),
      ...(examIds ? { examId: { in: examIds } } : {}),
    },
    _sum: { extraAttempts: true },
  });

  for (const row of grouped) {
    const val = row._sum.extraAttempts ?? 0;
    if (val > 0) {
      map.set(row.examId, val);
    }
  }
  return map;
}

export const PREMIUM_STUDENT_MAX_ATTEMPTS = PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS;

export async function getStudentExtraAttemptsForExam(
  studentId: string,
  examId: string,
  db: DbClient = prisma,
  now: Date = new Date()
): Promise<number> {
  const agg = await db.studentExamExtraAttempt.aggregate({
    where: {
      ...buildActiveExtraAttemptWhere(studentId, now),
      examId,
    },
    _sum: { extraAttempts: true },
  });
  return agg._sum.extraAttempts ?? 0;
}

export function isEnrollmentExpired(
  enrollment: {
    expiresAt: Date | null;
    batch?: { endsAt: Date; isActive: boolean } | null;
  },
  now = new Date()
): boolean {
  if (enrollment.expiresAt && enrollment.expiresAt <= now) {
    return true;
  }
  if (enrollment.batch && enrollment.batch.endsAt <= now) {
    return true;
  }
  return false;
}

export const PLACEHOLDER_BUYER_NAME = "Khách chờ thanh toán";

export async function resolveBuyerNameByContact(
  db: Prisma.TransactionClient | typeof prisma,
  params: {
    userId?: string | null;
    buyerName?: string | null;
    buyerContact?: string | null;
  }
): Promise<string> {
  const cleanName = params.buyerName?.trim() || "";
  if (cleanName && cleanName !== PLACEHOLDER_BUYER_NAME) {
    return cleanName;
  }

  if (params.userId) {
    const u = await db.user.findUnique({
      where: { id: params.userId },
      select: { fullName: true },
    });
    if (u?.fullName) return u.fullName;
  }

  const email = extractEmailFromContact(params.buyerContact);
  if (email) {
    const [matchedUser, candidateOrders] = await Promise.all([
      db.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { fullName: true },
        orderBy: { createdAt: "desc" },
      }),
      db.classMaterialOrder.findMany({
        where: {
          buyerContact: { contains: email, mode: "insensitive" },
          buyerName: { not: PLACEHOLDER_BUYER_NAME },
        },
        select: { buyerContact: true, buyerName: true },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);
    if (matchedUser?.fullName) return matchedUser.fullName;
    const matchedOrder = candidateOrders.find(
      (ord) => extractEmailFromContact(ord.buyerContact)?.toLowerCase() === email.toLowerCase()
    );
    if (matchedOrder?.buyerName?.trim()) return matchedOrder.buyerName.trim();
  }

  return cleanName || PLACEHOLDER_BUYER_NAME;
}

export async function buildBuyerNameEmailLookup(
  db: typeof prisma,
  orders: Array<{
    userId?: string | null;
    buyerName: string;
    buyerContact: string;
  }>
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const emailsNeedingName = new Set<string>();

  for (const ord of orders) {
    if (ord.buyerName && ord.buyerName !== PLACEHOLDER_BUYER_NAME) {
      const email = extractEmailFromContact(ord.buyerContact)?.toLowerCase();
      if (email && !result.has(email)) {
        result.set(email, ord.buyerName);
      }
      continue;
    }
    const email = extractEmailFromContact(ord.buyerContact)?.toLowerCase();
    if (email) emailsNeedingName.add(email);
  }

  const unresolved = Array.from(emailsNeedingName).filter((e) => !result.has(e));
  if (unresolved.length > 0) {
    const [users, namedOrders] = await Promise.all([
      db.user.findMany({
        where: { email: { in: unresolved, mode: "insensitive" } },
        select: { email: true, fullName: true },
      }),
      db.classMaterialOrder.findMany({
        where: {
          OR: unresolved.map((em) => ({
            buyerContact: { contains: em, mode: "insensitive" as const },
          })),
          buyerName: { not: PLACEHOLDER_BUYER_NAME },
        },
        select: { buyerContact: true, buyerName: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);
    for (const u of users) {
      const em = u.email?.toLowerCase();
      if (em && u.fullName && !result.has(em)) {
        result.set(em, u.fullName);
      }
    }
    for (const no of namedOrders) {
      const em = extractEmailFromContact(no.buyerContact)?.toLowerCase();
      if (em && no.buyerName?.trim() && !result.has(em)) {
        result.set(em, no.buyerName.trim());
      }
    }
  }

  return result;
}

