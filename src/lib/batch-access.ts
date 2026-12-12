import {
  MaterialOrderStatus,
  MaterialOrderType,
  PaymentProvider,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { normalizeUsername } from "@/lib/auth/password";
import {
  extractEmailFromContact,
  sendAccountApprovedEmail,
  sendOrderConfirmedEmail,
} from "@/lib/email";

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

export async function getStudentExtraAttemptsMap(
  studentId: string,
  examIds?: string[],
  db: DbClient = prisma
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (examIds && examIds.length === 0) return map;

  const grouped = await db.studentExamExtraAttempt.groupBy({
    by: ["examId"],
    where: {
      studentId,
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

export async function getStudentExtraAttemptsForExam(
  studentId: string,
  examId: string,
  db: DbClient = prisma
): Promise<number> {
  const agg = await db.studentExamExtraAttempt.aggregate({
    where: { studentId, examId },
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

export class OrderFulfillmentError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export interface FulfillOrderResult {
  ok: boolean;
  alreadyFulfilled: boolean;
  orderId: string;
  orderCode: string;
  orderType: MaterialOrderType;
  provider: PaymentProvider;
  studentId: string | null;
  studentUsername: string | null;
  accountActivated: boolean;
  enrolledClassCodes: string[];
  extraAttemptsGranted: number;
  expiresAt: string | null;
  amountVnd: number | null;
}

export async function upsertStudentClassEnrollmentTx(
  tx: Prisma.TransactionClient,
  params: {
    classId: string;
    studentId: string;
    batchId: string | null;
    expiresAt: Date | null;
    sourceOrderId: string;
  }
): Promise<{ classCode: string; created: boolean }> {
  await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${params.classId} FOR UPDATE`;
  const cls = await tx.class.findUnique({
    where: { id: params.classId },
    select: {
      id: true,
      code: true,
      maxCapacity: true,
      _count: {
        select: { enrollments: { where: { student: { isTestAccount: false } } } },
      },
    },
  });
  if (!cls) {
    throw new OrderFulfillmentError(404, "Không tìm thấy lớp học phần trong đơn.");
  }

  // Mở rộng sức chứa tự động cho lớp học phần bán theo đợt (~1.000+ SV/đợt)
  if (cls._count.enrollments >= cls.maxCapacity) {
    await tx.class.update({
      where: { id: cls.id },
      data: { maxCapacity: Math.max(2000, cls._count.enrollments + 500) },
    });
  }

  const existing = await tx.classEnrollment.findUnique({
    where: {
      classId_studentId: { classId: cls.id, studentId: params.studentId },
    },
    select: { id: true },
  });

  if (existing) {
    await tx.classEnrollment.update({
      where: { id: existing.id },
      data: {
        batchId: params.batchId,
        expiresAt: params.expiresAt,
        expiryReminderSentAt: null,
        sourceOrderId: params.sourceOrderId,
      },
    });
    return { classCode: cls.code, created: false };
  }

  await tx.classEnrollment.create({
    data: {
      classId: cls.id,
      studentId: params.studentId,
      studentOrder: null,
      batchId: params.batchId,
      expiresAt: params.expiresAt,
      sourceOrderId: params.sourceOrderId,
    },
  });
  return { classCode: cls.code, created: true };
}

/**
 * Hàm mở quyền tự động hoặc duyệt tay 1 chạm duy nhất (idempotent & atomic).
 * Dùng chung cho: MoMo IPN, SePay VietQR webhook, và Admin/Teacher duyệt tay.
 */
export async function fulfillOrderTransaction(params: {
  orderId?: string;
  orderCode?: string;
  provider: PaymentProvider;
  gatewayTxId?: string | null;
  gatewayPayload?: Prisma.InputJsonValue;
  reviewerId?: string | null;
  expectAmountVnd?: number | null;
}): Promise<FulfillOrderResult> {
  const now = new Date();

  const txOutcome = await prisma.$transaction(
    async (tx) => {
      const order = params.orderId
        ? await tx.classMaterialOrder.findUnique({
            where: { id: params.orderId },
            include: {
              class: { select: { id: true, code: true, name: true } },
              extraClass: { select: { id: true, code: true, name: true } },
              batch: true,
            },
          })
        : params.orderCode
        ? await tx.classMaterialOrder.findFirst({
            where: {
              orderCode: {
                equals: params.orderCode.trim().toUpperCase(),
                mode: "insensitive",
              },
            },
            include: {
              class: { select: { id: true, code: true, name: true } },
              extraClass: { select: { id: true, code: true, name: true } },
              batch: true,
            },
          })
        : null;

      if (!order) {
        throw new OrderFulfillmentError(404, "Không tìm thấy đơn hàng.");
      }

      if (params.gatewayTxId) {
        const dupTx = await tx.classMaterialOrder.findFirst({
          where: {
            gatewayTxId: params.gatewayTxId,
            id: { not: order.id },
          },
          select: { id: true },
        });
        if (dupTx) {
          throw new OrderFulfillmentError(
            409,
            "Mã giao dịch cổng thanh toán này đã được xử lý cho đơn khác."
          );
        }
      }

      // Chống xử lý trùng (MoMo IPN hoặc SePay retry gửi nhiều lần)
      if (order.status === MaterialOrderStatus.CONFIRMED && order.fulfilledAt) {
        return {
          alreadyFulfilled: true,
          order,
          student: null as {
            id: string;
            username: string;
            fullName: string;
            email: string | null;
          } | null,
          accountActivated: false,
          enrolledClassCodes: [] as string[],
          extraAttemptsGranted: 0,
          expiresAt: order.batch?.endsAt ?? null,
        };
      }

      if (order.status === MaterialOrderStatus.CANCELLED) {
        throw new OrderFulfillmentError(
          409,
          `Đơn ${order.orderCode} đã bị hủy trước đó.`
        );
      }

      if (params.expectAmountVnd !== undefined && params.expectAmountVnd !== null) {
        if (order.amountVnd === null || order.amountVnd <= 0) {
          throw new OrderFulfillmentError(
            400,
            "Đơn hàng chưa có số tiền thanh toán hợp lệ, không thể xác nhận tự động qua cổng thanh toán."
          );
        }
        if (Math.round(params.expectAmountVnd) !== order.amountVnd) {
          throw new OrderFulfillmentError(
            400,
            `Số tiền thanh toán (${Math.round(params.expectAmountVnd)}đ) không khớp với giá trị đơn hàng (${order.amountVnd}đ).`
          );
        }
      }

      // Khóa điều kiện PENDING (hoặc CONFIRMED chưa fulfill) -> CONFIRMED (1 lần duy nhất)
      // (CANCELLED đã bị chặn cứng ở kiểm tra phía trên)
      const claim = await tx.classMaterialOrder.updateMany({
        where: {
          id: order.id,
          fulfilledAt: null,
          status: { in: [MaterialOrderStatus.PENDING, MaterialOrderStatus.CONFIRMED] },
        },
        data: {
          status: MaterialOrderStatus.CONFIRMED,
          paymentConfirmed: true,
          paymentProvider: params.provider,
          ...(params.gatewayTxId ? { gatewayTxId: params.gatewayTxId } : {}),
          ...(params.gatewayPayload !== undefined
            ? { gatewayPayload: params.gatewayPayload }
            : {}),
          ...(params.reviewerId ? { reviewedById: params.reviewerId } : {}),
          reviewedAt: order.reviewedAt ?? now,
          fulfilledAt: now,
          enrolledAt: order.enrolledAt ?? now,
        },
      });

      if (claim.count === 0) {
        return {
          alreadyFulfilled: true,
          order,
          student: null,
          accountActivated: false,
          enrolledClassCodes: [] as string[],
          extraAttemptsGranted: 0,
          expiresAt: order.batch?.endsAt ?? null,
        };
      }

      const activeBatch =
        order.batch && order.batch.endsAt > now
          ? order.batch
          : await getActiveSaleBatch(tx);
      const batchExpiresAt = activeBatch.endsAt;

      const normalizedCode = order.studentCode?.trim()
        ? normalizeUsername(order.studentCode)
        : null;

      const student = order.userId
        ? await tx.user.findFirst({
            where: { id: order.userId, role: "STUDENT" },
            select: {
              id: true,
              username: true,
              fullName: true,
              status: true,
              email: true,
            },
          })
        : normalizedCode
        ? await tx.user.findFirst({
            where: { username: normalizedCode, role: "STUDENT" },
            select: {
              id: true,
              username: true,
              fullName: true,
              status: true,
              email: true,
            },
          })
        : null;

      let accountActivated = false;
      const enrolledClassCodes: string[] = [];
      let extraAttemptsGranted = 0;

      if (student) {
        if (student.status === "LOCKED") {
          throw new OrderFulfillmentError(
            409,
            `Tài khoản ${student.username} đang bị khóa, không thể tự động mở gói.`
          );
        }

        const extractedEmail =
          student.email || extractEmailFromContact(order.buyerContact);
        const canFillMissingUserEmail = Boolean(
          order.userId && order.userId === student.id && !student.email && extractedEmail
        );

        if (student.status === "PENDING" || canFillMissingUserEmail) {
          await tx.user.update({
            where: { id: student.id },
            data: {
              ...(student.status === "PENDING"
                ? { status: "ACTIVE", approvedAt: now }
                : {}),
              ...(canFillMissingUserEmail ? { email: extractedEmail } : {}),
            },
          });
          if (student.status === "PENDING") {
            accountActivated = true;
          }
        }

        if (order.orderType === "EXTRA_ATTEMPTS") {
          if (!order.targetExamId) {
            throw new OrderFulfillmentError(
              400,
              "Đơn mua thêm lượt thiếu thông tin bài kiểm tra."
            );
          }

          const existingGrant = await tx.studentExamExtraAttempt.findUnique({
            where: { orderId: order.id },
            select: { id: true },
          });
          if (!existingGrant) {
            const extraCount = activeBatch.extraAttemptsCount || 3;
            await tx.studentExamExtraAttempt.create({
              data: {
                studentId: student.id,
                examId: order.targetExamId,
                orderId: order.id,
                batchId: activeBatch.id,
                extraAttempts: extraCount,
              },
            });
            extraAttemptsGranted = extraCount;
          }
        } else {
          const primaryRes = await upsertStudentClassEnrollmentTx(tx, {
            classId: order.classId,
            studentId: student.id,
            batchId: activeBatch.id,
            expiresAt: batchExpiresAt,
            sourceOrderId: order.id,
          });
          enrolledClassCodes.push(primaryRes.classCode);

          if (
            order.orderType === "BUNDLE_2_MODULES" &&
            order.extraClassId &&
            order.extraClassId !== order.classId
          ) {
            const extraRes = await upsertStudentClassEnrollmentTx(tx, {
              classId: order.extraClassId,
              studentId: student.id,
              batchId: activeBatch.id,
              expiresAt: batchExpiresAt,
              sourceOrderId: order.id,
            });
            enrolledClassCodes.push(extraRes.classCode);
          }
        }
      }

      if (!order.batchId) {
        await tx.classMaterialOrder.update({
          where: { id: order.id },
          data: { batchId: activeBatch.id },
        });
      }

      return {
        alreadyFulfilled: false,
        order,
        student: student
          ? {
              id: student.id,
              username: student.username,
              fullName: student.fullName,
              email:
                student.email || extractEmailFromContact(order.buyerContact) || null,
            }
          : null,
        accountActivated,
        enrolledClassCodes,
        extraAttemptsGranted,
        expiresAt: batchExpiresAt,
      };
    },
    { maxWait: 10000, timeout: 15000 }
  );

  if (!txOutcome.alreadyFulfilled) {
    revalidateTag("classes", { expire: 0 });
    revalidateTag("home-public", { expire: 0 });

    const recipientEmail =
      txOutcome.student?.email ||
      extractEmailFromContact(txOutcome.order.buyerContact);
    const resolvedClassesText =
      txOutcome.enrolledClassCodes.length > 0
        ? txOutcome.enrolledClassCodes.join(", ")
        : txOutcome.order.extraClass?.code
        ? `${txOutcome.order.class.code}, ${txOutcome.order.extraClass.code}`
        : txOutcome.order.class.code;

    const resolvedRecipientName =
      txOutcome.student?.fullName ||
      (txOutcome.order.buyerName &&
      txOutcome.order.buyerName !== PLACEHOLDER_BUYER_NAME
        ? txOutcome.order.buyerName
        : null) ||
      (await resolveBuyerNameByContact(prisma, {
        userId: txOutcome.order.userId,
        buyerName: txOutcome.order.buyerName,
        buyerContact: txOutcome.order.buyerContact,
      }));

    if (recipientEmail) {
      await sendOrderConfirmedEmail({
        orderId: txOutcome.order.id,
        orderCode: txOutcome.order.orderCode,
        orderType: txOutcome.order.orderType,
        userId: txOutcome.student?.id ?? null,
        email: recipientEmail,
        recipientName: resolvedRecipientName,
        username: txOutcome.student?.username ?? null,
        classNameOrCode: resolvedClassesText,
        amountVnd: txOutcome.order.amountVnd,
        extraAttemptsGranted: txOutcome.extraAttemptsGranted,
        expiresAt: txOutcome.expiresAt,
      }).catch(() => null);
    }

    if (txOutcome.accountActivated && txOutcome.student && recipientEmail) {
      await sendAccountApprovedEmail({
        userId: txOutcome.student.id,
        email: recipientEmail,
        fullName: txOutcome.student.fullName,
        username: txOutcome.student.username,
        classNameOrCode: resolvedClassesText,
        expiresAt: txOutcome.expiresAt,
      }).catch(() => null);
    }
  }

  return {
    ok: true,
    alreadyFulfilled: txOutcome.alreadyFulfilled,
    orderId: txOutcome.order.id,
    orderCode: txOutcome.order.orderCode,
    orderType: txOutcome.order.orderType,
    provider: params.provider,
    studentId: txOutcome.student?.id ?? null,
    studentUsername: txOutcome.student?.username ?? null,
    accountActivated: txOutcome.accountActivated,
    enrolledClassCodes: txOutcome.enrolledClassCodes,
    extraAttemptsGranted: txOutcome.extraAttemptsGranted,
    expiresAt: txOutcome.expiresAt?.toISOString() ?? null,
    amountVnd: txOutcome.order.amountVnd,
  };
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
