import {
  MaterialOrderStatus,
  MaterialOrderType,
  PaymentProvider,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { prisma } from "@/lib/db/prisma";
import {
  generateRandomTempPassword,
  generateShareCode,
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
} from "@/lib/auth/password";
import {
  extractEmailFromContact,
  sendAccountApprovedEmail,
  sendGuestAccountIssuedEmail,
  sendOrderConfirmedEmail,
  sendPaymentReceivedPendingApprovalEmail,
} from "@/lib/email";
import {
  normalizeVietnamPhoneInput,
  parseBuyerContact,
} from "@/lib/class-materials";
import { normalizeBankReferenceCode } from "@/lib/payments/vietqr-sepay";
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
  pendingApproval: boolean;
  orderId: string;
  orderCode: string;
  orderType: MaterialOrderType;
  provider: PaymentProvider;
  studentId: string | null;
  studentUsername: string | null;
  accountActivated: boolean;
  /** True khi hệ thống vừa tự tạo tài khoản mới cho khách mua (chưa từng có tài khoản). */
  accountCreated: boolean;
  /** True khi đã gửi Gmail chứa tên đăng nhập + mật khẩu tạm cho khách. */
  credentialsEmailed: boolean;
  /**
   * Lý do chưa cấp được tài khoản cho đơn khách (vd đơn cũ không có SĐT/Gmail).
   * Null khi đã cấp/gắn được tài khoản hoặc đơn đã có tài khoản từ trước.
   */
  accountIssuanceBlockedReason: string | null;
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
    approvalStatus?: "PENDING" | "APPROVED" | "REJECTED";
    approvedById?: string | null;
    requestSource?: "WEB_DIRECT" | "GOOGLE_FORM" | "ADMIN_CREATED" | "PAYMENT_ORDER" | "LEGACY";
  }
): Promise<{ classCode: string; created: boolean }> {
  const now = new Date();
  const targetApproval = params.approvalStatus ?? "APPROVED";
  await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${params.classId} FOR UPDATE`;
  const cls = await tx.class.findUnique({
    where: { id: params.classId },
    select: {
      id: true,
      code: true,
      maxCapacity: true,
      _count: {
        select: {
          enrollments: {
            where: {
              approvalStatus: "APPROVED",
              student: { isTestAccount: false },
            },
          },
        },
      },
    },
  });
  if (!cls) {
    throw new OrderFulfillmentError(404, "Không tìm thấy lớp học phần trong đơn.");
  }

  const existing = await tx.classEnrollment.findUnique({
    where: {
      classId_studentId: { classId: cls.id, studentId: params.studentId },
    },
    select: { id: true, batchId: true, sourceOrderId: true, approvalStatus: true },
  });

  if (existing) {
    const keepOriginalSourceOrder =
      existing.batchId === params.batchId &&
      Boolean(existing.sourceOrderId) &&
      existing.sourceOrderId !== params.sourceOrderId;

    await tx.classEnrollment.update({
      where: { id: existing.id },
      data: {
        batchId: params.batchId,
        expiresAt: params.expiresAt,
        expiryReminderSentAt: null,
        approvalStatus:
          existing.approvalStatus === "APPROVED" && targetApproval === "PENDING"
            ? "APPROVED"
            : targetApproval,
        ...(targetApproval === "APPROVED"
          ? {
              approvedAt: now,
              ...(params.approvedById ? { approvedById: params.approvedById } : {}),
              rejectedAt: null,
              rejectedById: null,
              rejectionReason: null,
            }
          : {}),
        ...(params.requestSource ? { requestSource: params.requestSource } : {}),
        ...(keepOriginalSourceOrder
          ? {}
          : { sourceOrderId: params.sourceOrderId }),
      },
    });
    return { classCode: cls.code, created: false };
  }

  // Giới hạn tối đa 1.000 sinh viên/lớp (không tự nâng lên 2.000)
  if (
    targetApproval === "APPROVED" &&
    cls._count.enrollments >= cls.maxCapacity
  ) {
    throw new OrderFulfillmentError(
      409,
      `Lớp ${cls.code} đã đủ sĩ số tối đa (${cls._count.enrollments}/${cls.maxCapacity} sinh viên).`
    );
  }

  await tx.classEnrollment.create({
    data: {
      classId: cls.id,
      studentId: params.studentId,
      studentOrder: null,
      batchId: params.batchId,
      expiresAt: params.expiresAt,
      sourceOrderId: params.sourceOrderId,
      approvalStatus: targetApproval,
      requestSource: params.requestSource ?? "PAYMENT_ORDER",
      requestedAt: now,
      approvedAt: targetApproval === "APPROVED" ? now : null,
      approvedById:
        targetApproval === "APPROVED" ? (params.approvedById ?? null) : null,
    },
  });
  return { classCode: cls.code, created: true };
}

export interface DuplicateOrderConflict {
  kind: "ALREADY_ENROLLED" | "PENDING_ORDER";
  classCodes: string[];
  existingOrderCode: string | null;
  matchedUsername: string | null;
  batchName: string;
}

export async function findOrderByBankReferenceTx(
  db: DbClient,
  bankReferenceCode: string | null | undefined,
  excludeOrderId?: string | null
): Promise<{
  id: string;
  orderCode: string;
  status: MaterialOrderStatus;
  fulfilledAt: Date | null;
  amountVnd: number | null;
  gatewayTxId: string | null;
  bankReferenceCode: string | null;
} | null> {
  const normalizedRef = normalizeBankReferenceCode(bankReferenceCode);
  if (!normalizedRef) return null;

  const direct = await db.classMaterialOrder.findFirst({
    where: {
      bankReferenceCode: normalizedRef,
      ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
    },
    select: {
      id: true,
      orderCode: true,
      status: true,
      fulfilledAt: true,
      amountVnd: true,
      gatewayTxId: true,
      bankReferenceCode: true,
    },
  });
  if (direct) return direct;

  const excludeId = excludeOrderId || "";
  const legacyRows = await db.$queryRaw<
    Array<{
      id: string;
      orderCode: string;
      status: MaterialOrderStatus;
      fulfilledAt: Date | null;
      amountVnd: number | null;
      gatewayTxId: string | null;
      bankReferenceCode: string | null;
    }>
  >`
    SELECT id, "orderCode", status, "fulfilledAt", "amountVnd", "gatewayTxId", "bankReferenceCode"
    FROM "ClassMaterialOrder"
    WHERE (${excludeId} = '' OR id <> ${excludeId})
      AND "gatewayPayload" IS NOT NULL
      AND UPPER(REGEXP_REPLACE(COALESCE("gatewayPayload"->>'referenceCode', ''), '[^A-Za-z0-9]', '', 'g')) = ${normalizedRef}
    LIMIT 1
  `;
  return legacyRows[0] ?? null;
}

/**
 * Kiểm tra xem người mua / tài khoản đã có đơn chờ duyệt hoặc đã vào cùng học phần
 * trong cùng đợt bán hay chưa (dùng chung khi tạo đơn và khi duyệt đơn).
 */
export async function findDuplicateOrderOrEnrollmentTx(
  db: DbClient,
  params: {
    batchId: string;
    batchName: string;
    orderType: MaterialOrderType;
    classIds: string[];
    targetExamId?: string | null;
    userId?: string | null;
    studentCode?: string | null;
    buyerEmail?: string | null;
    buyerPhone?: string | null;
    excludeOrderId?: string | null;
    checkPending: boolean;
    now?: Date;
  }
): Promise<DuplicateOrderConflict | null> {
  const now = params.now ?? new Date();
  const cleanClassIds = Array.from(new Set(params.classIds.filter(Boolean)));
  const cleanEmail = (params.buyerEmail || "").trim().toLowerCase() || null;
  const cleanPhone = normalizeVietnamPhoneInput(params.buyerPhone) || null;
  const cleanStudentCode = params.studentCode?.trim()
    ? normalizeUsername(params.studentCode)
    : null;

  const userOrFilters: Prisma.UserWhereInput[] = [];
  if (params.userId) {
    userOrFilters.push({ id: params.userId });
  }
  if (cleanStudentCode) {
    userOrFilters.push({ username: cleanStudentCode });
  }
  if (cleanEmail) {
    userOrFilters.push({ email: { equals: cleanEmail, mode: "insensitive" } });
  }
  if (cleanPhone) {
    userOrFilters.push({ phone: cleanPhone });
  }

  const matchedUsers =
    userOrFilters.length > 0
      ? await db.user.findMany({
          where: { role: "STUDENT", OR: userOrFilters },
          select: { id: true, username: true },
        })
      : [];

  const matchedStudentIds = matchedUsers.map((u) => u.id);
  const matchedUsernames = new Set<string>(
    matchedUsers.map((u) => u.username.toUpperCase())
  );
  if (cleanStudentCode) {
    matchedUsernames.add(cleanStudentCode.toUpperCase());
  }
  const primaryMatchedUsername =
    matchedUsers[0]?.username ?? cleanStudentCode ?? null;

  const buyerOrderOrFilters: Prisma.ClassMaterialOrderWhereInput[] = [];
  if (matchedStudentIds.length > 0) {
    buyerOrderOrFilters.push({ userId: { in: matchedStudentIds } });
  }
  if (matchedUsernames.size > 0) {
    for (const uname of matchedUsernames) {
      buyerOrderOrFilters.push({
        studentCode: { equals: uname, mode: "insensitive" },
      });
    }
  }
  if (cleanEmail) {
    buyerOrderOrFilters.push({
      buyerContact: { contains: cleanEmail, mode: "insensitive" },
    });
  }
  if (cleanPhone) {
    buyerOrderOrFilters.push({
      buyerContact: { contains: cleanPhone },
    });
  }

  const orderBelongsToSameBuyer = (o: {
    userId: string | null;
    studentCode: string | null;
    buyerContact: string;
  }): boolean => {
    if (o.userId && matchedStudentIds.includes(o.userId)) return true;
    if (o.studentCode && matchedUsernames.has(normalizeUsername(o.studentCode))) {
      return true;
    }
    const parsed = parseBuyerContact(o.buyerContact);
    if (cleanEmail && parsed.email && parsed.email.toLowerCase() === cleanEmail) {
      return true;
    }
    if (
      cleanPhone &&
      parsed.phone &&
      normalizeVietnamPhoneInput(parsed.phone) === cleanPhone
    ) {
      return true;
    }
    return false;
  };

  if (params.orderType === "EXTRA_ATTEMPTS") {
    if (!params.checkPending || !params.targetExamId || buyerOrderOrFilters.length === 0) {
      return null;
    }
    const pendingCandidates = await db.classMaterialOrder.findMany({
      where: {
        ...(params.excludeOrderId ? { id: { not: params.excludeOrderId } } : {}),
        status: MaterialOrderStatus.PENDING,
        batchId: params.batchId,
        orderType: MaterialOrderType.EXTRA_ATTEMPTS,
        targetExamId: params.targetExamId,
        OR: buyerOrderOrFilters,
      },
      orderBy: { createdAt: "asc" },
      select: {
        orderCode: true,
        userId: true,
        studentCode: true,
        buyerContact: true,
        class: { select: { code: true } },
      },
      take: 20,
    });
    const matchedPending = pendingCandidates.find(orderBelongsToSameBuyer);
    if (matchedPending) {
      return {
        kind: "PENDING_ORDER",
        classCodes: [matchedPending.class.code],
        existingOrderCode: matchedPending.orderCode,
        matchedUsername: primaryMatchedUsername,
        batchName: params.batchName,
      };
    }
    return null;
  }

  if (cleanClassIds.length === 0) return null;

  // 1. Kiểm tra đã có ClassEnrollment còn hạn trong đợt bán hiện tại
  if (matchedStudentIds.length > 0) {
    const activeEnrollments = await db.classEnrollment.findMany({
      where: {
        studentId: { in: matchedStudentIds },
        classId: { in: cleanClassIds },
        approvalStatus: { in: ["APPROVED", "PENDING"] },
        ...(params.excludeOrderId
          ? {
              OR: [
                { sourceOrderId: null },
                { sourceOrderId: { not: params.excludeOrderId } },
              ],
            }
          : {}),
        AND: [
          {
            OR: [{ batchId: params.batchId }, { batchId: null }],
          },
          {
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        ],
      },
      select: {
        sourceOrderId: true,
        class: { select: { code: true } },
        student: { select: { username: true } },
      },
    });

    if (activeEnrollments.length > 0) {
      const sourceOrderId = activeEnrollments.find((e) => e.sourceOrderId)?.sourceOrderId;
      let sourceOrderCode: string | null = null;
      if (sourceOrderId) {
        const src = await db.classMaterialOrder.findUnique({
          where: { id: sourceOrderId },
          select: { orderCode: true },
        });
        sourceOrderCode = src?.orderCode ?? null;
      }
      return {
        kind: "ALREADY_ENROLLED",
        classCodes: Array.from(
          new Set(activeEnrollments.map((e) => e.class.code))
        ),
        existingOrderCode: sourceOrderCode,
        matchedUsername:
          activeEnrollments[0]?.student.username ?? primaryMatchedUsername,
        batchName: params.batchName,
      };
    }
  }

  if (buyerOrderOrFilters.length === 0) {
    return null;
  }

  const targetClassIdSet = new Set(cleanClassIds);
  const matchingOrders = await db.classMaterialOrder.findMany({
    where: {
      ...(params.excludeOrderId ? { id: { not: params.excludeOrderId } } : {}),
      batchId: params.batchId,
      orderType: { not: MaterialOrderType.EXTRA_ATTEMPTS },
      status: {
        in: params.checkPending
          ? [MaterialOrderStatus.CONFIRMED, MaterialOrderStatus.PENDING]
          : [MaterialOrderStatus.CONFIRMED],
      },
      AND: [
        {
          OR: [
            { classId: { in: cleanClassIds } },
            { extraClassId: { in: cleanClassIds } },
          ],
        },
        { OR: buyerOrderOrFilters },
      ],
    },
    orderBy: { createdAt: "asc" },
    select: {
      orderCode: true,
      status: true,
      classId: true,
      extraClassId: true,
      userId: true,
      studentCode: true,
      buyerContact: true,
      class: { select: { code: true } },
      extraClass: { select: { code: true } },
    },
    take: 30,
  });

  const confirmedMatch = matchingOrders.find(
    (o) => o.status === MaterialOrderStatus.CONFIRMED && orderBelongsToSameBuyer(o)
  );
  if (confirmedMatch) {
    const overlappingCodes: string[] = [];
    if (targetClassIdSet.has(confirmedMatch.classId)) {
      overlappingCodes.push(confirmedMatch.class.code);
    }
    if (
      confirmedMatch.extraClassId &&
      confirmedMatch.extraClass &&
      targetClassIdSet.has(confirmedMatch.extraClassId)
    ) {
      overlappingCodes.push(confirmedMatch.extraClass.code);
    }
    return {
      kind: "ALREADY_ENROLLED",
      classCodes: overlappingCodes,
      existingOrderCode: confirmedMatch.orderCode,
      matchedUsername: primaryMatchedUsername,
      batchName: params.batchName,
    };
  }

  if (params.checkPending) {
    const pendingMatch = matchingOrders.find(
      (o) => o.status === MaterialOrderStatus.PENDING && orderBelongsToSameBuyer(o)
    );
    if (pendingMatch) {
      const overlappingCodes: string[] = [];
      if (targetClassIdSet.has(pendingMatch.classId)) {
        overlappingCodes.push(pendingMatch.class.code);
      }
      if (
        pendingMatch.extraClassId &&
        pendingMatch.extraClass &&
        targetClassIdSet.has(pendingMatch.extraClassId)
      ) {
        overlappingCodes.push(pendingMatch.extraClass.code);
      }
      return {
        kind: "PENDING_ORDER",
        classCodes: overlappingCodes,
        existingOrderCode: pendingMatch.orderCode,
        matchedUsername: primaryMatchedUsername,
        batchName: params.batchName,
      };
    }
  }

  return null;
}

/**
 * Hàm xác nhận thanh toán / mở quyền (idempotent & atomic).
 * LUẬT MỚI:
 * - Webhook thanh toán (SePay/MoMo) truyền approvalGranted: false -> CHỈ ghi nhận đã thanh toán,
 *   đặt approvalStatus = PENDING, KHÔNG tự mở lớp / KHÔNG kích hoạt tài khoản.
 * - Admin/Giáo viên duyệt truyền approvalGranted: true -> mới mở lớp, kích hoạt/cấp tài khoản và gửi Gmail xác nhận.
 */
export async function fulfillOrderTransaction(params: {
  orderId?: string;
  orderCode?: string;
  provider: PaymentProvider;
  gatewayTxId?: string | null;
  bankReferenceCode?: string | null;
  gatewayPayload?: Prisma.InputJsonValue;
  reviewerId?: string | null;
  expectAmountVnd?: number | null;
  approvalGranted?: boolean;
}): Promise<FulfillOrderResult> {
  const now = new Date();
  const normalizedBankRef = normalizeBankReferenceCode(params.bankReferenceCode);
  const approvalGranted = params.approvalGranted ?? false;

  let txOutcome;
  try {
    txOutcome = await prisma.$transaction(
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

        // Khóa dòng đơn để webhook retry / duyệt tay bấm 2 lần không tạo trùng tài khoản
        await tx.$queryRaw`SELECT id FROM "ClassMaterialOrder" WHERE id = ${order.id} FOR UPDATE`;
        const lockedOrder = await tx.classMaterialOrder.findUnique({
          where: { id: order.id },
          select: {
            status: true,
            approvalStatus: true,
            fulfilledAt: true,
            userId: true,
            gatewayTxId: true,
            bankReferenceCode: true,
          },
        });
        if (lockedOrder) {
          order.status = lockedOrder.status;
          order.approvalStatus = lockedOrder.approvalStatus;
          order.fulfilledAt = lockedOrder.fulfilledAt;
          order.userId = lockedOrder.userId;
          order.gatewayTxId = lockedOrder.gatewayTxId;
          order.bankReferenceCode = lockedOrder.bankReferenceCode;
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
          if (order.gatewayTxId && order.gatewayTxId !== params.gatewayTxId) {
            throw new OrderFulfillmentError(
              409,
              "Đơn hàng này đã gắn với một mã giao dịch thanh toán khác."
            );
          }
        }

        if (normalizedBankRef) {
          const dupBankRef = await findOrderByBankReferenceTx(
            tx,
            normalizedBankRef,
            order.id
          );
          if (dupBankRef) {
            throw new OrderFulfillmentError(
              409,
              `Mã tham chiếu ngân hàng ${normalizedBankRef} đã được dùng để duyệt đơn ${dupBankRef.orderCode}, không thể dùng lại cho đơn khác.`
            );
          }
          if (
            order.bankReferenceCode &&
            order.bankReferenceCode !== normalizedBankRef
          ) {
            throw new OrderFulfillmentError(
              409,
              "Đơn hàng này đã gắn với một mã tham chiếu ngân hàng khác."
            );
          }
        }

        // Chống xử lý trùng (MoMo IPN hoặc SePay retry gửi nhiều lần).
        // Ngoại lệ: đơn đã xác nhận nhưng chưa từng được cấp/gắn tài khoản
        // (vd đơn khách cũ không có thông tin liên hệ) thì chỉ cho duyệt tay
        // hoặc chính webhook có cùng gatewayTxId chạy lại phần cấp tài khoản.
        const isIssuanceRetry =
          order.status === MaterialOrderStatus.CONFIRMED &&
          order.approvalStatus === "APPROVED" &&
          Boolean(order.fulfilledAt) &&
          !order.userId &&
          (params.provider === PaymentProvider.MANUAL ||
            Boolean(params.gatewayTxId && params.gatewayTxId === order.gatewayTxId));
        if (
          order.status === MaterialOrderStatus.CONFIRMED &&
          order.approvalStatus === "APPROVED" &&
          order.fulfilledAt &&
          !isIssuanceRetry
        ) {
          const existingStudent = order.userId
            ? await tx.user.findUnique({
                where: { id: order.userId },
                select: {
                  id: true,
                  username: true,
                  fullName: true,
                  email: true,
                },
              })
            : null;
          return {
            alreadyFulfilled: true,
            pendingApproval: false,
            order,
            student: existingStudent,
            accountActivated: false,
            accountCreated: false,
            issuedTempPassword: null as string | null,
            accountIssuanceBlockedReason: null as string | null,
            enrolledClassCodes: [] as string[],
            extraAttemptsGranted: 0,
            expiresAt: order.batch?.endsAt ?? null,
          };
        }

        // Webhook retry cho đơn ĐÃ ghi nhận thanh toán nhưng đang chờ duyệt -> bỏ qua an toàn, không tự mở lớp
        if (
          !approvalGranted &&
          order.status === MaterialOrderStatus.CONFIRMED &&
          order.paymentConfirmed &&
          order.approvalStatus !== "APPROVED"
        ) {
          const existingStudent = order.userId
            ? await tx.user.findUnique({
                where: { id: order.userId },
                select: {
                  id: true,
                  username: true,
                  fullName: true,
                  email: true,
                },
              })
            : null;
          return {
            alreadyFulfilled: true,
            pendingApproval: order.approvalStatus === "PENDING",
            order,
            student: existingStudent,
            accountActivated: false,
            accountCreated: false,
            issuedTempPassword: null as string | null,
            accountIssuanceBlockedReason: null as string | null,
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

        if (
          !isIssuanceRetry &&
          params.expectAmountVnd !== undefined &&
          params.expectAmountVnd !== null
        ) {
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

        const activeBatch =
          order.batch && order.batch.endsAt > now
            ? order.batch
            : await getActiveSaleBatch(tx);
        const batchExpiresAt = activeBatch.endsAt;

        const normalizedCode = order.studentCode?.trim()
          ? normalizeUsername(order.studentCode)
          : null;
        const buyerContactParsed = parseBuyerContact(order.buyerContact);
        const buyerEmail = buyerContactParsed.email;
        const buyerPhone = buyerContactParsed.phone;

        const studentSelect = {
          id: true,
          username: true,
          fullName: true,
          status: true,
          email: true,
          phone: true,
        } as const;

        let student = order.userId
          ? await tx.user.findFirst({
              where: { id: order.userId, role: "STUDENT" },
              select: studentSelect,
            })
          : normalizedCode
          ? await tx.user.findFirst({
              where: { username: normalizedCode, role: "STUDENT" },
              select: studentSelect,
            })
          : null;

        // Khách mua chưa có tài khoản gắn với đơn: tìm tài khoản sẵn có theo
        // Gmail rồi tới SĐT đã nhập khi mua để gắn vào, tránh tạo trùng.
        let matchedByContact = false;
        if (!student && buyerEmail) {
          student = await tx.user.findFirst({
            where: {
              role: "STUDENT",
              email: { equals: buyerEmail, mode: "insensitive" },
            },
            orderBy: { createdAt: "desc" },
            select: studentSelect,
          });
          matchedByContact = Boolean(student);
        }
        if (!student && buyerPhone) {
          student = await tx.user.findFirst({
            where: { role: "STUDENT", phone: buyerPhone },
            orderBy: { createdAt: "desc" },
            select: studentSelect,
          });
          matchedByContact = Boolean(student);
        }

        if (student) {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${student.id} FOR UPDATE`;
        }

        // Nếu chưa có phê duyệt từ Admin/Giáo viên (vd webhook SePay/MoMo):
        // CHỈ ghi nhận đã thanh toán, GIỮ approvalStatus = PENDING, KHÔNG mở lớp / KHÔNG kích hoạt tài khoản.
        if (!approvalGranted) {
          const pendingClaim = await tx.classMaterialOrder.updateMany({
            where: {
              id: order.id,
              fulfilledAt: null,
              status: {
                in: [MaterialOrderStatus.PENDING, MaterialOrderStatus.CONFIRMED],
              },
            },
            data: {
              status: MaterialOrderStatus.CONFIRMED,
              approvalStatus: "PENDING",
              paymentConfirmed: true,
              paymentProvider: params.provider,
              ...(params.gatewayTxId ? { gatewayTxId: params.gatewayTxId } : {}),
              ...(normalizedBankRef ? { bankReferenceCode: normalizedBankRef } : {}),
              ...(params.gatewayPayload !== undefined
                ? { gatewayPayload: params.gatewayPayload }
                : {}),
              ...(!order.batchId ? { batchId: activeBatch.id } : {}),
            },
          });

          if (pendingClaim.count === 0) {
            return {
              alreadyFulfilled: true,
              pendingApproval: true,
              order,
              student: student
                ? {
                    id: student.id,
                    username: student.username,
                    fullName: student.fullName,
                    email: student.email,
                  }
                : null,
              accountActivated: false,
              accountCreated: false,
              issuedTempPassword: null as string | null,
              accountIssuanceBlockedReason: null as string | null,
              enrolledClassCodes: [] as string[],
              extraAttemptsGranted: 0,
              expiresAt: order.batch?.endsAt ?? null,
            };
          }

          if (student && order.orderType !== "EXTRA_ATTEMPTS") {
            if (order.userId !== student.id || order.studentCode !== student.username) {
              await tx.classMaterialOrder.update({
                where: { id: order.id },
                data: {
                  userId: student.id,
                  studentCode: student.username,
                },
              });
            }
            const targetIds =
              order.orderType === MaterialOrderType.BUNDLE_2_MODULES &&
              order.extraClassId &&
              order.extraClassId !== order.classId
                ? [order.classId, order.extraClassId]
                : [order.classId];
            for (const cid of targetIds) {
              const existingEnr = await tx.classEnrollment.findUnique({
                where: { classId_studentId: { classId: cid, studentId: student.id } },
                select: { id: true, approvalStatus: true },
              });
              if (!existingEnr) {
                await tx.classEnrollment.create({
                  data: {
                    classId: cid,
                    studentId: student.id,
                    batchId: activeBatch.id,
                    expiresAt: batchExpiresAt,
                    sourceOrderId: order.id,
                    approvalStatus: "PENDING",
                    requestSource: "PAYMENT_ORDER",
                    requestedAt: now,
                    requestName: order.buyerName,
                    requestEmail: buyerEmail,
                    requestPhone: buyerPhone,
                    requestNote: order.note,
                  },
                });
              }
            }
          }

          return {
            alreadyFulfilled: false,
            pendingApproval: true,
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
            accountActivated: false,
            accountCreated: false,
            issuedTempPassword: null as string | null,
            accountIssuanceBlockedReason: null as string | null,
            enrolledClassCodes: [] as string[],
            extraAttemptsGranted: 0,
            expiresAt: batchExpiresAt,
          };
        }

        if (!isIssuanceRetry) {
          const targetClassIds =
            order.orderType === MaterialOrderType.BUNDLE_2_MODULES &&
            order.extraClassId &&
            order.extraClassId !== order.classId
              ? [order.classId, order.extraClassId]
              : [order.classId];

          const duplicateConflict = await findDuplicateOrderOrEnrollmentTx(tx, {
            batchId: activeBatch.id,
            batchName: activeBatch.name,
            orderType: order.orderType,
            classIds: targetClassIds,
            targetExamId: order.targetExamId,
            userId: student?.id ?? order.userId,
            studentCode: student?.username ?? normalizedCode,
            buyerEmail,
            buyerPhone,
            excludeOrderId: order.id,
            checkPending: false,
            now,
          });

          if (duplicateConflict) {
            const ownerLabel = duplicateConflict.matchedUsername
              ? `Tài khoản ${duplicateConflict.matchedUsername}`
              : "Người mua có SĐT/Gmail này";
            const classesLabel =
              duplicateConflict.classCodes.join(", ") || order.class.code;
            const originText = duplicateConflict.existingOrderCode
              ? ` (đơn gốc ${duplicateConflict.existingOrderCode})`
              : "";
            throw new OrderFulfillmentError(
              409,
              `${ownerLabel} đã vào học phần ${classesLabel} trong ${activeBatch.name}${originText}. Không thể duyệt thêm đơn trùng ${order.orderCode}.`
            );
          }

          // Khóa điều kiện PENDING / CONFIRMED-chờ-duyệt -> APPROVED (1 lần duy nhất)
          const claim = await tx.classMaterialOrder.updateMany({
            where: {
              id: order.id,
              fulfilledAt: null,
              status: {
                in: [MaterialOrderStatus.PENDING, MaterialOrderStatus.CONFIRMED],
              },
            },
            data: {
              status: MaterialOrderStatus.CONFIRMED,
              approvalStatus: "APPROVED",
              paymentConfirmed: true,
              paymentProvider: params.provider,
              ...(params.gatewayTxId ? { gatewayTxId: params.gatewayTxId } : {}),
              ...(normalizedBankRef ? { bankReferenceCode: normalizedBankRef } : {}),
              ...(params.gatewayPayload !== undefined
                ? { gatewayPayload: params.gatewayPayload }
                : {}),
              ...(params.reviewerId ? { reviewedById: params.reviewerId } : {}),
              reviewedAt: now,
              fulfilledAt: now,
              enrolledAt: order.enrolledAt ?? now,
              rejectionReason: null,
            },
          });

          if (claim.count === 0) {
            const existingStudent = student
              ? {
                  id: student.id,
                  username: student.username,
                  fullName: student.fullName,
                  email: student.email,
                }
              : null;
            return {
              alreadyFulfilled: true,
              pendingApproval: false,
              order,
              student: existingStudent,
              accountActivated: false,
              accountCreated: false,
              issuedTempPassword: null as string | null,
              accountIssuanceBlockedReason: null as string | null,
              enrolledClassCodes: [] as string[],
              extraAttemptsGranted: 0,
              expiresAt: order.batch?.endsAt ?? null,
            };
          }
        }

      let accountCreated = false;
      let issuedTempPassword: string | null = null;
      let accountIssuanceBlockedReason: string | null = null;

      if (student && matchedByContact && student.status === "LOCKED") {
        // Không hủy xác nhận thanh toán vì tài khoản khớp liên hệ đang bị khóa;
        // để CSKH xử lý tay thay vì tự mở gói vào tài khoản khóa.
        accountIssuanceBlockedReason = `Tài khoản ${student.username} khớp thông tin liên hệ của đơn đang bị khóa. Cần CSKH kiểm tra và cấp tài khoản thủ công.`;
        student = null;
      }

      if (!student && !accountIssuanceBlockedReason) {
        if (!buyerEmail && !buyerPhone) {
          // Đơn khách cũ không có SĐT/Gmail (vd FBU77E54F): xác nhận thanh toán
          // vẫn giữ nguyên nhưng không tạo tài khoản không liên hệ được.
          accountIssuanceBlockedReason =
            "Đơn chưa có số điện thoại/Gmail của khách nên chưa cấp được tài khoản. Cần bổ sung thông tin liên hệ của khách vào đơn rồi bấm cấp tài khoản lại.";
        } else {
          const cleanBuyerName = order.buyerName?.trim() || "";
          const fullName =
            cleanBuyerName && cleanBuyerName !== PLACEHOLDER_BUYER_NAME
              ? normalizeVietnameseFullName(cleanBuyerName)
              : buyerEmail
              ? buyerEmail.split("@")[0]
              : "Học viên Learn on FBU";

          let randomUsername = "";
          for (let attempt = 0; attempt < 8; attempt++) {
            const candidate = `FBU${generateShareCode(6)}`;
            const dup = await tx.user.findUnique({
              where: { username: candidate },
              select: { id: true },
            });
            if (!dup) {
              randomUsername = candidate;
              break;
            }
          }
          if (!randomUsername) {
            throw new OrderFulfillmentError(
              500,
              "Không thể sinh tên đăng nhập cho khách lúc này. Vui lòng thử lại."
            );
          }

          issuedTempPassword = generateRandomTempPassword(10);
          const passwordHash = await hashPassword(issuedTempPassword);
          student = await tx.user.create({
            data: {
              fullName,
              username: randomUsername,
              email: buyerEmail,
              phone: buyerPhone,
              passwordHash,
              role: "STUDENT",
              status: "ACTIVE",
              registrationSource: "PAYMENT_ORDER",
              approvedAt: now,
              approvedById: params.reviewerId ?? null,
              isDefaultPassword: true,
              mustChangePassword: true,
              mustCompleteProfile: !buyerEmail || !buyerPhone,
            },
            select: studentSelect,
          });
          accountCreated = true;
        }
      }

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

        const canFillMissingUserEmail = Boolean(!student.email && buyerEmail);
        const canFillMissingUserPhone = Boolean(!student.phone && buyerPhone);

        if (
          student.status === "PENDING" ||
          canFillMissingUserEmail ||
          canFillMissingUserPhone
        ) {
          await tx.user.update({
            where: { id: student.id },
            data: {
              ...(student.status === "PENDING"
                ? {
                    status: "ACTIVE",
                    approvedAt: now,
                    approvedById: params.reviewerId ?? null,
                  }
                : {}),
              ...(canFillMissingUserEmail ? { email: buyerEmail } : {}),
              ...(canFillMissingUserPhone ? { phone: buyerPhone } : {}),
            },
          });
          if (student.status === "PENDING") {
            accountActivated = true;
          }
        }

        // Gắn tài khoản đã cấp/tìm được vào đơn để quản lý đơn hiện rõ
        // tên đăng nhập cho CSKH gửi lại khi khách cần.
        if (order.userId !== student.id || order.studentCode !== student.username) {
          await tx.classMaterialOrder.update({
            where: { id: order.id },
            data: {
              userId: student.id,
              studentCode: student.username,
              enrolledAt: order.enrolledAt ?? now,
            },
          });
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
            approvalStatus: "APPROVED",
            approvedById: params.reviewerId ?? null,
            requestSource: "PAYMENT_ORDER",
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
              approvalStatus: "APPROVED",
              approvedById: params.reviewerId ?? null,
              requestSource: "PAYMENT_ORDER",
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
        pendingApproval: false,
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
        accountCreated,
        issuedTempPassword,
        accountIssuanceBlockedReason,
        enrolledClassCodes,
        extraAttemptsGranted,
        expiresAt: batchExpiresAt,
      };
    },
    { maxWait: 10000, timeout: 15000 }
  );
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new OrderFulfillmentError(
        409,
        "Mã giao dịch ngân hàng này đã được sử dụng cho đơn khác."
      );
    }
    throw err;
  }

  let credentialsEmailed = false;
  if (!txOutcome.alreadyFulfilled) {
    revalidateCacheTagsNow(
      CACHE_TAGS.classes,
      CACHE_TAGS.registerClasses,
      CACHE_TAGS.studentStatusCounts
    );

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

    if (txOutcome.pendingApproval) {
      if (recipientEmail) {
        await sendPaymentReceivedPendingApprovalEmail({
          orderId: txOutcome.order.id,
          orderCode: txOutcome.order.orderCode,
          userId: txOutcome.student?.id ?? null,
          email: recipientEmail,
          recipientName: resolvedRecipientName,
          classNameOrCode: resolvedClassesText,
          amountVnd: txOutcome.order.amountVnd,
        }).catch(() => null);
      }
    } else if (
      txOutcome.accountCreated &&
      txOutcome.student &&
      txOutcome.issuedTempPassword &&
      recipientEmail
    ) {
      const issued = await sendGuestAccountIssuedEmail({
        userId: txOutcome.student.id,
        email: recipientEmail,
        fullName: txOutcome.student.fullName,
        username: txOutcome.student.username,
        tempPassword: txOutcome.issuedTempPassword,
        orderCode: txOutcome.order.orderCode,
        classNameOrCode: resolvedClassesText,
        amountVnd: txOutcome.order.amountVnd,
        expiresAt: txOutcome.expiresAt,
      }).catch(() => null);
      credentialsEmailed = Boolean(issued?.delivered);
    }

    if (!txOutcome.pendingApproval && recipientEmail && !credentialsEmailed) {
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

    if (
      !txOutcome.pendingApproval &&
      txOutcome.accountActivated &&
      txOutcome.student &&
      recipientEmail
    ) {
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
    pendingApproval: Boolean(txOutcome.pendingApproval),
    orderId: txOutcome.order.id,
    orderCode: txOutcome.order.orderCode,
    orderType: txOutcome.order.orderType,
    provider: params.provider,
    studentId: txOutcome.student?.id ?? null,
    studentUsername: txOutcome.student?.username ?? null,
    accountActivated: txOutcome.accountActivated,
    accountCreated: txOutcome.accountCreated,
    credentialsEmailed,
    accountIssuanceBlockedReason: txOutcome.accountIssuanceBlockedReason,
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
