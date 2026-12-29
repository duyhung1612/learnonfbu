import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow, type CacheTagName } from "@/lib/cache-revalidate";
import { Role, UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  generateRandomTempPassword,
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
  validateRealVietnameseFullName,
} from "@/lib/auth/password";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import {
  DAY_MS,
  createDedupedUserNotifications,
  isEffectivePremium,
  notifyStudentAndClassTeachers,
} from "@/lib/account-lifecycle";
import { moveUserToTrash, UserTrashError } from "@/lib/user-trash";
import { formatVietnamDateTime } from "@/lib/vn-time";
import {
  checkCredentialEmailRateLimit,
  isValidEmailFormat,
  normalizeOptionalEmail,
  resolveUserSavedGmail,
  sendAccountApprovedEmail,
  sendAccountDeletedEmail,
  sendAccountLockedEmail,
  sendAccountUnlockedEmail,
  sendPasswordResetTempEmail,
  sendPremiumGrantedEmail,
} from "@/lib/email";
import { maskContact } from "@/lib/mask-pii";
import { PREMIUM_WELCOME_BONUS_COINS } from "@/lib/avatar-shop";
import {
  canonicalizeVietnamPhone,
  findUserCreationConflicts,
  normalizeAdminMajorInput,
  validateOptionalVietnamPhone,
} from "@/lib/admin-user-create";
import {
  ADMIN_USERS_ROW_SELECT,
  serializeAdminUserRow,
} from "@/lib/admin-users-query";
import { getPendingPasswordResetSince } from "@/lib/pending-orders-sql";
import {
  dismissAdminPasswordResetNotifications,
  getLiveBellWorkSummary,
} from "@/lib/layout-request-cache";

const USERNAME_CHAR_RE = /^[A-Za-z0-9._-]{2,30}$/;

const patchUserSchema = z.object({
  status: z.nativeEnum(UserStatus).optional(),
  resetToDefaultPassword: z.boolean().optional(),
  customPassword: z
    .string()
    .min(8, STRONG_PASSWORD_MESSAGE)
    .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE)
    .optional(),
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên phải có ít nhất 2 ký tự.")
    .max(100, "Họ tên tối đa 100 ký tự.")
    .optional(),
  username: z
    .string()
    .trim()
    .min(2, "MSV / Mã tài khoản phải có ít nhất 2 ký tự.")
    .max(30, "MSV / Mã tài khoản tối đa 30 ký tự.")
    .optional(),
  email: z.string().trim().max(120, "Gmail tối đa 120 ký tự.").nullable().optional(),
  phone: z.string().trim().max(25, "Số điện thoại quá dài.").nullable().optional(),
  major: z.string().trim().max(100, "Ngành học tối đa 100 ký tự.").nullable().optional(),
  role: z.nativeEnum(Role).optional(),
  isPremium: z.boolean().optional(),
  premiumDurationDays: z
    .number()
    .int("Số ngày Premium phải là số nguyên.")
    .min(1, "Thời hạn Premium tối thiểu 1 ngày.")
    .max(3650, "Thời hạn Premium tối đa 3650 ngày.")
    .nullable()
    .optional(),
  lockDurationDays: z
    .number()
    .int("Số ngày khóa phải là số nguyên.")
    .min(1, "Thời hạn khóa tối thiểu 1 ngày.")
    .max(3650, "Thời hạn khóa tối đa 3650 ngày.")
    .nullable()
    .optional(),
  lockReason: z
    .string()
    .trim()
    .max(300, "Lý do khóa tối đa 300 ký tự.")
    .nullable()
    .optional(),
  isTestAccount: z.boolean().optional(),
  classIds: z.array(z.string()).optional(),
  giftCoinsAmount: z
    .number()
    .int("Số Xu tặng phải là số nguyên.")
    .min(1, "Số Xu tặng phải từ 1 trở lên.")
    .max(100000, "Mỗi lần tặng tối đa 100.000 Xu.")
    .optional(),
  giftCoinsNote: z
    .string()
    .trim()
    .max(200, "Lý do tặng Xu tối đa 200 ký tự.")
    .optional(),
  resetRequestId: z.string().trim().min(1).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật tài khoản không hợp lệ." },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản." },
      { status: 404 }
    );
  }
  if (target.deletedAt) {
    return NextResponse.json(
      {
        error:
          "Tài khoản đang nằm trong thùng rác. Vui lòng khôi phục trước khi chỉnh sửa.",
      },
      { status: 409 }
    );
  }

  if (target.id === guard.user.id && parsed.data.status === "LOCKED") {
    return NextResponse.json(
      { error: "Không thể tự khóa chính tài khoản Quản trị viên đang đăng nhập." },
      { status: 400 }
    );
  }

  if (
    target.id === guard.user.id &&
    parsed.data.role &&
    parsed.data.role !== target.role
  ) {
    return NextResponse.json(
      { error: "Không thể tự thay đổi vai trò của chính tài khoản Quản trị viên đang đăng nhập." },
      { status: 400 }
    );
  }

  let newPlainPassword: string | undefined;
  let passwordHashUpdate: string | undefined;
  let isDefaultPasswordUpdate: boolean | undefined;
  let mustChangePasswordUpdate: boolean | undefined;
  let bumpTokenVersion = false;

  const normalizedFullName = parsed.data.fullName
    ? normalizeVietnameseFullName(parsed.data.fullName)
    : undefined;
  if (normalizedFullName !== undefined) {
    const fullNameError = validateRealVietnameseFullName(normalizedFullName);
    if (fullNameError) {
      return NextResponse.json({ error: fullNameError }, { status: 400 });
    }
  }

  let normalizedUsername: string | undefined;
  if (parsed.data.username !== undefined) {
    const rawUsernameNoSpaces = parsed.data.username.trim().replace(/\s+/g, "");
    if (!USERNAME_CHAR_RE.test(rawUsernameNoSpaces)) {
      return NextResponse.json(
        {
          error:
            "MSV / Mã tài khoản chỉ gồm 2–30 ký tự chữ không dấu, chữ số, dấu chấm (.), gạch dưới (_) hoặc gạch ngang (-).",
        },
        { status: 400 }
      );
    }
    normalizedUsername = normalizeUsername(rawUsernameNoSpaces);
  }

  let cleanEmail: string | null | undefined = undefined;
  if (parsed.data.email !== undefined) {
    const rawEmail = (parsed.data.email || "").trim();
    if (rawEmail && !isValidEmailFormat(rawEmail)) {
      return NextResponse.json(
        { error: "Địa chỉ Gmail / Email không đúng định dạng (VD: nguyenvana@gmail.com)." },
        { status: 400 }
      );
    }
    cleanEmail = rawEmail ? normalizeOptionalEmail(rawEmail) : null;
  }

  let cleanPhone: string | null | undefined = undefined;
  if (parsed.data.phone !== undefined) {
    const phoneRes = validateOptionalVietnamPhone(parsed.data.phone);
    if (!phoneRes.ok) {
      return NextResponse.json({ error: phoneRes.error }, { status: 400 });
    }
    cleanPhone = phoneRes.value;
  }

  const cleanMajor =
    parsed.data.major !== undefined
      ? normalizeAdminMajorInput(parsed.data.major)
      : undefined;

  const usernameChanged =
    normalizedUsername !== undefined &&
    normalizedUsername.toLowerCase() !== target.username.toLowerCase();
  const emailChanged =
    cleanEmail !== undefined &&
    (cleanEmail || "").toLowerCase() !== (target.email || "").trim().toLowerCase();
  const phoneChanged =
    cleanPhone !== undefined &&
    (cleanPhone || "") !== (canonicalizeVietnamPhone(target.phone) || "");
  const fullNameChanged =
    normalizedFullName !== undefined && normalizedFullName !== target.fullName;
  const majorChanged =
    cleanMajor !== undefined && (cleanMajor || null) !== (target.major || null);

  if (usernameChanged || emailChanged || phoneChanged) {
    const conflicts = await findUserCreationConflicts(prisma, {
      excludeUserId: id,
      ...(usernameChanged ? { username: normalizedUsername } : {}),
      ...(emailChanged ? { email: cleanEmail } : {}),
      ...(phoneChanged ? { phone: cleanPhone } : {}),
    });
    if (conflicts.length > 0) {
      return NextResponse.json(
        {
          error: conflicts.map((c) => c.message).join(" "),
          conflicts,
        },
        { status: 409 }
      );
    }
  }

  if (parsed.data.resetToDefaultPassword) {
    newPlainPassword = generateRandomTempPassword(10);
    passwordHashUpdate = await hashPassword(newPlainPassword);
    isDefaultPasswordUpdate = true;
    mustChangePasswordUpdate = true;
    bumpTokenVersion = true;
  } else if (parsed.data.customPassword) {
    newPlainPassword = parsed.data.customPassword.trim();
    passwordHashUpdate = await hashPassword(newPlainPassword);
    isDefaultPasswordUpdate = false;
    mustChangePasswordUpdate = false;
    bumpTokenVersion = true;
  }

  if (
    parsed.data.status === "LOCKED" ||
    parsed.data.status === "PENDING" ||
    (parsed.data.role && parsed.data.role !== target.role)
  ) {
    bumpTokenVersion = true;
  }

  const isPendingApprove =
    target.status === "PENDING" && parsed.data.status === "ACTIVE";
  const nowApprove = new Date();
  const prevEffectivePremium = isEffectivePremium(target, true, nowApprove);

  let nextIsPremiumUpdate: boolean | undefined;
  let nextPremiumGrantedAtUpdate: Date | null | undefined;
  let nextPremiumExpiresAtUpdate: Date | null | undefined;
  let premiumGrantedNow = false;
  let effectivePremiumExpiresAt: Date | null = target.premiumExpiresAt ?? null;
  let effectivePremiumDurationDays: number | null = null;

  if (parsed.data.isPremium === false) {
    nextIsPremiumUpdate = false;
    nextPremiumGrantedAtUpdate = null;
    nextPremiumExpiresAtUpdate = null;
    effectivePremiumExpiresAt = null;
  } else if (
    parsed.data.isPremium === true ||
    parsed.data.premiumDurationDays !== undefined
  ) {
    nextIsPremiumUpdate = true;
    if (parsed.data.premiumDurationDays !== undefined) {
      nextPremiumGrantedAtUpdate = nowApprove;
      if (parsed.data.premiumDurationDays === null) {
        nextPremiumExpiresAtUpdate = null;
        effectivePremiumExpiresAt = null;
        effectivePremiumDurationDays = null;
      } else {
        effectivePremiumDurationDays = parsed.data.premiumDurationDays;
        nextPremiumExpiresAtUpdate = new Date(
          nowApprove.getTime() + parsed.data.premiumDurationDays * DAY_MS
        );
        effectivePremiumExpiresAt = nextPremiumExpiresAtUpdate;
      }
      premiumGrantedNow = true;
    } else if (!prevEffectivePremium) {
      nextPremiumGrantedAtUpdate = nowApprove;
      nextPremiumExpiresAtUpdate = null;
      effectivePremiumExpiresAt = null;
      premiumGrantedNow = true;
    }
  }

  let nextLockedAtUpdate: Date | null | undefined;
  let nextLockedUntilUpdate: Date | null | undefined;
  let nextLockReasonUpdate: string | null | undefined;
  let nextLockedByIdUpdate: string | null | undefined;
  let lockedNow = false;
  let unlockedNow = false;
  let effectiveLockedUntil: Date | null = target.lockedUntil ?? null;
  let effectiveLockReason: string =
    target.lockReason?.trim() || "Quản trị viên tạm khóa tài khoản.";
  let effectiveLockDurationDays: number | null = null;

  const effectiveNextStatus = parsed.data.status ?? target.status;
  if (
    effectiveNextStatus === "LOCKED" &&
    (target.status !== "LOCKED" ||
      parsed.data.lockDurationDays !== undefined ||
      parsed.data.lockReason !== undefined)
  ) {
    nextLockedAtUpdate = nowApprove;
    if (parsed.data.lockDurationDays) {
      effectiveLockDurationDays = parsed.data.lockDurationDays;
      nextLockedUntilUpdate = new Date(
        nowApprove.getTime() + parsed.data.lockDurationDays * DAY_MS
      );
      effectiveLockedUntil = nextLockedUntilUpdate;
    } else if (parsed.data.lockDurationDays === null || target.status !== "LOCKED") {
      nextLockedUntilUpdate = null;
      effectiveLockedUntil = null;
    }
    effectiveLockReason =
      parsed.data.lockReason?.trim() ||
      (target.status === "LOCKED" ? target.lockReason?.trim() : "") ||
      "Quản trị viên tạm khóa tài khoản.";
    nextLockReasonUpdate = effectiveLockReason;
    nextLockedByIdUpdate = guard.user.id;
    bumpTokenVersion = true;
    lockedNow = true;
  } else if (target.status === "LOCKED" && parsed.data.status === "ACTIVE") {
    nextLockedAtUpdate = null;
    nextLockedUntilUpdate = null;
    nextLockReasonUpdate = null;
    nextLockedByIdUpdate = null;
    effectiveLockedUntil = null;
    unlockedNow = true;
  }

  let autoTempPasswordForApproved: string | null = null;
  if (
    isPendingApprove &&
    !passwordHashUpdate &&
    target.isDefaultPassword &&
    target.mustChangePassword
  ) {
    autoTempPasswordForApproved = generateRandomTempPassword(10);
    passwordHashUpdate = await hashPassword(autoTempPasswordForApproved);
    isDefaultPasswordUpdate = true;
    mustChangePasswordUpdate = true;
  }

  const approvedAtUpdate =
    parsed.data.status === "PENDING"
      ? { approvedAt: null, approvedById: null }
      : parsed.data.status === "ACTIVE" &&
        (target.status === "PENDING" || !target.approvedAt)
      ? {
          approvedAt: nowApprove,
          approvedById: guard.user.id,
          rejectedAt: null,
          rejectedById: null,
          rejectionReason: null,
        }
      : parsed.data.status === "REJECTED"
      ? {
          rejectedAt: nowApprove,
          rejectedById: guard.user.id,
          tokenVersion: { increment: 1 },
        }
      : {};

  try {
    const {
      user: updated,
      premiumBonusGranted,
      addedClassCodes,
      removedClassCodes,
    } = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          ...(normalizedFullName !== undefined ? { fullName: normalizedFullName } : {}),
          ...(normalizedUsername !== undefined ? { username: normalizedUsername } : {}),
          ...(cleanEmail !== undefined ? { email: cleanEmail } : {}),
          ...(cleanPhone !== undefined ? { phone: cleanPhone } : {}),
          ...(cleanMajor !== undefined ? { major: cleanMajor } : {}),
          ...(parsed.data.role ? { role: parsed.data.role } : {}),
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...approvedAtUpdate,
          ...(nextIsPremiumUpdate !== undefined
            ? { isPremium: nextIsPremiumUpdate }
            : {}),
          ...(nextPremiumGrantedAtUpdate !== undefined
            ? { premiumGrantedAt: nextPremiumGrantedAtUpdate }
            : {}),
          ...(nextPremiumExpiresAtUpdate !== undefined
            ? { premiumExpiresAt: nextPremiumExpiresAtUpdate }
            : {}),
          ...(nextLockedAtUpdate !== undefined
            ? { lockedAt: nextLockedAtUpdate }
            : {}),
          ...(nextLockedUntilUpdate !== undefined
            ? { lockedUntil: nextLockedUntilUpdate }
            : {}),
          ...(nextLockReasonUpdate !== undefined
            ? { lockReason: nextLockReasonUpdate }
            : {}),
          ...(nextLockedByIdUpdate !== undefined
            ? { lockedById: nextLockedByIdUpdate }
            : {}),
          ...(parsed.data.isTestAccount !== undefined
            ? { isTestAccount: parsed.data.isTestAccount }
            : {}),
          ...(parsed.data.giftCoinsAmount
            ? { adminBonusCoins: { increment: parsed.data.giftCoinsAmount } }
            : {}),
          ...(passwordHashUpdate ? { passwordHash: passwordHashUpdate } : {}),
          ...(isDefaultPasswordUpdate !== undefined
            ? { isDefaultPassword: isDefaultPasswordUpdate }
            : {}),
          ...(mustChangePasswordUpdate !== undefined
            ? { mustChangePassword: mustChangePasswordUpdate }
            : {}),
          ...(bumpTokenVersion ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: { id: true },
      });

      // Chỉ tặng 1.000 Xu Chăm đúng 1 lần duy nhất khi nâng cấp lên Premium VĨNH VIỄN.
      // Tặng Premium theo số ngày không tặng Xu.
      let grantedBonus = false;
      const isPermanentPremiumGrant =
        nextIsPremiumUpdate === true && effectivePremiumExpiresAt === null;
      if (isPermanentPremiumGrant) {
        const bonusRes = await tx.user.updateMany({
          where: {
            id,
            premiumBonusGrantedAt: null,
            premiumBonusCoins: 0,
          },
          data: {
            premiumBonusCoins: PREMIUM_WELCOME_BONUS_COINS,
            premiumBonusGrantedAt: new Date(),
          },
        });
        grantedBonus = bonusRes.count === 1;
      }

      // Lưu thông báo bền vững khi Admin tặng Xu Chăm để người nhận thấy ngay hoặc khi đăng nhập lại
      if (parsed.data.giftCoinsAmount && parsed.data.giftCoinsAmount > 0) {
        const formattedAmount = parsed.data.giftCoinsAmount.toLocaleString("vi-VN");
        await tx.userNotification.create({
          data: {
            userId: id,
            type: "ADMIN_COIN_GIFT",
            title: `Bạn được tặng +${formattedAmount} Xu Chăm!`,
            message: `Quản trị viên vừa tặng bạn ${formattedAmount} Xu Chăm để đổi phụ kiện trong Cửa hàng nhân vật.`,
            amountCoins: parsed.data.giftCoinsAmount,
            note: parsed.data.giftCoinsNote || null,
            createdById: guard.user.id,
          },
        });
      }

      if (parsed.data.isTestAccount === true) {
        await tx.classEnrollment.updateMany({
          where: { studentId: id, studentOrder: { not: null } },
          data: { studentOrder: null },
        });
      }

      const addedCodes: string[] = [];
      const removedCodes: string[] = [];
      if (parsed.data.classIds) {
        const existingEnrs = await tx.classEnrollment.findMany({
          where: { studentId: id },
          select: {
            classId: true,
            studentOrder: true,
            class: { select: { code: true } },
          },
        });
        const oldOrderByClass = new Map(
          existingEnrs.map((e) => [e.classId, e.studentOrder])
        );
        const existingSet = new Set(existingEnrs.map((e) => e.classId));
        const nextSet = new Set(parsed.data.classIds);

        const toRemoveRows = existingEnrs.filter((e) => !nextSet.has(e.classId));
        const toRemove = toRemoveRows.map((e) => e.classId);
        const removedFallbackOrder =
          existingEnrs.find(
            (e) => !nextSet.has(e.classId) && e.studentOrder !== null
          )?.studentOrder ?? null;
        if (toRemove.length > 0) {
          await tx.classEnrollment.deleteMany({
            where: { studentId: id, classId: { in: toRemove } },
          });
          for (const r of toRemoveRows) removedCodes.push(r.class.code);
        }

        const toAdd = parsed.data.classIds.filter((cid) => !existingSet.has(cid));
        for (const classId of toAdd) {
          await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;
          const cls = await tx.class.findUnique({
            where: { id: classId },
            select: {
              id: true,
              code: true,
              maxCapacity: true,
              enrollments: {
                where: { student: { isTestAccount: false } },
                select: { studentOrder: true },
              },
            },
          });
          if (!cls) throw new Error("CLASS_NOT_FOUND");
          const effectiveTest = parsed.data.isTestAccount ?? target.isTestAccount;
          if (!effectiveTest && cls.enrollments.length >= cls.maxCapacity) {
            throw new Error(`CLASS_FULL:${cls.code}:${cls.maxCapacity}`);
          }
          const preferred =
            effectiveTest
              ? null
              : oldOrderByClass.get(classId) ?? removedFallbackOrder ?? null;
          const nextOrder: number | null =
            preferred && Number.isInteger(preferred) && preferred >= 1 && preferred <= 99999
              ? preferred
              : null;
          await tx.classEnrollment.create({
            data: {
              classId,
              studentId: id,
              studentOrder: nextOrder,
              approvalStatus: "APPROVED",
              requestSource: "ADMIN_CREATED",
              requestedAt: nowApprove,
              approvedAt: nowApprove,
              approvedById: guard.user.id,
            },
          });
          addedCodes.push(cls.code);
        }
      }

      if (isPendingApprove) {
        await tx.classEnrollment.updateMany({
          where: { studentId: id, approvalStatus: "PENDING" },
          data: {
            approvalStatus: "APPROVED",
            approvedAt: nowApprove,
            approvedById: guard.user.id,
            rejectedAt: null,
            rejectedById: null,
            rejectionReason: null,
          },
        });
      }

      const fullRow = await tx.user.findUniqueOrThrow({
        where: { id },
        select: ADMIN_USERS_ROW_SELECT,
      });

      return {
        user: serializeAdminUserRow(fullRow, Date.now()),
        premiumBonusGranted: grantedBonus,
        addedClassCodes: addedCodes,
        removedClassCodes: removedCodes,
      };
    });

    let resetEmailSent = false;
    let resetEmailTargetMasked: string | null = null;
    let resetEmailStatus: string | undefined;

    let dismissedResetNotificationIds: string[] = [];

    if (parsed.data.resetToDefaultPassword && newPlainPassword) {
      const sevenDaysAgo = getPendingPasswordResetSince();
      if (parsed.data.resetRequestId) {
        await prisma.accessLog
          .updateMany({
            where: {
              id: parsed.data.resetRequestId,
              action: "PASSWORD_RESET_REQUEST",
            },
            data: { action: "PASSWORD_RESET_REQUEST_DONE" },
          })
          .catch(() => null);
      }
      await prisma.accessLog
        .updateMany({
          where: {
            action: "PASSWORD_RESET_REQUEST",
            createdAt: { gte: sevenDaysAgo },
            OR: [
              { userId: updated.id },
              {
                username: {
                  equals: updated.username,
                  mode: "insensitive",
                },
              },
            ],
          },
          data: { action: "PASSWORD_RESET_REQUEST_DONE" },
        })
        .catch(() => null);

      dismissedResetNotificationIds =
        await dismissAdminPasswordResetNotifications(
          [updated.username],
          guard.user.id
        );

      const savedGmail = await resolveUserSavedGmail(updated.id, updated.email);
      if (savedGmail) {
        resetEmailTargetMasked = maskContact(savedGmail);
        const credRate = await checkCredentialEmailRateLimit({
          username: updated.username,
          email: savedGmail,
          flow: "ADMIN_RESET",
        });
        if (!credRate.allowed) {
          resetEmailSent = false;
          resetEmailStatus = "RATE_LIMITED";
        } else {
          const mailRes = await sendPasswordResetTempEmail({
            userId: updated.id,
            email: savedGmail,
            fullName: updated.fullName,
            username: updated.username,
            tempPassword: newPlainPassword,
            source: "ADMIN_RESET",
          }).catch(() => ({
            delivered: false,
            status: "FAILED",
            isQuotaExceeded: false,
          }));
          resetEmailSent = mailRes.delivered;
          resetEmailStatus = mailRes.status;
        }
      } else {
        resetEmailStatus = "NO_EMAIL";
      }
    }

    const isCoinGiftOnly =
      Boolean(parsed.data.giftCoinsAmount) &&
      !parsed.data.status &&
      !parsed.data.role &&
      !parsed.data.resetToDefaultPassword &&
      !parsed.data.customPassword &&
      parsed.data.isPremium === undefined &&
      parsed.data.isTestAccount === undefined &&
      !parsed.data.classIds &&
      !fullNameChanged &&
      !usernameChanged &&
      !emailChanged &&
      !phoneChanged &&
      !majorChanged;

    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action:
        target.status === "PENDING" && updated.status === "ACTIVE"
          ? "ADMIN_APPROVE_USER"
          : isCoinGiftOnly
          ? "ADMIN_GIFT_COINS"
          : "ADMIN_UPDATE_USER",
      detail: `Cập nhật ${updated.username}: ${
        fullNameChanged ? `họ tên="${updated.fullName}" ` : ""
      }${
        usernameChanged ? `tên ĐN=${target.username}->${updated.username} ` : ""
      }${
        emailChanged ? `gmail=${updated.email || "trống"} ` : ""
      }${
        phoneChanged ? `sđt=${updated.phone || "trống"} ` : ""
      }${
        majorChanged ? `ngành=${updated.major || "trống"} ` : ""
      }${
        parsed.data.role && parsed.data.role !== target.role
          ? `role=${parsed.data.role} `
          : ""
      }${
        parsed.data.status ? `status=${parsed.data.status} ` : ""
      }${
        parsed.data.classIds ? `lớp(${parsed.data.classIds.length}) ` : ""
      }${
        parsed.data.isPremium !== undefined
          ? `isPremium=${parsed.data.isPremium}${
              premiumBonusGranted
                ? ` (+${PREMIUM_WELCOME_BONUS_COINS} Xu Premium)`
                : ""
            } `
          : ""
      }${
        parsed.data.giftCoinsAmount
          ? `tặng +${parsed.data.giftCoinsAmount} Xu${
              parsed.data.giftCoinsNote
                ? ` (${parsed.data.giftCoinsNote})`
                : ""
            } `
          : ""
      }${
        parsed.data.isTestAccount !== undefined
          ? `isTestAccount=${parsed.data.isTestAccount} `
          : ""
      }${
        parsed.data.resetToDefaultPassword && newPlainPassword
          ? resetEmailSent
            ? "cấp lại mật khẩu tạm (đã gửi tự động qua Gmail đã lưu)"
            : resetEmailTargetMasked
            ? `cấp lại mật khẩu tạm (gửi Gmail thất bại: ${resetEmailStatus || "ERROR"})`
            : "cấp lại mật khẩu tạm (tài khoản chưa lưu Gmail)"
          : newPlainPassword
          ? "đặt mật khẩu tùy chỉnh"
          : ""
      }`.trim(),
      ...extractClientIpInfo(request),
    });

    const tagsToBust: CacheTagName[] = [];
    if (
      parsed.data.classIds ||
      parsed.data.status ||
      parsed.data.isTestAccount !== undefined ||
      (parsed.data.role && parsed.data.role !== target.role) ||
      fullNameChanged ||
      usernameChanged
    ) {
      tagsToBust.push(CACHE_TAGS.classes, CACHE_TAGS.registerClasses);
    }
    if (parsed.data.status || (parsed.data.role && parsed.data.role !== target.role)) {
      tagsToBust.push(CACHE_TAGS.studentStatusCounts);
    }
    if (parsed.data.isTestAccount !== undefined) {
      tagsToBust.push(CACHE_TAGS.testAccountStats);
    }
    if (
      parsed.data.isPremium !== undefined ||
      parsed.data.isTestAccount !== undefined ||
      parsed.data.status ||
      fullNameChanged ||
      usernameChanged
    ) {
      tagsToBust.push(CACHE_TAGS.leaderboard, CACHE_TAGS.homePublic);
    }
    if (tagsToBust.length > 0) {
      revalidateCacheTagsNow(...tagsToBust);
    }

    let approvalEmailSent = false;
    let approvalEmailStatus: string | null = null;
    const approvalEmailTarget =
      target.status === "PENDING" && updated.status === "ACTIVE"
        ? updated.email || null
        : null;
    if (
      target.status === "PENDING" &&
      updated.status === "ACTIVE" &&
      autoTempPasswordForApproved &&
      updated.email
    ) {
      const appMail = await sendAccountApprovedEmail({
        userId: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        username: updated.username,
        isAutoIssuedTempPassword: true,
        tempPassword: autoTempPasswordForApproved,
      }).catch(() => ({ delivered: false, status: "FAILED" }));
      approvalEmailSent = appMail.delivered;
      approvalEmailStatus = appMail.status;
    } else if (target.status === "PENDING" && updated.status === "ACTIVE") {
      approvalEmailStatus = updated.email ? "WEB_ONLY" : "NO_EMAIL";
      await createDedupedUserNotifications([
        {
          userId: updated.id,
          type: "ACCOUNT_APPROVED",
          title: "Tài khoản đã được duyệt",
          message:
            "Quản trị viên đã duyệt tài khoản của bạn. Bạn có thể đăng nhập và học ngay.",
          actionUrl: "/student/classes",
          refId: `account_approved:${updated.id}`,
          createdById: guard.user.id,
        },
      ]);
    }

    const minuteBucket = Math.floor(nowApprove.getTime() / 60_000);
    if (premiumGrantedNow) {
      const grantedAtText = formatVietnamDateTime(nowApprove);
      const bonusCoinsAwarded = premiumBonusGranted
        ? PREMIUM_WELCOME_BONUS_COINS
        : 0;
      const formattedBonusCoins = bonusCoinsAwarded.toLocaleString("vi-VN");
      const durationText = effectivePremiumExpiresAt
        ? effectivePremiumDurationDays
          ? `${effectivePremiumDurationDays} ngày (đến ${formatVietnamDateTime(effectivePremiumExpiresAt)})`
          : `đến ${formatVietnamDateTime(effectivePremiumExpiresAt)}`
        : "Vĩnh viễn";
      await notifyStudentAndClassTeachers({
        studentId: updated.id,
        studentName: updated.fullName,
        studentUsername: updated.username,
        typeForStudent: "PREMIUM_GRANTED",
        titleForStudent:
          bonusCoinsAwarded > 0
            ? `Bạn được tặng Premium vĩnh viễn (+${formattedBonusCoins} Xu Chăm)!`
            : effectivePremiumExpiresAt
            ? "Bạn đã được tặng gói Premium!"
            : "Bạn đã được tặng gói Premium vĩnh viễn!",
        messageForStudent:
          bonusCoinsAwarded > 0
            ? `Ngày nhận: ${grantedAtText}. Thời hạn: Vĩnh viễn. Tặng kèm +${formattedBonusCoins} Xu Chăm để đổi phụ kiện trong Cửa hàng nhân vật.`
            : effectivePremiumExpiresAt
            ? `Ngày nhận: ${grantedAtText}. Thời hạn: ${durationText} (gói theo ngày không tặng kèm Xu).`
            : `Ngày nhận: ${grantedAtText}. Thời hạn: Vĩnh viễn.`,
        amountCoinsForStudent: bonusCoinsAwarded > 0 ? bonusCoinsAwarded : null,
        titleForTeacher: `SV được tặng Premium: ${updated.fullName} (${updated.username})`,
        messageForTeacher:
          bonusCoinsAwarded > 0
            ? `Tài khoản ${updated.fullName} (${updated.username}) vừa nhận Premium Vĩnh viễn (+${formattedBonusCoins} Xu Chăm) từ ${grantedAtText}.`
            : `Tài khoản ${updated.fullName} (${updated.username}) vừa nhận Premium từ ${grantedAtText} (${durationText}).`,
        actionUrlForStudent: "/student/profile",
        actionUrlForTeacher: "/teacher/students",
        refId: `premium_granted:${updated.id}:${minuteBucket}`,
        actorId: guard.user.id,
      });
      if (updated.email) {
        await sendPremiumGrantedEmail({
          dedupKey: `premium_granted:${updated.id}:${minuteBucket}`,
          userId: updated.id,
          email: updated.email,
          fullName: updated.fullName,
          username: updated.username,
          grantedAt: nowApprove,
          expiresAt: effectivePremiumExpiresAt,
          durationDays: effectivePremiumDurationDays,
          bonusCoinsAwarded,
        }).catch(() => null);
      }
    }

    if (lockedNow) {
      const lockedAtText = formatVietnamDateTime(nowApprove);
      const lockDurationText = effectiveLockedUntil
        ? effectiveLockDurationDays
          ? `${effectiveLockDurationDays} ngày (mở khóa lúc ${formatVietnamDateTime(effectiveLockedUntil)})`
          : `đến ${formatVietnamDateTime(effectiveLockedUntil)}`
        : "Vĩnh viễn";
      await notifyStudentAndClassTeachers({
        studentId: updated.id,
        studentName: updated.fullName,
        studentUsername: updated.username,
        typeForStudent: "ACCOUNT_LOCKED",
        titleForStudent: "Tài khoản của bạn đang bị khóa",
        messageForStudent: `Ngày khóa: ${lockedAtText}. Thời hạn: ${lockDurationText}. Lý do: ${effectiveLockReason}.`,
        titleForTeacher: `SV bị khóa tài khoản: ${updated.fullName} (${updated.username})`,
        messageForTeacher: `Tài khoản ${updated.fullName} (${updated.username}) bị khóa ngày ${lockedAtText} (${lockDurationText}). Lý do: ${effectiveLockReason}.`,
        actionUrlForStudent: "/login",
        actionUrlForTeacher: "/teacher/students",
        refId: `account_locked:${updated.id}:${minuteBucket}`,
        actorId: guard.user.id,
      });
      if (updated.email) {
        await sendAccountLockedEmail({
          dedupKey: `account_locked:${updated.id}:${minuteBucket}`,
          userId: updated.id,
          email: updated.email,
          fullName: updated.fullName,
          username: updated.username,
          reason: effectiveLockReason,
          lockedAt: nowApprove,
          lockedUntil: effectiveLockedUntil,
          durationDays: effectiveLockDurationDays,
        }).catch(() => null);
      }
    }

    if (unlockedNow) {
      const unlockedAtText = formatVietnamDateTime(nowApprove);
      await notifyStudentAndClassTeachers({
        studentId: updated.id,
        studentName: updated.fullName,
        studentUsername: updated.username,
        typeForStudent: "ACCOUNT_UNLOCKED",
        titleForStudent: "Tài khoản đã được mở khóa",
        messageForStudent: `Quản trị viên đã mở khóa tài khoản của bạn lúc ${unlockedAtText}. Bạn có thể đăng nhập lại bình thường.`,
        titleForTeacher: `SV được mở khóa: ${updated.fullName} (${updated.username})`,
        messageForTeacher: `Tài khoản ${updated.fullName} (${updated.username}) đã được mở khóa lúc ${unlockedAtText}.`,
        actionUrlForStudent: "/student/classes",
        actionUrlForTeacher: "/teacher/students",
        refId: `account_unlocked:${updated.id}:${minuteBucket}`,
        actorId: guard.user.id,
      });
      if (updated.email) {
        await sendAccountUnlockedEmail({
          dedupKey: `account_unlocked:${updated.id}:${minuteBucket}`,
          userId: updated.id,
          email: updated.email,
          fullName: updated.fullName,
          username: updated.username,
          unlockedAt: nowApprove,
        }).catch(() => null);
      }
    }

    if (addedClassCodes.length > 0 || removedClassCodes.length > 0) {
      const classNotifs = [];
      if (addedClassCodes.length > 0) {
        const addedLabel = addedClassCodes.join(", ");
        classNotifs.push({
          userId: updated.id,
          type: "CLASS_ENROLLED",
          title: `Đã vào lớp ${addedLabel}`,
          message: `Quản trị viên đã thêm bạn vào lớp: ${addedLabel}.`,
          actionUrl: "/student/classes",
          refId: `admin_class_add:${updated.id}:${addedLabel}`,
          createdById: guard.user.id,
        });
      }
      if (removedClassCodes.length > 0) {
        const removedLabel = removedClassCodes.join(", ");
        classNotifs.push({
          userId: updated.id,
          type: "CLASS_REMOVED",
          title: `Đã rời khỏi lớp ${removedLabel}`,
          message: `Quản trị viên đã gỡ bạn khỏi lớp: ${removedLabel}.`,
          actionUrl: "/student/classes",
          refId: `admin_class_rm:${updated.id}:${removedLabel}`,
          createdById: guard.user.id,
        });
      }
      await createDedupedUserNotifications(classNotifs);
    }

    const shouldRefreshBell =
      Boolean(parsed.data.resetToDefaultPassword) ||
      Boolean(parsed.data.resetRequestId) ||
      (parsed.data.status !== undefined &&
        (target.status === "PENDING" || parsed.data.status === "PENDING"));
    const bellSummary = shouldRefreshBell
      ? await getLiveBellWorkSummary(guard.user.id, guard.user.role, {
          dismissedNotificationIds: dismissedResetNotificationIds,
        })
      : undefined;

    return NextResponse.json({
      user: updated,
      premiumBonusGranted,
      premiumBonusCoinsAwarded: premiumBonusGranted
        ? PREMIUM_WELCOME_BONUS_COINS
        : 0,
      giftedCoinsAmount: parsed.data.giftCoinsAmount ?? 0,
      resetPassword: newPlainPassword,
      emailSent: resetEmailSent,
      emailTargetMasked: resetEmailTargetMasked,
      emailStatus: resetEmailStatus,
      approvalEmailSent,
      approvalEmailStatus,
      approvalEmailTarget,
      ...(bellSummary ? { bellSummary } : {}),
      message:
        target.status === "PENDING" && updated.status === "ACTIVE"
          ? `Đã duyệt tài khoản ${updated.username} thành công.`
          : parsed.data.giftCoinsAmount
          ? `Đã tặng +${parsed.data.giftCoinsAmount.toLocaleString(
              "vi-VN"
            )} Xu Chăm cho ${updated.fullName} (${updated.username})!`
          : "Cập nhật tài khoản thành công.",
    });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "CLASS_NOT_FOUND") {
        return NextResponse.json(
          { error: "Một trong các lớp được chọn không tồn tại." },
          { status: 400 }
        );
      }
      if (err.message.startsWith("CLASS_FULL:")) {
        const [, code, cap] = err.message.split(":");
        return NextResponse.json(
          { error: `Lớp ${code} đã đạt sĩ số tối đa (${cap} sinh viên).` },
          { status: 409 }
        );
      }
    }
    throw err;
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (id === guard.user.id) {
    return NextResponse.json(
      { error: "Không thể tự xóa tài khoản Quản trị viên đang đăng nhập." },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    reason?: unknown;
  } | null;
  const reason =
    typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : null;

  let trashed;
  try {
    trashed = await moveUserToTrash({
      userId: id,
      actorId: guard.user.id,
      reason,
    });
  } catch (err) {
    if (err instanceof UserTrashError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.studentStatusCounts,
    CACHE_TAGS.testAccountStats,
    CACHE_TAGS.leaderboard,
    CACHE_TAGS.homePublic
  );

  const deletedAtText = formatVietnamDateTime(trashed.deletedAt);
  const purgeAtText = formatVietnamDateTime(trashed.purgeAt);

  await notifyStudentAndClassTeachers({
    studentId: trashed.id,
    studentName: trashed.fullName,
    studentUsername: trashed.originalUsername,
    presetClasses: trashed.classes,
    typeForStudent: "ACCOUNT_DELETED_TRASH",
    titleForStudent: "Tài khoản đã được chuyển vào thùng rác (30 ngày)",
    messageForStudent: `Ngày xóa: ${deletedAtText}. Tự xóa vĩnh viễn: ${purgeAtText}.${
      trashed.reason ? ` Lý do: ${trashed.reason}.` : ""
    } Bạn có thể liên hệ Admin khôi phục trong 30 ngày hoặc đăng ký lại bằng MSV cũ.`,
    titleForTeacher: `SV bị xóa vào thùng rác: ${trashed.fullName} (${trashed.originalUsername})`,
    messageForTeacher: `Tài khoản ${trashed.fullName} (${trashed.originalUsername}) đã chuyển vào thùng rác ngày ${deletedAtText}, tự xóa vĩnh viễn ngày ${purgeAtText}.${
      trashed.reason ? ` Lý do: ${trashed.reason}.` : ""
    }`,
    actionUrlForStudent: "/login",
    actionUrlForTeacher: "/teacher/students",
    refId: `account_trashed:${trashed.id}:${trashed.deletedAt.toISOString().slice(0, 16)}`,
    actorId: guard.user.id,
  });

  if (trashed.originalEmail) {
    await sendAccountDeletedEmail({
      dedupKey: `account_deleted:${trashed.id}:${trashed.deletedAt.toISOString().slice(0, 16)}`,
      userId: trashed.id,
      email: trashed.originalEmail,
      fullName: trashed.fullName,
      username: trashed.originalUsername,
      deletedAt: trashed.deletedAt,
      purgeAt: trashed.purgeAt,
      reason: trashed.reason,
    }).catch(() => null);
  }

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_TRASH_USER",
    detail: `Chuyển tài khoản ${trashed.originalUsername} (${trashed.fullName}, ${trashed.role}, ${trashed.attemptsCount} lượt làm) vào thùng rác 30 ngày (tự xóa: ${purgeAtText})${
      trashed.reason ? ` — Lý do: ${trashed.reason}` : ""
    }`,
    ...extractClientIpInfo(request),
  });

  const bellSummary = await getLiveBellWorkSummary(
    guard.user.id,
    guard.user.role
  );

  return NextResponse.json({
    ok: true,
    deletedAt: trashed.deletedAt.toISOString(),
    purgeAt: trashed.purgeAt.toISOString(),
    bellSummary,
    message: `Đã chuyển tài khoản ${trashed.originalUsername} (${trashed.fullName}) vào thùng rác. Admin có thể khôi phục trong 30 ngày (tự xóa vĩnh viễn vào ${purgeAtText}).`,
  });
}
